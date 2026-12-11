import { renderHook, act, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRedCuidadores } from '../../datos/redCuidadoresApi';
import { useRedVinculada, type PuertosRedVinculada } from '../useRedVinculada';

/**
 * El gancho de las dos listas de la cuenta (S3/S9): carga las dos listas al
 * montar, la desvinculación es el DELETE con refresco del servidor tras el
 * 204 (nada se quita a mano) y un 401 avisa al navegador (S12).
 */

const LINKED_AT = '2026-11-06T22:00:00.000Z';

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosRedVinculada;

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  puertos = { red: crearRedCuidadores(memoria.cliente), alSesionVencida };
});

async function montar(): Promise<{ gancho(): ReturnType<typeof useRedVinculada> }> {
  const resultado = renderHook(() => useRedVinculada(puertos));
  await waitFor(() => expect(resultado.result.current.estado.tipo).not.toBe('cargando'));
  // La convención del repo (useArranqueFamiliar): el estado y las acciones se
  // leen SIEMPRE de `result.current` — una captura hecha una vez queda vieja.
  return { gancho: () => resultado.result.current };
}

describe('la carga al montar (S3)', () => {
  it('pide las DOS listas y las muestra con los id proyectados por relación', async () => {
    memoria.responder('GET /api/network/caregivers', 200, {
      caregivers: [{ id: 'c1', fullName: 'Luis Rojo', linkedAt: LINKED_AT }],
    });
    memoria.responder('GET /api/network/familiars', 200, {
      familiars: [{ id: 'f1', fullName: 'Ana Gómez', linkedAt: LINKED_AT }],
    });

    const { gancho } = await montar();

    expect(gancho().estado).toEqual({
      tipo: 'exito',
      cuidadores: [{ caregiverId: 'c1', fullName: 'Luis Rojo', linkedAt: LINKED_AT }],
      familiars: [{ familiarId: 'f1', fullName: 'Ana Gómez', linkedAt: LINKED_AT }],
    });
  });

  it('dos listas vacías son éxito con vacío: es el estado vacío, no un error', async () => {
    memoria.responder('GET /api/network/caregivers', 200, { caregivers: [] });
    memoria.responder('GET /api/network/familiars', 200, { familiars: [] });

    const { gancho } = await montar();

    expect(gancho().estado).toEqual({ tipo: 'exito', cuidadores: [], familiars: [] });
  });

  it('un fallo de carga es error con SU frase y recargar vuelve a intentarlo', async () => {
    memoria.cortar('GET /api/network/caregivers');
    memoria.responder('GET /api/network/familiars', 200, { familiars: [] });

    const { gancho } = await montar();
    expect(gancho().estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });

    memoria.responder('GET /api/network/caregivers', 200, {
      caregivers: [{ id: 'c1', fullName: 'Luis Rojo', linkedAt: LINKED_AT }],
    });
    await act(async () => {
      await gancho().recargar();
    });
    expect(gancho().estado.tipo).toBe('exito');
  });

  it('un 401 UNAUTHORIZED devuelve sesionVencida y avisa al navegador (S12)', async () => {
    memoria.responder('GET /api/network/caregivers', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida.' },
    });

    const { gancho } = await montar();

    expect(gancho().estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('desvincular (S9)', () => {
  it('hace el DELETE y el refresco viene DEL SERVIDOR, no de una lista editada a mano', async () => {
    memoria.responder('GET /api/network/caregivers', 200, {
      caregivers: [
        { id: 'c1', fullName: 'Luis Rojo', linkedAt: LINKED_AT },
        { id: 'c2', fullName: 'Marta Azul', linkedAt: LINKED_AT },
      ],
    });
    memoria.responder('GET /api/network/familiars', 200, { familiars: [] });

    const { gancho } = await montar();

    memoria.responder('DELETE /api/network/caregivers/c1', 204, undefined);
    memoria.responder('GET /api/network/caregivers', 200, {
      caregivers: [{ id: 'c2', fullName: 'Marta Azul', linkedAt: LINKED_AT }],
    });
    await act(async () => {
      await gancho().desvincular('c1');
    });

    expect(memoria.pedidos).toEqual(
      expect.arrayContaining([expect.objectContaining({ metodo: 'DELETE', url: '/api/network/caregivers/c1' })]),
    );
    expect(gancho().estado).toEqual({
      tipo: 'exito',
      cuidadores: [{ caregiverId: 'c2', fullName: 'Marta Azul', linkedAt: LINKED_AT }],
      familiars: [],
    });
  });

  it('un fallo del DELETE deja el error con SU frase y recargar restaura la lista', async () => {
    memoria.responder('GET /api/network/caregivers', 200, {
      caregivers: [{ id: 'c1', fullName: 'Luis Rojo', linkedAt: LINKED_AT }],
    });
    memoria.responder('GET /api/network/familiars', 200, { familiars: [] });

    const { gancho } = await montar();

    memoria.responder('DELETE /api/network/caregivers/c1', 500, {
      error: { code: 'INTERNAL', message: 'falla cerrada' },
    });
    await act(async () => {
      await gancho().desvincular('c1');
    });
    expect(gancho().estado).toEqual({ tipo: 'error', mensaje: 'No pudimos desvincular a Luis Rojo. Probá de nuevo.' });

    memoria.responder('DELETE /api/network/caregivers/c1', 204, undefined);
    memoria.responder('GET /api/network/caregivers', 200, { caregivers: [] });
    await act(async () => {
      await gancho().recargar();
    });
    expect(gancho().estado.tipo).toBe('exito');
  });

  it('un 401 del DELETE devuelve sesionVencida y avisa al navegador (S12)', async () => {
    memoria.responder('GET /api/network/caregivers', 200, { caregivers: [] });
    memoria.responder('GET /api/network/familiars', 200, { familiars: [] });

    const { gancho } = await montar();

    memoria.responder('DELETE /api/network/caregivers/c1', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida.' },
    });
    await act(async () => {
      await gancho().desvincular('c1');
    });

    expect(gancho().estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});
