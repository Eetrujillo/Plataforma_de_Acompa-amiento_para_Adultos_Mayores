import { act, renderHook } from '@testing-library/react-native';
import { CLAVES, crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import type { Almacen } from '../../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import { encolarSos, leerColaSos } from '../../datos/colaSos';import type { PuertoSos } from '../../datos/repositorioSos';
import { aInstanteContrato } from '../../dominio/instante';
import type { AlertaSos } from '../../dominio/alerta';
import type { MedidorUbicacion, MedicionUbicacion } from '../../../ubicacion/dominio/medicion';
import { useSos, type EstadoSos } from '../useSos';

/** P14 con el cronómetro EXPLÍCITO: el reloj y el timer entran por parámetro,
 * ninguna prueba duerme. */

const HORA_INICIAL = Date.parse('2026-01-01T00:00:00.000Z');

/** Reloj manual: la hora avanza cuando la prueba decide. */
function relojManual(horaInicial: number): { ahora: () => number; avanzar: (ms: number) => void } {
  let hora = horaInicial;
  return {
    ahora: () => hora,
    avanzar: (ms: number) => {
      hora += ms;
    },
  };
}

interface EsperaActivar {
  instante: string | undefined;
  location: MedicionUbicacion | undefined;
  resolver: (alerta: AlertaSos) => void;
  rechazar: (error: unknown) => void;
}

interface EsperaLeer {
  resolver: (alerta: AlertaSos | null) => void;
  rechazar: (error: unknown) => void;
}

/** Doble del puerto: cada intento queda pendiente, con el cuerpo que viajó. */
function puertoSosDePrueba(): { sos: PuertoSos; esperas: EsperaActivar[]; lecturas: EsperaLeer[] } {
  const esperas: EsperaActivar[] = [];
  const lecturas: EsperaLeer[] = [];
  const sos: PuertoSos = {
    activar: (instante, location) =>
      new Promise<AlertaSos>((resolver, rechazar) => {
        esperas.push({ instante, location, resolver, rechazar });
      }),
    leerAlerta: () =>
      new Promise<AlertaSos | null>((resolver, rechazar) => {
        lecturas.push({ resolver, rechazar });
      }),
  };
  return { sos, esperas, lecturas };
}

function alertaDelServidor(instante: string): AlertaSos {
  return {
    id: '6710f2a41b2c3d4e5f607182',
    seniorId: 'senior-1',
    status: 'ACTIVE',
    activatedAt: instante,
    reportedAt: '2026-01-01T00:00:01.000Z',
  };
}

function tipoDeEstado(estado: EstadoSos): string {
  return estado.tipo;
}

const UBICACION_TOQUE: MedicionUbicacion = {
  lat: 4.711,
  lng: -74.0721,
  accuracy: 8,
  capturedAt: '2026-01-01T00:00:02.000Z',
};

interface MedidorDePrueba extends MedidorUbicacion {
  medicion: MedicionUbicacion | null;
  /** `null` significa «la medición nunca llega»: la promesa queda en vuelo. */
  nunca: boolean;
}

function medidorDePrueba(
  opciones: { medicion?: MedicionUbicacion | null; nunca?: boolean } = {},
): MedidorDePrueba {
  const medidor: MedidorDePrueba = {
    medicion: opciones.medicion !== undefined ? opciones.medicion : UBICACION_TOQUE,
    nunca: opciones.nunca === true,
    consultarPermiso: () => Promise.resolve('concedido'),
    pedirPermiso: () => Promise.resolve('concedido'),
    medir: jest.fn((): Promise<MedicionUbicacion | null> => {
      if (medidor.nunca) {
        return new Promise<MedicionUbicacion | null>(() => undefined);
      }
      const medicion = medidor.medicion;
      return medicion === null ? Promise.resolve(null) : Promise.resolve(medicion);
    }),
  };
  return medidor;
}

function armar(
  almacen: Almacen,
  opciones: {
    reloj?: ReturnType<typeof relojManual>;
    puerto?: ReturnType<typeof puertoSosDePrueba>;
    medidor?: MedidorDePrueba;
    sinVinculo?: boolean;
  } = {},
) {
  const reloj = opciones.reloj ?? relojManual(HORA_INICIAL);
  const puerto = opciones.puerto ?? puertoSosDePrueba();
  const rendered = renderHook(() => {
    // exactOptionalPropertyTypes: la clave `medidor` y la opción `sinVinculo`
    // sólo existen cuando la prueba de verdad las inyecta.
    return useSos({
      sos: puerto.sos,
      almacen,
      reloj: reloj.ahora,
      ...(opciones.medidor !== undefined ? { medidor: opciones.medidor } : {}),
      ...(opciones.sinVinculo !== undefined ? { sinVinculo: opciones.sinVinculo } : {}),
    });
  });
  return { reloj, puerto, ...rendered };
}

/** El arranque corre con el timer inyectado: un tick del cronómetro falso. */
function arrancar(): void {
  act(() => {
    jest.advanceTimersByTime(0);
  });
}

/** La prensa completa: 3 s del reloj inyectado Y del cronómetro falso, juntos. */
function presionCompleta(reloj: ReturnType<typeof relojManual>): void {
  act(() => {
    reloj.avanzar(3000);
    jest.advanceTimersByTime(3000);
  });
}

/**
 * Avanza más que cualquier espera temprana de la escala creciente: los
 * primeros reintentos salgan cuando les toque, no a los 15 s fijos de antes.
 */
function reintento(): void {
  act(() => {
    jest.advanceTimersByTime(15_000);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useSos · la prensa completa dispara la alerta (S2, S4, S5, S6)', () => {
  it('S4: el instante se captura UNA vez al completarse y viaja como activatedAt', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL + 1000);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    expect(tipoDeEstado(result.current.estado)).toBe('presionando');

    expect(leerColaSos(almacen)).toHaveLength(0);
    expect(puerto.esperas).toHaveLength(0);

    presionCompleta(reloj);

    const esperado = aInstanteContrato(HORA_INICIAL + 1000 + 3000);
    // S5: la alerta queda en el almacén ANTES de cualquier intento de red —
    // el intento todavía está pendiente y la copia ya está persistida.
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: esperado }]);
    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.instante).toBe(esperado);
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: null });
  });

  it('S3: soltar antes de los 3 s no manda, no persiste y no dice nada de error', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    act(() => {
      reloj.avanzar(2999);
      jest.advanceTimersByTime(2999);
    });
    act(() => {
      result.current.soltarPresion();
    });

    expect(tipoDeEstado(result.current.estado)).toBe('reposo');
    expect(leerColaSos(almacen)).toHaveLength(0);
    expect(puerto.esperas).toHaveLength(0);

    // El timer de la ignición quedó cancelado: nada la reactiva ya suelto.
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toHaveLength(0);
  });

  it('S2: presionar de nuevo mientras la prensa corre no reinicia el conteo', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    act(() => {
      reloj.avanzar(1000);
      jest.advanceTimersByTime(1000);
    });
    act(() => {
      result.current.iniciarPresion();
    });

    act(() => {
      reloj.avanzar(2000);
      jest.advanceTimersByTime(2000);
    });

    // UNA sola alerta, a los 3 s de la PRIMERA prensa.
    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.instante).toBe(aInstanteContrato(HORA_INICIAL + 3000));
  });

  it('el timer es explícito e inyectable: toda la agenda entra por parámetro', () => {
    const reloj = relojManual(HORA_INICIAL);
    const puerto = puertoSosDePrueba();
    const almacen = crearAlmacenEnMemoria();
    const llamadas: Array<{ ms: number }> = [];
    const programar = (ejecutar: () => void, ms: number) => {
      llamadas.push({ ms });
      const id = setTimeout(ejecutar, ms);
      return () => clearTimeout(id);
    };

    const { result } = renderHook(() =>
      useSos({ sos: puerto.sos, almacen, reloj: reloj.ahora, programar }),
    );
    arrancar();
    act(() => {
      result.current.iniciarPresion();
    });

    // El arranque en un tick; la ignición EXACTAMENTE a la constante; el primer
    // tick del contador del texto. Nada se queda por fuera del timer inyectado.
    expect(llamadas).toEqual([{ ms: 0 }, { ms: 3000 }, { ms: 200 }]);
  });
});

