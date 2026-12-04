/**
 * HU-028/T1 — pines del adaptador del latido contra MongoDB REAL.
 *
 * Un doble en memoria no ve el `$lte` del corte del detector (el borde
 * INCLUSIVO del umbral), ni la guarda de `role: 'SENIOR'`, ni el detalle del
 * subdocumento de `users` (`deviceHeartbeat` ausente es lo mismo que los dos
 * campos nulos). Las mismas reglas del arnés de los otros pines: sin
 * `MONGO_URL` se SALTEA entero, la base deriva del nombre y se limpia sola.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseDeviceHeartbeatAdapter } from '../src/modules/device/infrastructure/MongooseDeviceHeartbeat.ts';
import { UserModel } from '../src/shared/models/User.ts';
import type { AuthLogger } from '../src/modules/auth/index.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439991';
const CAREGIVER_ID = '6859e6f2f474c8e000000001';
const NOW = new Date('2026-11-05T20:41:00.000Z');

/** Cada archivo corre en su propio proceso y aislado: la base deriva del nombre. */
const HEARTBEAT_MONGO_URL = isolatedUrl(MONGO_URL, '-deviceheartbeat') ?? '';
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
      const connection = await connect(HEARTBEAT_MONGO_URL);
      connectedOnce = true;
      return connection;
    })();
  }
  return connecting;
}

/** El warn del logger es la única salida de un error del puerto: se captura. */
const logger: AuthLogger = {
  info: (message: string) => void message,
  warn: (message: string) => void `${message}: nunca debe aparecer en verde`,
};

async function clean(): Promise<void> {
  await db();
  await UserModel.deleteMany({});
}

/** Siembra un usuario del modelo REAL, como lo crea la fábrica del alta. */
async function seedUser(input: {
  id: string;
  email: string;
  role: 'SENIOR' | 'CAREGIVER';
  linkStatus?: 'PENDING' | 'LINKED';
  deviceHeartbeat?: { lastSeenAt: Date | null; silenceNotifiedAt: Date | null } | null;
}): Promise<void> {
  await db();
  await UserModel.create({
    _id: input.id,
    email: input.email,
    passwordHash: null,
    fullName: 'Usuaria de prueba',
    role: input.role,
    linkStatus: input.linkStatus ?? 'PENDING',
    deviceHeartbeat: input.deviceHeartbeat ?? undefined,
  });
}

interface PersistedUser {
  deviceHeartbeat?: { lastSeenAt?: Date | null; silenceNotifiedAt?: Date | null } | null;
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, HEARTBEAT_MONGO_URL);
});

// S1/S3 — UNA escritura mueve el latido y limpia el aviso pendiente: la
// cancelación de la recuperación no es un segundo update.
mongoTest('recordDeviceActivity escribe el latido y limpia el aviso pendiente en una escritura', async () => {
  await clean();
  const repo = createMongooseDeviceHeartbeatAdapter(logger);
  await seedUser({
    id: SENIOR_ID,
    email: 'hb-senior@example.test',
    role: 'SENIOR',
    linkStatus: 'LINKED',
    deviceHeartbeat: {
      lastSeenAt: new Date('2026-11-01T00:00:00.000Z'),
      silenceNotifiedAt: new Date('2026-11-04T00:00:00.000Z'),
    },
  });

  await repo.recordDeviceActivity(SENIOR_ID, NOW);

  const stored = await UserModel.findById(SENIOR_ID).lean<PersistedUser>();
  assert.ok(stored !== null);
  assert.equal(stored.deviceHeartbeat?.lastSeenAt?.toISOString(), NOW.toISOString());
  assert.equal(
    stored.deviceHeartbeat?.silenceNotifiedAt ?? null,
    null,
    'la MISMA escritura limpió la marca del aviso (S3/D3)',
  );
});

// S1 — el puerto es del perfil del adulto: una cuenta CAREGIVER nunca lleva latido.
mongoTest('recordDeviceActivity no toca un documento CAREGIVER', async () => {
  await clean();
  const repo = createMongooseDeviceHeartbeatAdapter(logger);
  await seedUser({
    id: CAREGIVER_ID,
    email: 'hb-caregiver@example.test',
    role: 'CAREGIVER',
  });

  await repo.recordDeviceActivity(CAREGIVER_ID, NOW);

  const stored = await UserModel.findById(CAREGIVER_ID).lean<PersistedUser>();
  assert.ok(stored !== null);
  assert.equal(stored.deviceHeartbeat ?? null, null, 'un familiar no tiene dispositivo que late');
});

