import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../auth/__tests__/soporte';
import { crearPerfiles } from '../../perfiles/datos/perfilesApi';
import type { PerfilSenior, PuertoPerfiles } from '../../perfiles/datos/puertoPerfiles';
import { FlujoPanelFamiliar, type PropsFlujoPanelFamiliar } from '../FlujoPanelFamiliar';

/**
 * El flujo del panel (T4): panel ⇄ alta, el perfil nuevo vuelve al panel por
 * el SERVIDOR (S5: recarga del servidor, no se agrega a mano) y un 401 del
 * panel cierra la sesión y va al login en vez de mostrar una lista vacía (S12).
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

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  puertos = crearPerfiles(memoria.cliente);
});

function props(): PropsFlujoPanelFamiliar {
  return { perfiles: puertos, alSesionVencida };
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
  });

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