describe('useSos · la cola persistente y la espera creciente (S4, S5, S11, S12)', () => {
  it('S4: sin red la frase exacta es del contrato y la espera CRECE: 2 s, 4 s, 8 s… sin descartar', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    const instante = aInstanteContrato(HORA_INICIAL + 3000);

    await act(async () => {
      puerto.esperas[0]?.rechazar(new ErrorSinConexion());
    });

    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'Sin conexión. Reintentando…',
    });
    // S5/S11: la cola NO se descartó.
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);

    // A los 1,999 s aún no; a los 2 s exactos, el segundo intento con EL
    // MISMO instante del toque (S4), jamás el del reintento.
    act(() => {
      reloj.avanzar(1_999);
      jest.advanceTimersByTime(1_999);
    });
    expect(puerto.esperas).toHaveLength(1);

    act(() => {
      reloj.avanzar(1);
      jest.advanceTimersByTime(1);
    });
    expect(puerto.esperas).toHaveLength(2);
    expect(puerto.esperas[1]?.instante).toBe(instante);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);

    // El segundo fallo espera el doble: la pausa crece con cada fallo
    // seguido, pero la emergencia sigue intentando.
    await act(async () => {
      puerto.esperas[1]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      reloj.avanzar(3_999);
      jest.advanceTimersByTime(3_999);
    });
    expect(puerto.esperas).toHaveLength(2);

    act(() => {
      reloj.avanzar(1);
      jest.advanceTimersByTime(1);
    });
    expect(puerto.esperas).toHaveLength(3);

    await act(async () => {
      puerto.esperas[2]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      reloj.avanzar(7_999);
      jest.advanceTimersByTime(7_999);
    });
    expect(puerto.esperas).toHaveLength(3);
    act(() => {
      reloj.avanzar(1);
      jest.advanceTimersByTime(1);
    });
    expect(puerto.esperas).toHaveLength(4);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);

    // La escala sigue: 16 s, 32 s, tope de 60 s — y NO hay último intento:
    // al agotar la escala, la emergencia sigue intentando cada 60 s.
    await act(async () => {
      puerto.esperas[3]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      reloj.avanzar(16_000);
      jest.advanceTimersByTime(16_000);
    });
    expect(puerto.esperas).toHaveLength(5);
    await act(async () => {
      puerto.esperas[4]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      reloj.avanzar(32_000);
      jest.advanceTimersByTime(32_000);
    });
    expect(puerto.esperas).toHaveLength(6);
    await act(async () => {
      puerto.esperas[5]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      reloj.avanzar(60_000);
      jest.advanceTimersByTime(60_000);
    });
    expect(puerto.esperas).toHaveLength(7);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);

    // Agotada la escala, cada reintento sigue esperando el tope: para
    // siempre, nunca un último intento.
    await act(async () => {
      puerto.esperas[6]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      reloj.avanzar(60_000);
      jest.advanceTimersByTime(60_000);
    });
    expect(puerto.esperas).toHaveLength(8);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);
  });

  it('S11: un 401 conserva la alerta y dice que hay que volver a vincular', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);

    await act(async () => {
      puerto.esperas[0]?.rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
        }),
      );
    });

    // La frase del sobre por `code`, más la única salida que el adulto tiene
    // (HU-009): la sesión rota no se traga la emergencia.
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'La sesión no es válida. Pídele a tu familiar un QR nuevo.',
    });
    expect(leerColaSos(almacen)).toHaveLength(1);

    reintento();
    expect(puerto.esperas).toHaveLength(2);
    expect(leerColaSos(almacen)).toHaveLength(1);
  });
});

