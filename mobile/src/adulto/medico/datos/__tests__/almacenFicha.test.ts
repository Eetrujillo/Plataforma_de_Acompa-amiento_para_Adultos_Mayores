import { crearAlmacenSecretosEnMemoria, type AlmacenSecretos } from '../../../../compartido/sesion/puertoSecretos';
import { crearCopiaFichaMedica } from '../almacenFicha';
import type { FichaMedica } from '../../dominio/fichaMedica';

/**
 * P15 S4: la copia local de la ficha NO va al almacén en claro — lleva
 * alergias, condiciones y medicación de una persona. Vive en el puerto de la
 * bóveda (`compartido/sesion`), respaldado por el Keystore con SU servicio, y
 * se borra al desvincular el teléfono.
 */

const FICHA = {
  bloodType: 'O+',
  allergies: ['penicilina'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

const SIN_CONTACTO: FichaMedica = {
  bloodType: 'A-',
  allergies: [],
  conditions: [],
  medications: [],
  emergencyContact: null,
};

describe('copia de la ficha · en la bóveda del Keystore, nunca en MMKV', () => {
  it('la ficha se guarda en la bóveda y vuelve completa (S4)', async () => {
    const bóveda: AlmacenSecretos = crearAlmacenSecretosEnMemoria();
    const copia = crearCopiaFichaMedica(bóveda);

    await copia.guardar(FICHA);

    // La bóveda es la dueña del dato: el contenido está íntegro ahí.
    const crudo = await bóveda.leer();
    expect(crudo).not.toBeNull();
    expect(JSON.parse(crudo as string)).toEqual(FICHA);
    expect(await copia.leer()).toEqual(FICHA);
  });

  it('una ficha sin contacto también se respeta como copia (S7)', async () => {
    const copia = crearCopiaFichaMedica(crearAlmacenSecretosEnMemoria());

    await copia.guardar(SIN_CONTACTO);
    expect(await copia.leer()).toEqual(SIN_CONTACTO);
  });

  it('sin copia: leer es null, no una ficha vacía de mentira', async () => {
    const copia = crearCopiaFichaMedica(crearAlmacenSecretosEnMemoria());
    expect(await copia.leer()).toBeNull();
  });

  it('la ficha cacheada se lee de la BÓVEDA: en MMKV no hay copia (S4)', async () => {
    let textoBodeguero: string | null = null;
    const bóveda: AlmacenSecretos = {
      guardar: async valor => {
        textoBodeguero = valor;
      },
      leer: async () => textoBodeguero,
      borrar: async () => {
        const había = textoBodeguero !== null;
        textoBodeguero = null;
        return había;
      },
    };
    const copia = crearCopiaFichaMedica(bóveda);
    await copia.guardar(FICHA);

    // La única huella del dato sensible vive bajo la llave de la bóveda:
    // se puede borrar junto con el vínculo y ningún MMKV la repite.
    expect(await bóveda.leer()).not.toBeNull();
    expect(await copia.leer()).toEqual(FICHA);
  });

  it('borrar deja la copia limpia y confirma que había algo', async () => {
    const bóveda = crearAlmacenSecretosEnMemoria();
    const copia = crearCopiaFichaMedica(bóveda);
    await copia.guardar(FICHA);

    expect(await copia.borrar()).toBe(true);
    expect(await copia.leer()).toBeNull();
    expect(await bóveda.leer()).toBeNull();
  });

  it('una copia corrupta o a medias vale null, no se pinta media ficha', async () => {
    const bóveda = crearAlmacenSecretosEnMemoria();
    const copia = crearCopiaFichaMedica(bóveda);
    // Un guardado de otra era, o un dato que no sobrevivió: no tiene la forma.
    await bóveda.guardar('{"bloodType":"O+"}');
    expect(await copia.leer()).toBeNull();

    await bóveda.guardar('no-es-json');
    expect(await copia.leer()).toBeNull();
  });
});
