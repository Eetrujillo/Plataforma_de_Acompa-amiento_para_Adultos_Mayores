import { act, renderHook, waitFor } from '@testing-library/react-native';
import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import type { EstadoPermisoUbicacion, MedidorUbicacion, MedicionUbicacion } from '../../dominio/medicion';
import { INTERVALO_EN_MOVIMIENTO_MS, INTERVALO_QUIETO_MS } from '../../dominio/envio';
import type { EstadoEnvio } from '../../dominio/envio';
import type { PuertoUbicacion } from '../../datos/repositorioUbicacion';
import { useEnvioUbicacion } from '../useEnvioUbicacion';

/**
 * S1/S2/S5: el gancho importa el adaptador del servicio en primer plano, que
 * habla con el módulo nativo de Notifee. El doble reemplaza el módulo entero —
 * el runner no tiene Android — y las pruebas del servicio miran sus llamadas.
 */
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(() => Promise.resolve('canal')),
    getNotificationSettings: jest.fn(() =>
      Promise.resolve({ authorizationStatus: 1, android: { alarm: 1 } }),
    ),
    requestPermission: jest.fn(() =>
      Promise.resolve({ authorizationStatus: 1, android: { alarm: 1 } }),
    ),
    displayNotification: jest.fn(() => Promise.resolve()),
    stopForegroundService: jest.fn(() => Promise.resolve()),
    registerForegroundService: jest.fn(),
    cancelNotification: jest.fn(() => Promise.resolve()),
  },
  AndroidImportance: { LOW: 2, HIGH: 4 },
  AuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 0, AUTHORIZED: 1 },
  AndroidForegroundServiceType: { FOREGROUND_SERVICE_TYPE_LOCATION: 8 },
}));

import notifee, {
  AndroidForegroundServiceType,
  AuthorizationStatus,
} from '@notifee/react-native';

/**
 * P23 · T2 con el cronómetro EXPLÍCITO (S5): el programador es el `setTimeout`
 * del sistema bajo `jest.useFakeTimers` — el tiempo avanza cuando la prueba
 * decide, nunca esperando veinte minutos reales.
 */

const MEDICION: MedicionUbicacion = {
  lat: 4.711,
  lng: -74.0721,
  accuracy: 8,
  capturedAt: '2026-01-05T14:22:00.000Z',
};

/** ~22 m al norte: no supera el umbral de 50 m — quieto. */
const CERCA: MedicionUbicacion = { ...MEDICION, lat: 4.7112 };

/** ~133 m al norte: supera el umbral de 50 m — en movimiento. */
const LEJOS: MedicionUbicacion = { ...MEDICION, lat: 4.7122 };

/** ~244 m al norte de MEDICION: otro movimiento más, > 50 m de LEJOS. */
const MAS_LEJOS: MedicionUbicacion = { ...MEDICION, lat: 4.7132 };

interface EnvioPendiente {
  punto: MedicionUbicacion;
  resolver: () => void;
  rechazar: (error: unknown) => void;
}

interface PuertoDePrueba extends PuertoUbicacion {
  envios: EnvioPendiente[];
  consentimiento: { otorgar: jest.Mock; revocar: jest.Mock };
}

function puertoDePrueba(): PuertoDePrueba {
  const envios: EnvioPendiente[] = [];
  const consentimiento = { otorgar: jest.fn(), revocar: jest.fn() };
  const puerto: PuertoUbicacion = {
    otorgarConsentimiento: consentimiento.otorgar,
    revocarConsentimiento: consentimiento.revocar,
    enviarPunto: (_seniorId, punto) =>
      new Promise<void>((resolver, rechazar) => {
        envios.push({ punto, resolver, rechazar });
      }),
  };
  return Object.assign(puerto, { envios, consentimiento }) as PuertoDePrueba;
}

interface MedidorDePrueba extends MedidorUbicacion {
  permiso: EstadoPermisoUbicacion | Error;
  medicion: MedicionUbicacion | null | Error;
}