describe('useSos · los códigos del contrato hablan con su frase (S12)', () => {
  it.each([
    [
      'INVALID_ACTIVATED_AT',
      400,
      'La hora de activación no es válida: mandá una fecha y hora ISO-8601 con zona, no más de 60 segundos en el futuro ni más de 24 horas en el pasado',
    ],
    ['SOS_SENIOR_ONLY', 403, 'El SOS se activa sólo desde el teléfono del adulto mayor'],
    ['SENIOR_NOT_FOUND', 404, 'No encontramos ese perfil'],
    ['INVALID_BODY', 400, 'El cuerpo del pedido no tiene el formato esperado'],
  ] as const)('el rechazo %s muestra su frase del sobre', async (codigo, estado, frase) => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);

    await act(async () => {
      puerto.esperas[0]?.rechazar(
        new ErrorDelContrato(estado, { error: { code: codigo, message: frase } }),
      );
    });

    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase });
    // Ningún rechazo descarta la cola (S5): queda pendiente de envío.
    expect(leerColaSos(almacen)).toHaveLength(1);
  });

  it('una respuesta que no es del contrato lleva el genérico del cliente (S12)', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);

    await act(async () => {
      puerto.esperas[0]?.rechazar(new Error('respuesta insólita'));
    });

    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'Sin conexión. Reintentando…',
    });
    expect(leerColaSos(almacen)).toHaveLength(1);
  });

  it('S7: la respuesta retira la alerta y muestra ACTIVA — 201 y 200 son el mismo estado', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    const instante = aInstanteContrato(HORA_INICIAL + 3000);

    await act(async () => {
      // En el adaptador el sobre `{ alert }` es el mismo para un 201 nuevo y
      // un 200 de reenvío: los dos activan y nada distingue al usuario (S7).
      puerto.esperas[0]?.resolver(alertaDelServidor(instante));
    });

    expect(result.current.estado).toEqual({ tipo: 'activa', alerta: alertaDelServidor(instante) });
    expect(leerColaSos(almacen)).toEqual([]);
  });

  it('S5: dos alertas en cola salen una a una, la más vieja primero (FIFO)', async () => {
    const almacen = crearAlmacenEnMemoria();
    const instante1 = aInstanteContrato(HORA_INICIAL);
    const instante2 = aInstanteContrato(HORA_INICIAL + 2000);
    // Dos alertas ya en cola (por ejemplo de rondas anteriores sin red).
    encolarSos(almacen, instante1);
    encolarSos(almacen, instante2);

    const { result, puerto } = armar(almacen, { reloj: relojManual(HORA_INICIAL) });
    arrancar();

    // El arranque con cola pendiente no lee la alerta del servidor: intenta
    // el envío de la más vieja primero (S5).
    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.instante).toBe(instante1);
    expect(puerto.lecturas).toHaveLength(0);
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: null });

    await act(async () => {
      puerto.esperas[0]?.resolver(alertaDelServidor(instante1));
    });

    // Retirar la servida deja la otra: la pantalla sigue pendiente, no activa,
    // porque la segunda todavía no viajó.
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante2 }]);
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: null });

    reintento();
    expect(puerto.esperas).toHaveLength(2);
    expect(puerto.esperas[1]?.instante).toBe(instante2);

    await act(async () => {
      puerto.esperas[1]?.resolver(alertaDelServidor(instante2));
    });
    expect(leerColaSos(almacen)).toEqual([]);
    expect(result.current.estado).toEqual({ tipo: 'activa', alerta: alertaDelServidor(instante2) });
  });
});

