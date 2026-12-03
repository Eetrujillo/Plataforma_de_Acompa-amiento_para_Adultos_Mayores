/**
 * HU-027/T2 — pines de persistencia del adaptador de puntos de seguimiento
 * contra MongoDB REAL (S2, S3, S5/C8). Un doble en memoria no ve los índices
 * `{ seniorId, capturedAt: -1 }` y `{ capturedAt: 1 }` que el modelo exige,
 * ni la ausencia del `timestamps` de Mongoose en el documento.
 *
 * Reglas del arnés (las mismas de `sosAlertRepository.mongo.test.ts`):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - El teardown consulta el mismo guard y no corre si este archivo nunca
 *   llegó a conectar.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseLocationPointRepository } from '../src/modules/location/infrastructure/MongooseLocationPointRepository.ts';
import { createLocationPoint } from '../src/modules/location/domain/locationPoint.ts';
import type {
  LocationPointDocument,
  LocationPointRecord,
} from '../src/modules/location/domain/locationPoint.ts';
import { LocationPointModel } from '../src/shared/models/LocationPoint.ts';
import { SosAlertModel } from '../src/shared/models/SosAlert.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439991';
const CAPTURED = new Date('2026-01-15T10:00:00.000Z');
const RECORDED = new Date('2026-01-15T10:00:05.000Z');

/** Cada archivo corre en su propio proceso y aislado: la base deriva del nombre. */
const LOCATION_MONGO_URL = isolatedUrl(MONGO_URL, '-locationpoints') ?? '';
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
      const connection = await connect(LOCATION_MONGO_URL);
      connectedOnce = true;
      // Los índices compuestos son sujetos de un pin: hay que construirlos.
      await LocationPointModel.init();
      return connection;
    })();
  }
  return connecting;
}

/**
 * El caso feliz de `create` es pinchado: un `null` no existe en este puerto
 * (agregar nunca falla por carrera), así que un error de test se ve acá.
 */
async function createdPoint(
  repo: ReturnType<typeof createMongooseLocationPointRepository>,
  point: LocationPointDocument,
): Promise<LocationPointRecord> {
  const created = await repo.create(point);
  return created;
}

async function clean(): Promise<void> {
  await db();
  await LocationPointModel.deleteMany({});
  await SosAlertModel.deleteMany({});
}

/** El punto del round, por el MISMO camino que producción: la fábrica del dominio. */
function pointFor(overrides: Partial<Parameters<typeof createLocationPoint>[0]['point']> = {}) {
  const point: LocationPointDocument = createLocationPoint({
    seniorId: SENIOR_ID,
    point: { lat: 4.711, lng: -74.0721, accuracy: 8, capturedAt: CAPTURED, ...overrides },
    recordedAt: RECORDED,
  });
  return point;
}

/** La forma cruda del documento, para comparar contra lo que el adaptador devuelve. */
interface PersistedLocationPoint {
  _id: { toString(): string };
  seniorId: { toString(): string };
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt?: Date;
  recordedAt?: Date;
  createdAt?: unknown;
  updatedAt?: unknown;
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, LOCATION_MONGO_URL);
});

// S2/S3 — el documento guarda los dos instantes campo por campo y el
// `timestamps` de Mongoose no existe: el `recordedAt` es del reloj del caso
// de uso y no hay sellos inventados.
mongoTest('create persiste el punto con sus dos instantes y sin timestamps de Mongoose', async () => {
  await clean();
  const repo = createMongooseLocationPointRepository();

  const created = await createdPoint(repo, pointFor());

  assert.equal(created.seniorId, SENIOR_ID);
  assert.equal(created.lat, 4.711);
  assert.equal(created.lng, -74.0721);
  assert.equal(created.accuracy, 8);
  assert.equal(created.capturedAt.toISOString(), CAPTURED.toISOString());
  assert.equal(created.recordedAt.toISOString(), RECORDED.toISOString());

  const stored = await LocationPointModel.findById(created.id).lean<PersistedLocationPoint>();
  assert.ok(stored !== null);
  assert.equal(stored.seniorId.toString(), SENIOR_ID);
  assert.equal(stored.lat, 4.711);
  assert.equal(stored.lng, -74.0721);
  assert.equal(stored.accuracy, 8);
  assert.equal(stored.capturedAt?.toISOString(), CAPTURED.toISOString());
  assert.equal(stored.recordedAt?.toISOString(), RECORDED.toISOString());
  assert.equal(stored.createdAt, undefined, 'el modelo no lleva timestamps de Mongoose');
  assert.equal(stored.updatedAt, undefined, 'el modelo no lleva timestamps de Mongoose');
  assert.equal(created.id, stored._id.toString());
});