function medidorDePrueba(
  opciones: { permiso?: EstadoPermisoUbicacion | Error; medicion?: MedicionUbicacion | null | Error } = {},
): MedidorDePrueba {
  // El objeto se declara CON TIPO para que los cierres lean su estado vivo:
  // las pruebas mutan `permiso` / `medicion` y los dobles lo obedecen.
  const medidor: MedidorDePrueba = {
    permiso: opciones.permiso !== undefined ? opciones.permiso : 'concedido',
    medicion: opciones.medicion !== undefined ? opciones.medicion : MEDICION,
    consultarPermiso: jest.fn((): Promise<EstadoPermisoUbicacion> => {
      const permiso = medidor.permiso;
      return permiso instanceof Error ? Promise.reject(permiso) : Promise.resolve(permiso);
    }),
    pedirPermiso: jest.fn((): Promise<EstadoPermisoUbicacion> => {
      const permiso = medidor.permiso;
      return permiso instanceof Error ? Promise.reject(permiso) : Promise.resolve(permiso);
    }),
    medir: jest.fn((): Promise<MedicionUbicacion | null> => {
      const medicion = medidor.medicion;
      return medicion instanceof Error ? Promise.reject(medicion) : Promise.resolve(medicion);
    }),
  };
  return medidor;
}

/** Avanza el cronómetro falso y vacía las microtareas del ciclo asíncrono. */
async function avanzar(ms: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve();
    }
  });
}

/** El envío en vuelo termina bien: el sobre del contrato llega. */
async function resolverUltimoEnvio(puerto: PuertoDePrueba): Promise<void> {
  await act(async () => {
    const envio = puerto.envios[puerto.envios.length - 1];
    if (envio !== undefined) {
      envio.resolver();
    }
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve();
    }
  });
}

function envioNumero(puerto: PuertoDePrueba, indice: number): EnvioPendiente {
  const envio = puerto.envios[indice];
  if (envio === undefined) {
    throw new Error(`no salió el envío ${indice}`);
  }
  return envio;
}

function armar(
  puerto: PuertoUbicacion,
  medidor: MedidorUbicacion,
  opciones: { consentimientoVigente?: boolean | null; alRevocar?: (error: ErrorDelContrato) => void } = {},
) {
  const rendered = renderHook(
    (props: { consentimientoVigente: boolean | null }) =>
      useEnvioUbicacion({
        puerto,
        medidor,
        seniorId: 'senior-1',
        consentimientoVigente: props.consentimientoVigente,
        alRevocar: opciones.alRevocar,
      }),
    { initialProps: { consentimientoVigente: opciones.consentimientoVigente ?? null } },
  );
  return rendered;
}

/** El arranque corre con un tick de tamaño 0 — igual que el SOS. */
async function arrancar(): Promise<void> {
  await avanzar(0);
}

function tipoDe(envio: { estado: EstadoEnvio }): string {
  return envio.estado.tipo;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useEnvioUbicacion · el envío periódico (S4, S5)', () => {
  it('al arrancar mide y envía EL PUNTO que midió el teléfono, con su capturedAt (S4)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(puerto.envios).toHaveLength(1);
    expect(envioNumero(puerto, 0).punto).toEqual(MEDICION);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('cada ciclo mide y envía el punto NUEVO que midió el teléfono: rastrear es anexar (S4, S5)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);

    // El primer envío no tiene punto anterior: la cadencia es la de quieto.
    medidor.medicion = LEJOS;
    await avanzar(INTERVALO_QUIETO_MS - 1);
    expect(puerto.envios).toHaveLength(1);

    await avanzar(1);
    expect(puerto.envios).toHaveLength(2);
    expect(envioNumero(puerto, 1).punto).toEqual(LEJOS);
    await resolverUltimoEnvio(puerto);
  });

  it('sin medición no se envía punto ni inventado, y la cadencia sigue (S5)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ medicion: null });
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(medidor.medir).toHaveBeenCalledTimes(1);
    expect(puerto.envios).toHaveLength(0);
    expect(tipoDe(result.current)).toBe('sinMedicion');

    // La acción visible reintenta el ciclo AHORA, sin esperar el intervalo —
    // y ahora el teléfono sí mide.
    (medidor as MedidorDePrueba).medicion = MEDICION;
    await act(async () => {
      result.current.enviarAhora();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(medidor.medir).toHaveBeenCalledTimes(2);
    expect(puerto.envios).toHaveLength(1);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('un consultor que falla no finge permiso: sin medición y la cadencia sigue', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: new Error('el sistema no respondió') });
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(tipoDe(result.current)).toBe('sinMedicion');
    expect(puerto.envios).toHaveLength(0);
  });
});

