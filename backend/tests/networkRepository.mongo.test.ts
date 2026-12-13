/**
 * T1/S3/S9 — pines de persistencia del slice network contra MongoDB REAL.
 *
 * Cubre: el almacén de tokens (invalidación previa, reclamo condicional de un
 * solo uso), el repositorio de vínculos (alta condicional, desvinculación
 * idempotente, índice único parcial sobre el vínculo activo) y la unión con
 * `users` para los nombres de las listas.
 *
 * Misma disciplina del resto de los pines: sin `MONGO_URL` se saltea, se
 * niega a correr contra una base que no empiece con `chk-`, y usa una base
 * propia del archivo porque `node --test` corre los archivos en paralelo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, Types, type Mongoose } from 'mongoose';

import { createMongooseNetworkTokenRepository } from '../src/modules/network/infrastructure/MongooseNetworkTokenRepository.ts';
import { createMongooseCaregiverNetworkRepository } from '../src/modules/network/infrastructure/MongooseCaregiverNetworkRepository.ts';
import { NetworkTokenModel } from '../src/shared/models/NetworkToken.ts';
import { CaregiverNetworkLinkModel } from '../src/shared/models/CaregiverNetworkLink.ts';
import { UserModel } from '../src/shared/models/User.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date(NOW.getTime() + 60_000);
const EXPIRES = new Date(NOW.getTime() + 24 * 60 * 60_000);
const FAMILIAR_ID = '507f1f77bcf86cd7994390aa';
const FAMILIAR_B_ID = '507f1f77bcf86cd7994390ab';
const CAREGIVER_ID = '507f1f77bcf86cd7994390ba';
const CAREGIVER_2_ID = '507f1f77bcf86cd7994390bb';
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

/** Base propia del archivo: comparte host pero no base con los demás pines. */
const NETWORK_MONGO_URL = isolatedUrl(MONGO_URL, '-network') ?? '';

function mongoTest(name: string, body: () => Promise<void>): void {
  test(name, async (t) => {
    if (MONGO_URL === '') {
      t.skip('MONGO_URL no está definida: este pin exige Mongo real');
      return;
    }
    if (!guardAcceptsUrl(MONGO_URL)) {
      throw new Error(
        'El arnés se niega a correr contra la base de MONGO_URL: ' +
          'sólo bases de prueba cuyo nombre empiece con chk- (mearn_db está fuera de límites)',
      );
    }
    await body();
  });
}

let connecting: Promise<Mongoose> | null = null;