describe('useSos · la lectura al arrancar (S9)', () => {
  it('una alerta activa de una sesión anterior se ve activa, no como si nada pasara', async () => {
    const almacen = crearAlmacenEnMemoria();
    const instante = aInstanteContrato(HORA_INICIAL - 5000);
    const { result, puerto } = armar(almacen);
    arrancar();
    expect(puerto.lecturas).toHaveLength(1);

    await act(async () => {
      puerto.lecturas[0]?.resolver(alertaDelServidor(instante));
    });

    expect(result.current.estado).toEqual({ tipo: 'activa', alerta: alertaDelServidor(instante) });
    // S9: la lectura no dispara nada — ni un POST salió por el arranque.
    expect(puerto.esperas).toHaveLength(0);
  });

  it('`alert: null` deja el reposo: «sin emergencia» es estado normal, no error', async () => {
    const almacen = crearAlmacenEnMemoria();
    const { result, puerto } = armar(almacen);
    arrancar();

    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    expect(tipoDeEstado(result.current.estado)).toBe('reposo');
  });

  it('una lectura que falla no dispara nada y no falsea alerta ni pendiente', async () => {
    const almacen = crearAlmacenEnMemoria();
    const { result, puerto } = armar(almacen);

    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.rechazar(new ErrorSinConexion());
    });

    expect(tipoDeEstado(result.current.estado)).toBe('reposo');
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toEqual([]);
  });

  it('la lectura pendiente no pisa una emergencia real que ya está en vuelo', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });

    arrancar(); // la lectura queda pendiente
    const instante = aInstanteContrato(HORA_INICIAL + 3000);
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: null });
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);

    await act(async () => {
      // Una lectura vieja que llega tarde con una alerta ya activa no gana a
      // la emergencia del presente: la prensa que manda ahora manda.
      puerto.lecturas[0]?.resolver(alertaDelServidor(aInstanteContrato(HORA_INICIAL - 8000)));
    });
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: null });

    await act(async () => {
      puerto.esperas[0]?.resolver(alertaDelServidor(instante));
    });
    expect(result.current.estado).toEqual({ tipo: 'activa', alerta: alertaDelServidor(instante) });
  });
});

