import { render, screen, waitFor, act } from '@testing-library/react-native';

/**
 * El runner no tiene `window.dispatchEvent` (no hay navegador en el entorno
 * de node), y react-test-renderer lo usa para reportar los errores de render
 * no atrapados. Con este puente el error original sale en la aserción, no un
 * TypeError sordo. Sin error, no se usa.
 */
beforeAll(() => {
  const window = globalThis as unknown as Record<string, unknown>;
  if (typeof window.dispatchEvent !== 'function') {
    window.dispatchEvent = (evento?: { error?: unknown }) => {
      throw evento?.error ?? new Error('evento global sin error');
    };
  }
});

/**
 * Suite REAL de navegación, misma disciplina que RaizAdultoReal: los paquetes
 * `@react-navigation/*` NO se marcan — el navegador que se monta es el MISMO
 * que corre en el teléfono —; la composición y la cámara nativa sí, por
 * adaptadores que el runner no puede cargar.
 *
 * P16 (RFC-16.1) suite: la revocación de sesión (401/sv) del tablero vivo
 * aterriza en la pantalla del vínculo (P10) CON el aviso a la vista, sin
 * reiniciar el arranque jamás ni en bucle, y delegando la limpieza de la
 * bóveda al adaptador compuesto del binario.
 */
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('../composicion', () => {
  let sesionPreparada: unknown = null;
  let alRevocarDelTablero: ((error: ErrorDelContrato) => void) | null = null;
  let montajesDeLaRutina = 0;

  const SESION = {
    token: 'jwt-del-adulto',
    seniorId: '507f1f77bcf86cd799439011',
    timezone: 'America/Bogota',
  };

  const rutina = {
    estado: {
      tipo: 'lista',
      dia: '2026-01-15',
      desactualizada: false,
      actividades: [],
    } as const,
    recargar: jest.fn(),
    confirmar: jest.fn(),
    deshacer: jest.fn(),
    sobreescrituras: new Map<string, boolean>(),
    ventanas: new Map<string, number>(),
    aviso: null,
    timezone: 'America/Bogota',
    alarmas: null,
    activarAlarmas: jest.fn(),
    sos: {
      estado: { tipo: 'reposo' } as const,
      iniciarPresion: jest.fn(),
      soltarPresion: jest.fn(),
    },
  };

  const ficha = {
    estado: {
      tipo: 'ficha',
      guardada: false,
      ficha: {
        bloodType: 'O+',
        allergies: ['penicilina'],
        conditions: [],
        medications: [],
        emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
      },
    } as const,
    reintentar: jest.fn(),
    abrirMarcador: jest.fn(),
  };

  const bitacora = {
    estado: { tipo: 'exito', dia: '2026-01-15', notas: [] } as const,
    reintentar: jest.fn(),
  };

  return {
    __esModule: true,
    USE_RUTINA: (_sesion: unknown, alRevocar?: (error: ErrorDelContrato) => void) => {
      montajesDeLaRutina += 1;
      alRevocarDelTablero = alRevocar ?? null;
      return rutina;
    },
    USE_FICHA: () => ficha,
    USE_BITACORA: () => bitacora,
    USE_UBICACION: () => ({
      consentimiento: { estado: { tipo: 'inicial' } as const, otorgar: jest.fn(), revocar: jest.fn() },
      envio: { estado: { tipo: 'consultando' } as const, habilitarPermiso: jest.fn(), enviarAhora: jest.fn() },
    }),
    USE_SOS_VINCULO: () => ({
      estado: { tipo: 'reposo' } as const,
      iniciarPresion: jest.fn(),
      soltarPresion: jest.fn(),
    }),
    limpiarVinculoMuerto: jest.fn(() => Promise.resolve()),
    cargarSesion: () => Promise.resolve(sesionPreparada),
    CANJE_VINCULO: {},
    bovedaFicha: {},
    almacen: {
      leer: () => null,
      escribir: () => undefined,
      borrar: () => undefined,
    },
    secretos: {},
    __conSesion: () => {
      sesionPreparada = SESION;
    },
    __sesionNula: () => {
      sesionPreparada = null;
    },
    __dispararEnTablero: (error: ErrorDelContrato): void => {
      if (alRevocarDelTablero === null) {
        throw new Error('el navegador no ató el guardia de revocación');
      }
      alRevocarDelTablero(error);
    },
    __dispararEnFicha: () => undefined,
    __montajesDeLaRutina: () => montajesDeLaRutina,
    __resetArranque: () => {
      montajesDeLaRutina = 0;
      alRevocarDelTablero = null;
    },
  };
});

