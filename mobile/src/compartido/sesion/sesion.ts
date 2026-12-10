import { CLAVES, type Almacen } from '../almacen/almacen';
import type { AlmacenSecretos } from './puertoSecretos';

/**
 * Bóveda anexa (P15 S4): un almacén cuyo contenido vive y muere con el
 * vínculo (p.ej. la ficha médica cacheada). Al quedar sin sesión se limpia
 * junto con la sesión: nunca queda huérfana.
 */
export type BovedaAnexa = AlmacenSecretos;

async function limpiarAnexas(anexas: ReadonlyArray<AlmacenSecretos>): Promise<void> {
  for (const anexa of anexas) {
    await anexa.borrar();
  }
}

/**
 * Sesión del adulto mayor (S5): el **token** va al almacén de secretos
 * respaldado por el Keystore —nunca a MMKV a secas, que es la deuda que HU-018
 * declaró y esta tarea paga—. El metadato no sensible (`seniorId`,
 * `timezone`) queda en MMKV porque el cliente lo necesita en claro para framer
 * la ruta de la rutina y resolver el día.
 *
 * La lectura es asíncrona y ocurre una vez al abrir la app: «sin vínculo» se
 * decide sólo cuando la lectura termina, no antes (S5). Y nunca queda media
 * sesión: o compone, o limpia.
 */
export interface SesionSenior {
  seniorId: string;
  timezone: string;
  token: string;
}

interface MetaSesion {
  seniorId: string;
  timezone: string;
}

/**
 * El metadato aceptado es estricto: dos campos, dos cadenas. Un metadato de la
 * era pre-HU-009 —que guardaba el token junto al metadato en MMKV— se rechaza:
 * ese formato ya no es válido y hay que retirarlo.
 */
function metaDe(crudo: string | null): MetaSesion | null {
  if (crudo === null) {
    return null;
  }
  let valor: unknown;
  try {
    valor = JSON.parse(crudo) as unknown;
  } catch {
    return null;
  }
  if (typeof valor !== 'object' || valor === null) {
    return null;
  }
  const metadato = valor as Record<string, unknown>;
  if (Object.keys(metadato).length !== 2) {
    return null;
  }
  const seniorId = metadato.seniorId;
  const timezone = metadato.timezone;
  if (typeof seniorId !== 'string' || typeof timezone !== 'string') {
    return null;
  }
  return { seniorId, timezone };
}

/**
 * Guarda la sesión del canje: token al Keystore, metadato a MMKV (S5). No se
 * escribe nada si algún almacén falla: el orden es secretos primero, metadato
 * después, de modo que sin el token no queda un metadato que mienta
 * («tengo perfil, no tengo nada que lo sostiene»).
 */
export async function fijarSesion(
  almacen: Almacen,
  secretos: AlmacenSecretos,
  sesion: { token: string; seniorId: string; timezone: string },
): Promise<void> {
  await secretos.guardar(sesion.token);
  const metadato: MetaSesion = { seniorId: sesion.seniorId, timezone: sesion.timezone };
  almacen.escribir(CLAVES.sesionSenior, JSON.stringify(metadato));
}

/**
 * Lectura única del arranque (S5). Devuelve la sesión compuesta, o `null`
 * cuando no hay vínculo —o cuando el par token/metadato quedó a medias, que
 * entonces limpia lo que le sobra para no dejar nada colgado—. Las bóvedas
 * anexas cargan y mueren con el vínculo: sin sesión, se limpian (P15 S4).
 */
export async function servirSesion(
  almacen: Almacen,
  secretos: AlmacenSecretos,
  anexas: ReadonlyArray<AlmacenSecretos> = [],
): Promise<SesionSenior | null> {
  const metadato = metaDe(almacen.leer(CLAVES.sesionSenior));
  if (metadato === null) {
    // Sin metadato válido no hay sesión. Se limpia el par entero: así nada
    // queda colgando (un token huérfano, o un metadato de la era sin Keystore
    // que guardaba el token en claro junto al metadato), y con él cualquier
    // dato que dependía del vínculo (la ficha médica cacheada, S4).
    const tokenHuerfano = await secretos.leer();
    if (tokenHuerfano !== null) {
      await secretos.borrar();
    }
    await limpiarAnexas(anexas);
    almacen.borrar(CLAVES.sesionSenior);
    return null;
  }
  const token = await secretos.leer();
  if (token === null) {
    // Metadato sin token: media sesión. No se sirve: se limpia, y con ella
    // no queda nada del vínculo colgando (incluida la ficha médica, S4).
    await limpiarAnexas(anexas);
    almacen.borrar(CLAVES.sesionSenior);
    return null;
  }
  return { ...metadato, token };
}

/** Retira la sesión entera: el adulto queda sin vínculo y sin media sesión. */
export async function quitarSesion(
  almacen: Almacen,
  secretos: AlmacenSecretos,
  anexas: ReadonlyArray<AlmacenSecretos> = [],
): Promise<void> {
  await secretos.borrar();
  await limpiarAnexas(anexas);
  almacen.borrar(CLAVES.sesionSenior);
}
