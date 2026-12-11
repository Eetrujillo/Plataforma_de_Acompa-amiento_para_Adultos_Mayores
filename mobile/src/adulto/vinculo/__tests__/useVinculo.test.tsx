import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  crearAlmacenSecretosEnMemoria,
  type AlmacenSecretos,
} from '../../../compartido/sesion/puertoSecretos';
import {
  crearAlmacenEnMemoria,
  CLAVES,
  type Almacen,
} from '../../../compartido/almacen/almacen';
import {
  ErrorDelContrato,
  ErrorSinConexion,
} from '../../../compartido/http/errores';
import type { DatosSesionCanjeada } from '../datos/canjeador';
import type { OpcionesUseVinculo, EstadoVinculo } from '../ui/useVinculo';
import { useVinculo } from '../ui/useVinculo';
import { CODIGO_AJENO, FRASES_VINCULO } from '../mensajes';

/**
 * La carpintería del flujo P10 (T6): pin de S1-S4 y S9 — el orden obligatorio,
 * el QR ajeno que no quema intento, el consentimiento antes del canje, el
 * canje de un solo uso y las frases exactas por código.
 */

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789AZ_-az9';
const QR_VALIDO = `{"type":"senior-pairing","token":"${TOKEN}"}`;

const SESION_CANJEADA: DatosSesionCanjeada = {
  token: 'jwt-que-no-debe-quedar-en-mmkv',
  seniorId: '507f1f77bcf86cd799439011',
  timezone: 'America/Bogota',
};

interface CamaraDoble {
  camara: OpcionesUseVinculo['camara'];
  pedir: jest.Mock;
  ajustes: jest.Mock;
  iniciar: jest.Mock;
  detener: jest.Mock;
  /** El último `onCodigo` que la cámara entregó al gancho. */
  escanear(codigo: string): void;
}

function camaraDoble(permiso: boolean): CamaraDoble {
  const doble = {
    pedir: jest.fn(async () => permiso),
    ajustes: jest.fn(),
    iniciar: jest.fn(),
    detener: jest.fn(),
  };
  return {
    pedir: doble.pedir,
    ajustes: doble.ajustes,
    iniciar: doble.iniciar,
    detener: doble.detener,
    camara: {
      pedir: doble.pedir,
      abrirAjustes: doble.ajustes,
      iniciarEscaneo: doble.iniciar,
      detenerEscaneo: doble.detener,
    },
    escanear(codigo: string): void {
      const llamadas = doble.iniciar.mock.calls;
      const alRecebir = llamadas[llamadas.length - 1]?.[0] as (codigo: string) => void;
      act(() => {
        alRecebir(codigo);
      });
    },
  };
}

interface CanjeDoble {
  canjear: jest.Mock;
  pendientes: Array<{
    resolver: (sesion: DatosSesionCanjeada) => void;
    rechazar: (error: unknown) => void;
  }>;
}

function canjeadorDoble(): CanjeDoble {
  const pendientes: CanjeDoble['pendientes'] = [];
  return {
    canjear: jest.fn(
      () =>
        new Promise<DatosSesionCanjeada>((resolver, rechazar) => {
          pendientes.push({ resolver, rechazar });
        }),
    ),
    pendientes,
  };
}

interface Nudo {
  props: OpcionesUseVinculo;
  camara: CamaraDoble;
  canje: CanjeDoble;
  secretos: AlmacenSecretos;
  almacen: Almacen;
  vinculadas: DatosSesionCanjeada[];
}

function nudoDirecto(permiso = true): Nudo {
  const camara = camaraDoble(permiso);
  const canje = canjeadorDoble();
  const secretos = crearAlmacenSecretosEnMemoria();
  const almacen = crearAlmacenEnMemoria();
  const vinculadas: DatosSesionCanjeada[] = [];
  return {
    camara,
    canje,
    secretos,
    almacen,
    vinculadas,
    props: {
      camara: camara.camara,
      canjear: canje.canjear,
      secretos,
      almacen,
      alVincular: sesion => {
        vinculadas.push(sesion);
      },
    },
  };
}

function estadoDe(estados: EstadoVinculo[]): EstadoVinculo {
  return estados[estados.length - 1] as EstadoVinculo;
}

