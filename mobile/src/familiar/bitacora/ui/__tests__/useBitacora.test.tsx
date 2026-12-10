import { act, renderHook } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearBitacora } from '../../../../compartido/bitacora/bitacoraApi';
import { MENSAJE_NOTA_LOCAL } from '../../../../compartido/bitacora/nota';
import type { Nota, PuertoBitacora } from '../../../../compartido/bitacora/puertoBitacora';
import { useBitacora, type PuertosBitacora } from '../useBitacora';

/**
 * El gancho de la bitácora (P20): TODO lo que se muestra lo contesta el
 * servidor — el día del sobre, las notas en SU orden y la hora que el
 * servidor selló. Escribir AGREGA (dos envíos son dos notas) y después de un
 * 201 la lista se relee DEL SERVIDOR, nunca se toca a mano. Un contenido que
 * el cliente ya sabe inválido no sale a la red (S2); el 401 avisa al
 * navegador (S12) y el error se muestra con SU mensaje del sobre (RG-2).
 */

const SENIOR = '507f1f77bcf86cd799439011';
const RUTA = `/api/seniors/${SENIOR}/logbook`;

function notaDe(id: string, createdAt: string, content: string): Nota {
  return {
    id,
    seniorId: SENIOR,
    date: '2026-03-14',
    content,
    createdBy: '507f1f77bcf86cd799439012',
    createdAt,
  };
}

const MANANA = notaDe('6710f2a41b2c3d4e5f607182', '2026-03-14T13:00:00.000Z', 'Caminata de la mañana');
const TARDE = notaDe('6710f2a41b2c3d4e5f607183', '2026-03-14T23:00:00.000Z', 'Almuerzo completo');

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let bitacora: PuertoBitacora;
let puertos: PuertosBitacora;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  bitacora = crearBitacora(memoria.cliente);
  puertos = { seniorId: SENIOR, bitacora, alSesionVencida };
});

async function asentar(): Promise<void> {
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
}

async function montar() {
  const { result } = renderHook(() => useBitacora(puertos));
  await asentar();
  return result;
}

function urlsDe(metodo: string): string[] {
  return memoria.pedidos.filter(pedido => pedido.metodo === metodo).map(pedido => pedido.url);
}

describe('useBitacora · la lectura del día', () => {
  it('éxito: el día del sobre y las notas en el orden del servidor', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA, TARDE] });

    const result = await montar();

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      notas: [MANANA, TARDE],
    });
    // S3: sin `?date` — el hoy del PERFIL lo decide el servidor.
    expect(urlsDe('GET')).toEqual([RUTA]);
  });

  it('401: la sesión se venció y el navegador se entera una sola vez (S12)', async () => {
    memoria.responder(`GET ${RUTA}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'Tu sesión venció. Entrá de nuevo.' },
    });

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('404: el mensaje es el del sobre, no uno inventado (RG-2)', async () => {
    memoria.responder(`GET ${RUTA}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'No encontramos ese perfil.' });
  });

  it('sin red: la pantalla tiene UNA salida y lo dice (RG-4)', async () => {
    memoria.cortar(`GET ${RUTA}`);

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});

describe('useBitacora · escribir agrega', () => {
  it('201: relee DEL SERVIDOR con el mismo día y deja el aviso', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA] });
    memoria.responder(`POST ${RUTA}`, 201, { note: TARDE });

    const result = await montar();
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA, TARDE] });

    await act(async () => {
      await result.current.enviarNota('Almuerzo completo');
    });
    await asentar();

    expect(urlsDe('POST')).toEqual([RUTA]);
    expect(urlsDe('GET')).toEqual([RUTA, RUTA]);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      notas: [MANANA, TARDE],
      aviso: 'notaAgregada',
    });
  });

  it('un contenido que el cliente ya sabe inválido no sale a la red (S2)', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });

    const result = await montar();

    await act(async () => {
      await result.current.enviarNota('   ');
    });

    expect(urlsDe('POST')).toEqual([]);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      notas: [],
      errorDeCampo: MENSAJE_NOTA_LOCAL,
    });
  });

  it('un 400 INVALID_NOTE del servidor se muestra en el campo y no borra la lista', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA] });
    memoria.responder(`POST ${RUTA}`, 400, {
      error: {
        code: 'INVALID_NOTE',
        message: 'La nota tiene que tener entre 1 y 1000 caracteres.',
        details: { field: 'content' },
      },
    });

    const result = await montar();

    await act(async () => {
      await result.current.enviarNota('x');
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      notas: [MANANA],
      errorDeCampo: 'La nota tiene que tener entre 1 y 1000 caracteres.',
    });
  });

  it('un 400 que no es del contenido es el estado de error del sobre', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.responder(`POST ${RUTA}`, 400, {
      error: { code: 'INVALID_DATE', message: 'Esa fecha no existe.', details: { field: 'date' } },
    });

    const result = await montar();

    await act(async () => {
      await result.current.enviarNota('Caminata');
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'Esa fecha no existe.' });
  });
});

describe('useBitacora · moverse de día', () => {
  it('retroceder pide el día anterior al que el servidor dio, no el del teléfono', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA] });
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, { date: '2026-03-13', notes: [] });

    const result = await montar();

    await act(async () => {
      await result.current.retrocederDia();
    });
    await asentar();

    expect(urlsDe('GET')).toEqual([RUTA, `${RUTA}?date=2026-03-13`]);
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-13', notas: [] });
  });

  it('avanzar pide el día siguiente al que el servidor dio', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.responder(`GET ${RUTA}?date=2026-03-15`, 200, { date: '2026-03-15', notes: [] });

    const result = await montar();

    await act(async () => {
      await result.current.avanzarDia();
    });
    await asentar();

    expect(urlsDe('GET')).toEqual([RUTA, `${RUTA}?date=2026-03-15`]);
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-15', notas: [] });
  });
});
