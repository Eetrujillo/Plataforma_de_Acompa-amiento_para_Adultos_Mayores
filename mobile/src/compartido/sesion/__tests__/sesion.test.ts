import {
  fijarSesion,
  servirSesion,
  quitarSesion,
} from '../sesion';
import {
  crearAlmacenSecretosEnMemoria,
  type AlmacenSecretos,
} from '../puertoSecretos';
import {
  crearAlmacenEnMemoria,
  CLAVES,
  type Almacen,
} from '../../almacen/almacen';

/**
 * S5: el token va a un almacén respaldado por el Keystore, no a MMKV a secas.
 * El metadato no sensible (seniorId, timezone) sí puede quedar en MMKV. No se
 * deja nunca una mitad de sesión: o compone, o queda limpio.
 */
describe('sesión del adulto mayor · token en el Keystore, metadato en MMKV (S5)', () => {
  it('fijarSesion guarda el token SÓLO en el almacén de secretos, sin copia en MMKV', async () => {
    const almacen: Almacen = crearAlmacenEnMemoria();
    const secretos: AlmacenSecretos = crearAlmacenSecretosEnMemoria();

    await fijarSesion(almacen, secretos, {
      token: 'jwt-en-claro-no-en-mmkv',
      seniorId: '507f1f77bcf86cd799439011',
      timezone: 'America/Bogota',
    });

    expect(await secretos.leer()).toBe('jwt-en-claro-no-en-mmkv');
    const crudo = almacen.leer(CLAVES.sesionSenior);
    expect(crudo).not.toBeNull();
    expect(crudo).not.toContain('jwt-en-claro-no-en-mmkv');
    expect(JSON.parse(crudo as string)).toEqual({
      seniorId: '507f1f77bcf86cd799439011',
      timezone: 'America/Bogota',
    });
  });

  it('servirSesion compone el token y el metadato cuando los dos existen', async () => {
    const almacen = crearAlmacenEnMemoria();
    const secretos = crearAlmacenSecretosEnMemoria();
    await fijarSesion(almacen, secretos, {
      token: 'jwt-solo-de-prueba',
      seniorId: 'senior-1',
      timezone: 'America/Bogota',
    });

    const sesion = await servirSesion(almacen, secretos);
    expect(sesion).toEqual({
      token: 'jwt-solo-de-prueba',
      seniorId: 'senior-1',
      timezone: 'America/Bogota',
    });
  });

  it('sin vínculo todavía devuelve null sin tocar nada', async () => {
    const almacen = crearAlmacenEnMemoria();
    const secretos = crearAlmacenSecretosEnMemoria();

    expect(await servirSesion(almacen, secretos)).toBeNull();
  });

  it('no deja media sesión: metadato sin token (canje a medias) vuelve null y limpia el metadato', async () => {
    const almacen = crearAlmacenEnMemoria();
    const secretos = crearAlmacenSecretosEnMemoria();
    await fijarSesion(almacen, secretos, {
      token: 'jwt',
      seniorId: 'senior-1',
      timezone: 'America/Bogota',
    });
    await secretos.borrar();

    expect(await servirSesion(almacen, secretos)).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
  });

  it('no deja media sesión: token sin metadato vuelve null y borra el token huérfano', async () => {
    const almacen = crearAlmacenEnMemoria();
    const secretos = crearAlmacenSecretosEnMemoria();
    await secretos.guardar('jwt-huerfano');

    expect(await servirSesion(almacen, secretos)).toBeNull();
    expect(await secretos.leer()).toBeNull();
  });

  it('un metadato corrupto (o con token de la era sin Keystore) se trata como sin sesión y lo limpia', async () => {
    const almacen = crearAlmacenEnMemoria();
    const secretos = crearAlmacenSecretosEnMemoria();
    await secretos.guardar('jwt');
    // Era pre-HU-009: el token viajaba junto al metadato en MMKV (S5 lo retira).
    almacen.escribir(CLAVES.sesionSenior, JSON.stringify({ seniorId: 's', timezone: 'z', token: 'jwt-viejo' }));

    expect(await servirSesion(almacen, secretos)).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
    expect(await secretos.leer()).toBeNull();

    const roto = crearAlmacenEnMemoria({ [CLAVES.sesionSenior]: '{no es json' });
    expect(await servirSesion(roto, crearAlmacenSecretosEnMemoria())).toBeNull();
    expect(roto.leer(CLAVES.sesionSenior)).toBeNull();
  });

  it('quitarSesion limpia de una vez el token y el metadato', async () => {
    const almacen = crearAlmacenEnMemoria();
    const secretos = crearAlmacenSecretosEnMemoria();
    await fijarSesion(almacen, secretos, {
      token: 'jwt',
      seniorId: 's',
      timezone: 'America/Bogota',
    });

    await quitarSesion(almacen, secretos);

    expect(await secretos.leer()).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
  });
});