describe('useEnvioUbicacion · sin permiso del sistema (S5)', () => {
  it('no se mide ni se envía nada, y el estado lo dice', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();

    expect(medidor.medir).not.toHaveBeenCalled();
    expect(puerto.envios).toHaveLength(0);
    expect(tipoDe(result.current)).toBe('sinPermiso');
  });

  it('habilitar pide el permiso y, concedido, el envío arranca en el acto', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();
    expect(tipoDe(result.current)).toBe('sinPermiso');

    (medidor as MedidorDePrueba).permiso = 'concedido';
    await act(async () => {
      result.current.habilitarPermiso();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(medidor.pedirPermiso).toHaveBeenCalledTimes(1);
    expect(puerto.envios).toHaveLength(1);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('habilitar denegado se queda sin medición y sin envío', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();

    await act(async () => {
      result.current.habilitarPermiso();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(medidor.medir).not.toHaveBeenCalled();
    expect(puerto.envios).toHaveLength(0);
    expect(tipoDe(result.current)).toBe('sinPermiso');
  });
});

describe('useEnvioUbicacion · el consentimiento manda (S3)', () => {
  it('el 403 LOCATION_CONSENT_REQUIRED APAGA el envío: dice que el permiso se fue y no agenda más', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(
        new ErrorDelContrato(403, {
          error: {
            code: 'LOCATION_CONSENT_REQUIRED',
            message: 'El perfil no tiene un consentimiento vigente',
          },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(tipoDe(result.current)).toBe('sinConsentimiento');
    await waitFor(() => {
      expect(result.current.estado).toEqual(
        expect.objectContaining({ tipo: 'sinConsentimiento' }),
      );
    });
    expect(result.current.estado).toEqual({
      tipo: 'sinConsentimiento',
      frase: 'El perfil no tiene un consentimiento vigente',
    });

    // S3: el servidor cerró el grifo — el teléfono DEJA de enviar puntos.
    await avanzar(INTERVALO_QUIETO_MS);
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(1);
  });

  it('la falla puntual de red NO apaga la cadencia (S5)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(new ErrorSinConexion());
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(result.current.estado).toEqual({ tipo: 'falla', frase: 'sin conexión' });

    // S5: el fallo borra la referencia del punto anterior — el próximo espera
    // los 5 minutos de «quieto».
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(2);
  });

  it('consentimientoVigente true REANUDA el envío parado por el 403', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(
        new ErrorDelContrato(403, {
          error: { code: 'LOCATION_CONSENT_REQUIRED', message: 'sin consentimiento' },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(tipoDe(rendered.result.current)).toBe('sinConsentimiento');

    // La pantalla otorgó: el par del sobre llegó vigente.
    rendered.rerender({ consentimientoVigente: true });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(puerto.envios).toHaveLength(2);
    await resolverUltimoEnvio(puerto);

    expect(tipoDe(rendered.result.current)).toBe('activo');
  });

  it('consentimientoVigente false CORTA el envío en el mismo acto (S3)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(rendered.result.current)).toBe('activo');

    // La pantalla revocó: el DELETE del sobre llegó con revokedAt fijado.
    rendered.rerender({ consentimientoVigente: false });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(rendered.result.current.estado).toEqual({ tipo: 'sinConsentimiento', frase: null });

    await avanzar(INTERVALO_QUIETO_MS);
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(1);
  });

  it('un ciclo en vuelo no dibuja su éxito después del corte (S3)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(rendered.result.current)).toBe('activo');

    // Otro ciclo arrancó por el intervalo (el primer envío agendó 5 min) y
    // sigue en vuelo cuando llega la revocación.
    medidor.medicion = LEJOS;
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(2);

    rendered.rerender({ consentimientoVigente: false });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
      envioNumero(puerto, 1).resolver();
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(rendered.result.current.estado).toEqual({ tipo: 'sinConsentimiento', frase: null });

    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(2);
  });

  it('un 401 de vínculo muerto noticia al navegador y se queda callado', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const alRevocar = jest.fn();
    armar(puerto, medidor, { alRevocar });
    await arrancar();

    await act(async () => {
      envioNumero(puerto, 0).rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    expect(alRevocar).toHaveBeenCalledTimes(1);

    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(1);
  });
});

describe('useEnvioUbicacion · la cadencia adaptativa (S5)', () => {
  it('el primer envío — sin punto anterior — programa 5 minutos', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');

    await avanzar(INTERVALO_QUIETO_MS - 1);
    expect(puerto.envios).toHaveLength(1);
    await avanzar(1);
    expect(puerto.envios).toHaveLength(2);
  });

  it('tras un envío sin movimiento (22 m) programa 5 minutos', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);

    // El ciclo siguiente mide y envía igual — ya no se salta el envío —, pero
    // no se movió más de 50 m: el próximo espera 5 minutos.
    medidor.medicion = CERCA;
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(2);
    expect(envioNumero(puerto, 1).punto).toEqual(CERCA);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');

    await avanzar(INTERVALO_QUIETO_MS - 1);
    expect(puerto.envios).toHaveLength(2);
    await avanzar(1);
    expect(puerto.envios).toHaveLength(3);
    expect(envioNumero(puerto, 2).punto).toEqual(CERCA);
  });

  it('tras un envío con movimiento (133 m) programa 2 minutos, y vuelve a 5 si el siguiente no se mueve', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);

    medidor.medicion = LEJOS;
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(2);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');

    // Se movió más de 50 m: el próximo punto sale a los 2 minutos.
    await avanzar(INTERVALO_EN_MOVIMIENTO_MS - 1);
    expect(puerto.envios).toHaveLength(2);
    await avanzar(1);
    expect(puerto.envios).toHaveLength(3);
    expect(envioNumero(puerto, 2).punto).toEqual(LEJOS);
    await resolverUltimoEnvio(puerto);

    // El tercero salió con la misma posición: quieto otra vez → 5 minutos.
    await avanzar(INTERVALO_EN_MOVIMIENTO_MS);
    expect(puerto.envios).toHaveLength(3);
    await avanzar(INTERVALO_QUIETO_MS - INTERVALO_EN_MOVIMIENTO_MS);
    expect(puerto.envios).toHaveLength(4);
    await resolverUltimoEnvio(puerto);
  });

  it('vuelve a 5 minutos después de un fallo, aunque el anterior hubiera sido en movimiento', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);

    // Segundo envío en movimiento: deja agendados 2 minutos.
    medidor.medicion = LEJOS;
    await avanzar(INTERVALO_QUIETO_MS);
    await resolverUltimoEnvio(puerto);

    medidor.medicion = MAS_LEJOS;
    await avanzar(INTERVALO_EN_MOVIMIENTO_MS);
    expect(puerto.envios).toHaveLength(3);

    await act(async () => {
      envioNumero(puerto, 2).rechazar(new ErrorSinConexion());
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(result.current.estado).toEqual({ tipo: 'falla', frase: 'sin conexión' });

    // El fallo borra la referencia del punto anterior: 5 minutos, no 2.
    await avanzar(INTERVALO_EN_MOVIMIENTO_MS);
    expect(puerto.envios).toHaveLength(3);
    await avanzar(INTERVALO_QUIETO_MS - INTERVALO_EN_MOVIMIENTO_MS - 1);
    expect(puerto.envios).toHaveLength(3);
    await avanzar(1);
    expect(puerto.envios).toHaveLength(4);
    expect(envioNumero(puerto, 3).punto).toEqual(MAS_LEJOS);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(result.current)).toBe('activo');
  });

  it('el primer punto se envía siempre, y tras re-otorgar el consentimiento el primero vuelve a salir y espera 5 minutos', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();
    expect(puerto.envios).toHaveLength(1);
    expect(envioNumero(puerto, 0).punto).toEqual(MEDICION);
    await resolverUltimoEnvio(puerto);

    rendered.rerender({ consentimientoVigente: false });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });

    // Un permiso nuevo es un envío nuevo: el primer punto sale aunque esté
    // lejos del último que salió bien, y su cadencia vuelve a ser la de quieto.
    medidor.medicion = LEJOS;
    rendered.rerender({ consentimientoVigente: true });
    await act(async () => {
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    expect(puerto.envios).toHaveLength(2);
    expect(envioNumero(puerto, 1).punto).toEqual(LEJOS);
    await resolverUltimoEnvio(puerto);
    expect(tipoDe(rendered.result.current)).toBe('activo');

    await avanzar(INTERVALO_EN_MOVIMIENTO_MS);
    expect(puerto.envios).toHaveLength(2);
    await avanzar(INTERVALO_QUIETO_MS - INTERVALO_EN_MOVIMIENTO_MS);
    expect(puerto.envios).toHaveLength(3);
  });
});