// S2 — el corte del detector: inclusivo, sólo LINKED, con latido y sin marca.
mongoTest('listSilentlyDisconnected: borde inclusivo del umbral, sólo LINKED y sin aviso marcado', async () => {
  await clean();
  const repo = createMongooseDeviceHeartbeatAdapter(logger);
  // En el borde EXACTO del umbral: silencio de EXACTAMENTE 45 minutos avisa.
  await seedUser({
    id: SENIOR_ID,
    email: 'hb-borde@example.test',
    role: 'SENIOR',
    linkStatus: 'LINKED',
    deviceHeartbeat: { lastSeenAt: new Date(NOW.getTime() - 45 * 60 * 1000), silenceNotifiedAt: null },
  });
  // Silencio un minuto menor que el umbral: ya NO silencio de la duración.
  await seedUser({
    id: OTHER_SENIOR_ID,
    email: 'hb-cerca@example.test',
    role: 'SENIOR',
    linkStatus: 'LINKED',
    deviceHeartbeat: { lastSeenAt: new Date(NOW.getTime() - 44 * 60 * 1000), silenceNotifiedAt: null },
  });
  // Silencioso CON marca: D4 lo saca de la lista.
  await seedUser({
    id: '6859e6f2f474c8e000000002',
    email: 'hb-marcado@example.test',
    role: 'SENIOR',
    linkStatus: 'LINKED',
    deviceHeartbeat: {
      lastSeenAt: new Date(NOW.getTime() - 10 * 60 * 60 * 1000),
      silenceNotifiedAt: new Date(NOW.getTime() - 5 * 60 * 60 * 1000),
    },
  });
  // Silencioso pero PENDING: nadie prometió latir.
  await seedUser({
    id: '6859e6f2f474c8e000000003',
    email: 'hb-pendiente@example.test',
    role: 'SENIOR',
    linkStatus: 'PENDING',
    deviceHeartbeat: { lastSeenAt: new Date(NOW.getTime() - 10 * 60 * 60 * 1000), silenceNotifiedAt: null },
  });
  // Vinculado sin latido (subdocumento entero ausente): no es silencio.
  await seedUser({
    id: '6859e6f2f474c8e000000004',
    email: 'hb-null@example.test',
    role: 'SENIOR',
    linkStatus: 'LINKED',
  });

  const devices = await repo.listSilentlyDisconnected({
    now: NOW,
    thresholdMs: 45 * 60 * 1000,
  });

  assert.deepEqual(
    devices.map((device) => device.seniorId),
    [SENIOR_ID],
  );
  const borde = devices[0];
  assert.equal(
    borde?.lastSeenAt.toISOString(),
    new Date(NOW.getTime() - 45 * 60 * 1000).toISOString(),
    'el borde del umbral es inclusivo',
  );
});

// S2/D4 — la marca queda en el documento y una segunda lectura lo excluye.
mongoTest('markSilenceNotified escribe la marca y la relectura del detector la excluye', async () => {
  await clean();
  const repo = createMongooseDeviceHeartbeatAdapter(logger);
  await seedUser({
    id: SENIOR_ID,
    email: 'hb-marked@example.test',
    role: 'SENIOR',
    linkStatus: 'LINKED',
    deviceHeartbeat: { lastSeenAt: new Date(NOW.getTime() - 10 * 60 * 60 * 1000), silenceNotifiedAt: null },
  });

  await repo.markSilenceNotified(SENIOR_ID, NOW);

  const listed = await repo.listSilentlyDisconnected({
    now: NOW,
    thresholdMs: 45 * 60 * 1000,
  });
  assert.equal(listed.some((device) => device.seniorId === SENIOR_ID), false);
  const stored = await UserModel.findById(SENIOR_ID).lean<PersistedUser>();
  assert.equal(stored?.deviceHeartbeat?.silenceNotifiedAt?.toISOString(), NOW.toISOString());
  // Y el latido NO se mueve: el marcaje no pisó el lastSeenAt.
  assert.equal(
    stored?.deviceHeartbeat?.lastSeenAt?.toISOString(),
    new Date(NOW.getTime() - 10 * 60 * 60 * 1000).toISOString(),
  );
});
