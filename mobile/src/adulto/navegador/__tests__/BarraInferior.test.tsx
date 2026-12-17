import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import type { ReactNode } from 'react';
import { BarraInferior, type DestinoAdulto } from '../BarraInferior';
import { colores, tipografia } from '../../tema';

/**
 * S1/S2/S5 · barra de navegación inferior del adulto mayor: los cuatro
 * destinos del sistema en orden, el activo marcado, y el toque navega por la
 * pila del tablero. La barra vive en las cuatro pantallas del `PilaTablero`,
 * al pie y debajo de la banda del SOS.
 */

jest.mock('react-native-safe-area-context', () => ({
  __esModule: true,
  SafeAreaProvider: (hijos: { children?: ReactNode }) => hijos.children ?? null,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

interface Plano {
  [llave: string]: unknown;
}

function planoDe(elemento: { props: { style?: unknown } }): Plano {
  const plano = StyleSheet.flatten(elemento.props.style as StyleProp<TextStyle>) as
    | Plano
    | null
    | undefined;
  return plano ?? {};
}

describe('BarraInferior · anatomía de la barra (S1, S2, S5)', () => {
  it('pinta los cuatro destinos en el orden del sistema, con etiqueta de 20 y alto 84', () => {
    const onNavegar = jest.fn();
    render(<BarraInferior activo="Rutina" onNavegar={onNavegar} />);

    const destinos = within(screen.getByTestId('barra-inferior-Rutina')).getAllByRole('button');
    expect(destinos.map(destino => destino.props.accessibilityLabel)).toEqual([
      'Rutina',
      'Auxilio',
      'Bitácora',
      'Ubicación',
    ]);
    for (const destino of destinos) {
      const plano = planoDe(destino);
      expect(plano.minHeight).toBeGreaterThanOrEqual(84);
      expect(plano.flex).toBe(1);
      const etiqueta = within(destino).getByText(
        destino.props.accessibilityLabel as string,
      );
      const planoTexto = planoDe(etiqueta);
      expect(planoTexto.fontSize).toBeGreaterThanOrEqual(tipografia.etiqueta);
      expect(planoTexto.fontSize).toBeGreaterThanOrEqual(20);
    }
  });

  it('marca el activo con selected, tinta y peso 700; los demás en tintaSecundaria', () => {
    render(<BarraInferior activo="Auxilio" onNavegar={jest.fn()} />);

    const barra = screen.getByTestId('barra-inferior-Auxilio');
    const activo = within(barra).getByTestId('destino-Auxilio');
    expect(activo.props.accessibilityState).toEqual({ selected: true });
    expect(planoDe(within(activo).getByText('Auxilio')).color).toBe(colores.tinta);
    expect(planoDe(within(activo).getByText('Auxilio')).fontWeight).toBe('700');

    for (const clave of ['Rutina', 'Bitacora', 'Ubicacion'] as DestinoAdulto[]) {
      const inactivo = within(barra).getByTestId(`destino-${clave}`);
      expect(inactivo.props.accessibilityState).toEqual({ selected: false });
      expect(planoDe(within(inactivo).getAllByText(/./)[0]!).color).toBe(
        colores.tintaSecundaria,
      );
    }
  });

  it('tocar un destino navega; tocar el activo no hace nada', () => {
    const onNavegar = jest.fn();
    render(<BarraInferior activo="Rutina" onNavegar={onNavegar} />);

    fireEvent.press(screen.getByTestId('destino-Bitacora'));
    expect(onNavegar).toHaveBeenCalledTimes(1);
    expect(onNavegar).toHaveBeenCalledWith('Bitacora');

    fireEvent.press(screen.getByTestId('destino-Rutina'));
    expect(onNavegar).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
/* Integración: la barra en las cuatro pantallas del PilaTablero       */
/* ------------------------------------------------------------------ */

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  NavigationContainer: (hijos: { children?: ReactNode }) => hijos.children ?? null,
}));

jest.mock('@react-navigation/native-stack', () => {
  const navegacion = { navigate: jest.fn(), goBack: jest.fn() };
  let pila: null | {
    Navigator: (hijos: { children?: ReactNode }) => ReactNode;
    Screen: (hijos: { children?: unknown }) => unknown;
    __viaje: { navigate: jest.Mock; goBack: jest.Mock };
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

jest.mock('react-native-vision-camera', () => ({
  __esModule: true,
  Camera: () => null,
  useCameraDevice: () => null,
  useCodeScanner: () => ({ onCodeScanned: jest.fn() }),
}));

jest.mock('../composicion', () => {
  const rutina = {
    estado: { tipo: 'lista', dia: '2026-01-15', desactualizada: false, actividades: [] } as const,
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
  const sesion = {
    token: 'jwt-del-adulto',
    seniorId: '507f1f77bcf86cd799439011',
    timezone: 'America/Bogota',
  };
  return {
    __esModule: true,
    USE_RUTINA: () => rutina,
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
});

import { RaizAdulto } from '../RaizAdulto';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const viajeDeLaPila = (createNativeStackNavigator() as unknown as {
  __viaje: { navigate: jest.Mock; goBack: jest.Mock };
}).__viaje;

describe('RaizAdulto · la barra inferior en las cuatro pantallas del tablero (S2, S5)', () => {
  beforeEach(() => {
    viajeDeLaPila.navigate.mockClear();
    viajeDeLaPila.goBack.mockClear();
  });

  it('la barra está en Rutina, Auxilio (Ficha), Bitácora y Ubicación', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });

    for (const activo of ['Rutina', 'Auxilio', 'Bitacora', 'Ubicacion']) {
      const barra = screen.getByTestId(`barra-inferior-${activo}`);
      expect(within(barra).getAllByRole('button')).toHaveLength(4);
      expect(within(barra).getByTestId(`destino-${activo}`).props.accessibilityState).toEqual({
        selected: true,
      });
    }
  });

  it('tocar un destino del tablero navega a su pantalla; el activo no navega', async () => {
    render(<RaizAdulto />);

    await waitFor(() => {
      expect(screen.getByText('Mi rutina')).toBeTruthy();
    });

    const barraRutina = screen.getByTestId('barra-inferior-Rutina');
    fireEvent.press(within(barraRutina).getByTestId('destino-Auxilio'));
    expect(viajeDeLaPila.navigate).toHaveBeenCalledWith('Ficha');

    viajeDeLaPila.navigate.mockClear();
    fireEvent.press(within(barraRutina).getByTestId('destino-Bitacora'));
    expect(viajeDeLaPila.navigate).toHaveBeenCalledWith('Bitacora');

    viajeDeLaPila.navigate.mockClear();
    fireEvent.press(within(barraRutina).getByTestId('destino-Ubicacion'));
    expect(viajeDeLaPila.navigate).toHaveBeenCalledWith('Ubicacion');

    viajeDeLaPila.navigate.mockClear();
    fireEvent.press(within(barraRutina).getByTestId('destino-Rutina'));
    expect(viajeDeLaPila.navigate).not.toHaveBeenCalled();
  });
});
