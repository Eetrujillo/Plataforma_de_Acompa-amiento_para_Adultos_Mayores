/**
 * El guard de las bases de prueba, en un solo lugar (HU-013).
 *
 * Nació de dos findings del refutador sobre `activitiesAuth.mongo.test.ts`,
 * `R3-001` (WARNING) y `R1-001` (CRITICAL, refutado): la derivación decodificaba
 * el path y lo volvía a asignar sin normalizarlo, así que un `MONGO_URL` con
 * barras o con barra final pasaba el guard y la base que después se borraba no
 * era la que el guard había validado. La regla es una sola: **un segmento**, y
 * que ese segmento empiece con `chk-`.
 *
 * Lo consultan los dos caminos de un archivo `.mongo.test.ts`: el pin, antes de
 * correr, y la limpieza, antes de borrar.
 */

import mongoose, { connect, disconnect } from 'mongoose';

/**
 * El nombre de base de una URL de Mongo, normalizado a UN segmento, o `null` si
 * la URL está vacía, no parsea, el `%`-encoding no decodifica, o el path tiene
 * más de un segmento (incluida una barra final).
 */
export function testDbSegment(url: string): string | null {
  if (url === '') return null;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const segment = decoded.replace(/^\/+/, '').replace(/\/+$/, '');
  if (segment === '') return null;
  if (segment.includes('/')) return null;
  return segment;
}

/** El guard: sólo una base de un segmento que empiece con `chk-`. */
export function guardAcceptsUrl(url: string): boolean {
  const segment = testDbSegment(url);
  return segment !== null && segment.startsWith('chk-');
}

/**
 * La URL aislada de un archivo: la MISMA base validada, con un sufijo propio.
 * Devuelve `null` cuando el guard rechaza la configuración, así el archivo no
 * puede conectar ni borrar nada por su cuenta.
 */
export function isolatedUrl(url: string, suffix: string): string | null {
  if (!guardAcceptsUrl(url)) return null;
  const segment = testDbSegment(url);
  if (segment === null) return null;
  const parsed = new URL(url);
  parsed.pathname = `/${segment}${suffix}`;
  return parsed.toString();
}

/**
 * S3: el predicado de propiedad del teardown, y la última barrera antes de un
 * `dropDatabase`.
 *
 * Un archivo puede borrar UNA base: la que él mismo derivó. La configurada en
 * `MONGO_URL` es el punto de entrada del humano —compartida entre corridas y
 * entre shards—, así que se puede leer pero nunca borrar. La regla hereda el
 * guard, de modo que una configurada fuera de `chk-` no habilita ningún borrado.
 */
export function mayDropTestDb(configuredUrl: string, targetUrl: string): boolean {
  if (!guardAcceptsUrl(configuredUrl) || !guardAcceptsUrl(targetUrl)) return false;
  const configured = testDbSegment(configuredUrl);
  const target = testDbSegment(targetUrl);
  if (configured === null || target === null) return false;
  const prefix = `${configured}-`;
  // El sufijo tiene que existir: `chk-x-` es la configurada con un guion, no una
  // base derivada.
  return target.startsWith(prefix) && target.length > prefix.length;
}

/**
 * S3: el ÚNICO punto del arnés que borra una base de prueba.
 *
 * Conecta, confirma contra la conexión viva que la base abierta es exactamente
 * la derivada que el predicado autorizó, borra y cierra. Si la conexión quedó
 * apuntando a otra base —una `after` anterior que no cerró— **no borra**: informa
 * `false` en vez de dropear la base equivocada. Un teardown que falla cerrado deja
 * basura; uno que falla abierto borra datos ajenos.
 *
 * La conexión viva se mira ANTES de `connect`: en mongoose v8, abrir otra cadena
 * sobre una conexión activa lanza `Can't call openUri() on an active connection
 * with different connection strings`, y un teardown que lanza deja el proceso
 * colgado y la base sembrada.
 */
export async function teardownTestDb(
  configuredUrl: string,
  targetUrl: string,
): Promise<boolean> {
  if (!mayDropTestDb(configuredUrl, targetUrl)) return false;
  const target = testDbSegment(targetUrl);
  if (target === null) return false;
  if (mongoose.connection.readyState === 1 && mongoose.connection.db?.databaseName !== target) {
    return false;
  }
  const connection = await connect(targetUrl, { serverSelectionTimeoutMS: 10_000 });
  try {
    if (connection.connection.db?.databaseName !== target) return false;
    await connection.connection.db.dropDatabase();
    return true;
  } finally {
    await disconnect();
  }
}
