/**
 * HU-021/T2 — pines de persistencia del adaptador de bitácora contra MongoDB
 * REAL. Un doble en memoria no ve ni el índice compuesto `{ seniorId, date,
 * createdAt }` que la lectura del día de HU-022 va a usar, ni la ausencia del
 * `timestamps` de Mongoose en el documento.
 *
 * Reglas del arnés (las mismas de `activityRepository.mongo.test.ts`):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - El teardown consulta el mismo guard y no corre si este archivo nunca llegó
 *   a conectar.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseLogEntryRepository } from '../src/modules/logbook/infrastructure/MongooseLogEntryRepository.ts';
import { createLogEntry } from '../src/modules/logbook/domain/logEntry.ts';
import { LogEntryModel } from '../src/shared/models/LogEntry.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const CONTENT_PREFIX = 'chk-hu021-';
const NOW = new Date('2026-11-05T20:41:00.000Z');
const LATER = new Date('2026-11-05T20:42:30.000Z');
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439013';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';

/** Cada archivo corre en su propio proceso y aislado: la base deriva del nombre. */
const LOGBOOK_MONGO_URL = isolatedUrl(MONGO_URL, '-logbook') ?? '';
const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

let connectedOnce = false;

function mongoTest(name: string, body: () => Promise<void>): void {
  test(name, async (t) => {
    if (MONGO_URL === '') {
      t.skip('MONGO_URL no está definida: este pin exige Mongo real');
      return;
    }
    if (!GUARD_ACCEPTS) {
      throw new Error(
        `El arnés se niega a correr contra la base "${testDbSegment(MONGO_URL) ?? 'desconocida'}" de ` +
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
      const connection = await connect(LOGBOOK_MONGO_URL);
      connectedOnce = true;
      // El índice compuesto es sujeto de un pin: hay que construirlo.
      await LogEntryModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await LogEntryModel.deleteMany({ content: { $regex: `^${CONTENT_PREFIX}` } });
}

/** La nota de prueba, por el MISMO camino que producción: la fábrica del dominio. */
function content(label: string, overrides: Partial<Parameters<typeof createLogEntry>[0]> = {}) {
  return createLogEntry({
    seniorId: SENIOR_ID,
    date: '2026-03-14',
    timezone: 'America/Bogota',
    content: `${CONTENT_PREFIX}${label}`,
    createdBy: CAREGIVER_ID,
    createdAt: NOW,
    ...overrides,
  });
}

/** La forma cruda del documento, para comparar contra lo que el adaptador devuelve. */
interface PersistedLogEntry {
  _id: { toString(): string };
  seniorId: { toString(): string };
  date: string;
  timezone: string;
  content: string;
  createdBy: { toString(): string };
  createdAt: Date;
  updatedAt?: unknown;
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, LOGBOOK_MONGO_URL);
});

// S6/S3 — el texto del día y el snapshot de la zona se guardan juntos, y el
// createdAt es el reloj del dominio, no el de Mongoose.
mongoTest('create persiste el day como texto, la zona y el createdAt del reloj', async () => {
  await clean();
  const repo = createMongooseLogEntryRepository();

  const created = await repo.create(content('almuerzo'));

  assert.equal(created.content, `${CONTENT_PREFIX}almuerzo`);
  assert.equal(created.seniorId, SENIOR_ID);
  assert.equal(created.createdBy, CAREGIVER_ID);
  assert.equal(created.timezone, 'America/Bogota');
  assert.equal(created.createdAt.toISOString(), NOW.toISOString());

  // La base guarda el día como TEXTO, nunca como Date, y el adaptador
  // escribió createdAt/`_id` explícitos: el `timestamps` de Mongoose no existe.
  const stored = await LogEntryModel.findById(created.id).lean<PersistedLogEntry>();
  assert.ok(stored !== null);
  assert.ok(typeof stored.date === 'string');
  assert.equal(stored.date, '2026-03-14');
  assert.equal(stored.timezone, 'America/Bogota');
  assert.equal(stored.createdAt.toISOString(), NOW.toISOString());
  assert.equal(stored.updatedAt, undefined, 'el modelo no lleva timestamps de Mongoose');
  // El `id` devuelto responde a un ObjectId real de la colección.
  assert.equal(created.id, stored._id.toString());
});

// S6 — dos notas del mismo día en dos perfiles de zona distinta guardan el
// mismo TEXTO de día: el día local es una unidad, no un instante.
mongoTest('el mismo día local guarda el mismo texto en perfiles de distinta zona', async () => {
  await clean();
  const repo = createMongooseLogEntryRepository();

  const bogota = await repo.create(content('bogota'));
  const madrid = await repo.create(
    content('madrid', { seniorId: OTHER_SENIOR_ID, timezone: 'Europe/Madrid' }),
  );

  assert.notEqual(bogota.id, madrid.id);
  assert.equal(bogota.date, '2026-03-14');
  assert.equal(madrid.date, '2026-03-14');
  assert.equal(bogota.timezone, 'America/Bogota');
  assert.equal(madrid.timezone, 'Europe/Madrid');
});

// S4 — el contenido se guarda ya normalizado: la fábrica dejó la regla escrita
// una sola vez y el adaptador no re-normaliza ni re-cuenta.
mongoTest('el contenido guardado es el que la fábrica normalizó, sin reescribirlo', async () => {
  await clean();
  const repo = createMongooseLogEntryRepository();

  const created = await repo.create(content('norma'));
  assert.equal(created.content, `${CONTENT_PREFIX}norma`);
});

// S1 — el índice que la lectura del HU-022 va a usar.
mongoTest('la colección logentries tiene el índice compuesto seniorId + date + createdAt', async () => {
  await db();
  const indexes = await LogEntryModel.collection.indexes();
  const compound = indexes.find(
    (index) =>
      Object.keys(index.key).length === 3 &&
      'seniorId' in index.key &&
      'date' in index.key &&
      'createdAt' in index.key,
  );
  assert.ok(compound !== undefined, 'falta el índice { seniorId: 1, date: 1, createdAt: 1 }');
  assert.deepEqual(Object.entries(compound.key), [
    ['seniorId', 1],
    ['date', 1],
    ['createdAt', 1],
  ]);
});

// S6 — el índice compuesto es el que HU-022 va a usar para leer un día; acá se
// prueba que las notas de un perfil quedan ordenables por hora de creación.
mongoTest('las notas de un perfil quedan listas por día en orden de createdAt', async () => {
  await clean();
  const repo = createMongooseLogEntryRepository();

  const tarde = await repo.create(content('tarde', { createdAt: LATER }));
  const mañana = await repo.create(
    content('mañana', { createdAt: new Date('2026-11-05T12:00:00.000Z') }),
  );

  // El `sort` es explícito: Mongo NO garantiza el orden de una consulta sin
  // orden, así que sin él esta aserción dependería del plan de consulta
  // (advisory R3-001). Ordenado por `createdAt` es, además, el orden que HU-022
  // va a pedir.
  const stored = await LogEntryModel.find({ seniorId: SENIOR_ID })
    .sort({ createdAt: 1 })
    .lean<PersistedLogEntry[]>();
  assert.deepEqual(
    stored.map((doc) => doc._id.toString()),
    [mañana.id, tarde.id],
  );
  // Los dos documentos comparten el día local guardado y difieren en la hora.
  assert.equal(stored[0]?.date, '2026-03-14');
  assert.equal(stored[1]?.date, '2026-03-14');
});

// S2 — dos pedidos iguales son dos notas distintas (POST, no PUT).
mongoTest('dos notas con el mismo contenido son dos documentos distintos', async () => {
  await clean();
  const repo = createMongooseLogEntryRepository();

  const primera = await repo.create(content('repetida'));
  const segunda = await repo.create(content('repetida', { createdAt: LATER }));

  assert.notEqual(primera.id, segunda.id);
  const stored = await LogEntryModel.find({ content: `${CONTENT_PREFIX}repetida` });
  assert.equal(stored.length, 2);
});