function db(): Promise<Mongoose> {
  if (connecting === null) {
    connecting = (async () => {
      const connection = await connect(NETWORK_MONGO_URL);
      await NetworkTokenModel.init();
      await CaregiverNetworkLinkModel.init();
      await UserModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await NetworkTokenModel.deleteMany({});
  await CaregiverNetworkLinkModel.deleteMany({});
  await UserModel.deleteMany({});
}

after(async () => {
  // El teardown consulta el mismo guard que el pin (convención de `activitySeries.mongo.test.ts`):
  // sin una base `chk-` configurada el pin se saltea y no hay nada que borrar. Afirmar el borrado
  // acá convertía un archivo salteado en un archivo rojo.
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  const dropped = await teardownTestDb(MONGO_URL, NETWORK_MONGO_URL);
  assert.equal(dropped, true, 'el teardown tenía que borrar su base derivada');
});

async function seedUser(id: string, fullName: string): Promise<void> {
  await db();
  await UserModel.create({
    _id: new Types.ObjectId(id),
    email: `usuario+${id.slice(-6)}@usuarios.local`,
    fullName,
    role: 'CAREGIVER',
  });
}

mongoTest('la invalidación marca sólo los tokens no usados del familiar', async () => {
  await clean();
  const repo = createMongooseNetworkTokenRepository();
  await repo.create({ familiarId: FAMILIAR_ID, tokenHash: HASH_A, expiresAt: EXPIRES });
  await repo.create({ familiarId: FAMILIAR_ID, tokenHash: HASH_B, expiresAt: EXPIRES });
  await repo.create({ familiarId: FAMILIAR_B_ID, tokenHash: 'c'.repeat(64), expiresAt: EXPIRES });
  // Uno ya canjeado: la invalidación no lo toca ("canjeado" y "reemplazado"
  // son hechos distintos).
  await repo.claimUnused(HASH_B, NOW);

  const marked = await repo.invalidateUnusedForFamiliar(FAMILIAR_ID, LATER);
  assert.equal(marked, 1);

  const a = await repo.findByTokenHash(HASH_A);
  assert.equal(a?.invalidatedAt?.getTime(), LATER.getTime());
  const b = await repo.findByTokenHash(HASH_B);
  assert.equal(b?.invalidatedAt, null);
  assert.notEqual(b?.usedAt, null);
  const other = await repo.findByTokenHash('c'.repeat(64));
  assert.equal(other?.invalidatedAt, null);
});

mongoTest('el reclamo es una escritura condicional de un solo uso', async () => {
  await clean();
  const repo = createMongooseNetworkTokenRepository();
  await repo.create({ familiarId: FAMILIAR_ID, tokenHash: HASH_A, expiresAt: EXPIRES });

  const winner = await repo.claimUnused(HASH_A, NOW);
  assert.notEqual(winner, null);
  assert.equal(winner?.usedAt?.getTime(), NOW.getTime());
  // El perdedor de la carrera recibe null sin escribir nada.
  const loser = await repo.claimUnused(HASH_A, NOW);
  assert.equal(loser, null);

  // Vencido no se reclama, aunque el filtro corra en la MISMA escritura.
  await repo.create({ familiarId: FAMILIAR_ID, tokenHash: HASH_B, expiresAt: NOW });
  assert.equal(await repo.claimUnused(HASH_B, LATER), null);
  // Y un token invalidado tampoco.
  await repo.invalidateUnusedForFamiliar(FAMILIAR_ID, LATER);
  const invalidated = await repo.findByTokenHash(HASH_B);
  assert.notEqual(invalidated, null);
});

mongoTest('el alta del vínculo es condicional: un par, un vínculo activo', async () => {
  await clean();
  const repo = createMongooseCaregiverNetworkRepository();
  const first = await repo.link({ familiarId: FAMILIAR_ID, caregiverId: CAREGIVER_ID, linkedAt: NOW });
  assert.equal(first.outcome, 'CREATED');
  assert.equal(first.familiar.id, FAMILIAR_ID);

  // El mismo par otra vez: ALREADY_LINKED, sin segundo documento activo.
  const repeat = await repo.link({ familiarId: FAMILIAR_ID, caregiverId: CAREGIVER_ID, linkedAt: LATER });
  assert.equal(repeat.outcome, 'ALREADY_LINKED');
  assert.equal(repeat.familiar.linkedAt.getTime(), NOW.getTime());

  // Desvincular y volver a vincular: el vínculo nuevo es un documento nuevo.
  assert.equal(await repo.unlink(FAMILIAR_ID, CAREGIVER_ID, LATER), 'REMOVED');
  const relink = await repo.link({ familiarId: FAMILIAR_ID, caregiverId: CAREGIVER_ID, linkedAt: LATER });
  assert.equal(relink.outcome, 'CREATED');
  const active = await CaregiverNetworkLinkModel.countDocuments({
    familiarId: FAMILIAR_ID,
    caregiverId: CAREGIVER_ID,
    status: 'ACTIVE',
  });
  assert.equal(active, 1);
});

mongoTest('el índice único parcial impide dos vínculos activos del mismo par', async () => {
  await clean();
  await db();
  const duplicate = await CaregiverNetworkLinkModel.create({
    familiarId: FAMILIAR_ID,
    caregiverId: CAREGIVER_ID,
    status: 'ACTIVE',
    linkedAt: NOW,
  });
  void duplicate;
  let duplicateRejected = false;
  try {
    await CaregiverNetworkLinkModel.create({
      familiarId: FAMILIAR_ID,
      caregiverId: CAREGIVER_ID,
      status: 'ACTIVE',
      linkedAt: LATER,
    });
  } catch (error: unknown) {
    duplicateRejected = (error as { code?: number }).code === 11000;
  }
  assert.equal(duplicateRejected, true, 'el índice único parcial tenía que rechazar el duplicado');
});

mongoTest('la desvinculación es condicional: REMOVED, ya removido idempotente, NOT_LINKED sin vínculo', async () => {
  await clean();
  const repo = createMongooseCaregiverNetworkRepository();
  // Nunca vinculado, id mal formado: el par no existe y no se escribe nada.
  assert.equal(await repo.unlink(FAMILIAR_ID, CAREGIVER_ID, NOW), 'NOT_LINKED');
  assert.equal(await repo.unlink(FAMILIAR_ID, 'no-es-un-id', NOW), 'NOT_LINKED');

  await repo.link({ familiarId: FAMILIAR_ID, caregiverId: CAREGIVER_ID, linkedAt: NOW });
  assert.equal(await repo.unlink(FAMILIAR_ID, CAREGIVER_ID, LATER), 'REMOVED');
  // Ya removido: idempotencia sin efectos nuevos (HU-012/S8).
  assert.equal(await repo.unlink(FAMILIAR_ID, CAREGIVER_ID, LATER), 'ALREADY_REMOVED');
  // Y el par de otra persona no se ve afectado.
  assert.equal(await repo.unlink(FAMILIAR_B_ID, CAREGIVER_ID, LATER), 'NOT_LINKED');
});

mongoTest('las listas unen con users y ordenan por la fecha del vínculo', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Familiar Uno');
  await seedUser(CAREGIVER_ID, 'Cuidador Uno');
  await seedUser(CAREGIVER_2_ID, 'Cuidador Dos');
  const repo = createMongooseCaregiverNetworkRepository();

  await repo.link({ familiarId: FAMILIAR_ID, caregiverId: CAREGIVER_2_ID, linkedAt: NOW });
  await repo.link({ familiarId: FAMILIAR_ID, caregiverId: CAREGIVER_ID, linkedAt: LATER });
  await repo.link({ familiarId: CAREGIVER_ID, caregiverId: FAMILIAR_ID, linkedAt: LATER });

  const caregivers = await repo.listCaregiversOfFamiliar(FAMILIAR_ID);
  assert.deepEqual(
    caregivers.map((member) => [member.id, member.fullName]),
    [
      [CAREGIVER_2_ID, 'Cuidador Dos'],
      [CAREGIVER_ID, 'Cuidador Uno'],
    ],
  );

  const familiars = await repo.listFamiliarsOfCaregiver(CAREGIVER_ID);
  assert.deepEqual(
    familiars.map((member) => [member.id, member.fullName]),
    [[FAMILIAR_ID, 'Familiar Uno']],
  );

  // Un vínculo desvinculado sale de las listas.
  await repo.unlink(FAMILIAR_ID, CAREGIVER_2_ID, LATER);
  const afterUnlink = await repo.listCaregiversOfFamiliar(FAMILIAR_ID);
  assert.deepEqual(
    afterUnlink.map((member) => member.id),
    [CAREGIVER_ID],
  );
});
