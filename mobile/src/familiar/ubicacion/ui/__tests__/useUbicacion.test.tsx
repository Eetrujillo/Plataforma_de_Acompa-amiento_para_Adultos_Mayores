import { act, renderHook } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearUbicacion } from '../../datos/ubicacionApi';
import type { PuntoDeUbicacion, PuertoUbicacion } from '../../datos/puertoUbicacion';
import { useUbicacion, type PuertosUbicacion } from '../useUbicacion';

/**
 * El gancho de la ubicación (P23 · HU-027 en el binario familiar): TODO lo
 * que se muestra lo contesta el servidor — el día del sobre, los puntos en
 * SU orden ascendente y el instante que el teléfono del adulto capturó.
 * El cliente no inventa el hoy del perfil ni reordena nada (RG-2/RG-5); un
 * día sin puntos es ÉXITO vacío, no un error (S2); el 401 avisa al
 * navegador (S12) y el error se muestra con SU mensaje del sobre (RG-2).
 */

const SENIOR = '507f1f77bcf86cd799439011';
const RUTA = `/api/seniors/${SENIOR}/location`;

function puntoDe(id: string, capturedAt: string, lat: number, lng: number): PuntoDeUbicacion {
  return {
    id,
    seniorId: SENIOR,
    lat,
    lng,
    capturedAt,
    recordedAt: '2026-03-14T13:00:07.456Z',
  };
}

const MANANA = puntoDe('6710f2a41b2c3d4e5f607182', '2026-03-14T13:00:00.000Z', 4.711, -74.0721);
const TARDE = puntoDe('6710f2a41b2c3d4e5f607183', '2026-03-14T15:00:00.000Z', 4.712, -74.0731);

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let ubicacion: PuertoUbicacion;
let puertos: PuertosUbicacion;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  ubicacion = crearUbicacion(memoria.cliente);
  puertos = { seniorId: SENIOR, ubicacion, alSesionVencida };
});

async function asentar(): Promise<void> {
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
}

async function montar() {
  const { result } = renderHook(() => useUbicacion(puertos));
  await asentar();
  return result;
}

function urlsDe(metodo: string): string[] {
  return memoria.pedidos.filter(pedido => pedido.metodo === metodo).map(pedido => pedido.url);
}

describe('useUbicacion · la lectura del día', () => {
  it('éxito: el día del sobre y los puntos en el orden del servidor', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA, TARDE] });

    const result = await montar();

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      puntos: [MANANA, TARDE],
    });
    // S3: sin `?date` — el hoy del PERFIL lo decide el servidor.
    expect(urlsDe('GET')).toEqual([RUTA]);
  });

  it('un día sin puntos es ÉXITO vacío, no un error (S2)', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [] });
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, { date: '2026-03-13', points: [] });

    const result = await montar();
    await act(async () => {
      await result.current.retrocederDia();
    });
    await asentar();

    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-13', puntos: [] });
  });

  it('404: el mensaje es el del sobre, no uno inventado (RG-2, «no encontrado»)', async () => {
    memoria.responder(`GET ${RUTA}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'No encontramos ese perfil.' });
    expect(alSesionVencida).not.toHaveBeenCalled();
  });

  it('401: la sesión se venció y el navegador se entera una sola vez (S12)', async () => {
    memoria.responder(`GET ${RUTA}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'Tu sesión venció. Entrá de nuevo.' },
    });

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('sin red: la pantalla tiene UNA salida y lo dice (RG-4)', async () => {
    memoria.cortar(`GET ${RUTA}`);

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });

  it('reintentar vuelve a pedirle al servidor el día que quedó activo', async () => {
    memoria.cortar(`GET ${RUTA}`);

    const result = await montar();
    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });

    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA] });
    await act(async () => {
      result.current.recargar();
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      puntos: [MANANA],
    });
  });
});

describe('useUbicacion · moverse de día (S3)', () => {
  it('retroceder pide el día anterior AL QUE EL SERVIDOR DIO, no el del teléfono', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA] });
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, { date: '2026-03-13', points: [] });

    const result = await montar();

    await act(async () => {
      await result.current.retrocederDia();
    });
    await asentar();

    expect(urlsDe('GET')).toEqual([RUTA, `${RUTA}?date=2026-03-13`]);
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-13', puntos: [] });
  });

  it('avanzar pide el día siguiente al que el servidor dio', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [] });
    memoria.responder(`GET ${RUTA}?date=2026-03-15`, 200, { date: '2026-03-15', points: [] });

    const result = await montar();

    await act(async () => {
      await result.current.avanzarDia();
    });
    await asentar();

    expect(urlsDe('GET')).toEqual([RUTA, `${RUTA}?date=2026-03-15`]);
    expect(result.current.estado).toEqual({ tipo: 'exito', dia: '2026-03-15', puntos: [] });
  });

  it('la navegación del día se ancla al día DEVUELTO, no al pedido: el servidor manda', async () => {
    // El cliente pidió sin día y el servidor contestó OTRO día (su zona lo
    // decide): de ESE día se cuenta el anterior, no del que el teléfono
    // imagina. RG-5: el día lo dijo el servidor.
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [] });
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, { date: '2026-03-13', points: [] });

    const result = await montar();

    await act(async () => {
      await result.current.retrocederDia();
    });
    await asentar();

    expect(urlsDe('GET')).toEqual([RUTA, `${RUTA}?date=2026-03-13`]);
  });

  it('fuera de éxito no hay navegación de día que mienta', async () => {
    memoria.cortar(`GET ${RUTA}`);

    const result = await montar();

    await act(async () => {
      await result.current.retrocederDia();
      await result.current.avanzarDia();
    });
    await asentar();

    // El único pedido es el del montaje (que falló): la navegación no sale
    // de un estado que no sea éxito.
    expect(urlsDe('GET')).toEqual([RUTA]);
  });
});
