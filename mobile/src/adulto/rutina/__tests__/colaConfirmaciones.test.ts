import type { Actividad } from '../dominio/Actividad';
import type { Almacen } from '../../../compartido/almacen/almacen';
import { crearAlmacenEnMemoria } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { Programador } from '../datos/colaConfirmaciones';
import {
  CLAVE_COLA_CONFIRMACIONES,
  encolarConfirmacion,
  iniciarDrenadorConfirmaciones,
  leerColaConfirmaciones,
  retirarConfirmacion,
} from '../datos/colaConfirmaciones';
import type { RepositorioRutina } from '../datos/repositorioRutina';
import { actividadRutina, sobreRutina } from './fabricas';
import { repositorioConPromesasPendientes } from './soporte';

/**
 * P25 T1 · la cola de confirmaciones (S1, S2, S3, S6): el toque se guarda
 * ANTES de la red, sobrevive a un reinicio de la app, se entrega en orden y
 * de a una, y un 4xx del contrato lo retira con su mensaje. Una caída de red
 * no retira nada: se reintenta con espera creciente y programador inyectado.
 */

const T1 = '2024-03-15T15:00:00.000Z';
const T2 = '2024-03-15T15:05:00.000Z';

function almacenCon(crudo: string | null): Almacen {
  const almacen = crearAlmacenEnMemoria();
  if (crudo !== null) {
    almacen.escribir(CLAVE_COLA_CONFIRMACIONES, crudo);
  }
  return almacen;
}

/** Asienta las microtareas del drenado sin esperar tiempo real. */
async function asentar(): Promise<void> {
  await new Promise<void>(resolve => { setImmediate(() => resolve()); });
}

interface ProgramadoDePrueba {
  ejecutar: () => void;
  ms: number;
  cancelado: boolean;
}

/** Doble del scheduler: captura cada espera y deja avanzar a mano. */
function programadorDePrueba(): {
  programar: Programador;
  programados: ProgramadoDePrueba[];
  avanzar: () => Promise<void>;
} {
  const programados: ProgramadoDePrueba[] = [];
  const programar: Programador = (ejecutar, ms) => {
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
      await asentar();
    },
  };
}

describe('colaConfirmaciones · la persistencia ANTES de la red (S1, S6)', () => {
  it('encolar deja el id y el instante del toque en el almacén', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarConfirmacion(almacen, 'a-1', T1);

    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-1', tocadaEn: T1 }]);
  });

  it('la cola sale en el orden en que se tocaron, no por id', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarConfirmacion(almacen, 'b-2', T2);
    encolarConfirmacion(almacen, 'a-1', T1);

    expect(leerColaConfirmaciones(almacen).map(item => item.actividadId)).toEqual(['b-2', 'a-1']);
  });

  it('un segundo toque del mismo día no duplica: queda el PRIMER instante', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarConfirmacion(almacen, 'a-1', T1);
    encolarConfirmacion(almacen, 'a-1', T2);

    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-1', tocadaEn: T1 }]);
  });

  it('retirar saca sólo el ítem servido y conserva el resto en su orden', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    encolarConfirmacion(almacen, 'b-2', T2);

    retirarConfirmacion(almacen, 'a-1');

    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'b-2', tocadaEn: T2 }]);
  });

  it('retirar un id que ya no está no reescribe la cola', () => {
    const almacen = crearAlmacenEnMemoria();

    retirarConfirmacion(almacen, 'a-1');

    expect(almacen.leer(CLAVE_COLA_CONFIRMACIONES)).toBeNull();
  });

  it('S1: escribir y leer sobreviven a un almacén nuevo (reinicio de la app)', () => {
    const antes = crearAlmacenEnMemoria();
    encolarConfirmacion(antes, 'a-1', T1);
    encolarConfirmacion(antes, 'b-2', T2);

    // Un reinicio real abre el mismo MMKV en una instancia nueva: los mismos
    // bytes crudos, un almacén fresco.
    const crudo = antes.leer(CLAVE_COLA_CONFIRMACIONES);
    if (crudo === null) {
      throw new Error('la cola no quedó escrita');
    }
    const despues = crearAlmacenEnMemoria({ [CLAVE_COLA_CONFIRMACIONES]: crudo });

    expect(leerColaConfirmaciones(despues)).toEqual([
      { actividadId: 'a-1', tocadaEn: T1 },
      { actividadId: 'b-2', tocadaEn: T2 },
    ]);
  });

  it('S6: el ítem no lleva nada sensible: sólo id e instante del toque', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarConfirmacion(almacen, 'a-1', T1);

    const crudo = almacen.leer(CLAVE_COLA_CONFIRMACIONES);
    if (crudo === null) {
      throw new Error('la cola no quedó escrita');
    }
    const guardados = JSON.parse(crudo) as Array<Record<string, unknown>>;
    for (const item of guardados) {
      expect(Object.keys(item).sort()).toEqual(['actividadId', 'tocadaEn']);
    }
  });

  it('sin nada guardado la cola está vacía y lista', () => {
    expect(leerColaConfirmaciones(crearAlmacenEnMemoria())).toEqual([]);
  });

  it('un JSON partido se lee como cola vacía, sin tirar la pantalla', () => {
    expect(leerColaConfirmaciones(almacenCon('{ esto no es json'))).toEqual([]);
  });

  it('un valor que no es arreglo también es cola vacía', () => {
    expect(leerColaConfirmaciones(almacenCon('{"actividadId":"a-1"}'))).toEqual([]);
  });

  it('los ítems sin id o sin instante no se mandan pero tampoco tiran la cola', () => {
    const almacen = almacenCon(
      `[{"otra":"cosa"}, {"actividadId":"a-1","tocadaEn":"${T1}"}]`,
    );

    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-1', tocadaEn: T1 }]);
  });
});

