/**
 * HU-024/T2 — pines de persistencia del adaptador SOS contra MongoDB REAL
 * (S1, S4, S6). Un doble en memoria no ve el índice `{ seniorId, status,
 * activatedAt: -1 }` que la alerta abierta del perfil requiere, ni la
 * ausencia del `timestamps` de Mongoose en el documento.
 *
 * Reglas del arnés (las mismas de `logEntryRepository.mongo.test.ts`):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - El teardown consulta el mismo guard y no corre si este archivo nunca llegó
 *   a conectar.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseSosAlertRepository } from '../src/modules/sos/infrastructure/MongooseSosAlertRepository.ts';
import { createSosAlert } from '../src/modules/sos/domain/sosAlert.ts';
import { SosAlertModel } from '../src/shared/models/SosAlert.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439991';
const NOW = new Date('2026-11-05T20:41:00.000Z');
const LATER = new Date('2026-11-05T20:42:30.000Z');

/** Cada archivo corre en su propio proceso y aislado: la base deriva del nombre. */
const SOS_MONGO_URL = isolatedUrl(MONGO_URL, '-sos') ?? '';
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
      const connection = await connect(SOS_MONGO_URL);
      connectedOnce = true;
      // El índice compuesto es sujeto de un pin: hay que construirlo.
      await SosAlertModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await SosAlertModel.deleteMany({});
}

/** La alerta del round, por el MISMO camino que producción: la fábrica del dominio. */
function alertFor(overrides: Partial<Parameters<typeof createSosAlert>[0]> = {}) {
  return createSosAlert({
    seniorId: SENIOR_ID,
    activatedAt: NOW,
    reportedAt: NOW,
    ...overrides,
  });
}

/** La forma cruda del documento, para comparar contra lo que el adaptador devuelve. */
interface PersistedSosAlert {
  _id: { toString(): string };
  seniorId: { toString(): string };
  status: string;
  activatedAt: Date;
  reportedAt: Date;
  attendedBy?: unknown;
  attendedAt?: unknown;
  updatedAt?: unknown;
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, SOS_MONGO_URL);
});

// S6/S1 — el documento guarda los dos instantes y el status nacido; el
// `timestamps` de Mongoose no existe (el sello es del reloj del caso de uso).
mongoTest('create persiste la alerta con su status ACTIVE y sin timestamps de Mongoose', async () => {
  await clean();
  const repo = createMongooseSosAlertRepository();

  const created = await repo.create(alertFor());

  assert.equal(created.seniorId, SENIOR_ID);
  assert.equal(created.status, 'ACTIVE');
  assert.equal(created.activatedAt.toISOString(), NOW.toISOString());
  assert.equal(created.reportedAt.toISOString(), NOW.toISOString());

  const stored = await SosAlertModel.findById(created.id).lean<PersistedSosAlert>();
  assert.ok(stored !== null);
  assert.equal(stored.seniorId.toString(), SENIOR_ID);
  assert.equal(stored.status, 'ACTIVE');
  assert.equal(stored.activatedAt.toISOString(), NOW.toISOString());
  assert.equal(stored.reportedAt.toISOString(), NOW.toISOString());
  assert.equal(stored.attendedBy, undefined, 'esta HU nunca escribe «Atendida»');
  assert.equal(stored.attendedAt, undefined, 'esta HU nunca escribe «Atendida»');
  assert.equal(stored.updatedAt, undefined, 'el modelo no lleva timestamps de Mongoose');
  assert.equal(created.id, stored._id.toString());
});

// S5 — la alerta abierta del perfil: las ATTENDED no cuentan (el estado y la
// transición son de HU-026, pero la consulta ya los excluye).
mongoTest('findOpen ignora las ATTENDED y vuelve la ACTIVE del perfil', async () => {
  await clean();
  const repo = createMongooseSosAlertRepository();
  const abierta = await repo.create(alertFor({ activatedAt: LATER, reportedAt: LATER }));
  // La semilla de una alerta ATENDIDA habla de un estado que esta HU no
  // escribe: es el pin de la consulta de HU-026, sembrado por el modelo.
  await SosAlertModel.create({
    seniorId: SENIOR_ID,
    status: 'ATTENDED',
    activatedAt: NOW,
    reportedAt: NOW,
  });

  const open = await repo.findOpen(SENIOR_ID);
  assert.ok(open !== null);
  assert.equal(open.id, abierta.id);
  assert.equal(open.status, 'ACTIVE');
});

