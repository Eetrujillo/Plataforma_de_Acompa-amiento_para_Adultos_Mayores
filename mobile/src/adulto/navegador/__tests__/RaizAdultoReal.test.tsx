import { render, screen, waitFor } from '@testing-library/react-native';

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
 * F1b · suite REAL de navegación. Las demás suites reemplazan
 * `@react-navigation/*` por marquesinas (los paquetes son ESM y el preset no
 * los transpila); por eso un `RaizAdulto` cuyo hijo directo de `Navigator`
 * NO es `Screen` sobrevivía todas las suites: las pilas falsas montaban
 * cualquier cosa. Acá NO hay marquesinas de navegación: `jest.config.js`
 * transpila los paquetes reales (transformIgnorePatterns) y el navegador que
 * se monta es el MISMO que corre en el teléfono. Si el hijo directo deja de
 * ser `Screen`, React Navigation hace `throw` al montar y la suite pinta
 * roja — exactamente lo que un teléfono enlazado vive hoy sin el arreglo
 * de F1.
 *
 * La composición (`../composicion`) y el módulo nativo de la cámara SÍ se
 * reemplazan por dobles: no son navegación, son adaptadores nativos
 * (MMKV, Keystore, Axios, notifee, cámara) que el runner no puede cargar.
 */

/*
 * F1b: el único doble NATIVO que el navegador necesita es el proveedor de
 * insets — el `SafeAreaProvider` real no revela nada hasta que el módulo
 * nativo le manda métricas de pantalla, cosa que el runner NO tiene. Se usa
 * el doble OFICIAL que trae el propio `react-native-safe-area-context`
 * (`jest/mock`): da insets de juguete y deja la biblioteca y su contexto
 * reales. El `@react-navigation/*` — lo que pinna F1 — queda entero.
 */
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('../composicion', () => {
  // La sesión del canje la decidió el test con `__sesionNula` / `__conSesion`:
  // los dos estados del arranque (sin vínculo / con sesión) viven en UNA
  // fábrica y cada test pone su estado antes de render.
  let sesionPróxima: unknown = null;

  const sesionSensible = {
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
    USE_RUTINA: () => rutina,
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
    cargarSesion: () => Promise.resolve(sesionPróxima),
    CANJE_VINCULO: {},
    bovedaFicha: {},
    // El vínculo lee el contador de fallos de este dispositivo al montar (S9):
    // el doble en memoria basta para la pantalla de arranque.
    almacen: {
      leer: () => null,
      escribir: () => undefined,
      borrar: () => undefined,
    },
    secretos: {},
    __conSesion: () => {
      sesionPróxima = sesionSensible;
    },
    __sesionNula: () => {
      sesionPróxima = null;
    },
  };
});

jest.mock('react-native-vision-camera', () => ({
  __esModule: true,
  // Pedido de permiso nunca resuelto: la pantalla del vínculo se queda en
  // su estado de arranque, y eso basta para ver que MONTA.
  Camera: Object.assign(() => null, {
    requestCameraPermission: () => new Promise(() => undefined),
  }),
  useCameraDevice: () => undefined,
  useCodeScanner: () => ({ onCodeScanned: jest.fn() }),
}));

import { RaizAdulto } from '../RaizAdulto';
import * as composicion from '../composicion';

const estadoDeLaSesion = composicion as unknown as {
  __conSesion: () => void;
  __sesionNula: () => void;
};

describe('RaizAdulto · el navegador REAL monta los dos estados del arranque (F1, F1b)', () => {
  it('sin vínculo: monta la pantalla del canje y muestra cómo se vincula', async () => {
    estadoDeLaSesion.__sesionNula();

    render(<RaizAdulto />);

    // La pantalla del vínculo arranca pidiendo el permiso de la cámara (S7):
    // ver su texto de arranque prueba que el navegador montó con sesión nula.
    await waitFor(() => {
      expect(screen.getByText('Leyendo el permiso de la cámara...')).toBeTruthy();
    });
  });

  it('con sesión: monta la rutina viva con su pila anidada y la rutina a la vista', async () => {
    estadoDeLaSesion.__conSesion();

    const renderizado = render(<RaizAdulto />);
    renderizado.unmount; // (loods)
    console.log('ARBOL: ' + JSON.stringify(renderizado.toJSON(), null, 1));

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Mi tarjeta médica' })).toBeTruthy();
  });
});
