import { renderHook, act, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearPerfiles } from '../../datos/perfilesApi';
import { crearRedCuidadores } from '../../../red/datos/redCuidadoresApi';
import { usePanelPerfiles, type PuertosPanelPerfiles } from '../usePanelPerfiles';

/**
 * El gancho del panel (P5, T2): carga al montar con el ORDEN del servidor
 * (S1), una lista vacía es éxito (S1), un 401 cierra la sesión por medio del
 * navegador (S12) y el refresh de un perfil desaparecido muestra el mensaje
 * del contrato, nunca un 403 ni un volcado del sobre (S2).
 */

const ROSA = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const PEDRO = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Pedro Gómez',
  timezone: 'America/Lima',
  linkStatus: 'LINKED',
  createdAt: '2026-10-01T10:00:00.000Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosPanelPerfiles;

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  const perfiles = crearPerfiles(memoria.cliente);
  puertos = {
    listar: perfiles.listar,
    obtener: perfiles.obtener,
    alSesionVencida,
  };
});

describe('carga inicial (S1)', () => {
  it('lista al montar y respeta el ORDEN del servidor, sin reordenar ni filtrar', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA, PEDRO] });

    const { result } = renderHook(() => usePanelPerfiles(puertos));

    expect(result.current.estado).toEqual({ tipo: 'cargando' });
    await waitFor(() => {
      expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [ROSA, PEDRO] });
    });
  });

  it('una lista vacía es un 200 del contrato y es SUCCESS del panel, no error (S1)', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [] });

    const { result } = renderHook(() => usePanelPerfiles(puertos));

    await waitFor(() => {
      expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [] });
    });
  });

  it('sin red el panel queda error con SU frase y una sola salida: volver a intentar', async () => {
    memoria.cortar('GET /api/seniors');

    const { result } = renderHook(() => usePanelPerfiles(puertos));
    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));
    expect(result.current.estado).toMatchObject({ mensaje: 'sin conexión' });

    memoria.responder('GET /api/seniors', 200, { seniors: [PEDRO] });
    await act(async () => {
      result.current.recargar();
    });
    await waitFor(() => {
      expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [PEDRO] });
    });
  });

  it('un 401 del panel cierra la sesión por medio del navegador (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('GET /api/seniors', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    renderHook(() => usePanelPerfiles(puertos));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
  });
});

describe('refrescar un perfil (S2)', () => {
  it('cumple: el update queda en su lugar y el orden del listado no cambia', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA, PEDRO] });
    memoria.responder('GET /api/seniors/507f1f77bcf86cd799439011', 200, { ...ROSA, linkStatus: 'LINKED' });

    const { result } = renderHook(() => usePanelPerfiles(puertos));
    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));

    await act(async () => {
      result.current.refrescarPerfil('507f1f77bcf86cd799439011');
    });
    await waitFor(() => {
      expect(result.current.estado).toEqual({
        tipo: 'exito',
        seniors: [{ ...ROSA, linkStatus: 'LINKED' }, PEDRO],
      });
    });
    expect(memoria.pedidos.some(pedido => pedido.url === '/api/seniors/507f1f77bcf86cd799439011' && pedido.metodo === 'GET')).toBe(true);
  });

  it('un perfil desaparecido se muestra como "No encontramos ese perfil" — nunca un 403 ni un volcado (S2)', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder('GET /api/seniors/507f1f77bcf86cd799439011', 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    const { result } = renderHook(() => usePanelPerfiles(puertos));
    await waitFor(() => expect(result.current.estado.tipo).toBe('exito'));

    await act(async () => {
      result.current.refrescarPerfil('507f1f77bcf86cd799439011');
    });

    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));
    expect(result.current.estado).toMatchObject({ mensaje: 'No encontramos ese perfil' });

    // La única salida es recargar contra el servidor: el perfil revocado ya no está.
    memoria.responder('GET /api/seniors', 200, { seniors: [] });
    await act(async () => {
      result.current.recargar();
    });
    expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [] });
  });
});

