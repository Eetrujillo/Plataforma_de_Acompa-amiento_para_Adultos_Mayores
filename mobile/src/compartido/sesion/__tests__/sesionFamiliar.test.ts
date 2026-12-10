import {
  fijarSesionFamiliar,
  servirSesionFamiliar,
  quitarSesionFamiliar,
} from '../sesionFamiliar';
import {
  crearAlmacenSecretosEnMemoria,
  type AlmacenSecretos,
} from '../puertoSecretos';
import {
  crearAlmacenEnMemoria,
  CLAVES,
  type Almacen,
} from '../../almacen/almacen';
import { fijarSesion, servirSesion } from '../sesion';

/**
 * S1 del binario familiar: el cuidador tiene su PROPIA sesión (otra forma,
 * otra bóveda, otra llave de metadato) y comparte el adaptador, no los datos
 * del adulto mayor. S2/S13: la lectura es asíncrona, nunca hay media sesión
 * y el cierre borra la bóveda y el metadato (S3).
 */
const TOKEN = 'jwt-del-cuidador-no-en-mmkv';

const USUARIO = {
  id: '665f0f1c2b3d4e5f60717273',
  email: 'cuidador@example.com',
  fullName: 'Esteban Trujillo',
};

function parDeAlmacenes(): { almacen: Almacen; secretos: AlmacenSecretos } {
  return { almacen: crearAlmacenEnMemoria(), secretos: crearAlmacenSecretosEnMemoria() };
}

describe('sesión del familiar · bóveda propia, metadato propio (S1)', () => {
  it('fijarSesionFamiliar guarda el token SÓLO en la bóveda y el usuario en la llave del familiar', async () => {
    const { almacen, secretos } = parDeAlmacenes();

    await fijarSesionFamiliar(almacen, secretos, { token: TOKEN, usuario: USUARIO });

    expect(await secretos.leer()).toBe(TOKEN);
    const crudo = almacen.leer(CLAVES.sesionFamiliar);
    expect(crudo).not.toBeNull();
    expect(crudo).not.toContain(TOKEN);
    expect(JSON.parse(crudo as string)).toEqual(USUARIO);
    // S1: el metadato del adulto mayor queda intacto e inexistente.
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
  });

  it('servirSesionFamiliar compone token y usuario cuando los dos existen (S2)', async () => {
    const { almacen, secretos } = parDeAlmacenes();
    await fijarSesionFamiliar(almacen, secretos, { token: TOKEN, usuario: USUARIO });

    const sesion = await servirSesionFamiliar(almacen, secretos);
    expect(sesion).toEqual({ token: TOKEN, usuario: USUARIO });
  });

  it('no hay sesión sin metadato: devuelve null y limpia la bóveda (S2)', async () => {
    const { almacen, secretos } = parDeAlmacenes();
    await secretos.guardar(TOKEN);

    expect(await servirSesionFamiliar(almacen, secretos)).toBeNull();
    expect(await secretos.leer()).toBeNull();
    expect(almacen.leer(CLAVES.sesionFamiliar)).toBeNull();
  });

  it('no hay sesión sin token: metadato a medias vuelve null y limpia el metadato (S2)', async () => {
    const { almacen, secretos } = parDeAlmacenes();
    await fijarSesionFamiliar(almacen, secretos, { token: TOKEN, usuario: USUARIO });
    await secretos.borrar();

    expect(await servirSesionFamiliar(almacen, secretos)).toBeNull();
    expect(almacen.leer(CLAVES.sesionFamiliar)).toBeNull();
  });

  it('un metadato corrupto o con forma extra se trata como sin sesión y se limpia (S2)', async () => {
    const { almacen, secretos } = parDeAlmacenes();
    await secretos.guardar(TOKEN);
    almacen.escribir(CLAVES.sesionFamiliar, '{"id":"a","email":"b"}');
    expect(await servirSesionFamiliar(almacen, secretos)).toBeNull();
    expect(almacen.leer(CLAVES.sesionFamiliar)).toBeNull();
    expect(await secretos.leer()).toBeNull();

    const roto = crearAlmacenEnMemoria({ [CLAVES.sesionFamiliar]: '{no es json' });
    expect(await servirSesionFamiliar(roto, crearAlmacenSecretosEnMemoria())).toBeNull();
    expect(roto.leer(CLAVES.sesionFamiliar)).toBeNull();
  });

  it('las dos sesiones conviven en un mismo almacén sin pisarse (S1)', async () => {
    const almacen = crearAlmacenEnMemoria();
    // Dos bóvedas separadas, como en la composición: un servicio por binario.
    const secretosSenior = crearAlmacenSecretosEnMemoria();
    const secretosFamiliar = crearAlmacenSecretosEnMemoria();
    await fijarSesion(almacen, secretosSenior, {
      token: 'jwt-senior',
      seniorId: 'senior-1',
      timezone: 'America/Bogota',
    });
    await fijarSesionFamiliar(almacen, secretosFamiliar, { token: TOKEN, usuario: USUARIO });

    const senior = await servirSesion(almacen, secretosSenior);
    expect(senior).toEqual({
      token: 'jwt-senior',
      seniorId: 'senior-1',
      timezone: 'America/Bogota',
    });
    const familiar = await servirSesionFamiliar(almacen, secretosFamiliar);
    expect(familiar).toEqual({ token: TOKEN, usuario: USUARIO });
    // Y el metadato es una llave distinta, no una sobreescritura.
    expect(CLAVES.sesionFamiliar).not.toBe(CLAVES.sesionSenior);
  });
});

describe('quitarSesionFamiliar · cerrar sesión es del cliente (S3)', () => {
  it('borra la bóveda y el metadato de una vez', async () => {
    const { almacen, secretos } = parDeAlmacenes();
    await fijarSesionFamiliar(almacen, secretos, { token: TOKEN, usuario: USUARIO });

    await quitarSesionFamiliar(almacen, secretos);

    expect(await secretos.leer()).toBeNull();
    expect(almacen.leer(CLAVES.sesionFamiliar)).toBeNull();
  });

  it('es idempotente: sin nada guardado no falla ni deja restos', async () => {
    const { almacen, secretos } = parDeAlmacenes();

    await quitarSesionFamiliar(almacen, secretos);

    expect(await secretos.leer()).toBeNull();
    expect(almacen.leer(CLAVES.sesionFamiliar)).toBeNull();
  });
});
