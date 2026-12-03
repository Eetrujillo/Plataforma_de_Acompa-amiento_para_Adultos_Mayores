/**
 * HU-027/T4 — la purga a 30 días (S5, C7, C8, D1).
 *
 * Los pines son DOS caminos que comparten UNA regla:
 *
 * - el caso de uso `PurgeLocationPoints` (reloj inyectado) contra el doble
 *   en memoria: borra TAN SÓLO lo capturado estrictamente ANTES de
 *   `now - 30 días` (un punto EXACTAMENTE en el borde sobrevive — el mismo
 *   borde que hace válido el punto en RecordLocation, S3), de todos los
 *   perfiles, con el conteo exacto, y una segunda pasada borra `0`;
 * - el `backend/scripts/purge-location-points.mjs` (el D1: job explícito
 *   fuera del proceso) por su función EXPORTADA — nunca un proceso hijo —:
 *   el plan del dry-run informa y no borra.
 *
 * C8: la ubicación de una alerta SOS no es un punto de seguimiento — la
 * purga jamás la toca; se conserva mientras exista la alerta.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { PurgeLocationPoints } from '../src/modules/location/application/PurgeLocationPoints.ts';
import { LOCATION_RETENTION_DAYS } from '../src/modules/location/domain/locationRetention.ts';
import { createLocationPoint } from '../src/modules/location/domain/locationPoint.ts';
import { InMemoryLocationPointRepository } from './support/locationFakes.ts';
import { InMemorySosAlertRepository } from './support/sosFakes.ts';
import type { GeoPoint } from '../src/shared/domain/geoPoint.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

/** El reloj fijo de los casos de uso (misma disciplina del arnés). */
const NOW = new Date('2026-03-01T00:00:00.000Z');
/** Escritura pura del borde: `now - 30 días`, que el corte ESTRICTO respeta. */
const CUTOFF = new Date(NOW.getTime() - LOCATION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439012';

function purgeUseCase(points: InMemoryLocationPointRepository): PurgeLocationPoints {
  return new PurgeLocationPoints({ locationPoints: points, clock: { now: () => NOW } });
}

function seedPoint(repo: InMemoryLocationPointRepository, seniorId: string, capturedAt: Date): void {
  const created = createLocationPoint({
    seniorId,
    point: { lat: 4.711, lng: -74.0721, capturedAt },
    recordedAt: capturedAt,
  });
  repo.points.push({ id: 'eeee'.repeat(6), ...created });
}

test('S5: borra lo capturado antes de now - 30 días, de todos los perfiles, con el conteo exacto', async () => {
  const points = new InMemoryLocationPointRepository();
  // Vencido: capturado un milisegundo ANTES del corte.
  seedPoint(points, SENIOR_ID, new Date(CUTOFF.getTime() - 1));
  // En el borde: EXACTAMENTE 30 días — el corte estricto ($lt) lo respeta y
  // es el MISMO borde que hace válido el punto en RecordLocation (S3): lo
  // que la ventana acepta, la purga no lo borra en la primera pasada.
  seedPoint(points, SENIOR_ID, CUTOFF);
  seedPoint(points, SENIOR_ID, new Date(NOW.getTime() - 24 * 60 * 60 * 1000));
  seedPoint(points, OTHER_SENIOR_ID, new Date(CUTOFF.getTime() - 2 * 86_400_000));
  seedPoint(points, OTHER_SENIOR_ID, new Date(NOW.getTime() - 24 * 60 * 60 * 1000));

  const first = await purgeUseCase(points).execute();

  assert.deepEqual(first, { deleted: 2 });
  assert.equal(points.points.length, 3);
  const survivors = points.points.map((point) => point.capturedAt.getTime()).sort();
  assert.deepEqual(survivors, [
    CUTOFF.getTime(),
    NOW.getTime() - 86_400_000,
    NOW.getTime() - 86_400_000,
  ]);
  // Los puntos que quedan siguen siendo de los dos perfiles: la purga es
  // por fecha, no por perfil (S5).
  assert.ok(points.points.some((point) => point.seniorId === OTHER_SENIOR_ID));

  // Idempotente: una segunda pasada sobre el mismo reloj no encuentra nada.
  const second = await purgeUseCase(points).execute();
  assert.deepEqual(second, { deleted: 0 });
  assert.equal(points.points.length, 3);
});

test('S5/C8: la purga NUNCA toca las alertas SOS ni su location', async () => {
  const points = new InMemoryLocationPointRepository();
  seedPoint(points, SENIOR_ID, new Date(CUTOFF.getTime() - 1));
  const sosAlerts = new InMemorySosAlertRepository();
  const alertLocation: GeoPoint = {
    lat: 4.711,
    lng: -74.0721,
    accuracy: 8,
    capturedAt: new Date(CUTOFF.getTime() - 1),
  };
  sosAlerts.alerts.push({
    id: 'ffff'.repeat(6),
    seniorId: SENIOR_ID,
    status: 'ACTIVE',
    // La alerta es MÁS vieja que el corte de la purga: aunque los instantes
    // coincidan, vive en `sosalerts` y se borra CON la alerta (C8).
    activatedAt: new Date(CUTOFF.getTime() - 1),
    reportedAt: new Date(CUTOFF.getTime() - 1),
    location: alertLocation,
  });

  await purgeUseCase(points).execute();

  assert.equal(points.points.length, 0);
  assert.equal(sosAlerts.alerts.length, 1);
  assert.deepEqual(sosAlerts.alerts[0]?.location, alertLocation);
  assert.equal(sosAlerts.createCalls, 0);
});

// ─── D1: el script del job explícito, por su función exportada ───────────────

const MONGO_URL = process.env.MONGO_URL ?? '';
const SCRIPT_MONGO_URL = isolatedUrl(MONGO_URL, '-purgescript') ?? '';
const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

let connectedOnce = false;
let connecting: Promise<Mongoose> | null = null;

function db(): Promise<Mongoose> {
  if (connecting === null) {
    connecting = (async () => {
      const connection = await connect(SCRIPT_MONGO_URL, { serverSelectionTimeoutMS: 10_000 });
      connectedOnce = true;
      await connection.connection.db?.command({ ping: 1 });
      return connection;
    })();
  }
  return connecting;
}

/**
 * El script abre y CIERRA la conexión GLOBAL de mongoose en cada llamada —
 * el job de verdad es un proceso aparte. Para sembrar y afirmar después de
 * cada invocación, éste es el reintento del arnés (misma URL, sin cache). */
function reconnect(): Promise<Mongoose> {
  connecting = connect(SCRIPT_MONGO_URL, { serverSelectionTimeoutMS: 10_000 });
  return connecting;
}

/** Import del script SOLO cuando hay Mongo: el resto del archivo corre igual. */
interface PurgePlan {
  applied: boolean;
  cutoff: string;
  total: number;
  due: number;
  deleted: number;
}

async function loadScript(): Promise<(options: {
  mongoUrl: string;
  apply?: boolean;
  now?: Date;
}) => Promise<PurgePlan>> {
  // El specifier va en una VARIABLE no literal: un `.mjs` no trae tipos
  // para `tsc`, así que el import calculado deja de espiar al objeto con
  // `any` implícito — y la forma la acota el propio test: si el script no
  // exporta lo que el pin consume, falla ruidoso acá.
  const specifier = '../scripts/purge-location-points.mjs';
  const mod: Record<string, unknown> = await import(specifier);
  const purge = mod['purgeLocationPoints'];
  assert.equal(typeof purge, 'function', 'el script exporta purgeLocationPoints');
  return purge as (options: {
    mongoUrl: string;
    apply?: boolean;
    now?: Date;
  }) => Promise<PurgePlan>;
}

after(async () => {
  if (MONGO_URL === '' || !GUARD_ACCEPTS) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, SCRIPT_MONGO_URL);
});