jest.mock('react-native-vision-camera', () => ({
  __esModule: true,
  Camera: Object.assign(() => null, {
    requestCameraPermission: () => new Promise(() => undefined),
  }),
  useCameraDevice: () => undefined,
  useCodeScanner: () => ({ onCodeScanned: jest.fn() }),
}));

import { RaizAdulto } from '../RaizAdulto';
import * as composicion from '../composicion';
import { ErrorDelContrato } from '../../../compartido/http/errores';

const estadoDeLaSesion = composicion as unknown as {
  __conSesion: () => void;
  __sesionNula: () => void;
  __dispararEnTablero: (error: ErrorDelContrato) => void;
  __montajesDeLaRutina: () => number;
  __resetArranque: () => void;
};

const SV_INVALIDO = new ErrorDelContrato(401, {
  error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
});

const PERFIL_AUSENTE = new ErrorDelContrato(404, {
  error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
});

describe('RaizAdulto · la desvinculación detectada aterriza en el vínculo con aviso (P16)', () => {
  beforeEach(() => {
    // El atado corre por test: el montaje del navegador y la llamada a la
    // limpieza de la bóveda no viajan de un test al otro.
    estadoDeLaSesion.__resetArranque();
    (composicion.limpiarVinculoMuerto as jest.Mock).mockClear();
  });

  it('el 401/sv del tablero: pantalla del vínculo con la frase exacta y SIN bucle de arranque', async () => {
    estadoDeLaSesion.__conSesion();

    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });
    expect(estadoDeLaSesion.__montajesDeLaRutina()).toBe(1);

    act(() => {
      estadoDeLaSesion.__dispararEnTablero(SV_INVALIDO);
    });

    await waitFor(() => {
      expect(
        screen.getByText('La sesión no es válida. Pídele a tu familiar un QR nuevo.'),
      ).toBeTruthy();
    });
    // La única salida del adulto sin vínculo está a la vista: el SOS.
    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();

    // P16a · una sola transición: el arranque no remonta el tablero (bucle),
    // y el guardia de limpieza de la bóveda se disparó con el aviso (una vez).
    await act(async () => {}); // flush de los efectos en vuelo
    expect(estadoDeLaSesion.__montajesDeLaRutina()).toBe(1);
    expect(composicion.limpiarVinculoMuerto).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Mi rutina')).toBeNull();
  });

  it('el 404 SENIOR_NOT_FOUND del tablero aterriza igual: vínculo con aviso y sin bucle', async () => {
    estadoDeLaSesion.__conSesion();

    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });

    act(() => {
      estadoDeLaSesion.__dispararEnTablero(PERFIL_AUSENTE);
    });

    await waitFor(() => {
      expect(
        screen.getByText('No encontramos ese perfil. Pídele a tu familiar un QR nuevo.'),
      ).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
    expect(estadoDeLaSesion.__montajesDeLaRutina()).toBe(1);
    expect(composicion.limpiarVinculoMuerto).toHaveBeenCalledTimes(1);
  });

  it('sin desvinculación el arranque queda tal cual: sin aviso ni rastro en el tablero', async () => {
    estadoDeLaSesion.__conSesion();

    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });
    expect(composicion.limpiarVinculoMuerto).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