describe('drenadorConfirmaciones · en orden y de a una (S2)', () => {
  it('entrega en el orden en que se tocaron y de a una: nada sale en paralelo', async () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    encolarConfirmacion(almacen, 'a-2', T2);
    const { repositorio, escrituras } = repositorioConPromesasPendientes();
    const temporizador = programadorDePrueba();
    const alDrenar = jest.fn();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      programar: temporizador.programar,
      alDrenar,
    });

    drenador.reintentar();
    await asentar();

    // Una sola en vuelo mientras la primera no contesta.
    expect(escrituras).toHaveLength(1);
    // Un reintentar mientras corre no duplica el pedido.
    drenador.reintentar();
    await asentar();
    expect(escrituras).toHaveLength(1);

    escrituras[0]?.resolver(actividadRutina({ id: 'a-1' }));
    await asentar();
    // La servida salió; la segunda va, una a la vez.
    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-2', tocadaEn: T2 }]);
    expect(escrituras).toHaveLength(2);

    escrituras[1]?.resolver(actividadRutina({ id: 'a-2' }));
    await asentar();
    expect(leerColaConfirmaciones(almacen)).toEqual([]);
    // S2: drenada la cola, la relectura DEL SERVIDOR se pide una sola vez.
    expect(alDrenar).toHaveBeenCalledTimes(1);
    drenador.detener();
  });

  it('sin entregas que celebrar, la cola vacía del arranque no pide relectura', async () => {
    const almacen = crearAlmacenEnMemoria();
    const { repositorio } = repositorioConPromesasPendientes();
    const alDrenar = jest.fn();
    const drenador = iniciarDrenadorConfirmaciones({ almacen, repositorio, alDrenar });

    drenador.reintentar();
    await asentar();

    expect(alDrenar).not.toHaveBeenCalled();
    drenador.detener();
  });
});

describe('drenadorConfirmaciones · la caída de red no retira nada (S3)', () => {
  function repositorioConGuion(guion: Array<'falla' | 'entrega'>): {
    repositorio: RepositorioRutina;
    intentos: { valor: number };
    pedidos: string[];
  } {
    const intentos = { valor: 0 };
    const pedidos: string[] = [];
    return {
      intentos,
      pedidos,
      repositorio: {
        obtenerDelDia: () => Promise.resolve(sobreRutina([])),
        confirmarCumplimiento: (actividadId: string) => {
          pedidos.push(actividadId);
          const paso = guion[intentos.valor] ?? 'falla';
          intentos.valor += 1;
          return paso === 'entrega'
            ? Promise.resolve(actividadRutina())
            : Promise.reject(new ErrorSinConexion());
        },
        deshacerCumplimiento: () => Promise.resolve(actividadRutina()),
      },
    };
  }

  it('el ítem queda y el reintento crece: 2 s, 4 s, 8 s… hasta el tope', async () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    const { repositorio, intentos } = repositorioConGuion([]);
    const temporizador = programadorDePrueba();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      programar: temporizador.programar,
    });

    drenador.reintentar();
    await asentar();
    expect(intentos.valor).toBe(1);
    // Nada se retiró: la caída de red no borra el toque.
    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-1', tocadaEn: T1 }]);
    expect(temporizador.programados[0]?.ms).toBe(2_000);

    await temporizador.avanzar();
    expect(intentos.valor).toBe(2);
    expect(temporizador.programados[1]?.ms).toBe(4_000);

    await temporizador.avanzar();
    expect(temporizador.programados[2]?.ms).toBe(8_000);

    await temporizador.avanzar();
    await temporizador.avanzar();
    expect(temporizador.programados[4]?.ms).toBe(32_000);
    await temporizador.avanzar();
    expect(temporizador.programados[5]?.ms).toBe(60_000);
    await temporizador.avanzar();
    expect(temporizador.programados[6]?.ms).toBe(60_000);
    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-1', tocadaEn: T1 }]);
    drenador.detener();
  });

  it('una entrega vuelve la espera a arrancar', async () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    const { repositorio } = repositorioConGuion(['falla', 'falla', 'entrega']);
    const temporizador = programadorDePrueba();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      programar: temporizador.programar,
    });

    drenador.reintentar();
    await asentar();
    expect(temporizador.programados[0]?.ms).toBe(2_000);
    await temporizador.avanzar();
    expect(temporizador.programados[1]?.ms).toBe(4_000);
    await temporizador.avanzar();
    expect(leerColaConfirmaciones(almacen)).toEqual([]);

    // Un fallo nuevo empieza de cero: el toque de hoy no paga los fallos de ayer.
    encolarConfirmacion(almacen, 'b-2', T2);
    drenador.anotarFalloDeRed();
    await asentar();
    expect(temporizador.programados[2]?.ms).toBe(2_000);
    drenador.detener();
  });

  it('S3: anotar el fallo del PUT directo agenda el reintento sin duplicar el pedido', async () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    const { repositorio, intentos } = repositorioConGuion([]);
    const temporizador = programadorDePrueba();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      programar: temporizador.programar,
    });

    drenador.anotarFalloDeRed();
    await asentar();
    // Nada viajó todavía: el fallo anotado es el del PUT directo que ya salió.
    expect(intentos.valor).toBe(0);
    expect(temporizador.programados).toHaveLength(1);
    expect(temporizador.programados[0]?.ms).toBe(2_000);

    // Un segundo fallo anotado mientras ya espera no duplica el temporizador.
    drenador.anotarFalloDeRed();
    await asentar();
    expect(temporizador.programados).toHaveLength(1);

    await temporizador.avanzar();
    expect(intentos.valor).toBe(1);
    // Dos fallos anotados + el propio del drenador: la espera sigue creciendo.
    expect(temporizador.programados[1]?.ms).toBe(8_000);
    drenador.detener();
  });

  it('detener cancela el reintento programado y nada más viaja', async () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    const { repositorio, intentos } = repositorioConGuion([]);
    const temporizador = programadorDePrueba();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      programar: temporizador.programar,
    });

    drenador.reintentar();
    await asentar();
    drenador.detener();

    expect(temporizador.programados[0]?.cancelado).toBe(true);
    drenador.reintentar();
    await asentar();
    expect(intentos.valor).toBe(1);
  });
});

