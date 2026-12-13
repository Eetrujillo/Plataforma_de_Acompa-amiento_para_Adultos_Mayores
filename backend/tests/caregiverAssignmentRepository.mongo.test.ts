/**
 * T2/S4-S6/S9 — pines de persistencia del slice de asignaciones contra
 * MongoDB REAL.
 *
 * Cubre: el alta condicional con el índice único PARCIAL (una sola asignación
 * `ACTIVE` por par, la carrera del `11000` traducida a `ALREADY_ASSIGNED`, la
 * reasignación después de una desasignación), la desasignación idempotente
 * (S5), el interruptor de confianza en UNA escritura condicional (S6), las
 * listas del perfil y del cuidador con su unión de nombres contra `users`, y
 * la caída de S9 — sólo las asignaciones de ESTE familiar.
 *
 * Misma disciplina del resto de los pines: sin `MONGO_URL` se saltea, se
 * niega a correr contra una base que no empiece con `chk-`, y usa una base
 * propia del archivo porque `node --test` corre los archivos en paralelo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, Types, type Mongoose } from 'mongoose';

import { createMongooseSeniorAssignmentRepository } from '../src/modules/network/infrastructure/MongooseSeniorAssignmentRepository.ts';
import { CaregiverAssignmentModel } from '../src/modules/network/infrastructure/CaregiverAssignmentModel.ts';
import { UserModel } from '../src/shared/models/User.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date(NOW.getTime() + 60_000);
const SENIOR_ID = '507f1f77bcf86cd7994390a1';
const SENIOR_B_ID = '507f1f77bcf86cd7994390a2';
const FAMILIAR_ID = '507f1f77bcf86cd7994390b1';
const FAMILIAR_B_ID = '507f1f77bcf86cd7994390b2';
const CAREGIVER_ID = '507f1f77bcf86cd7994390c1';

/** Base propia del archivo: comparte host pero no base con los demás pines. */
const ASSIGNMENTS_MONGO_URL = isolatedUrl(MONGO_URL, '-assignments') ?? '';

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
      const connection = await connect(ASSIGNMENTS_MONGO_URL);
      await CaregiverAssignmentModel.init();
      await UserModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await CaregiverAssignmentModel.deleteMany({});
  await UserModel.deleteMany({});
}

after(async () => {
  // El teardown consulta el mismo guard que el pin (convención de `activitySeries.mongo.test.ts`):
  // sin una base `chk-` configurada el pin se saltea y no hay nada que borrar. Afirmar el borrado
  // acá convertía un archivo salteado en un archivo rojo.
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  const dropped = await teardownTestDb(MONGO_URL, ASSIGNMENTS_MONGO_URL);
  assert.equal(dropped, true, 'el teardown tenía que borrar su base derivada');
});

async function seedUser(id: string, fullName: string, role: 'CAREGIVER' | 'SENIOR'): Promise<void> {
  await db();
  await UserModel.create({
    _id: new Types.ObjectId(id),
    email: `usuario+${id.slice(-6)}@usuarios.local`,
    fullName,
    role,
  });
}

mongoTest('el alta condicional nace sin confianza y el par repetido no escribe', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Ana Familiar', 'CAREGIVER');
  await seedUser(CAREGIVER_ID, 'Juan Cuidador', 'CAREGIVER');
  const repo = createMongooseSeniorAssignmentRepository();

  const first = await repo.assign({
    seniorId: SENIOR_ID,
    caregiverId: CAREGIVER_ID,
    assignedBy: FAMILIAR_ID,
    assignedAt: NOW,
  });
  assert.equal(first.outcome, 'CREATED');
  assert.equal(first.assignment.trusted, false);
  assert.equal(first.assignment.fullName, 'Juan Cuidador');

  const repeat = await repo.assign({
    seniorId: SENIOR_ID,
    caregiverId: CAREGIVER_ID,
    assignedBy: FAMILIAR_ID,
    assignedAt: LATER,
  });
  assert.equal(repeat.outcome, 'ALREADY_ASSIGNED');
  // La fecha que vuelve es la de la asignación existente, no la del intento.
  assert.equal(repeat.assignment.assignedAt.getTime(), NOW.getTime());
});

