import { act, renderHook } from '@testing-library/react-native';
import { CLAVES, crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import type { Almacen } from '../../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import { INTERVALO_REINTENTO_SOS_MS, encolarSos, leerColaSos } from '../../datos/colaSos';
import type { PuertoSos } from '../../datos/repositorioSos';
import { aInstanteContrato } from '../../dominio/instante';
import type { AlertaSos } from '../../dominio/alerta';
import { useSos, type EstadoSos, type Programador } from '../useSos';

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
  resolver: (alerta: AlertaSos) => void;
  rechazar: (error: unknown) => void;
}

interface EsperaLeer {
  resolver: (alerta: AlertaSos | null) => void;
  rechazar: (error: unknown) => void;
}

/** Doble del puerto: cada intento queda pendiente, con el instante que viajó. */
function puertoSosDePrueba(): { sos: PuertoSos; esperas: EsperaActivar[]; lecturas: EsperaLeer[] } {
  const esperas: EsperaActivar[] = [];
  const lecturas: EsperaLeer[] = [];
  const sos: PuertoSos = {
    activar: instante =>
      new Promise<AlertaSos>((resolver, rechazar) => {
        esperas.push({ instante, resolver, rechazar });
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

function armar(
  almacen: Almacen,
  opciones: {
    reloj?: ReturnType<typeof relojManual>;
    puerto?: ReturnType<typeof puertoSosDePrueba>;
  } = {},
) {
  const reloj = opciones.reloj ?? relojManual(HORA_INICIAL);
  const puerto = opciones.puerto ?? puertoSosDePrueba();
  const rendered = renderHook(() =>
    useSos({ sos: puerto.sos, almacen, reloj: reloj.ahora }),
  );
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

describe('useSos · la cola persistente y el reintento de 15 s (S5, S11, S12)', () => {
  it('S5: sin red la frase exacta es del contrato y reintenta cada 15 s, sin descartar', async () => {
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

    // A los 14,999 s aún no; a los 15 s exactos, el segundo intento con EL
    // MISMO instante del toque (S4), jamás el del reintento.
    act(() => {
      reloj.avanzar(14_999);
      jest.advanceTimersByTime(14_999);
    });
    expect(puerto.esperas).toHaveLength(1);

    act(() => {
      reloj.avanzar(1);
      jest.advanceTimersByTime(1);
    });
    expect(puerto.esperas).toHaveLength(2);
    expect(puerto.esperas[1]?.instante).toBe(instante);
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

describe('useSos · la alerta encolada fuera de ventana NUNCA se descarta (S8)', () => {
  it('S8: la alerta encolada fuera de ventana NO se despacha y NO se descarta', () => {
    const almacen = crearAlmacenEnMemoria();
    const vieja = aInstanteContrato(HORA_INICIAL - 25 * 60 * 60 * 1000);
    encolarSos(almacen, vieja);
    const { result, puerto } = armar(almacen);

    arrancar();

    // Fuera de la ventana el puerto NO recibe `activar`, la cola del almacén
    // conserva el ítem y la pantalla lo dice con su frase.
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: vieja }]);
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'La alerta lleva más de un día pendiente.',
    });
  });

  it('S8: el reintento sigue cada 15 s por el programador inyectado, sin descartar', () => {
    const almacen = crearAlmacenEnMemoria();
    const vieja = aInstanteContrato(HORA_INICIAL - 25 * 60 * 60 * 1000);
    encolarSos(almacen, vieja);
    const reloj = relojManual(HORA_INICIAL);
    const puerto = puertoSosDePrueba();
    const agendas: number[] = [];
    const programar: Programador = (ejecutar, ms) => {
      agendas.push(ms);
      const id = setTimeout(ejecutar, ms);
      return () => clearTimeout(id);
    };

    const { result } = renderHook(() =>
      useSos({ sos: puerto.sos, almacen, reloj: reloj.ahora, programar }),
    );
    arrancar();

    // El arranque corre en un tick; el único agendado siguiente es el reintento
    // del intervalo fijo del slice, por el `programar` inyectado.
    expect(agendas).toEqual([0, INTERVALO_REINTENTO_SOS_MS]);

    act(() => {
      reloj.avanzar(INTERVALO_REINTENTO_SOS_MS);
      jest.advanceTimersByTime(INTERVALO_REINTENTO_SOS_MS);
    });

    // Un reintento agenda el siguiente: la cadena no se corta jamás.
    expect(agendas).toEqual([0, INTERVALO_REINTENTO_SOS_MS, INTERVALO_REINTENTO_SOS_MS]);
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: vieja }]);
    expect(tipoDeEstado(result.current.estado)).toBe('pendiente');
  });

  it('S8: si el reloj reentra en ventana, el reintento siguiente la entrega', async () => {
    const almacen = crearAlmacenEnMemoria();
    // El reloj del teléfono iba 25 h ADELANTADO en la sesión anterior: el
    // instante quedó 25 h en el FUTURO — fuera de la ventana (más de los 60 s
    // de margen) al arrancar, pero el reloj, avanzando, lo alcanza.
    const adelantoMs = 25 * 60 * 60 * 1000;
    const futura = aInstanteContrato(HORA_INICIAL + adelantoMs);
    encolarSos(almacen, futura);
    const reloj = relojManual(HORA_INICIAL);
    const { result, puerto } = armar(almacen, { reloj });

    arrancar();
    expect(puerto.esperas).toHaveLength(0);
    expect(result.current.estado).toEqual({
      tipo: 'pendiente',
      frase: 'La alerta lleva más de un día pendiente.',
    });

    // 25 h menos 30 s después el instante queda a 30 s en el futuro: reentra
    // en la ventana del contrato (margen futuro de 60 s) y el reintento ya
    // programado lo despacha con EL instante original (S4).
    act(() => {
      reloj.avanzar(adelantoMs - 30_000);
      jest.advanceTimersByTime(INTERVALO_REINTENTO_SOS_MS);
    });

    expect(puerto.esperas).toHaveLength(1);
    expect(puerto.esperas[0]?.instante).toBe(futura);

    await act(async () => {
      puerto.esperas[0]?.resolver(alertaDelServidor(futura));
    });

    // La respuesta del contrato retira la alerta y la pantalla pasa a activa.
    expect(result.current.estado).toEqual({ tipo: 'activa', alerta: alertaDelServidor(futura) });
    expect(leerColaSos(almacen)).toEqual([]);
  });
});