describe('drenadorConfirmaciones · lo que el contrato rechaza no se reintenta (S3)', () => {
  function repositorioQueRechaza(rechazo: unknown): {
    repositorio: RepositorioRutina;
    pedidos: string[];
  } {
    const pedidos: string[] = [];
    return {
      pedidos,
      repositorio: {
        obtenerDelDia: () => Promise.resolve(sobreRutina([])),
        confirmarCumplimiento: (actividadId: string) => {
          pedidos.push(actividadId);
          // El primero cae con lo que la prueba manda; los demás quedan
          // pendientes para que nadie confunda un silencio con un rechazo.
          return pedidos.length === 1
            ? Promise.reject(rechazo)
            : new Promise<Actividad>(() => undefined);
        },
        deshacerCumplimiento: () => Promise.resolve(actividadRutina()),
      },
    };
  }

  it('un 4xx retira el ítem, sube el error del sobre y sigue con el siguiente', async () => {
    const rechazo = new ErrorDelContrato(404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe.' },
    });
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    encolarConfirmacion(almacen, 'a-2', T2);
    const { repositorio, pedidos } = repositorioQueRechaza(rechazo);
    const alRechazarContrato = jest.fn();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      alRechazarContrato,
    });

    drenador.reintentar();
    await asentar();

    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-2', tocadaEn: T2 }]);
    expect(alRechazarContrato).toHaveBeenCalledWith(rechazo, 'a-1');
    // El drenado sigue con el siguiente, de a una y en orden.
    expect(pedidos).toEqual(['a-1', 'a-2']);
    drenador.detener();
  });

  it('una cola vaciada por rechazos del contrato no pide relectura', async () => {
    const rechazo = new ErrorDelContrato(404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe.' },
    });
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    const { repositorio } = repositorioQueRechaza(rechazo);
    const alRechazarContrato = jest.fn();
    const alDrenar = jest.fn();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      alRechazarContrato,
      alDrenar,
    });

    drenador.reintentar();
    await asentar();

    expect(leerColaConfirmaciones(almacen)).toEqual([]);
    expect(alRechazarContrato).toHaveBeenCalledTimes(1);
    // El servidor nunca aceptó nada: no hay relectura que celebrar.
    expect(alDrenar).not.toHaveBeenCalled();
    drenador.detener();
  });

  it('un 5xx no retira nada: se reintenta con espera creciente', async () => {
    const rechazo = new ErrorDelContrato(503, {
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Intentá más tarde.' },
    });
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, 'a-1', T1);
    const { repositorio, pedidos } = repositorioQueRechaza(rechazo);
    const temporizador = programadorDePrueba();
    const drenador = iniciarDrenadorConfirmaciones({
      almacen,
      repositorio,
      programar: temporizador.programar,
    });

    drenador.reintentar();
    await asentar();

    expect(leerColaConfirmaciones(almacen)).toEqual([{ actividadId: 'a-1', tocadaEn: T1 }]);
    expect(temporizador.programados[0]?.ms).toBe(2_000);
    expect(pedidos).toEqual(['a-1']);
    drenador.detener();
  });
});
