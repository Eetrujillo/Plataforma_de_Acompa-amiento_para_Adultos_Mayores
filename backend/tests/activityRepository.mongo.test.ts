/**
 * HU-013/T3 — pines de persistencia del adaptador de actividades contra MongoDB
 * REAL. Un doble en memoria no ve ni el índice compuesto ni la forma exacta del
 * documento que la rutina de HU-018 va a leer.
 *
 * Reglas del arnés (las mismas de HU-004/HU-005):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu013-` y se limpia al final.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, disconnect, type Mongoose } from 'mongoose';

import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import {
  ACTIVITY_STATUSES,
  createActivity,
  resolveScheduledAt,
} from '../src/modules/activities/domain/activity.ts';
import type { ActivityCreateInput } from '../src/modules/activities/domain/activity.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu013-';
const NOW = new Date('2026-11-05T20:41:00.000Z');
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439013';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';

function extractDbName(url: string): string | null {
  try {
    const parsed = new URL(url);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    return dbName === '' ? null : dbName;
  } catch {
    return null;
  }
}

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`.
 */
function isolatedUrl(url: string): string {
  const parsed = new URL(url);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  parsed.pathname = `/${dbName}-activities`;
  return parsed.toString();
}

const ACTIVITIES_MONGO_URL = MONGO_URL === '' ? '' : isolatedUrl(MONGO_URL);

/**
 * R3-001: el guard del arnés vive en UN solo lugar y lo consultan los dos
 * caminos: el pin, antes de correr, y la limpieza, antes de borrar. Si el guard
 * rechaza el `MONGO_URL` configurado, la limpieza no puede conectarse ni
 * dropear la base derivada: era la forma de esquivar el propio guard.
 */
export function guardAcceptsUrl(url: string): boolean {
  if (url === '') return false;
  const dbName = extractDbName(url);
  return dbName !== null && dbName.startsWith('chk-');
}

const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

function mongoTest(name: string, body: () => Promise<void>): void {
  test(name, async (t) => {
    if (MONGO_URL === '') {
      t.skip('MONGO_URL no está definida: este pin exige Mongo real');
      return;
    }
    if (!GUARD_ACCEPTS) {
      throw new Error(
        `El arnés se niega a correr contra la base "${extractDbName(MONGO_URL) ?? 'desconocida'}" de ` +
          'MONGO_URL: sólo bases de prueba cuyo nombre empiece con chk- (mearn_db está fuera de límites)',
      );
    }
    await body();
  });
}

let connecting: Promise<Mongoose> | null = null;