const ASIGNACION = {
  seniorId: '507f1f77bcf86cd799439099',
  fullName: 'Doña Elvira',
  trusted: true,
  assignedAt: '2026-12-01T12:00:00.000Z',
};

/**
 * El espacio cuidador (T6, S1 del `odd/tasks/rol-cuidador.md`): llega por SU
 * endpoint (`GET /api/network/assignments`, no `GET /api/seniors`), carga,
 * falla y vacía SEPARADO del espacio familiar, y un 401 propio también cierra
 * la sesión (S12).
 */
describe('el espacio cuidador (T6, S1)', () => {
  function puertosConCuidador(): PuertosPanelPerfiles {
    return {
      ...puertos,
      listarEspacioCuidador: crearRedCuidadores(memoria.cliente).listarEspacioCuidador,
    };
  }

  it('carga al montar por SU endpoint y no mezcla el espacio con el familiar', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder('GET /api/network/assignments', 200, { assignments: [ASIGNACION] });

    const { result } = renderHook(() => usePanelPerfiles(puertosConCuidador()));

    await waitFor(() => {
      expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [ROSA] });
      expect(result.current.estadoCuidador).toEqual({ tipo: 'exito', asignaciones: [ASIGNACION] });
    });
    expect(
      memoria.pedidos.some(pedido => pedido.url === '/api/network/assignments' && pedido.metodo === 'GET'),
    ).toBe(true);
  });

  it('un fallo del espacio cuidador NO borra el espacio familiar', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.cortar('GET /api/network/assignments');

    const { result } = renderHook(() => usePanelPerfiles(puertosConCuidador()));

    await waitFor(() => expect(result.current.estadoCuidador?.tipo).toBe('error'));
    expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [ROSA] });
    expect(result.current.estadoCuidador).toMatchObject({ mensaje: 'sin conexión' });
  });

  it('un fallo del espacio familiar NO borra el espacio cuidador', async () => {
    memoria.cortar('GET /api/seniors');
    memoria.responder('GET /api/network/assignments', 200, { assignments: [ASIGNACION] });

    const { result } = renderHook(() => usePanelPerfiles(puertosConCuidador()));

    await waitFor(() => expect(result.current.estado.tipo).toBe('error'));
    expect(result.current.estadoCuidador).toEqual({ tipo: 'exito', asignaciones: [ASIGNACION] });
  });

  it('un 401 del espacio cuidador cierra la sesión por medio del navegador (S12)', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA] });
    memoria.responder('GET /api/network/assignments', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { result } = renderHook(() => usePanelPerfiles(puertosConCuidador()));

    await waitFor(() => expect(alSesionVencida).toHaveBeenCalledTimes(1));
    expect(result.current.estadoCuidador).toEqual({ tipo: 'sesionVencida' });
    // El espacio familiar conservó SU estado: lo que no se dibuja lo decide la pantalla.
    expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [ROSA] });
  });

  it('la única salida del error del espacio cuidador es volver a pedirle al servidor', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [] });
    memoria.cortar('GET /api/network/assignments');

    const { result } = renderHook(() => usePanelPerfiles(puertosConCuidador()));
    await waitFor(() => expect(result.current.estadoCuidador?.tipo).toBe('error'));

    memoria.responder('GET /api/network/assignments', 200, { assignments: [ASIGNACION] });
    await act(async () => {
      result.current.recargarEspacioCuidador();
    });
    await waitFor(() => {
      expect(result.current.estadoCuidador).toEqual({ tipo: 'exito', asignaciones: [ASIGNACION] });
    });
    // El reintento del cuidador no toca el espacio familiar.
    expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [] });
  });

  it('sin el puerto del espacio cuidador el panel se comporta como HOY: éxito vacío y ningún pedido extra', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [] });

    const { result } = renderHook(() => usePanelPerfiles(puertos));

    await waitFor(() => {
      expect(result.current.estado).toEqual({ tipo: 'exito', seniors: [] });
      expect(result.current.estadoCuidador).toEqual({ tipo: 'exito', asignaciones: [] });
    });
    expect(memoria.pedidos.some(pedido => pedido.url === '/api/network/assignments')).toBe(false);
  });
});
