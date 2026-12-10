import { CLAVES, crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import type { Almacen } from '../../../../compartido/almacen/almacen';
import { encolarSos, leerColaSos, marcarSosNoEnviada, retirarSos } from '../colaSos';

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
    retirarSos(almacen, I1);

    expect(leerColaSos(almacen)).toEqual([{ activatedAt: I2 }]);
  });

  it('retirar la servida deja una cola vacía, no un nulo corrupto', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarSos(almacen, I1);

    retirarSos(almacen, I1);

    expect(leerColaSos(almacen)).toEqual([]);
  });

  it('retirar un instante que ya no está no reescribe la cola', () => {
    const almacen = crearAlmacenEnMemoria();

    retirarSos(almacen, I1);

    expect(almacen.leer(CLAVES.sosPendiente)).toBeNull();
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

describe('colaaSos · la no enviada se marca, se dice y no se borra (S5)', () => {
  const I1 = '2026-01-01T00:00:00.000Z';
  const I2 = '2026-01-01T00:00:30.000Z';

  it('marcar conserva la alerta y anota que dejó de reintentarse', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarSos(almacen, I1);
    encolarSos(almacen, I2);

    marcarSosNoEnviada(almacen, I1);

    expect(leerColaSos(almacen)).toEqual([
      { activatedAt: I1, noEnviada: true },
      { activatedAt: I2 },
    ]);
  });

  it('marcar una que no está no reescribe la cola', () => {
    const almacen = crearAlmacenEnMemoria();

    marcarSosNoEnviada(almacen, I1);

    expect(almacen.leer(CLAVES.sosPendiente)).toBeNull();
  });

  it('marcar dos veces deja los mismos bytes', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarSos(almacen, I1);

    marcarSosNoEnviada(almacen, I1);
    const crudo = almacen.leer(CLAVES.sosPendiente);
    if (crudo === null) {
      throw new Error('la cola no quedó escrita');
    }

    marcarSosNoEnviada(almacen, I1);

    expect(almacen.leer(CLAVES.sosPendiente)).toBe(crudo);
  });

  it('S5: la no enviada sobrevive a un reinicio (un almacén nuevo la lee igual)', () => {
    const antes = crearAlmacenEnMemoria();
    encolarSos(antes, I1);
    encolarSos(antes, I2);
    marcarSosNoEnviada(antes, I1);

    // Un reinicio real abre el mismo MMKV en una instancia nueva: los mismos
    // bytes crudos, un almacén fresco.
    const crudo = antes.leer(CLAVES.sosPendiente);
    if (crudo === null) {
      throw new Error('la cola no quedó escrita');
    }
    const despues = crearAlmacenEnMemoria({ [CLAVES.sosPendiente]: crudo });

    expect(leerColaSos(despues)).toEqual([
      { activatedAt: I1, noEnviada: true },
      { activatedAt: I2 },
    ]);
  });

  it('S6: el ítem no lleva nada sensible: el instante del toque y el flag, nada más', () => {
    const almacen = crearAlmacenEnMemoria();
    encolarSos(almacen, I1);

    marcarSosNoEnviada(almacen, I1);

    const crudo = almacen.leer(CLAVES.sosPendiente);
    if (crudo === null) {
      throw new Error('la cola no quedó escrita');
    }
    const guardados = JSON.parse(crudo) as Array<Record<string, unknown>>;
    for (const item of guardados) {
      expect(Object.keys(item).sort()).toEqual(['activatedAt', 'noEnviada']);
    }
  });
});
