import { act, renderHook } from '@testing-library/react-native';
import { crearAlmacenEnMemoria, CLAVES } from '../../../compartido/almacen/almacen';
import { ErrorSinConexion } from '../../../compartido/http/errores';
import { leerRutinaGuardada } from '../datos/almacenRutina';
import { repositorioConPromesasPendientes } from './soporte';
import { actividadRutina, formaDeEstado, sobreRutina } from './fabricas';
import { useRutina, type EstadoRutina } from '../ui/useRutina';

/** RG-4: los cuatro estados. SN-13: abre del local y revalida después. */

function comoLista(estado: EstadoRutina): Extract<EstadoRutina, { tipo: 'lista' }> {
  if (estado.tipo !== 'lista') {
    throw new Error(`se esperaba lista y la rutina está en ${estado.tipo}`);
  }
  expect(estado.tipo).toBe('lista');
  return estado;
}

function comoVacio(estado: EstadoRutina): Extract<EstadoRutina, { tipo: 'vacio' }> {
  if (estado.tipo !== 'vacio') {
    throw new Error(`se esperaba vacío y la rutina está en ${estado.tipo}`);
  }
  expect(estado.tipo).toBe('vacio');
  return estado;
}

describe('useRutina · los cuatro estados de RG-4', () => {
  function preparar(almacenInicial: Record<string, string> = {}) {
    const almacen = crearAlmacenEnMemoria(almacenInicial);
    const { repositorio, pendientes } = repositorioConPromesasPendientes();
    const rendered = renderHook(() => useRutina({ repositorio, almacen }));
    return { almacen, pendientes, ...rendered };
  }

  it('comienza en carga cuando no hay nada guardado', () => {
    const { result } = preparar();

    expect(formaDeEstado(result.current.estado)).toEqual({ tipo: 'cargando' });
  });

  it('resuelve el sobre del servidor: success en el orden que llegó', async () => {
    const { pendientes, result } = preparar();

    expect(result.current.estado.tipo).toBe('cargando');

    await act(async () => {
      pendientes[0]?.resolver(
        sobreRutina([
          actividadRutina({ id: 'b', title: 'Jugar cartas' }),
          actividadRutina({ id: 'a', title: 'Caminar 20 min' }),
        ]),
      );
    });

    expect(formaDeEstado(result.current.estado)).toEqual({
      tipo: 'lista',
      dia: '2024-03-15',
      desactualizada: false,
      // El orden del arreglo tal como llegó (RG-5): ni ordenado ni podado.
      orden: ['Jugar cartas', 'Caminar 20 min'],
    });
  });

  it('responde vacío cuando el servidor manda una lista sin actividades', async () => {
    const { pendientes, result } = preparar();

    await act(async () => {
      pendientes[0]?.resolver(sobreRutina([]));
    });

    expect(comoVacio(result.current.estado).desactualizada).toBe(false);
  });

  it('sin copia local, un error de red es el cuarto estado: error y una sola salida', async () => {
    const { pendientes, result } = preparar();

    await act(async () => {
      pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    expect(result.current.estado.tipo).toBe('error');
  });

  it('con copia local, el error de red deja la lista visible y la marca desactualizada (SN-13)', async () => {
    const guardada = sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]);
    const { pendientes, result } = preparar({
      [CLAVES.rutinaDelDia]: JSON.stringify(guardada),
    });

    // SN-13: lo primero que se ve es la copia guardada.
    expect(result.current.estado.tipo).toBe('lista');
    expect(comoLista(result.current.estado).desactualizada).toBe(true);

    await act(async () => {
      pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    expect(result.current.estado.tipo).toBe('lista');
    expect(comoLista(result.current.estado).desactualizada).toBe(true);
  });

  it('con copia local vacía del mismo día, el error deja el vacío desactualizado, no un error duro', async () => {
    const { pendientes, result } = preparar({
      [CLAVES.rutinaDelDia]: JSON.stringify(sobreRutina([])),
    });

    expect(result.current.estado.tipo).toBe('vacio');

    await act(async () => {
      pendientes[0]?.rechazar(new ErrorSinConexion());
    });

    expect(comoVacio(result.current.estado).desactualizada).toBe(true);
  });

  it('guarda el sobre del servidor en el almacén al resolver (revalida y persiste)', async () => {
    const almacen = crearAlmacenEnMemoria();
    const { repositorio, pendientes } = repositorioConPromesasPendientes();
    renderHook(() => useRutina({ repositorio, almacen }));

    const sobre = sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]);
    await act(async () => {
      pendientes[0]?.resolver(sobre);
    });

    expect(leerRutinaGuardada(almacen)).toEqual(sobre);
  });

  it('recargar repite la búsqueda y remplaza el error por el éxito', async () => {
    const { pendientes, result } = preparar();

    await act(async () => {
      pendientes[0]?.rechazar(new ErrorSinConexion());
    });
    expect(result.current.estado.tipo).toBe('error');

    await act(async () => {
      result.current.recargar();
    });
    expect(pendientes.length).toBe(2);

    await act(async () => {
      pendientes[1]?.resolver(sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]));
    });

    expect(result.current.estado.tipo).toBe('lista');
  });

  it('tras validar la red, la copia guardada deja de estar desactualizada', async () => {
    const guardada = sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]);
    const { pendientes, result } = preparar({
      [CLAVES.rutinaDelDia]: JSON.stringify(guardada),
    });

    expect(comoLista(result.current.estado).desactualizada).toBe(true);

    await act(async () => {
      pendientes[0]?.resolver(sobreRutina([actividadRutina({ id: 'a', title: 'Caminar 20 min' })]));
    });

    expect(result.current.estado.tipo).toBe('lista');
    expect(comoLista(result.current.estado).desactualizada).toBe(false);
  });

  it('un error que no es de conexión también cae en el estado error, no tumba', async () => {
    const { pendientes, result } = preparar();

    await act(async () => {
      pendientes[0]?.rechazar(new Error('error inesperado'));
    });

    expect(result.current.estado.tipo).toBe('error');
  });
});