describe('useSos · la ventana del contrato en la cola (S4, S5)', () => {
  it('una alerta en cola de más de un día no se manda a morir al contrato: queda y se dice', () => {
    const almacen = crearAlmacenEnMemoria();
    const vieja = aInstanteContrato(HORA_INICIAL - 25 * 60 * 60 * 1000);
    encolarSos(almacen, vieja);
    const { result, puerto } = armar(almacen);

    arrancar();

    // Fuera de la ventana (S4) el rechazo es seguro: no se despacha ni una
    // vez, la cola queda intacta (S5) y la pantalla lo dice.
    expect(puerto.esperas).toHaveLength(0);
    expect(puerto.lecturas).toHaveLength(0);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: vieja }]);
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'La alerta lleva más de un día pendiente.',
    });

    reintento();
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: vieja }]);
  });

  it('una alerta en cola reciente de una sesión anterior arranca mandándose', () => {
    const almacen = crearAlmacenEnMemoria();
    const instante = aInstanteContrato(HORA_INICIAL - 5000);
    encolarSos(almacen, instante);
    const { result, puerto } = armar(almacen);

    arrancar();

    // La cola manda: es el envío —no la lectura— el que confirma el estado.
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: null });
    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.instante).toBe(instante);
    expect(puerto.lecturas).toHaveLength(0);
  });

  it('con la cola fuera de ventana NO se descarta si pasa más tiempo (S5, S11)', () => {
    const almacen = crearAlmacenEnMemoria();
    const vieja = aInstanteContrato(HORA_INICIAL - 30 * 60 * 60 * 1000);
    encolarSos(almacen, vieja);
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });

    arrancar();
    act(() => {
      reloj.avanzar(15_000);
      jest.advanceTimersByTime(15_000);
    });
    reintento();

    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: vieja }]);
    expect(tipoDeEstado(result.current.estado)).toBe('pendiente');
  });

  it('el arranque no toca la CLAVE del SOS cuando no hay nada pendiente', async () => {
    const almacen = crearAlmacenEnMemoria();
    const { puerto } = armar(almacen);
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    expect(almacen.leer(CLAVES.sosPendiente)).toBeNull();
  });
});

