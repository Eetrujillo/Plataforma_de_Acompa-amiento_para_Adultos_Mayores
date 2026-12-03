import { CLAVES, crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import type { Almacen } from '../../../../compartido/almacen/almacen';
import { encolarSos, leerColaSos, retirarPrimeraSos } from '../colaSos';

function almacenCon(crudo: string | null): Almacen {
  const almacen = crearAlmacenEnMemoria();
  if (crudo !== null) {
    almacen.escribir(CLAVES.sosPendiente, crudo);
  }
  return almacen;
}

describe('colaaSos · la persistencia ANTES de la red (S5)', () => {
  const I1 = '2026-01-01T00:00:00.000Z';
  const I2 = '2026-01-01T00:00:30.000Z';

  it('encolar deja el instante en el almacén antes de cualquier intento', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarSos(almacen, I1);

    expect(leerColaSos(almacen)).toEqual([{ activatedAt: I1 }]);
  });

  it('la cola es FIFO: el más viejo de los pendientes sale primero', () => {
    const almacen = crearAlmacenEnMemoria();

    encolarSos(almacen, I1);
    encolarSos(almacen, I2);
    retirarPrimeraSos(almacen);

    expect(leerColaSos(almacen)).toEqual([{ activatedAt: I2 }]);
  });

  it('retirar la última deja una cola vacía, no un nulo corrupto', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarSos(almacen, I1);

    retirarPrimeraSos(almacen);

    expect(leerColaSos(almacen)).toEqual([]);
  });

  it('un almacén vacío no es error: la cola está vacía y lista', () => {
    expect(leerColaSos(crearAlmacenEnMemoria())).toEqual([]);
  });
});

describe('colaaSos · nada corrompe el envío (S5, S11)', () => {
  it('un JSON partido se lee como cola vacía, sin tirar la pantalla', () => {
    expect(leerColaSos(almacenCon('{ esto no es json'))).toEqual([]);
  });

  it('un valor que no es arreglo también es cola vacía', () => {
    expect(leerColaSos(almacenCon('{"activatedAt": "x"}'))).toEqual([]);
  });

  it('los ítems sin instante no se mandan pero tampoco tiran la cola', () => {
    const almacen = almacenCon('[{"otra":"cosa"}, {"activatedAt":"2026-01-01T00:00:00.000Z"}]');
    expect(leerColaSos(almacen)).toEqual([{ activatedAt: '2026-01-01T00:00:00.000Z' }]);
  });
});
