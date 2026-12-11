import { fijarSesion, quitarSesion, servirSesion } from '../sesion';
import {
  crearAlmacenSecretosEnMemoria,
  type AlmacenSecretos,
} from '../puertoSecretos';
import { crearAlmacenEnMemoria, CLAVES, type Almacen } from '../../almacen/almacen';

/**
 * HU-025 S4: la ficha médica cacheada vive en su propia bóveda del Keystore
 * (ver `adaptadorKeychain.ts`) y viaja CON EL VÍNCULO: cuando la sesión del
 * adulto desaparece —desvinculación, canje a medias, metadato roto— la ficha
 * se borra en el mismo tirón. La bóveda anexa es opcional: las llamadas de
 * dos argumentos de siempre quedan intactas.
 */

const METADATO = {
  token: 'jwt-del-adulto',
  seniorId: '507f1f77bcf86cd799439011',
  timezone: 'America/Bogota',
};

function escenario() {
  const almacen: Almacen = crearAlmacenEnMemoria();
  const secretos: AlmacenSecretos = crearAlmacenSecretosEnMemoria();
  const bovedaFicha: AlmacenSecretos = crearAlmacenSecretosEnMemoria();
  return { almacen, secretos, bovedaFicha };
}

async function conFichaGuardada(bovedaFicha: AlmacenSecretos): Promise<void> {
  await bovedaFicha.guardar('{"bloodType":"O+","allergies":[],"conditions":[],"medications":[],"emergencyContact":null}');
}

describe('servirSesion con bóveda anexa · la ficha viaja con el vínculo (S4)', () => {
  it('sesión completa: la ficha sigue guardada después de leer la sesión', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();
    await fijarSesion(almacen, secretos, METADATO);
    await conFichaGuardada(bovedaFicha);

    const sesion = await servirSesion(almacen, secretos, [bovedaFicha]);

    expect(sesion).toEqual({
      token: 'jwt-del-adulto',
      seniorId: '507f1f77bcf86cd799439011',
      timezone: 'America/Bogota',
    });
    expect(await bovedaFicha.leer()).not.toBeNull();
  });

  it('canje a medias (metadato sin token): la ficha NO queda huérfana', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();
    await fijarSesion(almacen, secretos, METADATO);
    await conFichaGuardada(bovedaFicha);
    await secretos.borrar();

    expect(await servirSesion(almacen, secretos, [bovedaFicha])).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
    expect(await bovedaFicha.leer()).toBeNull();
  });

  it('metadato roto: la ficha también se limpia con el par entero', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();
    await fijarSesion(almacen, secretos, METADATO);
    await conFichaGuardada(bovedaFicha);
    almacen.escribir(CLAVES.sesionSenior, 'no-es-un-metadato');

    expect(await servirSesion(almacen, secretos, [bovedaFicha])).toBeNull();
    expect(await secretos.leer()).toBeNull();
    expect(await bovedaFicha.leer()).toBeNull();
  });

  it('sin vínculo nunca habido y bóveda sin ficha: nada que tocar, igual que siempre', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();

    expect(await servirSesion(almacen, secretos, [bovedaFicha])).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
    expect(await secretos.leer()).toBeNull();
    expect(await bovedaFicha.leer()).toBeNull();
  });

  it('las llamadas de dos argumentos no recibieron bóvedas: no limpian nada que no sea su sesión', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();
    await fijarSesion(almacen, secretos, METADATO);
    await secretos.borrar();
    await conFichaGuardada(bovedaFicha);

    // La sesión vieja se retira; la ficha queda en SU bóveda — sólo la
    // composición (la llamada con anexas) la baja con el vínculo.
    expect(await servirSesion(almacen, secretos)).toBeNull();
    expect(await bovedaFicha.leer()).not.toBeNull();
  });
});

describe('quitarSesion con bóveda anexa · desvincular borra la ficha (S4)', () => {
  it('la ficha se va junto con el token y el metadato', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();
    await fijarSesion(almacen, secretos, METADATO);
    await conFichaGuardada(bovedaFicha);

    await quitarSesion(almacen, secretos, [bovedaFicha]);

    expect(await secretos.leer()).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
    expect(await bovedaFicha.leer()).toBeNull();
  });

  it('la ficha se va junto con el token y el metadato (dos argumentos intactos)', async () => {
    const { almacen, secretos, bovedaFicha } = escenario();
    await fijarSesion(almacen, secretos, METADATO);
    await conFichaGuardada(bovedaFicha);

    await quitarSesion(almacen, secretos);

    expect(await secretos.leer()).toBeNull();
    expect(almacen.leer(CLAVES.sesionSenior)).toBeNull();
    // Sin anexas la llamada no las conoce: el resto queda a cargo del que compone.
    expect(await bovedaFicha.leer()).not.toBeNull();
  });
});
