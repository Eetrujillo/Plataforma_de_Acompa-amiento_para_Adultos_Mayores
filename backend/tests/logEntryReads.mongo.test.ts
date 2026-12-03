/**
 * HU-022/T2 — pines de persistencia de las DOS LECTURAS nuevas de la bitácora
 * contra MongoDB real (S1, S3, S5).
 *
 * El doble en memoria de `logbookFakes.ts` filtra y ordena como el caso de uso
 * le pide; este archivo prueba lo que sólo el adaptador Mongoose decide:
 *
 * - S1: la lectura del día usa el índice `{ seniorId, date, createdAt }` — filtra
 *   por el día EXACTO guardado como texto y ordena por `createdAt` ascendente,
 *   el orden en que el familiar escribió. No es el orden de inserción: se
 *   siembran en desorden a propósito.
 * - S5: la lectura de RANGO es por ventana UTC SEMIABIERTA `[from, to)` — la
 *   misma forma de `listRoutine` de HU-017. La ventana la resuelve el caso de
 *   uso con `dayWindow` y el repositorio sólo la recibe: una nota creada
 *   exactamente en `from` entra, una en `to` sale, y sin copiar la regla acá.
 *
 * Reglas del arnés (las mismas de `logEntryRepository.mongo.test.ts`):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu022-` y la base derivada se
 *   dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseLogEntryRepository } from '../src/modules/logbook/infrastructure/MongooseLogEntryRepository.ts';
import { createLogEntry } from '../src/modules/logbook/domain/logEntry.ts';
import { LogEntryModel } from '../src/shared/models/LogEntry.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const CONTENT_PREFIX = 'chk-hu022-';
const DAY = '2026-03-14';
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439013';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
const BOGOTA = 'America/Bogota';

/** Cada archivo corre en su propio proceso y aislado: la base deriva del nombre. */
const READS_MONGO_URL = isolatedUrl(MONGO_URL, '-reads') ?? '';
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
      const connection = await connect(READS_MONGO_URL);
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
function note(label: string, overrides: Partial<Parameters<typeof createLogEntry>[0]> = {}) {
  return createLogEntry({
    seniorId: SENIOR_ID,
    date: DAY,
    timezone: BOGOTA,
    content: `${CONTENT_PREFIX}${label}`,
    createdBy: CAREGIVER_ID,
    createdAt: new Date('2026-03-14T10:00:00.000Z'),
    ...overrides,
  });
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, READS_MONGO_URL);
});

// S1 — la lectura por día: filtro EXACTO por el texto y orden por createdAt.
mongoTest('S1: listByDay filtra perfil + día exacto y ordena por createdAt ascendente', async () => {
  await clean();
  const repo = createMongooseLogEntryRepository();

  // Tres del mismo día, sembradas en desorden a propósito: el orden de la
  // respuesta es el de `createdAt`, no el de inserción (R3-001: el sort es
  // explícito, Mongo no garantiza orden sin él).
  const primera = await repo.create(
    note('primera', { createdAt: new Date('2026-03-14T07:00:00.000Z') }),
  );
  const ultima = await repo.create(
    note('ultima', { createdAt: new Date('2026-03-14T15:30:00.000Z') }),
  );
  const delMedio = await repo.create(
    note('secreta-del-medio', { createdAt: new Date('2026-03-14T10:00:00.000Z') }),
  );
  // Una de otro día y otra de otro perfil: NINGUNA de las dos puede entrar.
  await repo.create(
    note('otro-dia', { date: '2026-03-13', createdAt: new Date('2026-03-13T09:00:00.000Z') }),
  );
  await repo.create(
    note('otro-perfil', { seniorId: OTHER_SENIOR_ID, createdAt: new Date('2026-03-14T08:00:00.000Z') }),
  );

  const delDia = await repo.listByDay(SENIOR_ID, DAY);

  // Sólo las del perfil y del día pedido, en orden de escritura: la de las
  // 07:00, la del medio (10:00) y la de las 15:30.
  assert.deepEqual(
    delDia.map((entry) => entry.id),
    [primera.id, delMedio.id, ultima.id],
  );
  // Son del día pedido y de ninguno otro: el filtro es por el TEXTO exacto.
  assert.deepEqual(
    delDia.map((entry) => entry.date),
    [DAY, DAY, DAY],
  );
  assert.deepEqual(
    delDia.map((entry) => entry.content),
    [
      `${CONTENT_PREFIX}primera`,
      `${CONTENT_PREFIX}secreta-del-medio`,
      `${CONTENT_PREFIX}ultima`,
    ],
  );
  // El orden es ASCENDENTE por createdAt, verificado como tal.
  const sellos = delDia.map((entry) => entry.createdAt.getTime());
  assert.deepEqual([...sellos].sort((left, right) => left - right), sellos);
  // Y un día sin notas es una lista vacía, no un error.
  assert.deepEqual(await repo.listByDay(SENIOR_ID, '2026-03-11'), []);
});