describe('useVinculo · el orden del flujo no es negociable (S1, S2, S3)', () => {
  it('cuando el permiso se concede, el escaneo arranca y espera el QR (S7)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));

    await waitFor(() => {
      expect(estadoDe(result.current.estados).tipo).toBe('escaneando');
    });
    expect(nudo.camara.pedir).toHaveBeenCalledTimes(1);
    expect(nudo.camara.iniciar).toHaveBeenCalledTimes(1);
    // El estado visible nunca lleva el token (S10).
    expect(JSON.stringify(result.current.estados)).not.toContain(TOKEN);
  });

  it('un QR ajeno muestra su frase exacta y NO llama al canje ni quema intento (S1, S9)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));

    nudo.camara.escanear('{"type":"otra-app","token":"cualquier-cosa-sin-forma-1423"}');

    await waitFor(() => {
      const fin = estadoDe(result.current.estados);
      expect(fin.tipo).toBe('error');
      expect(fin.tipo === 'error' && fin.frase).toBe(CODIGO_AJENO);
    });
    expect(nudo.canje.canjear).not.toHaveBeenCalled();
    expect(result.current.fallosDelPerfil).toBe(0);
    // El contenido descartado no queda en el estado (S10).
    expect(JSON.stringify(result.current.estados)).not.toContain('cualquier-cosa');
  });

  it('un QR de otra app con forma de token tampoco queda en el estado (S10)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));

    nudo.camara.escanear(`{"type":"familiar-pairing","token":"${TOKEN}"}`);
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('error'));

    expect(JSON.stringify(result.current.estados)).not.toContain(TOKEN);
  });

  it('un QR válido pasa a consentimiento ANTES del canje; el canje todavía no ocurre (S2)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));

    nudo.camara.escanear(QR_VALIDO);

    expect(estadoDe(result.current.estados).tipo).toBe('consintiendo');
    expect(nudo.canje.canjear).not.toHaveBeenCalled();
  });

  it('si el adulto no autoriza, se cancela y NO se guarda nada (S2)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));
    nudo.camara.escanear(QR_VALIDO);
    expect(estadoDe(result.current.estados).tipo).toBe('consintiendo');

    act(() => {
      result.current.rechazarConsentimiento();
    });

    expect(estadoDe(result.current.estados).tipo).toBe('escaneando');
    expect(nudo.canje.canjear).not.toHaveBeenCalled();
    expect(await nudo.secretos.leer()).toBeNull();
    expect(nudo.almacen.leer(CLAVES.sesionSenior)).toBeNull();
    expect(nudo.vinculadas).toHaveLength(0);
  });

  it('autorizar manda el canje con el mismo token y guarda el resultado en secretos, no en MMKV (S3, S5)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));
    nudo.camara.escanear(QR_VALIDO);

    act(() => {
      result.current.aceptarConsentimiento();
    });
    await waitFor(() => expect(nudo.canje.canjear).toHaveBeenCalled());

    act(() => {
      const desdeCanje = nudo.canje.pendientes[0];
      if (desdeCanje === undefined) {
        throw new Error('el canje doble no recibió la llamada');
      }
      desdeCanje.resolver(SESION_CANJEADA);
    });
    await waitFor(() => {
      expect(nudo.vinculadas).toHaveLength(1);
    });

    expect(nudo.canje.canjear.mock.calls[0]?.[0]).toEqual({ type: 'senior-pairing', token: TOKEN });
    expect(await nudo.secretos.leer()).toBe('jwt-que-no-debe-quedar-en-mmkv');
    const metadato = nudo.almacen.leer(CLAVES.sesionSenior) as string;
    expect(metadato).not.toContain('jwt-que-no-debe-quedar-en-mmkv');
    expect(nudo.vinculadas[0]).toEqual(SESION_CANJEADA);
    // El sobre se descartó después del canje (S10).
    expect(JSON.stringify(result.current.estados)).not.toContain(TOKEN);
  });

  it('un canje rechazado NO se reintenta solo: un intento, una llamada (S3)', async () => {
    const nudo = nudoDirecto(true);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));
    nudo.camara.escanear(QR_VALIDO);
    act(() => {
      result.current.aceptarConsentimiento();
    });

    act(() => {
      const desdeCanje = nudo.canje.pendientes[0];
      if (desdeCanje === undefined) {
        throw new Error('el canje doble no recibió la llamada');
      }
      desdeCanje.rechazar(new Error('CONFLICT simulado del transporte'));
    });

    await waitFor(() => {
      expect(estadoDe(result.current.estados).tipo).toBe('error');
    });
    expect(nudo.canje.canjear).toHaveBeenCalledTimes(1);
  });
});

