import { act, renderHook } from '@testing-library/react-native';
import { crearAlmacenEnMemoria, CLAVES } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { INTERVALO_REINTENTO_SYNC_MS, VENTANA_DESHACER_MS } from '../ui/useRutina';
import { leerRutinaGuardada } from '../datos/almacenRutina';
import type { RepositorioRutina } from '../datos/repositorioRutina';
import type { Actividad } from '../dominio/Actividad';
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

describe('useRutina · confirmar y deshacer (S1, S2, S5, S6, S7, S8, S9)', () => {
  const INSTANTE = Date.parse('2024-03-15T15:00:00.000Z');
  const COMPLETADA_DEL_SERVIDOR = '2024-03-15T15:32:07.000Z';

  /** Prepara el gancho con reloj inyectado y copia guardada con una actividad. */
  function prepararEscritura() {
    let instante = INSTANTE;
    const almacen = crearAlmacenEnMemoria({
      [CLAVES.rutinaDelDia]: JSON.stringify(
        sobreRutina([actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T15:00:00.000Z' })]),
      ),
    });
    const { repositorio, escrituras } = repositorioConPromesasPendientes();
    const rendered = renderHook(() =>
      useRutina({ repositorio, almacen, reloj: () => instante }),
    );
    return {
      almacen,
      escrituras,
      result: rendered.result,
      avanzarReloj: (ms: number) => {
        instante += ms;
      },
    };
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('S1: al tocar, la tarjeta pasa a cumplida ANTES de la respuesta del servidor', () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });

    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
    // El estado base no miente con una hora que todavía no existe (S3).
    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBeUndefined();
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]!.tipo).toBe('confirmar');
  });

  it('S7: el estado optimista del toque nunca se escribe en el almacén', () => {
    const { result, almacen, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    expect(escrituras).toHaveLength(1);

    // El almacén sigue con el sobre leído: la marca vive en memoria.
    const guardada = leerRutinaGuardada(almacen);
    expect(guardada?.activities[0]?.completedAt).toBeUndefined();
  });

  it('S3: al responder el PUT, la hora es la del servidor y la marca optimista se retira', async () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.resolver(actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }));
    });

    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBe(
      COMPLETADA_DEL_SERVIDOR,
    );
  });

  it('S2: al confirmar se abre la ventana de Deshacer de 10 s, con el reloj que recibió', () => {
    const { result } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });

    expect(result.current.ventanas.get('a-1')).toBe(INSTANTE + VENTANA_DESHACER_MS);
  });

  it('S8: vencer la ventana no manda nada al servidor ni toca la marca', async () => {
    jest.useFakeTimers();
    const { result, avanzarReloj, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.resolver(actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }));
    });

    // La ventana se acaba: el reloj inyectado avanza y el temporizador poda.
    avanzarReloj(VENTANA_DESHACER_MS + 1);
    await act(async () => {
      jest.advanceTimersByTime(VENTANA_DESHACER_MS + 1);
    });

    expect(result.current.ventanas.has('a-1')).toBe(false);
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    // Sólo viajó el PUT inicial (escrituras[0]): la ventana no habla con el servidor.
    expect(escrituras).toHaveLength(1);
  });

  it('sin ventana abierta no hay deshacer: el control ya no existe (S2, S8)', () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.deshacer('a-1');
    });

    expect(escrituras).toHaveLength(0);
  });

  it('S2: Deshacer dentro de la ventana: DELETE del mismo sub-recurso y tarjeta al estado anterior', async () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.resolver(actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }));
    });

    act(() => {
      result.current.deshacer('a-1');
    });

    // El deshacer también es optimista: la marca pasa a ser falsa mientras vuela.
    expect(result.current.sobreescrituras.get('a-1')).toBe(false);
    expect(result.current.ventanas.has('a-1')).toBe(false);
    expect(escrituras[1]?.tipo).toBe('deshacer');

    await act(async () => {
      escrituras[1]?.resolver(actividadRutina({ id: 'a-1' }));
    });

    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBeUndefined();
  });

  it('un rechazo del PUT revierte la tarjeta sola y dice la frase del servidor (S1, S6)', async () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(
        new ErrorDelContrato(409, {
          error: { code: 'ACTIVITY_NOT_APPROVED', message: 'La actividad no está aprobada.' },
        }),
      );
    });

    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(result.current.ventanas.has('a-1')).toBe(false);
    expect(result.current.aviso).toBe('La actividad no está aprobada.');
    expect(comoLista(result.current.estado).actividades[0]?.status).toBe('APPROVED');
  });

  it.each([
    ['ACTIVITY_DAY_CLOSED', 'La actividad ya no es de hoy.', 409],
    ['ACTIVITY_NOT_FOUND', 'La actividad no existe.', 404],
    ['SENIOR_NOT_FOUND', 'El perfil no existe.', 404],
    ['NOT_TRUSTED_CAREGIVER', 'No estás autorizado.', 403],
  ] as const)('el rechazo %s del servidor lleva su frase, no otra (S6)', async (_codigo, frase, estado) => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(
        new ErrorDelContrato(estado, { error: { code: _codigo, message: frase } }),
      );
    });

    expect(result.current.aviso).toBe(frase);
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
  });

  it('S1 (HU-029): sin conexión la marca queda, el evento entra en cola y la ventana sigue abierta', async () => {
    jest.useFakeTimers();
    const { result, almacen, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    expect(result.current.aviso).toBe('sin conexión');
    // S1: la marca NO se revierte — el adulto ya lo hizo.
    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
    // y la ventana de Deshacer sigue abierta.
    expect(result.current.ventanas.has('a-1')).toBe(true);
    // S1: el evento quedó persistido en el almacén, con el toque del reloj
    // inyectado en ISO y su ocurrencia.
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe(
      JSON.stringify([{ completedAt: '2024-03-15T15:00:00.000Z', activityId: 'a-1' }]),
    );
  });

  it('un 401 se dice en la frase y NO se reintenta en bucle (S6)', async () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(
        new ErrorDelContrato(401, {
          error: { code: 'UNAUTHORIZED', message: 'Tu sesión ya no sirve.' },
        }),
      );
    });

    expect(result.current.aviso).toBe('Tu sesión ya no sirve.');
    // Sin reintentar: la sesión rota no dispara reintento alguno por su cuenta.
    expect(escrituras).toHaveLength(1);

    // S9: el control se vuelve usable: un toque de nuevo es decisión del adulto.
    act(() => {
      result.current.confirmar('a-1');
    });
    expect(escrituras).toHaveLength(2);
    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
  });

  it('S9: mientras el PUT está en vuelo, un segundo toque no dispara otro pedido', () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    act(() => {
      result.current.confirmar('a-1');
    });
    // Y el Deshacer visible en la ventana tampoco dispara un segundo pedido:
    act(() => {
      result.current.deshacer('a-1');
    });

    expect(escrituras).toHaveLength(1);
  });

  it('S9: mientras el DELETE está en vuelo, ningún otro toque dispara segundo pedido', async () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.resolver(actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }));
    });
    act(() => {
      result.current.deshacer('a-1');
    });
    act(() => {
      result.current.deshacer('a-1');
    });
    act(() => {
      result.current.confirmar('a-1');
    });

    expect(escrituras).toHaveLength(2);
  });

  it('S9: tras un rechazo del DELETE, el control queda usable otra vez', async () => {
    const { result, escrituras } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.resolver(actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }));
    });
    act(() => {
      result.current.deshacer('a-1');
    });
    await act(async () => {
      escrituras[1]?.rechazar(
        new ErrorDelContrato(409, {
          error: { code: 'ACTIVITY_DAY_CLOSED', message: 'La actividad ya no es de hoy.' },
        }),
      );
    });

    // Vuelve a verse la marca del servidor (revertir, no mentir).
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(result.current.aviso).toBe('La actividad ya no es de hoy.');

    act(() => {
      result.current.deshacer('a-1');
    });
    expect(escrituras).toHaveLength(2);
  });

  it('ocurrencias distintas van en vuelo a la vez: una no bloquea a la otra (S9)', () => {
    const almacen = crearAlmacenEnMemoria({
      [CLAVES.rutinaDelDia]: JSON.stringify(
        sobreRutina([
          actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T15:00:00.000Z' }),
          actividadRutina({ id: 'a-2', scheduledAt: '2024-03-15T18:00:00.000Z' }),
        ]),
      ),
    });
    let instante = INSTANTE;
    const { repositorio, escrituras } = repositorioConPromesasPendientes();
    const rendered = renderHook(() =>
      useRutina({ repositorio, almacen: almacen, reloj: () => instante }),
    );

    act(() => {
      rendered.result.current.confirmar('a-1');
    });
    act(() => {
      rendered.result.current.confirmar('a-2');
    });

    expect(escrituras).toHaveLength(2);
  });
});