test('S5/D1: el dry-run del script informa el plan y borra NADA sin --apply', async (t) => {
  if (MONGO_URL === '') {
    t.skip('MONGO_URL no está definida: este pin del script exige Mongo real');
    return;
  }
  if (!GUARD_ACCEPTS) {
    throw new Error('El arnés sólo corre contra bases chk- (mongoTestDb)');
  }
  const purgeLocationPoints = await loadScript();
  const seedConnection = await db();
  const collection = seedConnection.connection.db?.collection('locationpoints');
  await collection?.deleteMany({});
  const OLD = new Date(CUTOFF.getTime() - 1);
  const EDGE = CUTOFF;
  await collection?.insertMany([
    { seniorId: SENIOR_ID, lat: 4.711, lng: -74.0721, capturedAt: OLD, recordedAt: OLD },
    { seniorId: OTHER_SENIOR_ID, lat: 4.711, lng: -74.0721, capturedAt: EDGE, recordedAt: EDGE },
  ]);

  const plan = await purgeLocationPoints({
    mongoUrl: SCRIPT_MONGO_URL,
    apply: false,
    now: NOW,
  });
  // El script cerró la conexión global: se reabre para las cuentas locales.
  await reconnect();

  // El plan informa el corte y el alcance, y NO borra (S5/D1: explícito).
  assert.equal(plan.applied, false);
  assert.equal(plan.cutoff, CUTOFF.toISOString());
  assert.equal(plan.total, 2);
  assert.equal(plan.due, 1);
  assert.equal(plan.deleted, 0);
  const afterPlan = seedConnection.connection.db;
  assert.equal(await afterPlan?.collection('locationpoints').countDocuments({}), 2, 'el dry-run no borró nada');

  // C8: la ubicación de la alerta SOS no entra ni en el plan del script.
  const alertsBefore = await afterPlan?.collection('sosalerts').countDocuments();
  assert.equal(alertsBefore, 0, 'el script no mira sosalerts');

  // Y el corte ESTRICTO del borrado real: el punto del borde sobrevive.
  const applied = await purgeLocationPoints({
    mongoUrl: SCRIPT_MONGO_URL,
    apply: true,
    now: NOW,
  });
  await reconnect();
  assert.equal(applied.applied, true);
  assert.deepEqual({ deleted: applied.deleted }, { deleted: 1 });
  // El `collection` de antes del segundo connect es viejo: se vuelve a pedir.
  const fresh = seedConnection.connection.db?.collection('locationpoints');
  const survivors = await fresh?.find().toArray();
  assert.equal(survivors?.length, 1);
  const stored = survivors?.[0] as unknown as { capturedAt?: Date } | undefined;
  assert.equal(stored?.capturedAt?.toISOString(), EDGE.toISOString());
});