describe('useVinculo · los errores se traducen por código y queman según quién (S4, S9)', () => {
  async function escaneoAutorizado(canje: CanjeDoble, rechazo: unknown) {
    const nudo = nudoDirecto(true);
    nudo.props.canjear = canje.canjear as unknown as OpcionesUseVinculo['canjear'];
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('escaneando'));
    nudo.camara.escanear(QR_VALIDO);
    act(() => {
      result.current.aceptarConsentimiento();
    });
    await waitFor(() => expect(canje.canjear).toHaveBeenCalled());
    act(() => {
      const desdeCanje = canje.pendientes[0];
      if (desdeCanje === undefined) {
        throw new Error('el canje doble no recibió la llamada');
      }
      desdeCanje.rechazar(rechazo);
    });
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('error'));
    return { nudo, result };
  }

  it('CONFLICT muestra la frase de ya usado y SÍ suma al contador de fallos del perfil (S4, S9)', async () => {
    const { result } = await escaneoAutorizado(
      canjeadorDoble(),
      new ErrorDelContrato(409, {
        error: { code: 'CONFLICT', message: 'pairing token already used — inglés del servidor' },
      }),
    );

    const fin = estadoDe(result.current.estados);
    expect(fin.tipo === 'error' && fin.frase).toBe(FRASES_VINCULO.QR_YA_USADO);
    expect(result.current.fallosDelPerfil).toBe(1);
  });

  it('ACCOUNT_LOCKED muestra la frase de bloqueo y NO cuenta el intento bloqueado (S4, S9)', async () => {
    const { result } = await escaneoAutorizado(
      canjeadorDoble(),
      new ErrorDelContrato(429, {
        error: {
          code: 'ACCOUNT_LOCKED',
          message: 'demasiados intentos — inglés del servidor',
          details: { retryAfterSeconds: 900 },
        },
      }),
    );

    const fin = estadoDe(result.current.estados);
    expect(fin.tipo === 'error' && fin.frase).toBe(FRASES_VINCULO.BLOQUEADO);
    // El intento bloqueado no se cuenta: la verdad la tiene el servidor.
    expect(result.current.fallosDelPerfil).toBe(0);
  });

  it('sin conexión muestra su frase y NO quema fallo del perfil (S4, S9)', async () => {
    const { result } = await escaneoAutorizado(canjeadorDoble(), new ErrorSinConexion(new Error('timeout')));

    const fin = estadoDe(result.current.estados);
    expect(fin.tipo === 'error' && fin.frase).toBe(FRASES_VINCULO.SIN_CONEXION);
    expect(result.current.fallosDelPerfil).toBe(0);
  });

  it('el contador de fallos queda en el almacén: sobrevive al cierre de la app (S9)', async () => {
    const { nudo, result } = await escaneoAutorizado(
      canjeadorDoble(),
      new ErrorDelContrato(409, {
        error: { code: 'CONFLICT', message: 'pairing token already used' },
      }),
    );

    expect(result.current.fallosDelPerfil).toBe(1);
    expect(nudo.almacen.leer(CLAVES.vinculoFallos)).toBe('1');
  });

  it('el texto en inglés del servidor nunca llega a la pantalla (S4)', async () => {
    const { result } = await escaneoAutorizado(
      canjeadorDoble(),
      new ErrorDelContrato(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'pairing token is invalid or expired — clásico en inglés',
        },
      }),
    );

    const fin = estadoDe(result.current.estados);
    expect(fin.tipo === 'error' && fin.frase).toBe(FRASES_VINCULO.QR_DESUSADO);
    expect(JSON.stringify(result.current.estados)).not.toContain('pairing token');
  });
});

describe('useVinculo · el permiso de cámara es explícito (S6, S7)', () => {
  it('si el permiso se niega, el estado es error de cámara: frase exacta y una sola salida', async () => {
    const nudo = nudoDirecto(false);
    const { result } = renderHook(() => useVinculo(nudo.props));

    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('error'));
    const fin = estadoDe(result.current.estados);
    expect(fin.tipo === 'error' && fin.frase).toBe(FRASES_VINCULO.CAMARA_NEGADA);
    expect(fin.tipo === 'error' && fin.salida).toBe('ajustes');
    expect(nudo.canje.canjear).not.toHaveBeenCalled();
  });

  it('abrir ajustes es la única salida del permiso denegado (S6, S7)', async () => {
    const nudo = nudoDirecto(false);
    const { result } = renderHook(() => useVinculo(nudo.props));
    await waitFor(() => expect(estadoDe(result.current.estados).tipo).toBe('error'));

    act(() => {
      result.current.abrirAjustes();
    });

    expect(nudo.camara.ajustes).toHaveBeenCalledTimes(1);
    expect(nudo.canje.canjear).not.toHaveBeenCalled();
  });
});
