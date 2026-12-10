import { act, renderHook } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearBitacora } from '../../../../compartido/bitacora/bitacoraApi';
import { MENSAJE_NOTA_LOCAL } from '../../../../compartido/bitacora/nota';
import type { Nota, PuertoBitacora, SobreDeAvance } from '../../../../compartido/bitacora/puertoBitacora';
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
const RUTA_AVANCE = `/api/seniors/${SENIOR}/progress`;

const SOBRE_AVANCE_DIA: SobreDeAvance = {
  period: 'day',
  from: '2026-03-14',
  to: '2026-03-14',
  summary: { total: 1, completed: 1, expired: 0, pending: 0 },
};
const SOBRE_AVANCE_SEMANA: SobreDeAvance = {
  period: 'week',
  from: '2026-03-09',
  to: '2026-03-15',
  summary: { total: 7, completed: 4, expired: 1, pending: 2 },
};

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
    // S3: sin `?date` — el hoy del PERFIL lo decide el servidor. Al montar
    // también sale el avance del día (S8), su pieza separada.
    expect(urlsDe('GET').sort()).toEqual([RUTA, `${RUTA_AVANCE}?period=day`].sort());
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

describe('useBitacora · el avance del servidor (S8)', () => {
  it('al montar pide el avance del día JUNTO con las notas: piezas separadas', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA] });
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 200, SOBRE_AVANCE_DIA);

    const result = await montar();

    // La pieza del avance NO vive dentro del estado del día: las notas y su
    // día siguen ahí, con las cuatro cifras al lado.
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-14', notas: [MANANA] });
    expect(result.current.estadoAvance).toEqual({ tipo: 'exito', sobre: SOBRE_AVANCE_DIA });
    expect(result.current.alcance).toBe('day');
    expect(urlsDe('GET').sort()).toEqual([RUTA, `${RUTA_AVANCE}?period=day`].sort());
  });

  it('cambiarAlcance(\'week\') pide `?period=week` y muestra EL sobre del servidor', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 200, SOBRE_AVANCE_DIA);
    memoria.responder(`GET ${RUTA_AVANCE}?period=week`, 200, SOBRE_AVANCE_SEMANA);

    const result = await montar();

    await act(async () => {
      result.current.cambiarAlcance('week');
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.alcance).toBe('week');
    expect(result.current.estadoAvance).toEqual({ tipo: 'exito', sobre: SOBRE_AVANCE_SEMANA });
    expect(urlsDe('GET')).toContain(`${RUTA_AVANCE}?period=week`);
  });

  it('un 400 INVALID_PERIOD muestra el MENSAJE del sobre y no borra las notas', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA] });
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 400, {
      error: {
        code: 'INVALID_PERIOD',
        message: 'El período del avance no es válido: usá day, week o month',
        details: { field: 'period' },
      },
    });

    const result = await montar();

    // RG-2 + la regla de la pieza separada: el avance falla, las notas siguen.
    expect(result.current.estadoAvance).toEqual({
      tipo: 'error',
      mensaje: 'El período del avance no es válido: usá day, week o month',
    });
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-14', notas: [MANANA] });
  });

  it('reintentarAvance vuelve a pedir el alcance que quedó activo', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.cortar(`GET ${RUTA_AVANCE}?period=day`);

    const result = await montar();
    expect(result.current.estadoAvance).toEqual({ tipo: 'error', mensaje: 'sin conexión' });

    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 200, SOBRE_AVANCE_DIA);
    await act(async () => {
      result.current.reintentarAvance();
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estadoAvance).toEqual({ tipo: 'exito', sobre: SOBRE_AVANCE_DIA });
  });

  it('un 401 del avance también cierra la sesión por el navegador (S12)', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'Tu sesión venció. Entrá de nuevo.' },
    });

    const result = await montar();

    expect(result.current.estadoAvance).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('useBitacora · escribir agrega', () => {
  it('201: relee DEL SERVIDOR con el mismo día y deja el aviso', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA] });
    memoria.responder(`POST ${RUTA}`, 201, { note: TARDE });

    const result = await montar();
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA, TARDE] });

    // R3-001: el borrador vive en el gancho, así que se escribe primero y se
      // envía después — el envío lee el borrador del render vigente.
    act(() => {
        result.current.cambiarBorrador('Almuerzo completo');
    });
    await act(async () => {
        await result.current.enviarNota();
    });
    await asentar();

    expect(urlsDe('POST')).toEqual([RUTA]);
    expect(urlsDe('GET').sort()).toEqual(
      [RUTA, RUTA, `${RUTA_AVANCE}?period=day`].sort(),
    );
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

    // R3-001: el borrador vive en el gancho, así que se escribe primero y se
      // envía después — el envío lee el borrador del render vigente.
    act(() => {
        result.current.cambiarBorrador('   ');
    });
    await act(async () => {
        await result.current.enviarNota();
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

    // R3-001: el borrador vive en el gancho, así que se escribe primero y se
      // envía después — el envío lee el borrador del render vigente.
    act(() => {
        result.current.cambiarBorrador('x');
    });
    await act(async () => {
        await result.current.enviarNota();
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

    // R3-001: el borrador vive en el gancho, así que se escribe primero y se
      // envía después — el envío lee el borrador del render vigente.
    act(() => {
        result.current.cambiarBorrador('Caminata');
    });
    await act(async () => {
        await result.current.enviarNota();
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

    expect(urlsDe('GET').sort()).toEqual(
      [RUTA, `${RUTA}?date=2026-03-13`, `${RUTA_AVANCE}?period=day`].sort(),
    );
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

    expect(urlsDe('GET').sort()).toEqual(
      [RUTA, `${RUTA}?date=2026-03-15`, `${RUTA_AVANCE}?period=day`].sort(),
    );
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-15', notas: [] });
  });
});

describe('useBitacora · el borrador es del gancho (R3-001)', () => {
  it('un 201 limpia el borrador: la nota se fue', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.responder(`POST ${RUTA}`, 201, { note: TARDE });

    const result = await montar();
    act(() => {
      result.current.cambiarBorrador('Almuerzo completo');
    });
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [TARDE] });

    await act(async () => {
      await result.current.enviarNota();
    });

    expect(result.current.borrador).toBe('');
  });

  it('un 400 INVALID_NOTE NO borra lo que el familiar escribió', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });
    memoria.responder(`POST ${RUTA}`, 400, {
      error: {
        code: 'INVALID_NOTE',
        message: 'La nota tiene que tener entre 1 y 1000 caracteres.',
        details: { field: 'content' },
      },
    });

    const result = await montar();
    act(() => {
      result.current.cambiarBorrador('x');
    });

    await act(async () => {
      await result.current.enviarNota();
    });

    expect(result.current.borrador).toBe('x');
  });

  it('un envío en vuelo no dispara un segundo pedido ni pierde el texto nuevo', async () => {
    let resolver: (sobre: { note: Nota }) => void = () => {};
    const enVuelo = new Promise<{ note: Nota }>(resolverPromesa => {
      resolver = resolverPromesa;
    });
    let pedidos = 0;
    const puerto: PuertoBitacora = {
      listarNotas: async () => ({ date: '2026-03-14', notes: [] }),
      leerAvance: async () => SOBRE_AVANCE_DIA,

      crearNota: () => {
        pedidos += 1;
        return enVuelo;
      },
    };

    const { result } = renderHook(() =>
      useBitacora({ seniorId: SENIOR, bitacora: puerto, alSesionVencida }),
    );
    await asentar();

    act(() => {
      result.current.cambiarBorrador('primera');
    });
    let primera: Promise<void> = Promise.resolve();
    act(() => {
      primera = result.current.enviarNota();
    });
    await asentar();

    // La segunda nota se escribe mientras la primera sigue en vuelo.
    act(() => {
      result.current.cambiarBorrador('segunda');
    });
    await act(async () => {
      await result.current.enviarNota();
    });

    expect(pedidos).toBe(1);
    expect(result.current.borrador).toBe('segunda');
    expect(result.current.enviando).toBe(true);

    resolver({ note: TARDE });
    await act(async () => {
      await primera;
    });

    // La primera terminó: ya no hay envío en vuelo y el texto nuevo sigue ahí.
    expect(result.current.enviando).toBe(false);
    expect(result.current.borrador).toBe('segunda');
  });
});
