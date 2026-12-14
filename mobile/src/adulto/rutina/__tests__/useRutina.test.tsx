import { act, renderHook } from '@testing-library/react-native';
import { crearAlmacenEnMemoria, CLAVES } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { VENTANA_DESHACER_MS } from '../ui/useRutina';
import { leerRutinaGuardada } from '../datos/almacenRutina';
import { leerColaConfirmaciones } from '../datos/colaConfirmaciones';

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
    const { result, escrituras, almacen } = prepararEscritura();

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
    // P25 S1: la entrega directa también saca el toque de la cola persistida.
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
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
    const { result, escrituras, almacen } = prepararEscritura();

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
    // P25 S3: un rechazo del contrato retira el ítem de la cola, no lo deja
    // reintentándose en bucle.
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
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

  it('P25 S1 (HU-029): sin conexión la marca queda, el toque entra en cola y la ventana sigue abierta', async () => {
    const { result, escrituras, almacen } = prepararEscritura();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    // El aviso sigue siendo la frase genérica, nunca una inventada.
    expect(result.current.aviso).toBe('sin conexión');
    // S1: la marca NO se revierte — el adulto ya lo hizo — y la ventana de
    // Deshacer sigue abierta.
    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
    expect(result.current.ventanas.has('a-1')).toBe(true);
    // P25 S1: el toque quedó en la cola persistida con el instante del reloj
    // inyectado — retirar la marca mentiría «no se pidió».
    expect(leerColaConfirmaciones(almacen)).toEqual([
      { actividadId: 'a-1', tocadaEn: '2024-03-15T15:00:00.000Z' },
    ]);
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

describe('useRutina · la cola de confirmaciones sin red (P25/HU-029: S1, S2, S3, S8, S9)', () => {
  const INSTANTE = Date.parse('2024-03-15T15:00:00.000Z');
  const TOCADA_EN = '2024-03-15T15:00:00.000Z';
  const COMPLETADA_DEL_SERVIDOR = '2024-03-15T15:32:07.000Z';

  interface ProgramadoDePrueba {
    ejecutar: () => void;
    ms: number;
    cancelado: boolean;
  }

  /** Doble del scheduler del drenador: captura esperas y avanza a mano. */
  function programadorDePrueba() {
    const programados: ProgramadoDePrueba[] = [];
    const programar = (ejecutar: () => void, ms: number) => {
      const item: ProgramadoDePrueba = { ejecutar, ms, cancelado: false };
      programados.push(item);
      return () => {
        item.cancelado = true;
      };
    };
    return {
      programados,
      programar,
      avanzar: async () => {
        const proximo = programados.find(item => !item.cancelado);
        if (proximo === undefined) {
          throw new Error('no hay reintento programado que avanzar');
        }
        proximo.cancelado = true;
        proximo.ejecutar();
        await new Promise<void>(resolve => { setImmediate(() => resolve()); });
      },
    };
  }

  /** Gancho con reloj inyectado, copia guardada, scheduler y suscriptor de primer plano inyectados. */
  function prepararCola() {
    let instante = INSTANTE;
    const almacen = crearAlmacenEnMemoria({
      [CLAVES.rutinaDelDia]: JSON.stringify(
        sobreRutina([actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T15:00:00.000Z' })]),
      ),
    });
    const { repositorio, pendientes, escrituras } = repositorioConPromesasPendientes();
    const temporizador = programadorDePrueba();
    const oyentesPrimerPlano: Array<() => void> = [];
    const suscribirPrimerPlano = (listener: () => void) => {
      oyentesPrimerPlano.push(listener);
      return () => {};
    };
    const rendered = renderHook(() =>
      useRutina({
        repositorio,
        almacen,
        reloj: () => instante,
        programar: temporizador.programar,
        suscribirPrimerPlano,
      }),
    );
    return {
      almacen,
      pendientes,
      escrituras,
      temporizador,
      oyentesPrimerPlano,
      result: rendered.result,
      avanzarReloj: (ms: number) => {
        instante += ms;
      },
    };
  }

  it('P25 S1/S3 (HU-029): el toque sin red queda en cola ANTES de agendar y el drenador agenda su reintento con espera', async () => {
    const { result, escrituras, almacen, temporizador } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    // El PUT directo de siempre salió; con la red caída, falla.
    expect(escrituras).toHaveLength(1);
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    // S1: el toque quedó persistido con el instante del toque.
    expect(leerColaConfirmaciones(almacen)).toEqual([
      { actividadId: 'a-1', tocadaEn: TOCADA_EN },
    ]);
    // S3: el fallo del PUT directo se anota y el drenador agenda el
    // reintento con la espera base — nada viaja de inmediato.
    expect(temporizador.programados).toHaveLength(1);
    expect(temporizador.programados[0]?.ms).toBe(2_000);
    expect(escrituras).toHaveLength(1);
    expect(result.current.aviso).toBe('sin conexión');
  });

  it('P25 S1/S2/S9: la confirmación en cola se entrega CON SU TOQUE y la rutina se relee del servidor', async () => {
    const { result, escrituras, almacen, pendientes, temporizador } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    // Vuelve la red: el reintento del drenador sale con la espera base.
    await temporizador.avanzar();
    expect(escrituras[1]?.tipo).toBe('confirmar');
    await act(async () => {
      escrituras[1]?.resolver(actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR }));
    });

    // La cola queda vacía y el drenador pide la relectura DEL SERVIDOR —
    // un GET completo, nunca un parche de la fila.
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
    expect(pendientes).toHaveLength(2);
    await act(async () => {
      pendientes[1]?.resolver(
        sobreRutina([actividadRutina({ id: 'a-1', completedAt: COMPLETADA_DEL_SERVIDOR })]),
      );
    });

    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBe(
      COMPLETADA_DEL_SERVIDOR,
    );
  });

  it('P25 S3 (HU-029): un reintento sin conexión de nuevo NO descarta la cola ni revierte la marca', async () => {
    const { result, escrituras, almacen, temporizador } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    await temporizador.avanzar();
    await act(async () => {
      escrituras[1]?.rechazar(new ErrorSinConexion());
    });

    // S1/S8: fracasar de nuevo no descarta nada — la espera creció.
    expect(leerColaConfirmaciones(almacen)).toEqual([
      { actividadId: 'a-1', tocadaEn: TOCADA_EN },
    ]);
    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
    expect(temporizador.programados).toHaveLength(2);
    expect(temporizador.programados[1]?.ms).toBe(4_000);
  });

  it('P25 S3 (HU-029): un reintento rechazado por el contrato retira la cola, revierte la marca y dice la frase del sobre', async () => {
    const { result, escrituras, almacen, temporizador } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    await temporizador.avanzar();
    await act(async () => {
      escrituras[1]?.rechazar(
        new ErrorDelContrato(409, {
          error: { code: 'ACTIVITY_DAY_CLOSED', message: 'La actividad ya no es de hoy.' },
        }),
      );
    });

    // El toque no puede aterrizar: el ítem salió de la cola, la marca y la
    // ventana se revierten y la frase del sobre se dice.
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(result.current.ventanas.has('a-1')).toBe(false);
    expect(result.current.aviso).toBe('La actividad ya no es de hoy.');
  });

  it('P25 S3 (HU-029): un 4xx en el drenado retira el ítem y dice la frase del sobre', async () => {
    const { result, escrituras, almacen, temporizador } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    await temporizador.avanzar();
    await act(async () => {
      escrituras[1]?.rechazar(
        new ErrorDelContrato(404, {
          error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe.' },
        }),
      );
    });

    // El ítem salió de la cola: reintentar un 4xx en bucle esconde el problema.
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
    // La frase del sobre entra por el aviso que la pantalla ya tiene.
    expect(result.current.aviso).toBe('La actividad no existe.');
    // Y la tarjeta vuelve a la verdad del servidor: nada quedó mintiendo.
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
  });

  it('P25 S1 (HU-029): un segundo toque del mismo día no duplica la cola ni manda otro PUT', async () => {
    const { result, escrituras, almacen, avanzarReloj } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    avanzarReloj(30_000);
    act(() => {
      result.current.confirmar('a-1');
    });

    // Sigue el PRIMER instante del toque y un solo ítem: el PUT es
    // idempotente y no define campos, repetirlo no agrega nada.
    expect(leerColaConfirmaciones(almacen)).toEqual([
      { actividadId: 'a-1', tocadaEn: TOCADA_EN },
    ]);
    // La entrega de este toque la maneja el drenador: no hay segundo PUT
    // directo del mismo ítem en la mano del drenador.
    expect(escrituras).toHaveLength(1);
    // La tarjeta sigue marcada y la ventana de Deshacer se reabre.
    expect(result.current.sobreescrituras.get('a-1')).toBe(true);
  });

  it('P25 S2/S8 (HU-029): deshacer dentro de la ventana retira el ítem encolado de esa actividad antes del DELETE', async () => {
    const { result, escrituras, almacen } = prepararCola();

    act(() => {
      result.current.confirmar('a-1');
    });
    await act(async () => {
      escrituras[0]?.rechazar(new ErrorSinConexion());
    });
    expect(leerColaConfirmaciones(almacen)).not.toEqual([]);

    act(() => {
      result.current.deshacer('a-1');
    });

    // La decisión en cola que todavía no salió no se manda.
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
    expect(escrituras[1]?.tipo).toBe('deshacer');

    await act(async () => {
      escrituras[1]?.resolver(actividadRutina({ id: 'a-1' }));
    });
    expect(result.current.sobreescrituras.has('a-1')).toBe(false);
    expect(comoLista(result.current.estado).actividades[0]?.completedAt).toBeUndefined();
  });

  it('P25 S2 (HU-029): al montar con un ítem ya en cola de una sesión anterior, el drenador lo entrega solo', async () => {
    // Los mismos bytes que la sesión anterior dejó escritos: un reinicio
    // real abre el mismo MMKV en una instancia nueva.
    const almacen = crearAlmacenEnMemoria({
      [CLAVES.rutinaDelDia]: JSON.stringify(
        sobreRutina([actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T15:00:00.000Z' })]),
      ),
      [CLAVES.confirmacionesPendientes]: JSON.stringify([
        { actividadId: 'a-1', tocadaEn: TOCADA_EN },
      ]),
    });
    const { repositorio, escrituras } = repositorioConPromesasPendientes();
    const temporizador = programadorDePrueba();
    renderHook(() =>
      useRutina({
        repositorio,
        almacen,
        reloj: () => INSTANTE,
        programar: temporizador.programar,
      }),
    );

    // El arranque del drenador entrega lo que quedó de la sesión anterior,
    // CON el toque persistido (S9): la hora de la sincronización no lo
    // reemplaza.
    await act(async () => {
      await new Promise<void>(resolve => { setImmediate(() => resolve()); });
    });
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]?.tipo).toBe('confirmar');
  });

  it('P25 S2 (HU-029): al volver al primer plano, la cola pendiente sale con el listener del suscriptor inyectado', async () => {
    // Los mismos bytes de una sesión anterior: el drenador quedó esperando
    // su espera y el listener del primer plano adelanta la entrega.
    const oyentesPrimerPlano: Array<() => void> = [];
    const suscribirPrimerPlano = (listener: () => void) => {
      oyentesPrimerPlano.push(listener);
      return () => {};
    };
    const almacen = crearAlmacenEnMemoria({
      [CLAVES.rutinaDelDia]: JSON.stringify(
        sobreRutina([actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T15:00:00.000Z' })]),
      ),
      [CLAVES.confirmacionesPendientes]: JSON.stringify([
        { actividadId: 'a-1', tocadaEn: TOCADA_EN },
      ]),
    });
    const { repositorio, escrituras } = repositorioConPromesasPendientes();
    const temporizador = programadorDePrueba();
    renderHook(() =>
      useRutina({
        repositorio,
        almacen,
        reloj: () => INSTANTE,
        programar: temporizador.programar,
        suscribirPrimerPlano,
      }),
    );

    // El drenador ya pidió la entrega al montar (el ítem sembrado salió):
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]?.tipo).toBe('confirmar');
    // El listener del primer plano pide otra pasada; con el pedido EN VUELO
    // no duplica nada (S2, single-flight).
    await act(async () => {
      oyentesPrimerPlano[0]?.();
    });
    expect(escrituras).toHaveLength(1);
  });
});
