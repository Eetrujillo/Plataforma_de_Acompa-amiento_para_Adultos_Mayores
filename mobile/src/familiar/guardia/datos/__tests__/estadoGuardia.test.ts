import { CLAVES, crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import { fijarGuardia, guardiaPersistida } from '../estadoGuardia';

/**
 * El estado de la guardia se PERSISTE (S4): al abrir la app se reanuda si
 * estaba activa. La clave vive en `CLAVES` y el valor es exactamente
 * `'true'` o `'false'` — nunca un JSON ni una cadena vacía que mienta.
 */

describe('guardiaPersistida', () => {
  it('sin nada guardado, la guardia NO está activa', () => {
    expect(guardiaPersistida(crearAlmacenEnMemoria())).toBe(false);
  });

  it('con la clave en `true`, está activa', () => {
    const almacen = crearAlmacenEnMemoria({ [CLAVES.guardiaActiva]: 'true' });

    expect(guardiaPersistida(almacen)).toBe(true);
  });

  it('con la clave en `false`, NO está activa', () => {
    const almacen = crearAlmacenEnMemoria({ [CLAVES.guardiaActiva]: 'false' });

    expect(guardiaPersistida(almacen)).toBe(false);
  });

  it('un valor corrupto se trata como apagada, no como activa', () => {
    const almacen = crearAlmacenEnMemoria({ [CLAVES.guardiaActiva]: 'si' });

    expect(guardiaPersistida(almacen)).toBe(false);
  });
});

describe('fijarGuardia', () => {
  it('activar escribe `true` y se lee de vuelta', () => {
    const almacen = crearAlmacenEnMemoria();

    fijarGuardia(almacen, true);

    expect(almacen.leer(CLAVES.guardiaActiva)).toBe('true');
    expect(guardiaPersistida(almacen)).toBe(true);
  });

  it('apagar escribe `false` y sobreescribe lo que había', () => {
    const almacen = crearAlmacenEnMemoria({ [CLAVES.guardiaActiva]: 'true' });

    fijarGuardia(almacen, false);

    expect(almacen.leer(CLAVES.guardiaActiva)).toBe('false');
    expect(guardiaPersistida(almacen)).toBe(false);
  });
});
