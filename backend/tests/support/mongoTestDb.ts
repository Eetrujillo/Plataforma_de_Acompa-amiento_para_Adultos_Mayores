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