describe('useSos · la alerta que no sale no frena a la siguiente (S4)', () => {
  it('dos en cola, la primera falla con red y la SEGUNDA sale en el primer turno', async () => {
    const almacen = crearAlmacenEnMemoria();
    const I1 = aInstanteContrato(HORA_INICIAL);
    const I2 = aInstanteContrato(HORA_INICIAL + 2000);
    encolarSos(almacen, I1);
    encolarSos(almacen, I2);
    const { puerto } = armar(almacen, { reloj: relojManual(HORA_INICIAL) });

    arrancar();
    expect(puerto.esperas[0]?.instante).toBe(I1);

    // La primera se cae con la red; la espera crece, pero el turno NO vuelve
    // a la cabeza: la siguiente sale aunque la primera siga esperando.
    await act(async () => {
      puerto.esperas[0]?.rechazar(new ErrorSinConexion());
    });
    act(() => {
      jest.advanceTimersByTime(2_000);
    });

    expect(puerto.esperas).toHaveLength(2);
    expect(puerto.esperas[1]?.instante).toBe(I2);
    // Nada se descartó: las dos siguen en su orden.
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: I1 }, { activatedAt: I2 }]);

    // La segunda sale y el turno vuelve a la cabeza: la primera reintenta.
    await act(async () => {
      puerto.esperas[1]?.resolver(alertaDelServidor(I2));
    });
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: I1 }]);
    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    expect(puerto.esperas).toHaveLength(3);
    expect(puerto.esperas[2]?.instante).toBe(I1);
  });

  it('dos en cola, la primera rechazada 400 INVALID_ACTIVATED_AT: la segunda sale EN EL ACTO', async () => {
    const almacen = crearAlmacenEnMemoria();
    const I1 = aInstanteContrato(HORA_INICIAL);
    const I2 = aInstanteContrato(HORA_INICIAL + 2000);
    encolarSos(almacen, I1);
    encolarSos(almacen, I2);
    const { result, puerto } = armar(almacen, { reloj: relojManual(HORA_INICIAL) });

    arrancar();
    expect(puerto.esperas[0]?.instante).toBe(I1);

    const rechazo = new ErrorDelContrato(400, {
      error: {
        code: 'INVALID_ACTIVATED_AT',
        message: 'La hora de activación no es válida: mandá una fecha y hora ISO-8601 con zona, no más de 60 segundos en el futuro ni más de 24 horas en el pasado',
      },
    });
    await act(async () => {
      puerto.esperas[0]?.rechazar(rechazo);
    });

    // El rechazo es de ESA alerta, no de la red: la siguiente no espera ni
    // un reintento.
    expect(puerto.esperas).toHaveLength(2);
    expect(puerto.esperas[1]?.instante).toBe(I2);
    // La rechazada queda marcada en la cola — no se borra (S5) —.
    expect(leerColaSos(almacen)).toEqual([
      { activatedAt: I1, noEnviada: true },
      { activatedAt: I2 },
    ]);

    // Servida la segunda, lo que queda es la no enviada: se dice con el
    // mensaje del sobre — no se borra — y no queda ningún reintento andando.
    await act(async () => {
      puerto.esperas[1]?.resolver(alertaDelServidor(I2));
    });
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: I1, noEnviada: true }]);
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'La hora de activación no es válida: mandá una fecha y hora ISO-8601 con zona, no más de 60 segundos en el futuro ni más de 24 horas en el pasado',
    });
  });

  it('una vieja fuera de ventana no traba a la nueva que sí puede salir', async () => {
    const almacen = crearAlmacenEnMemoria();
    const vieja = aInstanteContrato(HORA_INICIAL - 25 * 60 * 60 * 1000);
    const fresca = aInstanteContrato(HORA_INICIAL - 5000);
    encolarSos(almacen, vieja);
    encolarSos(almacen, fresca);
    const { result, puerto } = armar(almacen, { reloj: relojManual(HORA_INICIAL) });

    arrancar();

    // La cabeza está fuera de ventana, la de atrás no: la fila no espera a
    // la que ya no puede salir.
    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.instante).toBe(fresca);
    expect(puerto.lecturas).toHaveLength(0);

    await act(async () => {
      puerto.esperas[0]?.resolver(alertaDelServidor(fresca));
    });

    // Servida la fresca, queda la vieja: se dice, no se borra (S5).
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: vieja }]);
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'La alerta lleva más de un día pendiente.',
    });
  });
});