mongoTest('la carrera del índice único parcial no crea una segunda asignación activa', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Ana Familiar', 'CAREGIVER');
  await seedUser(CAREGIVER_ID, 'Juan Cuidador', 'CAREGIVER');
  const repo = createMongooseSeniorAssignmentRepository();

  // La asignación que la lectura no vio (otro pedido la ganó): el 11000 se
  // traduce a la misma respuesta, sin documento duplicado.
  await CaregiverAssignmentModel.create({
    seniorId: new Types.ObjectId(SENIOR_ID),
    caregiverId: new Types.ObjectId(CAREGIVER_ID),
    assignedBy: new Types.ObjectId(FAMILIAR_ID),
    trusted: false,
    status: 'ACTIVE',
    assignedAt: NOW,
    removedAt: null,
  });
  const loser = await repo.assign({
    seniorId: SENIOR_ID,
    caregiverId: CAREGIVER_ID,
    assignedBy: FAMILIAR_ID,
    assignedAt: LATER,
  });
  assert.equal(loser.outcome, 'ALREADY_ASSIGNED');
  assert.equal(await CaregiverAssignmentModel.countDocuments({ status: 'ACTIVE' }), 1);
});

mongoTest('desasignar es desactivar, idempotente, y el par puede volverse a asignar', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Ana Familiar', 'CAREGIVER');
  await seedUser(CAREGIVER_ID, 'Juan Cuidador', 'CAREGIVER');
  const repo = createMongooseSeniorAssignmentRepository();
  await repo.assign({
    seniorId: SENIOR_ID,
    caregiverId: CAREGIVER_ID,
    assignedBy: FAMILIAR_ID,
    assignedAt: NOW,
  });

  assert.equal(await repo.unassign(SENIOR_ID, CAREGIVER_ID, LATER), 'REMOVED');
  // Idempotencia: el reintento no escribe (y la fecha del primer corte queda).
  assert.equal(await repo.unassign(SENIOR_ID, CAREGIVER_ID, NOW), 'ALREADY_REMOVED');
  const doc = await CaregiverAssignmentModel.findOne({ seniorId: SENIOR_ID }).lean<{
    status: string;
    removedAt: Date | null;
  }>();
  assert.equal(doc?.status, 'REMOVED');
  assert.equal(doc?.removedAt?.getTime(), LATER.getTime());

  // El par desasignado se vuelve a asignar con un documento nuevo.
  const again = await repo.assign({
    seniorId: SENIOR_ID,
    caregiverId: CAREGIVER_ID,
    assignedBy: FAMILIAR_ID,
    assignedAt: NOW,
  });
  assert.equal(again.outcome, 'CREATED');
  assert.equal(await CaregiverAssignmentModel.countDocuments(), 2);

  // Nunca asignado: el 404 uniforme del caso de uso.
  assert.equal(await repo.unassign(SENIOR_B_ID, CAREGIVER_ID, NOW), 'NOT_ASSIGNED');
  // Mal formado: ni llega al driver.
  assert.equal(await repo.unassign('no-es-hex', CAREGIVER_ID, NOW), 'NOT_ASSIGNED');
});

mongoTest('el interruptor escribe sólo cuando el valor cambia (S6)', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Ana Familiar', 'CAREGIVER');
  await seedUser(CAREGIVER_ID, 'Juan Cuidador', 'CAREGIVER');
  const repo = createMongooseSeniorAssignmentRepository();
  await repo.assign({
    seniorId: SENIOR_ID,
    caregiverId: CAREGIVER_ID,
    assignedBy: FAMILIAR_ID,
    assignedAt: NOW,
  });

  const on = await repo.setTrust(SENIOR_ID, CAREGIVER_ID, true);
  assert.equal(on === 'NOT_ASSIGNED' ? null : on.outcome, 'UPDATED');
  assert.equal(on === 'NOT_ASSIGNED' ? null : on.assignment.trusted, true);

  // Repetir el mismo valor no escribe: la asignación queda como estaba.
  const repeat = await repo.setTrust(SENIOR_ID, CAREGIVER_ID, true);
  assert.equal(repeat === 'NOT_ASSIGNED' ? null : repeat.outcome, 'UNCHANGED');
  const doc = await CaregiverAssignmentModel.findOne({ seniorId: SENIOR_ID }).lean<{
    trusted: boolean;
  }>();
  assert.equal(doc?.trusted, true);

  const off = await repo.setTrust(SENIOR_ID, CAREGIVER_ID, false);
  assert.equal(off === 'NOT_ASSIGNED' ? null : off.outcome, 'UPDATED');

  // Sin asignación activa y mal formado: NOT_ASSIGNED (el 404 del caso de uso).
  assert.equal(await repo.setTrust(SENIOR_B_ID, CAREGIVER_ID, true), 'NOT_ASSIGNED');
  assert.equal(await repo.setTrust('no-es-hex', CAREGIVER_ID, true), 'NOT_ASSIGNED');
});

