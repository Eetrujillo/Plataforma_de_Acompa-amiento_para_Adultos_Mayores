import { act, renderHook } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearUbicacion } from '../../datos/ubicacionApi';
import type {
  DiaDeUbicacion,
  PuntoDeUbicacion,
  PuertoUbicacion,
} from '../../datos/puertoUbicacion';
import {
  INTERVALO_REFRESCO_UBICACION_MS,
  useUbicacion,
  type PuertosUbicacion,
} from '../useUbicacion';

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

/**
 * S4: la pantalla de ubicación del familiar se refresca SOLA cada 30
 * segundos mientras está abierta, además del refresco manual. El cronómetro
 * es el falso del runner: el tiempo avanza cuando la prueba lo dice, nunca
 * esperando medio minuto real.
 */
describe('useUbicacion · el refresco automático cada 30 s (S4)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Avanza el cronómetro falso y vacía las microtareas de la lectura. */
  async function avanzar(ms: number): Promise<void> {
    await act(async () => {
      jest.advanceTimersByTime(ms);
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
  }

  async function montarConCronometro() {
    const vista = renderHook(() => useUbicacion(puertos));
    await avanzar(0);
    return vista;
  }

  /** Un puerto cuyas lecturas quedan EN VUELO hasta que la prueba las suelte. */
  function puertoEnVuelo(): {
    puerto: PuertoUbicacion;
    dias: Array<string | undefined>;
    soltar(indice: number): Promise<void>;
  } {
    const pendientes: Array<{ dia: string | undefined; resolver: () => void }> = [];
    const dias: Array<string | undefined> = [];
    const puerto: PuertoUbicacion = {
      leerPuntos: (_seniorId, dia) =>
        new Promise<DiaDeUbicacion>(resolver => {
          dias.push(dia);
          pendientes.push({
            dia,
            resolver: () =>
              resolver({ date: dia ?? '2026-03-14', points: [MANANA] }),
          });
        }),
    };
    return {
      puerto,
      dias,
      async soltar(indice: number): Promise<void> {
        await act(async () => {
          pendientes[indice]?.resolver();
          for (let i = 0; i < 8; i += 1) {
            await Promise.resolve();
          }
        });
      },
    };
  }

  it('la constante nombrada del intervalo son 30 segundos, no un número suelto', () => {
    expect(INTERVALO_REFRESCO_UBICACION_MS).toBe(30_000);
  });

  it('no refresca antes de los 30 s: a los 29 999 ms sigue habiendo una sola lectura', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA] });

    await montarConCronometro();
    expect(urlsDe('GET')).toEqual([RUTA]);

    await avanzar(INTERVALO_REFRESCO_UBICACION_MS - 1);

    expect(urlsDe('GET')).toEqual([RUTA]);
  });

  it('a los 30 s refresca solo: una recarga más y el estado se actualiza', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA] });

    const vista = await montarConCronometro();
    expect(vista.result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      puntos: [MANANA],
    });

    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA, TARDE] });
    await avanzar(INTERVALO_REFRESCO_UBICACION_MS);

    expect(urlsDe('GET')).toEqual([RUTA, RUTA]);
    expect(vista.result.current.estado).toEqual({
      tipo: 'exito',
      dia: '2026-03-14',
      puntos: [MANANA, TARDE],
    });
  });

  it('el refresco periódico relee el día que quedó activo, no el hoy del perfil', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA] });
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, { date: '2026-03-13', points: [] });

    const vista = await montarConCronometro();
    await act(async () => {
      await vista.result.current.retrocederDia();
    });
    await avanzar(0);

    await avanzar(INTERVALO_REFRESCO_UBICACION_MS);

    expect(urlsDe('GET')).toEqual([RUTA, `${RUTA}?date=2026-03-13`, `${RUTA}?date=2026-03-13`]);
  });

  it('dos recargas seguidas no se apilan: con una lectura en curso, el turno espera', async () => {
    const enVuelo = puertoEnVuelo();
    const vista = renderHook(() =>
      useUbicacion({ seniorId: SENIOR, ubicacion: enVuelo.puerto, alSesionVencida }),
    );
    await avanzar(0);
    expect(enVuelo.dias).toHaveLength(1);

    // La lectura del montaje sigue en vuelo: el turno de los 30 s NO apila
    // un segundo pedido, espera al que ya salió.
    await avanzar(INTERVALO_REFRESCO_UBICACION_MS);
    expect(enVuelo.dias).toHaveLength(1);
    await avanzar(INTERVALO_REFRESCO_UBICACION_MS);
    expect(enVuelo.dias).toHaveLength(1);

    // Recién cuando la lectura termina se agenda el turno siguiente.
    await enVuelo.soltar(0);
    await avanzar(INTERVALO_REFRESCO_UBICACION_MS - 1);
    expect(enVuelo.dias).toHaveLength(1);

    await avanzar(1);
    expect(enVuelo.dias).toHaveLength(2);

    vista.unmount();
  });

  it('al desmontar se cancela el temporizador: no queda ningún pedido programado', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA] });

    // El programador es el `setTimeout` real bajo el cronómetro falso, pero
    // espiado: el test ve con qué intervalo se agenda y que se CANCELA.
    const cancelaciones: jest.Mock[] = [];
    const programar = jest.fn((ejecutar: () => void, ms: number) => {
      const id = setTimeout(ejecutar, ms);
      const cancelar = jest.fn(() => clearTimeout(id));
      cancelaciones.push(cancelar);
      return cancelar;
    });
    const vista = renderHook(() =>
      useUbicacion({ seniorId: SENIOR, ubicacion, alSesionVencida, programar }),
    );
    await avanzar(0);
    expect(urlsDe('GET')).toEqual([RUTA]);
    // S4: el refresco se agenda con la constante nombrada de 30 segundos.
    expect(programar).toHaveBeenCalledTimes(1);
    expect(programar.mock.calls[0]?.[1]).toBe(INTERVALO_REFRESCO_UBICACION_MS);

    vista.unmount();
    expect(cancelaciones[0]).toHaveBeenCalledTimes(1);

    await avanzar(INTERVALO_REFRESCO_UBICACION_MS * 3);

    expect(urlsDe('GET')).toEqual([RUTA]);
  });
});