// R3-001/R4-PURGE-URI de la revisión del round: el `MONGO_URL` de un replica set
// —varios hosts separados por comas— NO es una URL de WHATWG. Validarlo con
// `new URL()` mataba el job al arrancar en el despliegue real y la retención no
// corría nunca; este pin fija el contrato del parser con la cadena del compose.
test('S5/D1: el parser del script acepta la cadena de un replica set y una +srv', async () => {
  // Mismo criterio que `loadPurge`: el specifier va en una variable no literal
  // porque un `.mjs` no trae tipos y `tsc` no debe espiar el módulo con `any`.
  const specifier = '../scripts/purge-location-points.mjs';
  const mod: Record<string, unknown> = await import(specifier);
  const parse = mod['parseMongoUrl'];
  assert.equal(typeof parse, 'function', 'el script exporta parseMongoUrl');
  const parseMongoUrl = parse as (raw: unknown) => { url: string; hosts: string[] };

  const replica = parseMongoUrl(
    'mongodb://127.0.0.1:4301,127.0.0.1:4302,127.0.0.1:4303/chk-hu027?replicaSet=rs0',
  );
  assert.deepEqual(replica.hosts, ['127.0.0.1', '127.0.0.1', '127.0.0.1']);

  // `+srv` con credenciales: los hosts salen sin usuario, sin contraseña y sin puerto.
  const srv = parseMongoUrl('mongodb+srv://usuario:secreto@cluster.example.net/db?retryWrites=true');
  assert.deepEqual(srv.hosts, ['cluster.example.net']);

  // Lo que NO es una URI de Mongo se rechaza, y el vacío también.
  assert.throws(() => parseMongoUrl('http://127.0.0.1:4301'), /no es una URI de MongoDB/);
  assert.throws(() => parseMongoUrl('127.0.0.1:4301'), /no es una URI de MongoDB/);
  assert.throws(() => parseMongoUrl(''), /no está definida/);
});
