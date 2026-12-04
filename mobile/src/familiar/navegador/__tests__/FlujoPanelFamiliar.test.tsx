import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../auth/__tests__/soporte';
import { crearPerfiles } from '../../perfiles/datos/perfilesApi';
import { crearRed } from '../../perfiles/datos/redApi';
import type { PerfilSenior, PuertoPerfiles } from '../../perfiles/datos/puertoPerfiles';
import { FlujoPanelFamiliar, type PropsFlujoPanelFamiliar } from '../FlujoPanelFamiliar';

/**
 * El flujo del panel (T4): panel ⇄ alta ⇄ red de cuidadores (P8). El perfil
 * nuevo vuelve al panel por el SERVIDOR (S5: recarga del servidor, no se
 * agrega a mano) y un 401 de cualquiera de las tres cierra la sesión y va al
 * login en vez de mostrar una lista vacía que mienta (S12).
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertoPerfiles;
let red: ReturnType<typeof crearRed>;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  puertos = crearPerfiles(memoria.cliente);
  red = crearRed(memoria.cliente);
});

function props(): PropsFlujoPanelFamiliar {
  return { perfiles: puertos, red, alSesionVencida };
}

function listarPedidos(): number {
  return memoria.pedidos.filter(pedido => pedido.metodo === 'GET' && pedido.url === '/api/seniors').length;
}

function crearPedidos(): number {
  return memoria.pedidos.filter(pedido => pedido.metodo === 'POST' && pedido.url === '/api/seniors').length;
}

describe('panel ⇄ alta (T4, S5)', () => {
  // C11 (tramo B): la espera ya es POR CONDICIÓN (`waitFor` sobre el texto
  // del servidor), pero le tope del test cuenta la CARGA del módulo
  // entero del panel, que en la suite completa compite con los demás workers:
  // puede exceder el tope por defecto de 5 s (solo tarda ~300 ms). Se sube
  // el tope por el reloj de carga, no por la lógica del flujo.
  it('el panel carga contra el servidor al abrir', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(listarPedidos()).toBe(1);
  }, 15_000);

  it('Crear perfil lleva al alta del adulto mayor', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));
    expect(screen.getByRole('header', { name: 'Nuevo adulto mayor' })).toBeTruthy();
  }, 15_000);

  it('la tarjeta abre la red de cuidadores (P8), que carga contra el servidor', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Ana María',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA.id}/invitations`, 200, { invitations: [] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' }));

    expect(screen.getByRole('header', { name: 'Red de cuidadores' })).toBeTruthy();
    expect(await screen.findByText('Ana María')).toBeTruthy();
    expect(screen.getByText('Cuidador principal')).toBeTruthy();
  }, 15_000);

  it('un 401 de la red de cuidadores cierra la sesión por medio del navegador — S12', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    memoria.responder(`GET /api/seniors/${ROSA.id}/invitations`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Red de cuidadores de Rosa Pérez' }));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('header', { name: 'Red de cuidadores' })).toBeNull();
  }, 15_000);

  it('el éxito del alta VUELVE al panel y lo RECARGA del servidor — S5, sin agregar a mano', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('GET /api/seniors', 200, { seniors: [] });
    memoria.responder('POST /api/seniors', 201, ROSA);
    // La recarga del regreso pregunta al servidor; su respuesta es la verdad.
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));
    expect(screen.getByRole('header', { name: 'Nuevo adulto mayor' })).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Nombre completo'), 'Rosa Pérez');
    fireEvent.changeText(screen.getByLabelText('Nombre del contacto'), 'Ana Pérez');
    fireEvent.changeText(screen.getByLabelText('Teléfono'), '+573001234567');
    fireEvent.press(screen.getByRole('button', { name: 'Crear perfil' }));

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(listarPedidos()).toBe(2);
    expect(crearPedidos()).toBe(1);
    // S5: la lista es la del servidor, sin un registro agregado a mano.
    expect(screen.getAllByText('Rosa Pérez')).toHaveLength(1);
  });

  it('un 401 del panel cierra la sesión por medio del navegador — S12, lista vacía que miente NO se muestra', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('GET /api/seniors', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { toJSON } = render(<FlujoPanelFamiliar {...props()} />);

    // Nada que parezca «no tenés adultos mayores»: el flujo se apaga.
    await waitFor(() => expect(toJSON()).toBeNull());
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
    expect(listarPedidos()).toBe(1);
    expect(screen.queryByText('Todavía no acompañás a nadie.')).toBeNull();
  });
});

describe('panel ⇄ desvinculación del dispositivo (P9 · HU-012)', () => {
  const ROSA_LINKED: PerfilSenior = { ...ROSA, linkStatus: 'LINKED' };

  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder(`GET /api/seniors/${ROSA.id}`, 200, ROSA);
    memoria.responder(`GET /api/seniors/${ROSA.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Juan Gómez',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA.id}/invitations`, 200, { invitations: [] });
  });

  it('la tarjeta de un perfil ya LINKED abre el P9, que carga contra el servidor', async () => {
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Juan Gómez',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/invitations`, 200, { invitations: [] });
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA_LINKED] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
      ).toBeTruthy(),
    );
    fireEvent.press(
      screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
    );

    expect(screen.getByRole('header', { name: 'Desvincular el dispositivo' })).toBeTruthy();
    expect(await screen.findByText('Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Cuidador principal')).toBeTruthy();
  }, 15_000);

  it('confirmada la desvinculación, el flujo VUELVE al panel y el estado mostrado es PENDIENTE-DE-VINCULAR — RF-9.2/T2 (servidor)', async () => {
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/caregivers`, 200, {
      caregivers: [
        {
          id: '507f1f77bcf86cd799439012',
          fullName: 'Juan Gómez',
          role: 'OWNER',
          linkedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
    });
    memoria.responder(`GET /api/seniors/${ROSA_LINKED.id}/invitations`, 200, { invitations: [] });
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA_LINKED] });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
      ).toBeTruthy(),
    );
    fireEvent.press(
      screen.getByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Desvincular el dispositivo' })).toBeTruthy(),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Desvincular el dispositivo' }));

    memoria.responder(`DELETE /api/seniors/${ROSA_LINKED.id}/device`, 204, undefined);
    memoria.responder(
      `GET /api/seniors/${ROSA_LINKED.id}`,
      200,
      { ...ROSA_LINKED, linkStatus: 'PENDING' },
    );
    // La lista recargada del panel, tras el regreso, dice el estado nuevo.
    memoria.responder('GET /api/seniors', 200, {
      seniors: [{ ...ROSA_LINKED, linkStatus: 'PENDING' }],
    });
    fireEvent.press(screen.getByRole('button', { name: 'Sí, desvincular el dispositivo' }));

    // P9b · RF-9.2: el flujo regresa; el panel REMONTA, la lista vuelve a
    // pedirle la verdad al servidor y el estado mostrado es pendiente.
    await waitFor(() => expect(screen.getByText('Pendiente de vincular')).toBeTruthy());
    expect(listarPedidos()).toBe(2);
  }, 15_000);

  it('la tarjeta de un perfil PENDING NO ofrece desvincular: no hay teléfono que quitar', async () => {
    memoria.responder('GET /api/seniors', 200, {
      seniors: [{ ...ROSA, linkStatus: 'PENDING' }],
    });

    render(<FlujoPanelFamiliar {...props()} />);

    await waitFor(() => expect(screen.getByText('Rosa Pérez')).toBeTruthy());
    expect(
      screen.queryByRole('button', { name: 'Desvincular el dispositivo de Rosa Pérez' }),
    ).toBeNull();
  }, 15_000);
});