// S2 — `accuracy` es opcional: un punto sin ella se guarda SIN la clave, el
// mapeo de vuelta no inventa un cero.
mongoTest('create sin accuracy guarda el punto sin la clave y el mapeo no la inventa', async () => {
  await clean();
  const repo = createMongooseLocationPointRepository();
  const punto = createLocationPoint({
    seniorId: SENIOR_ID,
    point: { lat: 4.711, lng: -74.0721, capturedAt: CAPTURED },
    recordedAt: RECORDED,
  });

  const created = await createdPoint(repo, punto);

  assert.equal(created.accuracy, undefined);
  const stored = await LocationPointModel.findById(created.id).lean<PersistedLocationPoint>();
  assert.ok(stored !== null);
  assert.equal(stored.accuracy, undefined);
});

// S5/C7 — el corte es por `capturedAt`, estricto, y sobre TODOS los perfiles:
// lo de uno queda si el corte no lo alcanza, lo de otro sale igual. Y C8: la
// colección `sosalerts` queda intacta — la ubicación de una alerta no es un
// punto de seguimiento.
mongoTest('deletePointsCapturedBefore borra sólo lo anterior al corte y no toca sosalerts', async () => {
  await clean();
  const repo = createMongooseLocationPointRepository();
  const OLD = new Date('2026-01-01T00:00:00.000Z');
  const NEW = new Date('2026-01-20T00:00:00.000Z');
  await repo.create(pointFor({ capturedAt: OLD }));
  const reciente = await repo.create(pointFor({ capturedAt: NEW }));
  await repo.create({ ...pointFor({ capturedAt: OLD }), seniorId: OTHER_SENIOR_ID });
  const otraReciente = await repo.create({
    ...pointFor({ capturedAt: NEW }),
    seniorId: OTHER_SENIOR_ID,
  });

  // Una alerta con su ubicación (S1): la purga de puntos JAMÁS la toca (C8).
  await SosAlertModel.create({
    seniorId: SENIOR_ID,
    status: 'ACTIVE',
    activatedAt: OLD,
    reportedAt: OLD,
    location: { lat: 4.711, lng: -74.0721, accuracy: 8, capturedAt: OLD },
  });

  const CUTOFF = new Date('2026-01-15T00:00:00.000Z');
  const borrados = await repo.deletePointsCapturedBefore(CUTOFF);
  assert.equal(borrados, 2, 'los dos puntos capturados antes del corte, de los dos perfiles');

  const restantes = await LocationPointModel.find().lean<PersistedLocationPoint[]>();
  assert.equal(restantes.length, 2);
  const ids = restantes.map((point) => point._id.toString());
  assert.ok(ids.includes(reciente.id), 'el punto reciente del perfil queda');
  assert.ok(ids.includes(otraReciente.id), 'el punto reciente del otro perfil queda');

  const alerts = await SosAlertModel.find().lean();
  assert.equal(alerts.length, 1, 'C8: sosalerts queda intacto — la purga no entra ahí');
  // El corte es estricto: un punto capturado EXACTAMENTE en el corte no borra.
  const exacto = await repo.create(pointFor({ capturedAt: CUTOFF }));
  assert.equal(await repo.deletePointsCapturedBefore(CUTOFF), 0);
  const guardado = await LocationPointModel.findById(exacto.id).lean();
  assert.ok(guardado !== null);
});

// HU-027/S4 (T3) — la revocación del consentimiento borra los puntos DEL
// PERFIL, sin mirar la fecha (la finalidad desapareció, C6), deja a los otros
// perfiles intactos y JAMÁS toca `sosalerts`: el `location` de una alerta no
// es un punto de seguimiento (C8).
mongoTest('deletePointsOfSenior borra sólo los puntos de ese perfil y deja sosalerts intacto', async () => {
  await clean();
  const repo = createMongooseLocationPointRepository();
  const HOY = new Date(CAPTURED); 
  await repo.create(pointFor({ capturedAt: HOY }));
  await repo.create(pointFor({ capturedAt: RECORDED }));
  await repo.create({ ...pointFor({ capturedAt: HOY }), seniorId: OTHER_SENIOR_ID });
  await SosAlertModel.create({
    seniorId: SENIOR_ID,
    status: 'ACTIVE',
    activatedAt: HOY,
    reportedAt: HOY,
    location: { lat: 4.711, lng: -74.0721, accuracy: 8, capturedAt: HOY },
  });

  const borrados = await repo.deletePointsOfSenior(SENIOR_ID);
  assert.equal(borrados, 2, 'los dos puntos del perfil, cualquiera sea su fecha');

  const restantes = await LocationPointModel.find().lean<PersistedLocationPoint[]>();
  assert.equal(restantes.length, 1);
  assert.equal(restantes[0]?.seniorId.toString(), OTHER_SENIOR_ID);

  const alerts = await SosAlertModel.find().lean();
  assert.equal(alerts.length, 1, 'C8: el `location` de la alerta no es un punto de seguimiento');
  const alerta = alerts[0];
  assert.ok(alerta !== null && alerta !== undefined);
  const storedAlert = alerta as unknown as { location?: { lat?: number } };
  assert.equal(storedAlert.location?.lat, 4.711, 'la ubicación de la alerta queda');

  // Idempotente: borrar lo ya borrado devuelve 0, no un error.
  assert.equal(await repo.deletePointsOfSenior(SENIOR_ID), 0);
});