describe('useRutina · la cola de confirmaciones offline (HU-029: S1, S2, S3, S8, S9)', () => {
  const INSTANTE_COLA = Date.parse('2024-03-15T15:00:00.000Z');
  const TOQUE = '2024-03-15T15:00:00.000Z';
  const COMPLETADA_DEL_SERVIDOR = '2024-03-15T15:32:07.000Z';

  interface EscrituraGrabada {
    tipo: 'confirmar' | 'deshacer';
    actividadId: string;
    /** Sólo la confirmación puede llevar el toque (el reenvío, S3). */
    completedAt?: string | undefined;
    resolver: (respuesta: Actividad) => void;
    rechazar: (error: unknown) => void;
  }

  /** Doble que graba los ARGUMENTOS de la escritura: el reenvío debe mandar el toque (S3). */
  function repositorioGrabador(): {
    repositorio: RepositorioRutina;
    escrituras: EscrituraGrabada[];
  } {
    const escrituras: EscrituraGrabada[] = [];
    const repositorio: RepositorioRutina = {
      obtenerDelDia: () => new Promise(() => {}),
      confirmarCumplimiento: (actividadId, completedAt) =>
        new Promise((resolver, rechazar) => {
          escrituras.push({ tipo: 'confirmar', actividadId, completedAt, resolver, rechazar });
        }),
      deshacerCumplimiento: actividadId =>
        new Promise((resolver, rechazar) => {
          escrituras.push({ tipo: 'deshacer', actividadId, resolver, rechazar });
        }),
    };
    return { repositorio, escrituras };
  }

  /**
   * Prepara el gancho con reloj, programador y suscriptor de primer plano
   * inyectados: nada de esta pieza depende de tiempo real.
   */
  function prepararCola({ sembrada = false }: { sembrada?: boolean } = {}) {
    let instante = INSTANTE_COLA;
    const inicial: Record<string, string> = {
      [CLAVES.rutinaDelDia]: JSON.stringify(
        sobreRutina([actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T15:00:00.000Z' })]),
      ),
    };
    if (sembrada) {
      inicial[CLAVES.confirmacionesPendientes] = JSON.stringify([
        { completedAt: TOQUE, activityId: 'a-1' },
      ]);
    }
    const almacen = crearAlmacenEnMemoria(inicial);
    const { repositorio, escrituras } = repositorioGrabador();
    const reintentos: Array<{
      ejecutar: () => void;
      ms: number;
      /** La cola del almacén EN EL INSTANTE del agendado: prueba el orden (S1). */
      colaAlAgendar: string | null;
    }> = [];
    const programar = (ejecutar: () => void, ms: number) => {
      reintentos.push({
        ejecutar,
        ms,
        colaAlAgendar: almacen.leer(CLAVES.confirmacionesPendientes),
      });
      return () => {};
    };
    const oyentesPrimerPlano: Array<() => void> = [];
    const suscribirPrimerPlano = (listener: () => void) => {
      oyentesPrimerPlano.push(listener);
      return () => {};
    };
    const rendered = renderHook(() =>
      useRutina({ repositorio, almacen, reloj: () => instante, programar, suscribirPrimerPlano }),
    );
    return {
      almacen,
      escrituras,
      result: rendered.result,
      reintentos,
      oyentesPrimerPlano,
      avanzarReloj: (ms: number) => {
        instante += ms;
      },
    };
  }

  it('S1: sin conexión el evento se encola ANTES de agendar el reintento y el almacén lo tiene', async () => {
    const { result, almacen, escrituras, reintentos } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    const reintento = reintentos.find(r => r.ms === INTERVALO_REINTENTO_SYNC_MS);
    expect(reintento).toBeDefined();
    // Persistir ANTES de la red: la cola ya tenía el toque cuando se agenda.
    expect(reintento?.colaAlAgendar).toBe(
      JSON.stringify([{ completedAt: TOQUE, activityId: 'a-1' }]),
    );
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe(
      JSON.stringify([{ completedAt: TOQUE, activityId: 'a-1' }]),
    );
    expect(result.current.aviso).toBe('sin conexión');
  });

  it('S2/S3: el reintento manda el toque encolado y, al contestar, retira cola y marca y entra la verdad del servidor', async () => {
    const { result, almacen, escrituras, reintentos } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });
    // El PUT en línea viaja SIN completedAt: la marca la sella el servidor (HU-019).
    expect(escrituras[0]?.completedAt).toBeUndefined();

    const reintento = reintentos.find(r => r.ms === INTERVALO_REINTENTO_SYNC_MS);
    await act(async () => {
      reintento?.ejecutar();
    });

    // El reenvío manda el toque capturado, no la hora de la sincronización (S3).
    expect(escrituras[1]?.tipo).toBe('confirmar');
    expect(escrituras[1]?.actividadId).toBe('a-1');
    expect(escrituras[1]?.completedAt).toBe(TOQUE);

    await act(async () => {
      escrituras[1]?.resolver(
        actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }),
      );
    });

    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe('[]');
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBe(
      COMPLETADA_DEL_SERVIDOR,
    );
  });

  it('S2: un reintento sin conexión de nuevo NO descarta la cola ni revierte la marca', async () => {
    const { result, almacen, escrituras, reintentos } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });
    await act(async () => {
      reintentos.find(r => r.ms === INTERVALO_REINTENTO_SYNC_MS)?.ejecutar();
    });
    await act(async () => {
      escrituras[1]?.rechazar(new ErrorSinConexion());
    });

    // S1/S8: fracasar de nuevo no descarta nada.
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe(
      JSON.stringify([{ completedAt: TOQUE, activityId: 'a-1' }]),
    );
    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
    // y el ciclo de reintento sigue cada 15 s.
    expect(reintentos.filter(r => r.ms === INTERVALO_REINTENTO_SYNC_MS)).toHaveLength(2);
  });

  it('S2: un reintento rechazado por el contrato retira la cola, revierte la marca y dice la frase del sobre', async () => {
    const { result, almacen, escrituras, reintentos } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });
    await act(async () => {
      reintentos.find(r => r.ms === INTERVALO_REINTENTO_SYNC_MS)?.ejecutar();
    });
    await act(async () => {
      escrituras[1]?.rechazar(
        new ErrorDelContrato(409, {
          error: { code: 'ACTIVITY_DAY_CLOSED', message: 'La actividad ya no es de hoy.' },
        }),
      );
    });

    // El toque no puede aterrizar: las pendientes de ESA actividad salen.
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe('[]');
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(result.current.ventanas.has('a-1')).toBe(false);
    expect(result.current.aviso).toBe('La actividad ya no es de hoy.');
    // La cola quedó vacía: no hay reintento nuevo agendado.
    expect(reintentos.filter(r => r.ms === INTERVALO_REINTENTO_SYNC_MS)).toHaveLength(1);
  });

  it('S2: al montar con un ítem ya en cola de una sesión anterior, el primer envío sale solo con el toque encolado', async () => {
    const { almacen, escrituras, reintentos } = prepararCola({ sembrada: true });

    const arranque = reintentos.find(r => r.ms === 0);
    expect(arranque).toBeDefined();
    await act(async () => {
      arranque?.ejecutar();
    });

    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]?.tipo).toBe('confirmar');
    expect(escrituras[0]?.actividadId).toBe('a-1');
    expect(escrituras[0]?.completedAt).toBe(TOQUE);
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe(
      JSON.stringify([{ completedAt: TOQUE, activityId: 'a-1' }]),
    );
  });

  it('S2/S8: deshacer dentro de la ventana retira el ítem encolado de esa actividad antes del DELETE', async () => {
    const { result, almacen, escrituras } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).not.toBe('[]');

    act(() => {
      result.current.deshacer('a-1');
    });

    // La decisión en cola que todavía no salió no se manda.
    expect(almacen.leer(CLAVES.confirmacionesPendientes)).toBe('[]');
    expect(escrituras[1]?.tipo).toBe('deshacer');

    await act(async () => {
      escrituras[1]?.resolver(actividadRutina({ id: 'a-1' }));
    });
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBeUndefined();
  });

  it('S2: al volver al primer plano, la cola pendiente sale con el listener del suscriptor inyectado', async () => {
    const { almacen, escrituras, oyentesPrimerPlano, reintentos } = prepararCola({
      sembrada: true,
    });

    // El arranque no corrió: el envío sale por el primer plano.
    expect(reintentos.filter(r => r.ms === INTERVALO_REINTENTO_SYNC_MS)).toHaveLength(0);
    expect(oyentesPrimerPlano).toHaveLength(1);
    await act(async () => {
      oyentesPrimerPlano[0]?.();
    });

    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]?.tipo).toBe('confirmar');
    expect(escrituras[0]?.completedAt).toBe(TOQUE);
  });
});