describe('useSos · la alerta fuera de la ventana se dice y no se borra (S5)', () => {
  const MENSAJE_DEL_CONTRATO =
    'La hora de activación no es válida: mandá una fecha y hora ISO-8601 con zona, no más de 60 segundos en el futuro ni más de 24 horas en el pasado';

  function rechazo400(): ErrorDelContrato {
    return new ErrorDelContrato(400, {
      error: { code: 'INVALID_ACTIVATED_AT', message: MENSAJE_DEL_CONTRATO },
    });
  }

  it('el 400 INVALID_ACTIVATED_AT deja de reintentar la alerta, la marca y NUNCA la borra', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    const instante = aInstanteContrato(HORA_INICIAL + 3000);

    await act(async () => {
      puerto.esperas[0]?.rechazar(rechazo400());
    });

    // El mensaje del sobre, no una frase inventada (S12).
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: MENSAJE_DEL_CONTRATO });
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante, noEnviada: true }]);

    // Pasa la escala entera y más: no hay reintento para una alerta que el
    // contrato rechazaría para siempre.
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(puerto.esperas).toHaveLength(1);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante, noEnviada: true }]);
  });

  it('tras un reinicio la no enviada sigue en la cola, se dice y no se reintenta', () => {
    // Los mismos bytes que la sesión anterior dejó escritos al recibir el
    // 400: un reinicio real abre el mismo MMKV en una instancia nueva.
    const vieja = aInstanteContrato(HORA_INICIAL - 25 * 60 * 60 * 1000);
    const despues = crearAlmacenEnMemoria({
      [CLAVES.sosPendiente]: JSON.stringify([{ activatedAt: vieja, noEnviada: true }]),
    });
    const { result, puerto } = armar(despues, { reloj: relojManual(HORA_INICIAL) });

    arrancar();

    // No se reintenta ni se lee por arriba: la no enviada se dice.
    expect(puerto.esperas).toHaveLength(0);
    expect(puerto.lecturas).toHaveLength(0);
    expect(result.current.estado).toEqual({ tipo: 'pendiente', frase: 'Una alerta no pudo enviarse.' });
    expect(leerColaSos(despues)).toEqual([{ activatedAt: vieja, noEnviada: true }]);
  });
});

/** Vacía las microtareas: la medición del medidor llega en un turno. */
async function vaciar(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
  });
}

