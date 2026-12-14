import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';

/** El runner no tiene `window.dispatchEvent`: con el puente, el error de
 * render sale nombrado en la aserción, no como TypeError sordo. */
beforeAll(() => {
  const window = globalThis as unknown as Record<string, unknown>;
  if (typeof window.dispatchEvent !== 'function') {
    window.dispatchEvent = (evento?: { error?: unknown }) => {
      throw evento?.error ?? new Error('evento global sin error');
    };
  }
});

/**
 * P23: la ubicación del adulto queda a un toque de la rutina, la pantalla
 * muestra el consentimiento y el envío, y el SOS cuelga de SU banda (SN-10).
 * Mismo patrón de RaizBitacora: las marquesinas de navegación cruzan
 * rutina ⇄ ubicación y los dobles de composición viven dentro de la fábrica.
 */

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  NavigationContainer: (hijos: { children?: ReactNode }) => hijos.children ?? null,
}));

jest.mock('@react-navigation/native-stack', () => {
  const navegacion = { navigate: jest.fn(), goBack: jest.fn() };
  let pila: null | {
    Navigator: (hijos: { children?: ReactNode }) => ReactNode;
    Screen: (hijos: { children?: unknown }) => unknown;
    __viaje: { navigate: unknown; goBack: unknown };
  } = null;
  return {
    __esModule: true,
    createNativeStackNavigator: () => {
      if (pila === null) {
        pila = {
          Navigator: (hijos: { children?: ReactNode }) => hijos.children ?? null,
          Screen: (hijos: { children?: unknown }) =>
            typeof hijos.children === 'function'
              ? (hijos.children as (mockProps?: unknown) => ReactNode)({
                  navigation: navegacion,
                })
              : hijos.children,
          __viaje: navegacion,
        };
      }
      return pila;
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  __esModule: true,
  SafeAreaProvider: (hijos: { children?: ReactNode }) => hijos.children ?? null,
  SafeAreaView: (hijos: { children?: ReactNode }) => hijos.children ?? null,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-native-vision-camera', () => ({
  __esModule: true,
  Camera: () => null,
  useCameraDevice: () => null,
  useCodeScanner: () => ({ onCodeScanned: jest.fn() }),
}));

jest.mock('../composicion', () => {
  const ubicacion = {
    consentimiento: { estado: { tipo: 'inicial' } as const, otorgar: jest.fn(), revocar: jest.fn() },
    envio: { estado: { tipo: 'consultando' } as const, habilitarPermiso: jest.fn(), enviarAhora: jest.fn() },
  };
  const sesion = {
    token: 'jwt-del-adulto',
    seniorId: '507f1f77bcf86cd799439011',
    timezone: 'America/Bogota',
  };
  const modulo = {
    __esModule: true,
    USE_RUTINA: () => ({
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
    }),
    USE_FICHA: () => ({
      estado: {
        tipo: 'ficha',
        guardada: false,
        ficha: {
          bloodType: 'O+',
          allergies: [],
          conditions: [],
          medications: [],
          emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
        },
      } as const,
      reintentar: jest.fn(),
      abrirMarcador: jest.fn(),
    }),
    USE_BITACORA: () => ({
      estado: { tipo: 'exito', dia: '2026-01-15', notas: [] } as const,
      reintentar: jest.fn(),
    }),
    USE_UBICACION: () => ubicacion,
    cargarSesion: () => Promise.resolve(sesion),
    CANJE_VINCULO: {},
    bovedaFicha: {},
    almacen: {},
    secretos: {},
  };
  return Object.assign(modulo, { __ubicacion: ubicacion });
});

import { RaizAdulto } from '../RaizAdulto';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

/** El viaje de la pila es el mismo que usa el navegador (fábrica única). */
const viajeDeLaPila = (createNativeStackNavigator() as unknown as {
  __viaje: { navigate: jest.Mock; goBack: jest.Mock };
}).__viaje;

/** La compuesta que el navegador pasa a la pantalla (mismo objeto). */
const ubicacionDelAtado = (
  require('../composicion') as unknown as {
    __ubicacion: {
      consentimiento: { otorgar: jest.Mock; revocar: jest.Mock };
      envio: { habilitarPermiso: jest.Mock; enviarAhora: jest.Mock };
    };
  }
).__ubicacion;

describe('RaizAdulto · la ubicación queda a un toque de la rutina (P23)', () => {
  beforeEach(() => {
    viajeDeLaPila.navigate.mockClear();
    viajeDeLaPila.goBack.mockClear();
  });

  it('la entrada es un botón grande con texto visible, no un gesto (SN-6, SN-11)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });
    const entrada = screen.getByRole('button', { name: 'Mi ubicación' });
    expect(screen.getByA11yHint('Muestra el permiso de tu ubicación')).toBeTruthy();
    expect(entrada).toBeTruthy();
    // SN-10: el SOS no cede su lugar ante la segunda entrada.
    expect(screen.getAllByRole('button', { name: 'Pedir ayuda' }).length).toBeGreaterThan(0);
  }, 15000);

  it('un toque abre la ubicación: sin menús ni pasos', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mi ubicación' })).toBeTruthy();
    });
    fireEvent.press(screen.getByRole('button', { name: 'Mi ubicación' }));

    expect(viajeDeLaPila.navigate).toHaveBeenCalledWith('Ubicacion');
  });

  it('la pantalla recibe la MISMA compuesta del tablero: un solo envío, no dos', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Revisando tu ubicación…')).toBeTruthy();
    });

    fireEvent.press(screen.getByRole('button', { name: 'Dar permiso' }));
    expect(ubicacionDelAtado.consentimiento.otorgar).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByRole('button', { name: 'Quitar permiso' }));
    expect(ubicacionDelAtado.consentimiento.revocar).toHaveBeenCalledTimes(1);
  });

  it('el SOS cuelga de SU banda en la pantalla de ubicación (SN-10)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByTestId('pantalla-ubicacion')).toBeTruthy();
    });
    const banda = screen.getByTestId('banda-sos-ubicacion');
    expect(within(banda).getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
  });

  it('la vuelta: el botón de la ubicación regresa a la rutina (T4)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(
        within(screen.getByTestId('pantalla-ubicacion')).getByRole('header', {
          name: 'Tu ubicación',
        }),
      ).toBeTruthy();
    });
    fireEvent.press(
      within(screen.getByTestId('pantalla-ubicacion')).getByRole('button', {
        name: 'Volver a tu rutina',
      }),
    );

    expect(viajeDeLaPila.goBack).toHaveBeenCalledTimes(1);
  });
});