interface DobleDeNotifee {
  createChannel: jest.Mock;
  getNotificationSettings: jest.Mock;
  requestPermission: jest.Mock;
  displayNotification: jest.Mock;
  stopForegroundService: jest.Mock;
  cancelNotification: jest.Mock;
}

const notifeeDoble = notifee as unknown as DobleDeNotifee;

/** La notificación que se mostró en la llamada `indice`. */
function notificacionMostrada(indice = 0): {
  id?: string;
  title?: string;
  body?: string;
  android?: {
    channelId?: string;
    asForegroundService?: boolean;
    ongoing?: boolean;
    pressAction?: { id: string };
    foregroundServiceTypes?: AndroidForegroundServiceType[];
  };
} {
  const llamada = notifeeDoble.displayNotification.mock.calls[indice] as unknown[] | undefined;
  if (llamada === undefined) {
    throw new Error(`no se mostró la notificación ${indice}`);
  }
  return llamada[0] as {
    id?: string;
    title?: string;
    body?: string;
    android?: {
      channelId?: string;
      asForegroundService?: boolean;
      ongoing?: boolean;
      pressAction?: { id: string };
      foregroundServiceTypes?: AndroidForegroundServiceType[];
    };
  };
}

/** Deja correr las promesas del adaptador (canal → permiso → notificación). */
async function vaciarMicrotareas(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }
  });
}

