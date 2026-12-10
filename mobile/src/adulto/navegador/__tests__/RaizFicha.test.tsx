import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';

/**
 * P15 S3 + T4: un toque desde la rutina y la vuelta. Los paquetes de
 * navegación son ESM y el runner los reemplaza por marquesinas que PASAN una
 * navegación débil: lo que se prueba acá es el cruce rutina ⇄ tarjeta y su
 * vuelta, con lo que los dobles viven DENTRO de las fábricas de `jest.mock`
 * y salen por sus puertas `__dobles` / `__viaje` (patrón de
 * RaizFamiliar.test).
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
  const sesion = {
    token: 'jwt-del-adulto',
    seniorId: '507f1f77bcf86cd799439011',
    timezone: 'America/Bogota',
  };
  const modulo = {
    __esModule: true,
    USE_RUTINA: () => rutina,
    USE_FICHA: () => ficha,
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
    __dobles: { abrirMarcador: ficha.abrirMarcador },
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

describe('RaizAdulto · la tarjeta médica queda a un toque de la rutina (P15 S3, T4)', () => {
  beforeEach(() => {
    viajeDeLaPila.navigate.mockClear();
    viajeDeLaPila.goBack.mockClear();
  });

  it('con sesión la rutina está, la entrada oferta la tarjeta y el SOS sigue a la vista', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Mi tarjeta médica' })).toBeTruthy();
    // P14 S1: el SOS no cede su lugar ante la entrada.
    expect(screen.getAllByRole('button', { name: 'Pedir ayuda' }).length).toBeGreaterThan(0);
  }, /* F7: el primer test de la suite paga la compilación en frío del árbol
      * entero de módulos (RN + navegación); bajo CI el presupuesto por
      * defecto de 5 s se agota ANTES de que el waitFor — que sí espera sobre
      * la condición «Mi rutina» — llegue a ver la primera render. El techo
      * va a 15 s y la condición de espera NO cambia. */ 15000);

  /**
   * mutación (h): el SOS de la TARJETA se afirma por SU pantalla. Con las
   * pilas de prueba todo se monta a la vez y el SOS de la rutina podía
   * aserción por su cuenta: un `TarjetaViva` sin `botonSos` sobrevivía.
   * La banda de la ficha tiene su testID y el SOS va DENTRO de ella.
   */
  it('el SOS de la tarjeta cuelga de SU banda: la de la ficha, no la de la rutina', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Tarjeta de auxilio')).toBeTruthy();
    });
    const bandaFicha = screen.getByTestId('banda-sos-ficha');
    expect(within(bandaFicha).getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
  });

  it('un toque abre la ficha: sin menús ni pasos (S3)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mi tarjeta médica' })).toBeTruthy();
    });
    fireEvent.press(screen.getByRole('button', { name: 'Mi tarjeta médica' }));

    expect(viajeDeLaPila.navigate).toHaveBeenCalledWith('Ficha');
  });

  it('la tarjeta se pinta con la proyección completa y el SOS a la vista (S1, S2, S9)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Tarjeta de auxilio')).toBeTruthy();
    });
    expect(screen.getByText('Tipo de sangre')).toBeTruthy();
    expect(screen.getByText('Contacto de emergencia')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Pedir ayuda' }).length).toBeGreaterThan(0);
  });

  it('la vuelta: el botón de la tarjeta regresa a la rutina (T4)', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Tarjeta de auxilio')).toBeTruthy();
    });
    // P20: la bitácora comparte el texto del regreso — el control se busca
    // en SU pantalla, no en el árbol entero.
    fireEvent.press(
      within(screen.getByTestId('pantalla-ficha')).getByRole('button', {
        name: 'Volver a tu rutina',
      }),
    );

    expect(viajeDeLaPila.goBack).toHaveBeenCalledTimes(1);
  });
});
