import { CLAVES, type Almacen } from '../almacen/almacen';
import type { AlmacenSecretos } from './puertoSecretos';

/**
 * Sesión del familiar/cuidador (S1 del binario familiar): NO reusa la forma
 * del adulto mayor `{token, seniorId, timezone}`, ni su metadato en MMKV, ni
 * el par de llaves del Keystore. El token va a la bóveda del servicio
 * `acompanamiento.sesion-familiar` (adaptador compartido, llaves separadas);
 * el metadato no sensible (id, correo, nombre) queda en MMKV bajo
 * `CLAVES.sesionFamiliar`. Poner el JWT del cuidador en MMKV a secas sería
 * exactamente lo que RG-3 prohíbe.
 */
export interface UsuarioFamiliar {
  id: string;
  email: string;
  fullName: string;
}

export interface SesionFamiliar {
  token: string;
  usuario: UsuarioFamiliar;
}

interface MetaFamiliar {
  id: string;
  email: string;
  fullName: string;
}

/**
 * El metadato aceptado es estricto: tres campos, tres cadenas. Cualquier otra
 * forma (un metadato corrupto, uno de otra era, uno con campos de más) se
 * rechaza: no se inventa una sesión sobre datos que no se entienden.
 */
function metaFamiliarDe(crudo: string | null): MetaFamiliar | null {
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
  if (Object.keys(metadato).length !== 3) {
    return null;
  }
  const id = metadato.id;
  const email = metadato.email;
  const fullName = metadato.fullName;
  if (typeof id !== 'string' || typeof email !== 'string' || typeof fullName !== 'string') {
    return null;
  }
  return { id, email, fullName };
}

/**
 * Guarda la sesión tras el login: token a la bóveda (Keystore), usuario a
 * MMKV. Nada queda a medias: secretos primero y metadato después, de modo
 * que ninguna escritura fallida deje un metadato que miente sin token.
 */
export async function fijarSesionFamiliar(
  almacen: Almacen,
  secretos: AlmacenSecretos,
  sesion: SesionFamiliar,
): Promise<void> {
  await secretos.guardar(sesion.token);
  // El metadato es estricto: tres campos canónicos. Un `role` extra que el
  // servidor mando en la respuesta del login no se cuela en el metadato.
  const metadato: MetaFamiliar = {
    id: sesion.usuario.id,
    email: sesion.usuario.email,
    fullName: sesion.usuario.fullName,
  };
  almacen.escribir(CLAVES.sesionFamiliar, JSON.stringify(metadato));
}

/**
 * Lectura única del arranque (S2): es asíncrona y ocurre una sola vez al
 * abrir la app; con sesión a medias se limpia en vez de servirse, para no
 * dejar colgando un token huérfano o un metadato que no se sostiene.
 */
export async function servirSesionFamiliar(
  almacen: Almacen,
  secretos: AlmacenSecretos,
): Promise<SesionFamiliar | null> {
  const metadato = metaFamiliarDe(almacen.leer(CLAVES.sesionFamiliar));
  if (metadato === null) {
    if ((await secretos.leer()) !== null) {
      await secretos.borrar();
    }
    almacen.borrar(CLAVES.sesionFamiliar);
    return null;
  }
  const token = await secretos.leer();
  if (token === null) {
    almacen.borrar(CLAVES.sesionFamiliar);
    return null;
  }
  return { token, usuario: metadato };
}

/**
 * Cerrar sesión es del cliente (S3): el contrato no define endpoint de
 * logout. Borra la bóveda y el metadato; el JWT del servidor sigue válido
 * hasta su `exp` (la única invalidación real del servidor es el `sv` del
 * reset). Se borra de una vez y no falla sin nada guardado.
 */
export async function quitarSesionFamiliar(
  almacen: Almacen,
  secretos: AlmacenSecretos,
): Promise<void> {
  await secretos.borrar();
  almacen.borrar(CLAVES.sesionFamiliar);
}