mongoTest('las dos listas ordenan y resuelven el nombre por la unión con users', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Ana Familiar', 'CAREGIVER');
  await seedUser(CAREGIVER_ID, 'Juan Cuidador', 'CAREGIVER');
  await seedUser(SENIOR_ID, 'Rosa Pérez', 'SENIOR');
  await seedUser(SENIOR_B_ID, 'Jorge Pérez', 'SENIOR');
  const repo = createMongooseSeniorAssignmentRepository();
  await repo.assign({ seniorId: SENIOR_B_ID, caregiverId: CAREGIVER_ID, assignedBy: FAMILIAR_ID, assignedAt: NOW });
  await repo.assign({ seniorId: SENIOR_ID, caregiverId: CAREGIVER_ID, assignedBy: FAMILIAR_ID, assignedAt: LATER });

  // El perfil: del más antiguo al más nuevo, con nombre del cuidador.
  const ofSenior = await repo.listAssignmentsOfSenior(SENIOR_ID);
  assert.deepEqual(
    ofSenior.map((entry) => ({ caregiverId: entry.caregiverId, fullName: entry.fullName })),
    [{ caregiverId: CAREGIVER_ID, fullName: 'Juan Cuidador' }],
  );
  // El Espacio Cuidador: del más antiguo al más nuevo, con nombre del adulto.
  const ofCaregiver = await repo.listAssignedSeniorsOfCaregiver(CAREGIVER_ID);
  assert.deepEqual(
    ofCaregiver.map((entry) => ({ seniorId: entry.seniorId, fullName: entry.fullName })),
    [
      { seniorId: SENIOR_B_ID, fullName: 'Jorge Pérez' },
      { seniorId: SENIOR_ID, fullName: 'Rosa Pérez' },
    ],
  );
});

mongoTest('S9: dropForFamiliar cae sólo las asignaciones de ESTE familiar', async () => {
  await clean();
  await seedUser(FAMILIAR_ID, 'Ana Familiar', 'CAREGIVER');
  await seedUser(FAMILIAR_B_ID, 'Beto Familiar', 'CAREGIVER');
  await seedUser(CAREGIVER_ID, 'Juan Cuidador', 'CAREGIVER');
  const repo = createMongooseSeniorAssignmentRepository();
  await repo.assign({ seniorId: SENIOR_ID, caregiverId: CAREGIVER_ID, assignedBy: FAMILIAR_ID, assignedAt: NOW });
  await repo.assign({ seniorId: SENIOR_B_ID, caregiverId: CAREGIVER_ID, assignedBy: FAMILIAR_B_ID, assignedAt: NOW });

  const dropped = await repo.dropForFamiliar(FAMILIAR_ID, CAREGIVER_ID, LATER);
  assert.deepEqual(dropped, [{ seniorId: SENIOR_ID }]);

  const statuses = await CaregiverAssignmentModel.find().sort({ seniorId: 1 }).lean<{
    seniorId: { toString(): string };
    status: string;
    removedAt: Date | null;
  }[]>();
  assert.deepEqual(
    statuses.map((doc) => ({ seniorId: doc.seniorId.toString(), status: doc.status })),
    [
      { seniorId: SENIOR_ID, status: 'REMOVED' },
      { seniorId: SENIOR_B_ID, status: 'ACTIVE' },
    ],
  );
  // Reintentar sobre lo ya caído: la lista vuelve con el perfil del par —
  // R4-RETRY-GAP: el reintento vuelve a correr la transición S5 — y la
  // asignación del otro familiar no se toca.
  const retry = await repo.dropForFamiliar(FAMILIAR_ID, CAREGIVER_ID, NOW);
  assert.deepEqual(retry, [{ seniorId: SENIOR_ID }]);
  const trasReintento = await CaregiverAssignmentModel.find().sort({ seniorId: 1 }).lean<
    { seniorId: { toString(): string }; status: string }[]
  >();
  assert.deepEqual(
    trasReintento.map((doc) => ({ seniorId: doc.seniorId.toString(), status: doc.status })),
    [
      { seniorId: SENIOR_ID, status: 'REMOVED' },
      { seniorId: SENIOR_B_ID, status: 'ACTIVE' },
    ],
  );
});
