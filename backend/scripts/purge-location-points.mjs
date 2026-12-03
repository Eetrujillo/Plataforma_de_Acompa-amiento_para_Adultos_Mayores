#!/usr/bin/env node
/**
 * HU-027/S5, D1 — la purga a 30 días de los puntos de seguimiento, como job
 * EXPLÍCITO fuera del proceso: el proyecto no tiene scheduler (HU-022), así
 * que un cron externo dispara este script (idempotente, conecta una sola
 * vez) y el backend no esconde barridos.
 *
 * La regla es la del caso de uso `PurgeLocationPoints`
 * (`backend/src/modules/location/application/PurgeLocationPoints.ts`):
 * borra los puntos de `locationpoints` cuya `capturedAt` —la fecha del
 * CLIENTE, la misma que juzga la ventana de RecordLocation (S3)— sea
 * ESTRICTAMENTE anterior a `now - LOCATION_RETENTION_DAYS` (30 días); un
 * punto capturado EXACTAMENTE en el corte sobrevive. La constante vive en
 * el dominio TypeScript; acá se copia el número citando su fuente, porque
 * un `.mjs` no puede importar el TS: si el plazo cambia algún día, cambia
 * en ambos lados y el pin S5 del arnés (`tests/purgeLocationPoints.test.ts`)
 * lo detecta con el borde de 30 días.
 *
 * C8: la ubicación de una alerta SOS no es un punto de seguimiento — vive
 * con la alerta en `sosalerts` y se borra CON la alerta. Este script no la
 * mira aunque la alerta sea más vieja que el corte.
 *
 * Falla cerrado a propósito (la misma forma de `drop-chk-dbs.mjs`):
 *   - exige `MONGO_URL` (se niega con una vacía);
 *   - sin `--apply` NO borra nada: imprime el plan;
 *   - se niega contra un host que no sea local sin `--force`.
 *
 * Uso:
 *   MONGO_URL='mongodb://127.0.0.1:4301/meoserver?directConnection=true' \
 *     node scripts/purge-location-points.mjs            # plan (dry-run)
 *   MONGO_URL=... node scripts/purge-location-points.mjs --apply   # ejecuta
 */
import mongoose from 'mongoose';

/** S5/C7 — la retención, con su ÚNICA fuente citada (locationRetention.ts). */
const LOCATION_RETENTION_DAYS = 30;
const PURGE_MS = LOCATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  return {
    apply: argv.includes('--apply'),
    force: argv.includes('--force'),
  };
}

/**
 * El cuerpo del job, EXPORTADO: el arnés lo ejercita por acá (dry-run y
 * apply), nunca por un proceso hijo. `now` es inyectable para que el test
 * fije el corte; en producción es el reloj del host — la purga no promete
 * horarios exactos, una pasada diaria es más que bastante.
 *
 * Conecta A LO SUMO UNA vez a `mongoUrl` (S5: el job es idempotente) y
 * devuelve el plan (con el resultado del borrado cuando `apply` es verdad).
 * El filtro es el MISMO del caso de uso: estricto, por `capturedAt`, sobre
 * TODOS los perfiles; `sosalerts` no entra nunca (C8).
 */
export async function purgeLocationPoints({ mongoUrl, apply = false, now = new Date() } = {}) {
  if (typeof mongoUrl !== 'string' || mongoUrl === '') {
    throw new Error('MONGO_URL no está definida.');
  }
  const cutoff = new Date(now.getTime() - PURGE_MS);
  const connection = await mongoose.connect(mongoUrl, { serverSelectionTimeoutMS: 5_000 });
  try {
    const points = connection.connection.db.collection('locationpoints');
    const total = await points.countDocuments();
    const due = await points.countDocuments({ capturedAt: { $lt: cutoff } });
    let deleted = 0;
    if (apply) {
      deleted = (await points.deleteMany({ capturedAt: { $lt: cutoff } })).deletedCount ?? 0;
    }
    // `cutoff` sale ISO-8601: es un dato para consumir/imprimir, no un Date
    // que sobreviva serializaciones.
    return { applied: apply, cutoff: cutoff.toISOString(), total, due, deleted };
  } finally {
    await mongoose.disconnect();
  }
}

/**
 * R3-001/R4-PURGE-URI de la revisión del round: el `MONGO_URL` de un replica set
 * NO es una URL de WHATWG —varios hosts separados por comas, y `new URL()` los
 * rechaza—, así que el contrato se valida por el ESQUEMA y los hosts se extraen a
 * mano. Con `new URL()` un despliegue en replica set —el del compose y el de
 * producción— moría al arrancar y la retención no corría nunca.
 */
export function parseMongoUrl(raw) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (url === '') throw new Error('MONGO_URL no está definida.');
  const scheme = /^(mongodb(?:\+srv)?):\/\//.exec(url);
  if (scheme === null) throw new Error('MONGO_URL no es una URI de MongoDB.');
  // Hosts: lo que va entre `//` y el primer `/` o `?`, sin credenciales ni puerto.
  const afterScheme = url.slice(scheme[0].length);
  const authority = afterScheme.split(/[/?]/)[0] ?? '';
  const hostPart = authority.includes('@')
    ? authority.slice(authority.lastIndexOf('@') + 1)
    : authority;
  const hosts = hostPart
    .split(',')
    .map((host) => (host.trim().replace(/^\[|\]$/g, '').split(':')[0] ?? '').trim())
    .filter((host) => host !== '');
  if (hosts.length === 0) throw new Error('MONGO_URL no es una URI de MongoDB.');
  return { url, hosts };
}

/** La cara de línea de comandos: imprime el plan o el conteo, falla cerrado. */
async function main() {
  const { apply, force } = parseArgs(process.argv.slice(2));
  const url = process.env.MONGO_URL ?? '';
  let parsed;
  try {
    parsed = parseMongoUrl(url);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
  const remoteHost = parsed.hosts.find((host) => !LOOPBACK.has(host));
  if (remoteHost !== undefined && !force) {
    fail(`el host "${remoteHost}" no es local: pasá --force si de verdad querés tocarlo.`);
  }

  const result = await purgeLocationPoints({ mongoUrl: url, apply });
  if (apply) {
    console.log(
      `borrados  ${result.deleted} punto(s) de locationpoints ` +
        `(capturedAt < ${result.cutoff}).`,
    );
  } else {
    console.log(
      `planeada  la purga borraría ${result.due} punto(s) de ${result.total} en locationpoints ` +
        `(capturedAt < ${result.cutoff}).`,
    );
    console.log('\nNada se borró: pasá --apply para ejecutarla.');
  }
}

/**
 * El test importa la función exportada; `main()` corre sólo cuando el
 * archivo es el ENTRY del proceso (la misma poda que un script `node` disco).
 */
const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    await main();
  } catch (error) {
    fail(`la purga falló: ${error instanceof Error ? error.message : String(error)}`);
  }
}
