import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';

/**
 * P20 · T3: la bitácora del adulto queda a un toque de la rutina y su vuelta
 * regresa. Los paquetes de navegación son ESM y el runner los reemplaza por
 * marquesinas que PASAN una navegación débil: lo que se prueba acá es el
 * cruce rutina ⇄ bitácora, con lo que los dobles viven DENTRO de las
 * fábricas de `jest.mock` (patrón de RaizFicha.test).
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
  const bitacora = {
    estado: {
      tipo: 'exito',
      dia: '2026-01-15',
      notas: [
        {
          id: '6710f2a41b2c3d4e5f607182',
          seniorId: '507f1f77bcf86cd799439011',
          date: '2026-01-15',
          content: 'Caminata de la mañana',
          createdBy: '507f1f77bcf86cd799439012',
          createdAt: '2026-01-15T13:00:00.000Z',
        },
      ],
    } as const,
    reintentar: jest.fn(),
  };
  const sesion = {
    token: 'jwt-del-adulto',
    seniorId: '507f1f77bcf86cd799439011',
    timezone: 'America/Bogota',
  };
  const modulo = {
    __esModule: true,
    USE_RUTINA: () => rutina,
    USE_FICHA: () => ({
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
    }),
    USE_BITACORA: () => bitacora,
    USE_UBICACION: () => ({
      consentimiento: { estado: { tipo: 'inicial' } as const, otorgar: jest.fn(), revocar: jest.fn() },
      envio: { estado: { tipo: 'consultando' } as const, habilitarPermiso: jest.fn(), enviarAhora: jest.fn() },
    }),
    cargarSesion: () => Promise.resolve(sesion),
    CANJE_VINCULO: {},
    bovedaFicha: {},
    almacen: {},
    secretos: {},
  };
  return modulo;
});

import { RaizAdulto } from '../RaizAdulto';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

/**
 * El viaje de la pila es el mismo que usa el navegador (fábrica única): las
 * llamadas `navigate` / `goBack` de la pantalla real se leen desde acá.
 */
const viajeDeLaPila = (createNativeStackNavigator() as unknown as {
  __viaje: { navigate: jest.Mock; goBack: jest.Mock };
}).__viaje;

describe('RaizAdulto · la bitácora queda a un toque de la rutina (P20 · T3)', () => {
  beforeEach(() => {
    viajeDeLaPila.navigate.mockClear();
    viajeDeLaPila.goBack.mockClear();
  });

  it('la entrada es un botón grande con texto visible, no un gesto (SN-6, SN-11)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });
    const entrada = screen.getByRole('button', { name: 'Mi bitácora' });
    expect(screen.getByA11yHint('Muestra las notas que tu familia escribió de tu día')).toBeTruthy();
    expect(entrada).toBeTruthy();
    // P14 S1 (SN-10): el SOS no cede su lugar ante la nueva entrada.
    expect(screen.getAllByRole('button', { name: 'Pedir ayuda' }).length).toBeGreaterThan(0);
  }, 15000);

  it('un toque abre la bitácora: sin menús ni pasos', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mi bitácora' })).toBeTruthy();
    });
    fireEvent.press(screen.getByRole('button', { name: 'Mi bitácora' }));

    expect(viajeDeLaPila.navigate).toHaveBeenCalledWith('Bitacora');
  });

  it('la pantalla muestra las notas del día y el SOS cuelga de SU banda (SN-10)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Caminata de la mañana')).toBeTruthy();
    });
    expect(screen.getByText('08:00')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Mi bitácora' })).toBeTruthy();
    const banda = screen.getByTestId('banda-sos-bitacora');
    expect(within(banda).getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
  });

  it('la vuelta: el botón de la bitácora regresa a la rutina (T4)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      // El título del encabezado (el texto de la entrada de la rutina se
      // llama igual): el control se busca dentro de SU pantalla.
      expect(
        within(screen.getByTestId('pantalla-bitacora')).getByRole('header', {
          name: 'Mi bitácora',
        }),
      ).toBeTruthy();
    });
    // La ficha comparte el texto del regreso — el control se busca en la
    // pantalla de la bitácora, no en el árbol entero.
    fireEvent.press(
      within(screen.getByTestId('pantalla-bitacora')).getByRole('button', {
        name: 'Volver a tu rutina',
      }),
    );

    expect(viajeDeLaPila.goBack).toHaveBeenCalledTimes(1);
  });
});
