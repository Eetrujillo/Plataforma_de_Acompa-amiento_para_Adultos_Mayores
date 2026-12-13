import { CLAVES, crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import type { Almacen } from '../../../../compartido/almacen/almacen';
import {
  encolarConfirmacion,
  leerColaConfirmaciones,
  retirarConfirmacionesDeActividad,
  retirarPrimeraConfirmacion,
  toqueEnVentana,
} from '../colaConfirmaciones';

function almacenCon(crudo: string | null): Almacen {
  const almacen = crearAlmacenEnMemoria();
  if (crudo !== null) {
    almacen.escribir(CLAVES.confirmacionesPendientes, crudo);
  }
  return almacen;
}

describe('colaConfirmaciones · la persistencia ANTES de la red (S1)', () => {
  const A1 = 'act-1';
  const A2 = 'act-2';
  const T1 = '2026-01-01T09:00:00.000Z';
  const T2 = '2026-01-01T11:30:00.000Z';

  it('encolar deja el toque y la ocurrencia en el almacén antes de cualquier intento', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarConfirmacion(almacen, { completedAt: T1, activityId: A1 });

    expect(leerColaConfirmaciones(almacen)).toEqual([{ completedAt: T1, activityId: A1 }]);
  });

  it('la cola conserva el orden de los toques: el más viejo sale primero', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarConfirmacion(almacen, { completedAt: T1, activityId: A1 });
    encolarConfirmacion(almacen, { completedAt: T2, activityId: A2 });

    expect(leerColaConfirmaciones(almacen)).toEqual([
      { completedAt: T1, activityId: A1 },
      { completedAt: T2, activityId: A2 },
    ]);
  });

  it('retirar la primera (served FIFO) quita sólo esa confirmación', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, { completedAt: T1, activityId: A1 });
    encolarConfirmacion(almacen, { completedAt: T2, activityId: A2 });

    retirarPrimeraConfirmacion(almacen);

    expect(leerColaConfirmaciones(almacen)).toEqual([{ completedAt: T2, activityId: A2 }]);
  });

  it('el deshacer retira las pendientes de SU ocurrencia y nada más', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, { completedAt: T1, activityId: A1 });
    encolarConfirmacion(almacen, { completedAt: T2, activityId: A2 });

    retirarConfirmacionesDeActividad(almacen, A1);

    expect(leerColaConfirmaciones(almacen)).toEqual([{ completedAt: T2, activityId: A2 }]);
  });

  it('retirar una ocurrencia que no está en cola es un no-op', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, { completedAt: T1, activityId: A1 });

    retirarConfirmacionesDeActividad(almacen, A2);

    expect(leerColaConfirmaciones(almacen)).toEqual([{ completedAt: T1, activityId: A1 }]);
  });

  it('retirar la última deja una cola vacía, no un nulo corrupto', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarConfirmacion(almacen, { completedAt: T1, activityId: A1 });

    retirarPrimeraConfirmacion(almacen);

    expect(leerColaConfirmaciones(almacen)).toEqual([]);
  });

  it('un almacén vacío no es error: la cola está vacía y lista', () => {
    expect(leerColaConfirmaciones(crearAlmacenEnMemoria())).toEqual([]);
  });
});

describe('colaConfirmaciones · nada corrompe el envío', () => {
  const T1 = '2026-01-01T09:00:00.000Z';

  it('un JSON partido se lee como cola vacía, sin tirar la pantalla', () => {
    expect(leerColaConfirmaciones(almacenCon('{ esto no es json'))).toEqual([]);
  });

  it('un valor que no es arreglo también es cola vacía', () => {
    expect(leerColaConfirmaciones(almacenCon('{"completedAt": "x"}'))).toEqual([]);
  });

  it('los ítems incompletos no se mandan pero tampoco tiran la cola', () => {
    const almacen = almacenCon(
      `[{"otra":"cosa"}, {"completedAt":"${T1}","activityId":"act-1"}]`,
    );
    expect(leerColaConfirmaciones(almacen)).toEqual([
      { completedAt: T1, activityId: 'act-1' },
    ]);
  });
});

describe('colaConfirmaciones · la ventana del toque (S6)', () => {
  const AHORA = Date.parse('2026-01-01T09:00:00.000Z');

  it('un toque exactamente 24 horas atrás entra (borde inclusivo)', () => {
    expect(toqueEnVentana(AHORA - 24 * 60 * 60 * 1000, AHORA)).toBe(true);
  });

  it('un toque exactamente 60 segundos en el futuro entra (borde inclusivo)', () => {
    expect(toqueEnVentana(AHORA + 60_000, AHORA)).toBe(true);
  });

  it('un milisegundo más en el futuro no entra', () => {
    expect(toqueEnVentana(AHORA + 60_001, AHORA)).toBe(false);
  });

  it('un milisegundo más en el pasado no entra', () => {
    expect(toqueEnVentana(AHORA - 24 * 60 * 60 * 1000 - 1, AHORA)).toBe(false);
  });
});