function db(): Promise<Mongoose> {
  if (connecting === null) {
    connecting = (async () => {
      const connection = await connect(ACTIVITIES_MONGO_URL);
      // El índice compuesto es sujeto de un pin: hay que construirlo.
      await ActivityModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await ActivityModel.deleteMany({ title: { $regex: `^${TITLE_PREFIX}` } });
}

/** La hora de pared resuelta, sin `!`: si es null el pin tiene que fallar acá. */
function instant(localDateTime: string, timezone: string): Date {
  const resolved = resolveScheduledAt(localDateTime, timezone);
  assert.ok(resolved !== null, `la hora de pared "${localDateTime}" de ${timezone} debería existir`);
  return resolved;
}

function input(label: string, overrides: Partial<ActivityCreateInput> = {}): ActivityCreateInput {
  return {
    seniorId: SENIOR_ID,
    title: `${TITLE_PREFIX}${label}`,
    scheduledAt: instant('2026-03-14T08:30', 'America/Bogota'),
    timezone: 'America/Bogota',
    createdBy: CAREGIVER_ID,
    clock: { now: () => NOW },
    ...overrides,
  };
}

/** La forma cruda del documento, para comparar contra lo que el adaptador devuelve. */
interface PersistedActivity {
  _id: { toString(): string };
  seniorId: { toString(): string };
  title: string;
  scheduledAt: Date;
  timezone: string;
  status: string;
  createdBy: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
}

after(async () => {
  // R3-001: la limpieza consulta el MISMO guard que los pines. Antes miraba sólo
  // `MONGO_URL === ''`, así que un `MONGO_URL` mal apuntado hacía fallar cada pin
  // cerrado y aun así conectaba y dropeaba la base derivada.
  if (!GUARD_ACCEPTS) return;
  await clean();
  const connection = await db();
  await connection.connection.db?.dropDatabase();
  await disconnect();
});

// R3-001: la regresión era la divergencia entre los dos caminos —los pines
// preguntaban y la limpieza no—, así que se pinea la predica que ahora
// comparten, con la base real fuera de límites entre los casos.
test('R3-001: la limpieza sólo acepta la base que el guard acepta', () => {
  assert.equal(guardAcceptsUrl('mongodb://127.0.0.1:4301/chk-hu013-activities'), true);
  assert.equal(guardAcceptsUrl('mongodb://127.0.0.1:4301/mearn_db'), false);
  assert.equal(guardAcceptsUrl('mongodb://127.0.0.1:4301/prod'), false);
  assert.equal(guardAcceptsUrl(''), false);
});

// S7/S14 — el instante UTC y el snapshot de la zona se guardan juntos.
mongoTest('create persiste el instante UTC y el snapshot de la zona del perfil', async () => {
  await clean();
  const repo = createMongooseActivityRepository();

  const created = await repo.create(createActivity(input('caminata')));

  assert.equal(created.title, `${TITLE_PREFIX}caminata`);
  assert.equal(created.seniorId, SENIOR_ID);
  assert.equal(created.createdBy, CAREGIVER_ID);
  assert.equal(created.status, 'PENDING_APPROVAL');
  assert.equal(created.timezone, 'America/Bogota');
  assert.equal(created.scheduledAt.toISOString(), '2026-03-14T13:30:00.000Z');
  assert.equal(created.createdAt.toISOString(), NOW.toISOString());
  assert.equal(created.updatedAt.toISOString(), NOW.toISOString());

  // La base guarda una `Date`, nunca el texto de la hora de pared.
  const stored = await ActivityModel.findById(created.id).lean<PersistedActivity>();
  assert.ok(stored !== null);
  assert.ok(stored.scheduledAt instanceof Date);
  assert.equal(stored.scheduledAt.toISOString(), '2026-03-14T13:30:00.000Z');
  assert.equal(stored.timezone, 'America/Bogota');
  assert.equal(stored.status, 'PENDING_APPROVAL');
  // El reloj inyectado del dominio manda: el `timestamps` de Mongoose no lo pisa.
  assert.equal(stored.createdAt.toISOString(), NOW.toISOString());
  assert.equal(stored.updatedAt.toISOString(), NOW.toISOString());
});

// S1/S7 — el mismo texto en dos perfiles de zona distinta son dos instantes.
mongoTest('el mismo texto de hora de pared guarda instantes distintos según la zona', async () => {
  await clean();
  const repo = createMongooseActivityRepository();

  const bogota = await repo.create(createActivity(input('bogota')));
  const madrid = await repo.create(
    createActivity(
      input('madrid', {
        seniorId: OTHER_SENIOR_ID,
        timezone: 'Europe/Madrid',
        scheduledAt: instant('2026-03-14T08:30', 'Europe/Madrid'),
      }),
    ),
  );

  assert.notEqual(bogota.id, madrid.id);
  assert.equal(bogota.scheduledAt.toISOString(), '2026-03-14T13:30:00.000Z');
  assert.equal(madrid.scheduledAt.toISOString(), '2026-03-14T07:30:00.000Z');
  assert.equal(bogota.timezone, 'America/Bogota');
  assert.equal(madrid.timezone, 'Europe/Madrid');

  const stored = await ActivityModel.find({
    _id: { $in: [bogota.id, madrid.id] },
  }).lean<PersistedActivity[]>();
  assert.deepEqual(
    stored.map((doc) => doc.scheduledAt.toISOString()).sort(),
    ['2026-03-14T07:30:00.000Z', '2026-03-14T13:30:00.000Z'],
  );
});

// S13/S14 — el modelo es la otra mitad de la enumeración cerrada.
mongoTest('el modelo nace en PENDING_APPROVAL y su enum es el del dominio', async () => {
  await clean();

  const statusPath = ActivityModel.schema.path('status') as unknown as {
    enumValues: readonly string[];
  };
  assert.deepEqual([...statusPath.enumValues], [...ACTIVITY_STATUSES]);

  // Sin `status` en la escritura, la base aplica el default del modelo.
  const stored = await ActivityModel.create({
    seniorId: SENIOR_ID,
    title: `${TITLE_PREFIX}sin-estado`,
    scheduledAt: instant('2026-03-15T08:30', 'America/Bogota'),
    timezone: 'America/Bogota',
    createdBy: CAREGIVER_ID,
  });
  assert.equal(stored.status, 'PENDING_APPROVAL');
  const raw = await ActivityModel.findById(stored._id).lean<PersistedActivity>();
  assert.equal(raw?.status, 'PENDING_APPROVAL');
});

// S14 — el índice que la rutina de HU-018 va a usar.
mongoTest('la colección activities tiene el índice compuesto seniorId + scheduledAt', async () => {
  await db();
  const indexes = await ActivityModel.collection.indexes();
  const compound = indexes.find(
    (index) => Object.keys(index.key).length === 2 && 'seniorId' in index.key,
  );
  assert.ok(compound !== undefined, 'falta el índice { seniorId: 1, scheduledAt: 1 }');
  assert.deepEqual(Object.entries(compound.key), [
    ['seniorId', 1],
    ['scheduledAt', 1],
  ]);
});

// S14 — la consulta por perfil ordenada por hora devuelve las N creadas.
mongoTest('las actividades de un perfil se leen ordenadas por scheduledAt', async () => {
  await clean();
  const repo = createMongooseActivityRepository();

  const later = await repo.create(
    createActivity(
      input('tarde', {
        scheduledAt: instant('2026-03-15T18:00', 'America/Bogota'),
      }),
    ),
  );
  const earlier = await repo.create(
    createActivity(
      input('temprano', {
        scheduledAt: instant('2026-03-13T07:00', 'America/Bogota'),
      }),
    ),
  );

  const stored = await ActivityModel.find({ seniorId: SENIOR_ID })
    .sort({ scheduledAt: 1 })
    .lean<PersistedActivity[]>();

  assert.deepEqual(
    stored.map((doc) => doc._id.toString()),
    [earlier.id, later.id],
  );
  assert.equal(stored[0]?.scheduledAt.toISOString(), '2026-03-13T12:00:00.000Z');
  assert.equal(stored[1]?.scheduledAt.toISOString(), '2026-03-15T23:00:00.000Z');
});
