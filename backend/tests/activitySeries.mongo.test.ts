/**
 * HU-014/T5 — pines de persistencia de la SERIE contra MongoDB REAL (S12, S15, S17).
 *
 * Un doble en memoria no ve ni el índice `{ seriesId: 1, scheduledAt: 1 }` ni la
 * forma cruda del documento: que una ocurrencia guarde el `seriesId` compartido y
 * la regla `repeat` normalizada, y que una actividad de una sola vez NO gane
 * ninguna de las dos claves. Es la mitad de S17 que el adaptador tiene que
 * cumplir, y la lectura que HU-015 y HU-016 van a pedir.
 *
 * Reglas del arnés (las mismas de HU-004/HU-005/HU-013):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu014-` y la base derivada se
 *   dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import {
  createActivity,
  normalizeRepeat,
  resolveScheduledAt,
} from '../src/modules/activities/domain/activity.ts';
import type { ActivityDocument, ActivityRepeat } from '../src/modules/activities/domain/activity.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu014-';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const SENIOR_ID = '507f1f77bcf86cd799439011';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
/** El id que comparten las ocurrencias de una serie (S12). */
const SERIES_ID = '507f1f77bcf86cd7994390a1';
const BOGOTA = 'America/Bogota';

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`; la derivación y el guard viven en `support/mongoTestDb.ts`.
 */
const SERIES_MONGO_URL = isolatedUrl(MONGO_URL, '-series') ?? '';

const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

/** R3-002: la limpieza sólo tiene sentido si este archivo llegó a conectar. */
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
      const connection = await connect(SERIES_MONGO_URL);
      connectedOnce = true;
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
function instant(localDateTime: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(localDateTime, timezone);
  assert.ok(resolved !== null, `la hora de pared "${localDateTime}" de ${timezone} debería existir`);
  return resolved;
}

/** La regla normalizada del dominio: es lo que el adaptador persiste, sin traducir. */
function rule(raw: unknown): ActivityRepeat {
  const normalized = normalizeRepeat(raw);
  assert.ok(normalized !== null, `regla de test inválida: ${JSON.stringify(raw)}`);
  return normalized;
}

/** Una ocurrencia de la serie: la fábrica del dominio, con `seriesId` y `repeat`. */
function occurrence(label: string, scheduledAt: Date, repeat: ActivityRepeat): ActivityDocument {
  return createActivity({
    seniorId: SENIOR_ID,
    title: `${TITLE_PREFIX}${label}`,
    scheduledAt,
    timezone: BOGOTA,
    createdBy: CAREGIVER_ID,
    clock: { now: () => NOW },
    seriesId: SERIES_ID,
    repeat,
  });
}

/** La forma cruda del documento: los dos campos de la serie son opcionales (S17). */
interface PersistedActivity {
  _id: { toString(): string };
  seniorId: { toString(): string };
  title: string;
  scheduledAt: Date;
  timezone: string;
  status: string;
  seriesId?: { toString(): string };
  repeat?: {
    type?: string;
    daysOfWeek?: number[];
    endsAt?: string;
    maxOccurrences?: number;
  };
}

after(async () => {
  // R3-001/R3-002: el teardown consulta el mismo guard que los pines y no corre
  // si este archivo nunca llegó a conectar (una base caída ya falló una vez).
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, SERIES_MONGO_URL);
});

// S12/S17 — la serie se escribe como N documentos que comparten `seriesId` y
// llevan la regla normalizada; todas nacen por aprobar, igual que una suelta.
mongoTest('S12: la serie persiste el mismo seriesId y la regla repeat en cada ocurrencia', async () => {
  await clean();
  const repo = createMongooseActivityRepository();
  const weekly = rule({ type: 'WEEKLY', daysOfWeek: [1, 3, 5], maxOccurrences: 3 });

  const created = await repo.createMany([
    occurrence('lunes', instant('2026-03-16T07:00'), weekly),
    occurrence('miercoles', instant('2026-03-18T07:00'), weekly),
    occurrence('viernes', instant('2026-03-20T07:00'), weekly),
  ]);
  assert.equal(created.length, 3, 'el puerto devuelve las tres ocurrencias pedidas');

  const stored = await ActivityModel.find({ seriesId: SERIES_ID })
    .sort({ scheduledAt: 1 })
    .lean<PersistedActivity[]>();
  assert.equal(stored.length, 3);
  assert.equal(new Set(stored.map((doc) => doc._id.toString())).size, 3, 'ids distintos');

  for (const doc of stored) {
    // S12: un solo `seriesId` para toda la serie, guardado como ObjectId.
    assert.equal(doc.seriesId?.toString(), SERIES_ID);
    // S12: la regla normalizada, no la del pedido: los días salen ordenados.
    assert.deepEqual(doc.repeat, { type: 'WEEKLY', daysOfWeek: [1, 3, 5], maxOccurrences: 3 });
    assert.equal(doc.status, 'PENDING_APPROVAL');
    assert.equal(doc.timezone, BOGOTA);
  }
  // La hora de pared se conservó y el instante se resolvió contra la zona.
  assert.deepEqual(
    stored.map((doc) => doc.scheduledAt.toISOString()),
    ['2026-03-16T12:00:00.000Z', '2026-03-18T12:00:00.000Z', '2026-03-20T12:00:00.000Z'],
  );
});

// S17 — el índice nuevo, además del `{ seniorId, scheduledAt }` que ya existía.
mongoTest('S17: la colección activities tiene el índice compuesto seriesId + scheduledAt', async () => {
  await db();
  const indexes = await ActivityModel.collection.indexes();
  const compound = indexes.find(
    (index) => Object.keys(index.key).length === 2 && 'seriesId' in index.key,
  );
  assert.ok(compound !== undefined, 'falta el índice { seriesId: 1, scheduledAt: 1 }');
  assert.deepEqual(Object.entries(compound.key), [
    ['seriesId', 1],
    ['scheduledAt', 1],
  ]);
  // El índice de HU-013 no se pierde al sumar el de la serie.
  assert.ok(
    indexes.some((index) => Object.keys(index.key).length === 2 && 'seniorId' in index.key),
    'el índice { seniorId: 1, scheduledAt: 1 } de HU-018 sigue existiendo',
  );
});

// S17 — una actividad de una sola vez no gana las claves de la serie: se lee
// como `ONCE` sin migración ni backfill, y no hay campo obligatorio nuevo.
mongoTest('S17: un documento de una sola vez no tiene seriesId ni repeat', async () => {
  await clean();
  const repo = createMongooseActivityRepository();

  const created = await repo.create(
    createActivity({
      seniorId: SENIOR_ID,
      title: `${TITLE_PREFIX}una-vez`,
      scheduledAt: instant('2026-03-14T08:30'),
      timezone: BOGOTA,
      createdBy: CAREGIVER_ID,
      clock: { now: () => NOW },
    }),
  );

  const stored = await ActivityModel.findById(created.id).lean<PersistedActivity>();
  assert.ok(stored !== null);
  assert.equal('seriesId' in stored, false, 'sin seriesId no hay serie a la que pertenecer');
  assert.equal('repeat' in stored, false, 'sin repeat el documento se lee como ONCE');
  // El documento no ganó ninguna clave: `_id` y `__v` son de Mongoose, y los
  // ocho campos del dominio son los de HU-013 (S17 no agrega un campo obligatorio).
  assert.deepEqual(
    Object.keys(stored)
      .filter((key) => key !== '_id' && key !== '__v')
      .sort(),
    ['createdAt', 'createdBy', 'scheduledAt', 'seniorId', 'status', 'timezone', 'title', 'updatedAt'],
  );
});

// S17 — «todas las ocurrencias de esta serie, en orden»: lo que HU-015 y HU-016
// van a pedir y lo que el índice nuevo sirve.
mongoTest('S17: la lectura por seriesId devuelve las ocurrencias en orden cronológico', async () => {
  await clean();
  const repo = createMongooseActivityRepository();
  const daily = rule({ type: 'DAILY', endsAt: '2026-03-16' });

  // Se escriben AL REVÉS a propósito: el orden de la lectura lo decide la
  // consulta ordenada y su índice, no el orden de inserción.
  await repo.createMany([
    occurrence('tercera', instant('2026-03-16T08:30'), daily),
    occurrence('segunda', instant('2026-03-15T08:30'), daily),
    occurrence('primera', instant('2026-03-14T08:30'), daily),
  ]);

  const stored = await ActivityModel.find({ seriesId: SERIES_ID })
    .sort({ scheduledAt: 1 })
    .lean<PersistedActivity[]>();

  assert.deepEqual(
    stored.map((doc) => doc.title),
    [`${TITLE_PREFIX}primera`, `${TITLE_PREFIX}segunda`, `${TITLE_PREFIX}tercera`],
  );
  assert.deepEqual(
    stored.map((doc) => doc.scheduledAt.toISOString()),
    ['2026-03-14T13:30:00.000Z', '2026-03-15T13:30:00.000Z', '2026-03-16T13:30:00.000Z'],
  );
  // El fin de la serie se guarda tal como se normalizó: es lo que HU-015 lee.
  assert.deepEqual(stored[0]?.repeat, { type: 'DAILY', endsAt: '2026-03-16' });
});