// S5 — la alerta abierta del perfil es LA MÁS RECIENTE, no la primera que
// entró: se siembran dos ACTIVE en desorden a propósito.
mongoTest('findOpen vuelve la alerta ACTIVE más reciente del perfil', async () => {
  await clean();
  const repo = createMongooseSosAlertRepository();
  const vieja = await repo.create(alertFor());
  const reciente = await repo.create(
    alertFor({ activatedAt: LATER, reportedAt: LATER }),
  );
  assert.notEqual(vieja.id, reciente.id);

  const open = await repo.findOpen(SENIOR_ID);
  assert.ok(open !== null);
  assert.equal(open.id, reciente.id);
});

// S4 — la escritura de actualización es CONDICIONAL: sobre la ACTIVE del
// perfil y sólo cuando la hora nueva es estrictamente más reciente.
mongoTest('touchActivatedAt mueve la hora de la alerta ACTIVE y no toca reportedAt ni status', async () => {
  await clean();
  const repo = createMongooseSosAlertRepository();
  const created = await repo.create(alertFor());

  const touched = await repo.touchActivatedAt(SENIOR_ID, LATER);
  assert.ok(touched !== null);
  assert.equal(touched.id, created.id);
  assert.equal(touched.activatedAt.toISOString(), LATER.toISOString());
  assert.equal(touched.reportedAt.toISOString(), NOW.toISOString(), 'reportedAt queda del pedido');
  assert.equal(touched.status, 'ACTIVE');

  const stored = await SosAlertModel.findById(created.id).lean<PersistedSosAlert>();
  assert.ok(stored !== null);
  assert.equal(stored.activatedAt.toISOString(), LATER.toISOString());
  assert.equal(stored.reportedAt.toISOString(), NOW.toISOString());
  assert.equal(stored.status, 'ACTIVE');
});

// S4 — la hora guardada NO retrocede: el reintento offline que llega con la
// hora original más vieja no matchea y el resultado es `null` sin escribir.
mongoTest('touchActivatedAt es condicional: una hora más vieja no matchea y no retrocede', async () => {
  await clean();
  const repo = createMongooseSosAlertRepository();
  const created = await repo.create(
    alertFor({ activatedAt: LATER, reportedAt: LATER }),
  );

  const perdida = await repo.touchActivatedAt(SENIOR_ID, NOW);
  assert.equal(perdida, null);

  // El empate tampoco matchea.
  const igual = await repo.touchActivatedAt(SENIOR_ID, LATER);
  assert.equal(igual, null);

  const stored = await SosAlertModel.findById(created.id).lean<PersistedSosAlert>();
  assert.ok(stored !== null);
  assert.equal(stored.activatedAt.toISOString(), LATER.toISOString());
});

// S4 — el filtro acota al perfil: el perdedor no mueve la alerta del otro.
mongoTest('touchActivatedAt no toca las alertas de otro perfil', async () => {
  await clean();
  const repo = createMongooseSosAlertRepository();
  const ajena = await repo.create({ ...alertFor(), seniorId: OTHER_SENIOR_ID });

  const perdida = await repo.touchActivatedAt(SENIOR_ID, LATER);
  assert.equal(perdida, null);

  const stored = await SosAlertModel.findById(ajena.id).lean<PersistedSosAlert>();
  assert.ok(stored !== null);
  assert.equal(stored.activatedAt.toISOString(), NOW.toISOString());
});

// S1 — el índice que la alerta abierta del perfil va a usar.
mongoTest('la colección sosalerts tiene el índice seniorId + status + activatedAt DESC', async () => {
  await clean();
  await db();
  const indexes = await SosAlertModel.collection.indexes();
  const compound = indexes.find(
    (index) =>
      Object.keys(index.key).length === 3 &&
      'seniorId' in index.key &&
      'status' in index.key &&
      'activatedAt' in index.key,
  );
  assert.ok(compound !== undefined, 'falta el índice { seniorId: 1, status: 1, activatedAt: -1 }');
  assert.deepEqual(Object.entries(compound.key), [
    ['seniorId', 1],
    ['status', 1],
    ['activatedAt', -1],
  ]);
});
