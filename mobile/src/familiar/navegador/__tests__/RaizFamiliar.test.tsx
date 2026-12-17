import { render, screen, waitFor, fireEvent } from '@testing-library/react-native';
import * as composicion from '../composicion';
import { RaizFamiliar } from '../RaizFamiliar';
import type { SesionFamiliar } from '../../../compartido/sesion/sesionFamiliar';
import type { PerfilSenior } from '../../perfiles/datos/puertoPerfiles';

/**
 * G1/G2: el navegador raíz del familiar, con los adaptadores de composición
 * reemplazados. G1 (P1-T4/S13): con token válido NO se renderiza el login —
 * se abre el panel; la mutación «RaizFamiliar nunca renderiza el panel»
 * queda roja acá. G2 (S2): antes de decidir hay un estado de carga con
 * texto (`Leyendo tu sesión...`).
 *
 * El doble vive en `fabricas.ts` (fuera del glob de suites) porque la
 * fábrica de `jest.mock` no puede ver variables del archivo de pruebas.
 */

type Hijos = { children?: React.ReactNode };

/**
 * Los paquetes de navegación son ESM: el runner los reemplaza por marquesinas
 * pasatodo — lo que se prueba acá es qué PANTALLA decide el navegador, no el
 * cruce de react-navigation.
 */
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  NavigationContainer: (hijos: Hijos) => hijos.children,
}));
jest.mock('@react-navigation/native-stack', () => ({
  __esModule: true,
  createNativeStackNavigator: () => ({
    Navigator: (hijos: Hijos) => hijos.children,
    Screen: (hijos: { children?: unknown }) =>
      typeof hijos.children === 'function'
        ? (hijos.children as () => React.ReactNode)()
        : hijos.children,
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  __esModule: true,
  SafeAreaProvider: (hijos: Hijos) => hijos.children,
}));

jest.mock('../composicion', () => {
  const { crearComposicionDePrueba } = require('../../auth/__tests__/fabricas');
  const doble = crearComposicionDePrueba();
  // P8: la red de cuidadores sale del mismo cliente doble; la fábrica de
  // auth no la provee porque le pertenece al slice de perfiles.
  const { crearRed } = require('../../perfiles/datos/redApi');
  const { crearSos } = require('../../sos/datos/sosApi');
  // Modo guardia (T3): dobles en memoria para que ninguna suite toque
  // Notifee ni MMKV — el gancho de la raíz los recibe por composición.
  const { crearAlmacenEnMemoria } = require('../../../compartido/almacen/almacen');
  const { crearNotificadorGuardiaEnMemoria } = require('../../guardia/datos/puertoNotificadorGuardia');
  return Object.assign(doble, {
    RED: crearRed(doble.__dobles.memoria.cliente),
    // Rol Cuidador (T8): con sesión, el flujo pide el puerto de la red y el
    // visor al arrancar. Dobles sin HTTP a propósito: este archivo prueba el
    // ARRANQUE y la navegación, no la red de cuidadores (esa vive en
    // `FlujoPanelFamiliar.test.tsx`, donde el canje corre de verdad).
    RED_CUIDADORES: {
      listarEspacioCuidador: () => Promise.resolve({ clase: 'EXITO', datos: [] }),
      emitirQrPropio: () => Promise.resolve({ clase: 'EXITO', datos: {} }),
    },
    VISOR_QR_FAMILIAR: { montar: () => null, iniciarEscaneo: () => undefined },
    // P22: el centro de alertas sale del mismo cliente doble, y el canal
    // realtime es un puerto que no abre nada si nadie se suscribe.
    SOS: crearSos(doble.__dobles.memoria.cliente),
    REALTIME: {
      suscribirAlSos: () => () => {},
      suscribirAlDispositivo: () => () => {},
      suscribirAlCanal: () => () => {},
    },
    // Modo guardia (T3): la raíz monta `useGuardia` con estos puertos —
    // dobles en memoria para que ninguna suite toque Notifee ni MMKV.
    GUARDIA: {
      realtime: {
        suscribirAlSos: () => () => {},
        suscribirAlDispositivo: () => () => {},
        suscribirAlCanal: () => () => {},
      },
      almacen: crearAlmacenEnMemoria(),
      notificador: crearNotificadorGuardiaEnMemoria(),
    },
  });
});

interface Dobles {
  memoria: ReturnType<typeof Object> & {
    responder(metodoYRuta: string, estado: number, cuerpo: unknown): void;
  };
  colocarSesion(nueva: SesionFamiliar): void;
  sesion(): SesionFamiliar | null;
  retenerArranque(): void;
  liberarArranque(): void;
}

const dobles = (composicion as unknown as { __dobles: Dobles }).__dobles;

const JET: SesionFamiliar = {
  token: 'jwt-del-cuidador',
  usuario: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María' },
};

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

describe('RaizFamiliar · con token válido no se renderiza el login (G1, P1-T4/S13)', () => {
  it('con sesión válida y `me` respondiendo, abre el PANEL, nunca el login', async () => {
    dobles.colocarSesion(JET);
    dobles.memoria.responder('GET /api/auth/me', 200, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });
    dobles.memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<RaizFamiliar />);

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(screen.queryByText('Entra a tu cuenta')).toBeNull();
    expect(screen.queryByText('Leyendo tu sesión...')).toBeNull();
  });

  it('con sesión revocada (`sv` inválido) limpia y aterriza en el login', async () => {
    dobles.colocarSesion(JET);
    dobles.memoria.responder('GET /api/auth/me', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    render(<RaizFamiliar />);

    await waitFor(() => expect(screen.getByText('Entra a tu cuenta')).toBeTruthy());
    expect(dobles.sesion()).toBeNull();
    // S2: el inicio de sesión no es una vista de sesión — no lleva barra.
    expect(screen.queryByTestId('barra-inferior')).toBeNull();
  });

  it('el registro tampoco lleva la barra inferior: no es una vista de sesión', async () => {
    render(<RaizFamiliar />);

    await waitFor(() => expect(screen.getByText('Entra a tu cuenta')).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Crear cuenta' }));

    await waitFor(() => expect(screen.getByRole('header', { name: 'Crear tu cuenta' })).toBeTruthy());
    expect(screen.queryByTestId('barra-inferior')).toBeNull();
  });
});

describe('RaizFamiliar · antes de decidir hay carga con texto (G2/S2)', () => {
  it('mientras la bóveda se lee, se ve «Leyendo tu sesión...»', async () => {
    dobles.retenerArranque();

    render(<RaizFamiliar />);

    expect(screen.getByText('Leyendo tu sesión...')).toBeTruthy();
    expect(screen.queryByText('Entra a tu cuenta')).toBeNull();

    dobles.liberarArranque();
    await waitFor(() => expect(screen.getByText('Entra a tu cuenta')).toBeTruthy());
  });
});

describe('RaizFamiliar · la tarjeta LINKED abre el flujo del QR con el aviso (S4 · revinculación)', () => {
  it('«Vincular un teléfono nuevo» abre la MISMA pantalla del QR, con el código y el aviso del reemplazo', async () => {
    dobles.colocarSesion(JET);
    dobles.memoria.responder('GET /api/auth/me', 200, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });
    dobles.memoria.responder('GET /api/seniors', 200, {
      seniors: [{ ...ROSA, linkStatus: 'LINKED' }],
    });
    dobles.memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: '2026-11-06T23:10:00.000Z',
      seniorId: ROSA.id,
      qrCodeDataUrl: 'data:image/png;base64,AAAAUGVudGlhbEltYWdl',
    });

    render(<RaizFamiliar />);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Vincular un teléfono nuevo de Rosa Pérez' }),
      ).toBeTruthy(),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Vincular un teléfono nuevo de Rosa Pérez' }));

    await waitFor(() => expect(screen.getByText('Código QR de Rosa Pérez')).toBeTruthy());
    // S4: el aviso del teléfono actual se lee antes de que alguien escanee.
    expect(
      screen.getByText(
        'El teléfono actual de Rosa Pérez deja de funcionar en cuanto el teléfono nuevo termine de vincularse. Hasta que eso pase, el teléfono actual sigue funcionando: si te arrepentís, no pasa nada.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Vence el 6 de noviembre de 2026/)).toBeTruthy();
  });
});