describe('useSos · la ubicación del toque viaja en la alerta (S6, HU-027)', () => {
  it('la medición que llegó a tiempo viaja como `location` del toque', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL + 1000);
    const { puerto, result } = armar(almacen, { reloj, medidor: medidorDePrueba() });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    await vaciar(); // la medición del teléfono llega durante la prensa
    presionCompleta(reloj);
    await vaciar();

    expect(puerto.esperas).toHaveLength(1);
    const esperan = puerto.esperas[0];
    expect(esperan).toBeDefined();
    expect(esperan!.instante).toBe(aInstanteContrato(HORA_INICIAL + 4000));
    expect(esperan!.location).toEqual(UBICACION_TOQUE);
  });

  it('la medición que NO llega no frena la alerta: el SOS nunca espera (S6)', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL + 1000);
    const { puerto, result } = armar(almacen, {
      reloj,
      medidor: medidorDePrueba({ nunca: true }),
    });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    await vaciar();

    // La alerta SALIÓ con la medición todavía en vuelo — sin location y sin
    // esperarla: SN-10, la emergencia no depende de otra cosa.
    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.location).toBeUndefined();
    expect(tipoDeEstado(result.current.estado)).toBe('pendiente');
  });

  it('el reintento de la cola sale SIN location: nada de coordenadas persistidas (S8)', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL + 1000);
    const { puerto, result } = armar(almacen, { reloj, medidor: medidorDePrueba() });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    await vaciar();
    presionCompleta(reloj);
    await vaciar();
    await act(async () => {
      puerto.esperas[0]?.rechazar(new ErrorSinConexion());
      for (let i = 0; i < 6; i += 1) {
        await Promise.resolve();
      }
    });
    expect(tipoDeEstado(result.current.estado)).toBe('pendiente');

    reintento();
    await vaciar();

    expect(puerto.esperas).toHaveLength(2);
    // El reintento reusa el instante del toque y NO arrastra coordenadas:
    // la cola SÓLO lleva activatedAt (S8, nada persistido).
    expect(puerto.esperas[1]?.instante).toBe(aInstanteContrato(HORA_INICIAL + 4000));
    expect(puerto.esperas[1]?.location).toBeUndefined();
  });

  it('la siguiente prensa vuelve a medir: cada toque lleva SU coordenada', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL + 1000);
    const medidor = medidorDePrueba();
    const { puerto, result } = armar(almacen, { reloj, medidor });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    await vaciar();
    presionCompleta(reloj);
    await vaciar();
    await act(async () => {
      puerto.esperas[0]?.resolver(alertaDelServidor(aInstanteContrato(HORA_INICIAL + 4000)));
      for (let i = 0; i < 6; i += 1) {
        await Promise.resolve();
      }
    });
    expect(tipoDeEstado(result.current.estado)).toBe('activa');

    reloj.avanzar(60_000);
    act(() => {
      result.current.iniciarPresion();
    });
    await vaciar();
    presionCompleta(reloj);
    await vaciar();

    expect(medidor.medir).toHaveBeenCalledTimes(2);
    expect(puerto.esperas).toHaveLength(2);
    expect(puerto.esperas[1]?.location).toEqual(UBICACION_TOQUE);
  });

  it('sin medidor la alerta sale como siempre, sin location y sin esperar nada', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL + 1000);
    const { puerto, result } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    await vaciar();

    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.location).toBeUndefined();
  });
});

describe('useSos · sin vínculo el SOS no promete lo que no puede cumplir', () => {
  const FRASE_SIN_VINCULO = 'Todavía no estás vinculado.';

  it('apretar el SOS sin vínculo muestra la frase del producto y el arranque no consulta nada', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj, sinVinculo: true });

    arrancar();
    // Sin vínculo el arranque no pregunta al servidor: la lectura no puede
    // volver — el reposo honesto es el estado inicial.
    expect(puerto.lecturas).toHaveLength(0);
    expect(puerto.esperas).toHaveLength(0);

    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);

    // La frase visible: voseo, sin códigos ni ids.
    expect(result.current.estado).toEqual({ tipo: 'sinVinculo', frase: FRASE_SIN_VINCULO });
    // Nada salió por la red y NADA se escribió en la cola.
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toHaveLength(0);
  });

  it('sin vínculo la cola del almacén queda VACÍA y ningún reintento queda programado', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj, sinVinculo: true });

    arrancar();
    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);

    // Más que la escala entera de reintentos: nada se agenda para despues.
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(leerColaSos(almacen)).toHaveLength(0);
    expect(puerto.esperas).toHaveLength(0);
    // La frase sigue a la vista: la promesa de «pendiente» nunca se dijo.
    expect(result.current.estado).toEqual({ tipo: 'sinVinculo', frase: FRASE_SIN_VINCULO });
  });

  it('con vínculo el comportamiento no cambió: la alerta se encola y reintenta como hoy', async () => {
    const almacen = crearAlmacenEnMemoria();
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });
    arrancar();
    await act(async () => {
      puerto.lecturas[0]?.resolver(null);
    });

    act(() => {
      result.current.iniciarPresion();
    });
    presionCompleta(reloj);
    const instante = aInstanteContrato(HORA_INICIAL + 3000);

    // Se encola ANTES de la red y sale el primer intento.
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);
    expect(puerto.esperas).toHaveLength(1);

    // El fallo de red encola de nuevo el reintento: la espera crece.
    await act(async () => {
      puerto.esperas[0]?.rechazar(new ErrorSinConexion());
    });
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'Sin conexión. Reintentando…',
    });
    reintento();
    expect(puerto.esperas).toHaveLength(2);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: instante }]);
  });
});