describe('useEnvioUbicacion · el servicio en primer plano de ubicación (S1, S2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    notifeeDoble.createChannel.mockResolvedValue('canal');
    notifeeDoble.getNotificationSettings.mockResolvedValue({
      authorizationStatus: AuthorizationStatus.AUTHORIZED,
      android: { alarm: 1 },
    });
    notifeeDoble.requestPermission.mockResolvedValue({
      authorizationStatus: AuthorizationStatus.AUTHORIZED,
      android: { alarm: 1 },
    });
    notifeeDoble.displayNotification.mockResolvedValue(undefined);
    notifeeDoble.stopForegroundService.mockResolvedValue(undefined);
    notifeeDoble.cancelNotification.mockResolvedValue(undefined);
  });

  it('cuando el envío queda activo, levanta el servicio en primer plano de tipo ubicación (S1, S2)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();

    // El ciclo corre pero el envío todavía no quedó activo: no hay servicio.
    expect(notifeeDoble.displayNotification).not.toHaveBeenCalled();

    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(tipoDe(result.current)).toBe('activo');

    expect(notifeeDoble.displayNotification).toHaveBeenCalledTimes(1);
    const notificacion = notificacionMostrada();
    expect(notificacion.title).toBe('Compartiendo tu ubicación');
    expect(notificacion.body ?? '').toMatch(/familiar/i);
    expect(notificacion.android?.asForegroundService).toBe(true);
    expect(notificacion.android?.ongoing).toBe(true);
    expect(notificacion.android?.pressAction).toEqual({ id: 'default' });
    expect(notificacion.android?.foregroundServiceTypes).toEqual([
      AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION,
    ]);
  });

  it('un ciclo más no vuelve a levantar el servicio: no corre en cada envío (S1)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(notifeeDoble.displayNotification).toHaveBeenCalledTimes(1);

    await avanzar(INTERVALO_QUIETO_MS);
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();

    expect(notifeeDoble.displayNotification).toHaveBeenCalledTimes(1);
    expect(notifeeDoble.stopForegroundService).not.toHaveBeenCalled();
  });

  it('sin permiso del sistema no levanta el servicio (S1, S2)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba({ permiso: 'noConcedido' });
    const { result } = armar(puerto, medidor);
    await arrancar();
    await vaciarMicrotareas();

    expect(tipoDe(result.current)).toBe('sinPermiso');
    expect(notifeeDoble.displayNotification).not.toHaveBeenCalled();
  });

  it('al revocar el consentimiento, el servicio se detiene y la notificación se va (S2)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor, { consentimientoVigente: null });
    await arrancar();
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    const id = notificacionMostrada().id;
    expect(id).toBeDefined();

    rendered.rerender({ consentimientoVigente: false });
    await vaciarMicrotareas();

    expect(rendered.result.current.estado).toEqual({ tipo: 'sinConsentimiento', frase: null });
    expect(notifeeDoble.stopForegroundService).toHaveBeenCalledTimes(1);
    expect(notifeeDoble.cancelNotification).toHaveBeenCalledWith(id);
  });

  it('si el sistema quita el permiso, el servicio deja de estar encendido (S2)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(notifeeDoble.displayNotification).toHaveBeenCalledTimes(1);

    medidor.permiso = 'noConcedido';
    await avanzar(INTERVALO_QUIETO_MS);
    await vaciarMicrotareas();

    expect(tipoDe(result.current)).toBe('sinPermiso');
    expect(notifeeDoble.stopForegroundService).toHaveBeenCalledTimes(1);
    expect(notifeeDoble.cancelNotification).toHaveBeenCalledTimes(1);
  });

  it('el 403 del consentimiento apaga también el servicio (S2)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(notifeeDoble.displayNotification).toHaveBeenCalledTimes(1);

    medidor.medicion = LEJOS;
    await avanzar(INTERVALO_QUIETO_MS);
    await act(async () => {
      envioNumero(puerto, 1).rechazar(
        new ErrorDelContrato(403, {
          error: { code: 'LOCATION_CONSENT_REQUIRED', message: 'sin consentimiento' },
        }),
      );
      for (let i = 0; i < 8; i += 1) {
        await Promise.resolve();
      }
    });
    await vaciarMicrotareas();

    expect(tipoDe(result.current)).toBe('sinConsentimiento');
    expect(notifeeDoble.stopForegroundService).toHaveBeenCalledTimes(1);
  });

  it('al desmontar el hook, el servicio se detiene (S2)', async () => {
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const rendered = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(notifeeDoble.displayNotification).toHaveBeenCalledTimes(1);

    rendered.unmount();
    await vaciarMicrotareas();

    expect(notifeeDoble.stopForegroundService).toHaveBeenCalledTimes(1);
    expect(notifeeDoble.cancelNotification).toHaveBeenCalledTimes(1);
  });

  it('si Notifee lanza, el envío sigue saliendo (S1)', async () => {
    notifeeDoble.displayNotification.mockRejectedValue(new Error('sin notifee'));
    const puerto = puertoDePrueba();
    const medidor = medidorDePrueba();
    const { result } = armar(puerto, medidor);
    await arrancar();
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(tipoDe(result.current)).toBe('activo');

    medidor.medicion = LEJOS;
    await avanzar(INTERVALO_QUIETO_MS);
    expect(puerto.envios).toHaveLength(2);
    expect(envioNumero(puerto, 1).punto).toEqual(LEJOS);
    await resolverUltimoEnvio(puerto);
    await vaciarMicrotareas();
    expect(tipoDe(result.current)).toBe('activo');
  });
});

describe('useEnvioUbicacion · S8: nada de la ubicación se guarda ni se loguea', () => {
  it('las coordenadas que viajan no aparecen en ningún log', async () => {
    const espias = [
      jest.spyOn(console, 'log').mockImplementation(() => undefined),
      jest.spyOn(console, 'info').mockImplementation(() => undefined),
      jest.spyOn(console, 'warn').mockImplementation(() => undefined),
      jest.spyOn(console, 'error').mockImplementation(() => undefined),
    ];
    try {
      const puerto = puertoDePrueba();
      const medidor = medidorDePrueba();
      armar(puerto, medidor);
      await arrancar();
      await avanzar(INTERVALO_QUIETO_MS);

      const todoElLog = espias
        .flatMap(espia => espia.mock.calls)
        .map(argumentos => argumentos.map(String).join(' '))
        .join('\n');
      expect(todoElLog).not.toContain('4.711');
      expect(todoElLog).not.toContain('-74.0721');
    } finally {
      for (const espia of espias) {
        espia.mockRestore();
      }
    }
  });
});
