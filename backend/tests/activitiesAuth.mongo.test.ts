/**
 * HU-013 — S6/S11/S12/S14 contra Mongo real: la propiedad y lo que se escribe.
 *
 * Nació como sonda de la verificación independiente y se quedó como pin: un
 * REVOKED, un perfil sin vínculo, el id de un CAREGIVER, un id inexistente y uno
 * mal formado responden el mismo cuerpo y dejan CERO escrituras; el único
 * vínculo ACTIVE sí escribe; el documento guardado no lleva campos de aprobación
 * ni de repetición; el índice { seniorId, scheduledAt } existe en la colección; y
 * el enum del modelo es exactamente `ACTIVITY_STATUSES`.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { connect, disconnect } from 'mongoose';

import { CreateActivity } from '../src/modules/activities/application/CreateActivity.ts';
import { ACTIVITY_STATUSES } from '../src/modules/activities/domain/activity.ts';
import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import { createMongooseSeniorRepository } from '../src/modules/seniors/infrastructure/MongooseSeniorRepository.ts';
import { createSeniorActorAdapter } from '../src/modules/seniors/infrastructure/SeniorActorAdapter.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { SeniorLinkModel } from '../src/shared/models/SeniorLink.ts';
import { UserModel } from '../src/shared/models/User.ts';
import { AppError } from '../src/shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';

// La base de este archivo se deriva del nombre configurado, no de una constante: con
// un nombre fijo, dos corridas en el mismo host —o dos shards de CI— compartían base
// y se borraban los datos entre sí. La derivación y el guard viven en
// `support/mongoTestDb.ts`, que exige UN segmento que empiece con `chk-`.
const URL_DB = isolatedUrl(MONGO_URL, '-auth') ?? '';
const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

/** R3-002: la limpieza sólo tiene sentido si este archivo llegó a conectar. */
let connectedOnce = false;

const NOW = new Date('2026-01-01T00:00:00.000Z');

test('SONDA S6/S11/S12/S14: con Mongo real solo un vinculo ACTIVE escribe', async (t) => {
  if (MONGO_URL === '') {
    t.skip('MONGO_URL no esta definida');
    return;
  }
  const dbName = decodeURIComponent(new URL(MONGO_URL).pathname.replace(/^\/+/, ''));
  if (!GUARD_ACCEPTS) throw new Error('base no permitida: ' + dbName);

  const connection = await connect(URL_DB, { serverSelectionTimeoutMS: 10000 });
  connectedOnce = true;
  try {
  await UserModel.init();
  await SeniorLinkModel.init();
  await ActivityModel.init();
  await UserModel.deleteMany({});
  await SeniorLinkModel.deleteMany({});
  await ActivityModel.deleteMany({});

  const sen = await UserModel.create({
    email: 'chk-hu013-probe-senior@example.com',
    bloodType: 'O+',
    emergencyContact: { fullName: 'Ana Probe', phone: '+573001234567' },
    fullName: 'Rosa Probe',
    role: 'SENIOR',
    timezone: 'Asia/Kathmandu',
    linkStatus: 'PENDING',
  });
  const cg = await UserModel.create({
    email: 'chk-hu013-probe-cg@example.com',
    fullName: 'Cuidador Probe',
    role: 'CAREGIVER',
  });
  const revokedSen = await UserModel.create({
    email: 'chk-hu013-probe-revoked@example.com',
    bloodType: 'O+',
    emergencyContact: { fullName: 'Ana Probe', phone: '+573001234567' },
    fullName: 'Rosa Revocada',
    role: 'SENIOR',
    timezone: 'Europe/Madrid',
  });
  const noLinkSen = await UserModel.create({
    email: 'chk-hu013-probe-nolink@example.com',
    bloodType: 'O+',
    emergencyContact: { fullName: 'Ana Probe', phone: '+573001234567' },
    fullName: 'Rosa Sin Vinculo',
    role: 'SENIOR',
    timezone: 'Europe/Madrid',
  });

  await SeniorLinkModel.create({
    seniorId: sen._id,
    caregiverId: cg._id,
    role: 'FAMILY',
    status: 'ACTIVE',
    createdAt: NOW,
  });
  await SeniorLinkModel.create({
    seniorId: revokedSen._id,
    caregiverId: cg._id,
    role: 'OWNER',
    status: 'REVOKED',
    createdAt: NOW,
  });

  const seniorRepository = createMongooseSeniorRepository();
  const useCase = new CreateActivity({
    activities: createMongooseActivityRepository(),
    // T2/S8: la creación pregunta por la RELACIÓN; la asignación no participa
    // en este pin (no hay ninguna), así que el puerto de lectura devuelve null.
    seniorActors: createSeniorActorAdapter(seniorRepository, {
      findActiveAssignment: async () => null,
      listActiveCaregiverIdsOfSenior: async () => [],
    }),
    clock: { now: () => NOW },
    newSeriesId: () => '507f1f77bcf86cd7994390ff',
  });
  const run = (seniorId: string) =>
    useCase.execute({
      seniorId,
      caregiverId: cg._id.toString(),
      body: { title: 'Caminata', localDateTime: '2026-03-14T08:30' },
    });

  async function denied(seniorId: string) {
    try {
      await run(seniorId);
    } catch (error) {
      assert.ok(error instanceof AppError, seniorId + ': ' + String(error));
      assert.equal(error.statusCode, 404);
      assert.equal(error.code, 'SENIOR_NOT_FOUND');
      assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(error.details, undefined);
      return JSON.stringify({ statusCode: error.statusCode, code: error.code, message: error.message });
    }
    assert.fail('se esperaba 404 para ' + seniorId);
  }

  const ajeno = await denied(noLinkSen._id.toString());
  const revocado = await denied(revokedSen._id.toString());
  const inexistente = await denied('507f1f77bcf86cd799439099');
  const malformado = await denied('no-es-un-id');
  const idDeCaregiver = await denied(cg._id.toString());
  assert.equal(revocado, ajeno);
  assert.equal(inexistente, ajeno);
  assert.equal(malformado, ajeno);
  assert.equal(idDeCaregiver, ajeno);
  assert.equal(await ActivityModel.countDocuments({}), 0, 'ningun 404 escribio');

  const ok = await run(sen._id.toString());
  assert.equal(ok.activity.seniorId, sen._id.toString());
  assert.equal(ok.activity.timezone, 'Asia/Kathmandu');
  assert.equal(ok.activity.scheduledAt.toISOString(), '2026-03-14T02:45:00.000Z');
  assert.equal(ok.activity.status, 'PENDING_APPROVAL');
  assert.equal(ok.activity.createdBy, cg._id.toString());
  assert.deepEqual(ok.warnings, []);

  const raw = await ActivityModel.findOne({ seniorId: sen._id }).lean();
  assert.ok(raw !== null);
  const keys = Object.keys(raw).sort();
  for (const forbidden of ['approvedBy', 'approvedAt', 'description', 'repeat', 'linkStatus']) {
    assert.ok(!keys.includes(forbidden), 'campo inesperado ' + forbidden + ' en ' + keys.join(','));
  }
  assert.equal(raw.status, 'PENDING_APPROVAL');
  assert.ok(raw.scheduledAt instanceof Date);
  assert.equal(raw.createdAt.toISOString(), NOW.toISOString());

  const db = connection.connection.db;
  const indexes = db === undefined ? [] : await db.collection('activities').indexes();
  const dump = JSON.stringify(indexes);
  assert.ok(
    dump.includes('"seniorId":1,"scheduledAt":1'),
    'falta el indice { seniorId: 1, scheduledAt: 1 }: ' + dump,
  );
  assert.equal(
    JSON.stringify(ActivityModel.schema.path('status').options.enum),
    JSON.stringify([...ACTIVITY_STATUSES]),
  );
  assert.equal(await UserModel.countDocuments({ role: 'SENIOR', linkStatus: 'PENDING' }), 3);

  } finally {
    await disconnect();
  }
});

// R3-001 (advisory): la limpieza vive en un `after`, así corre también cuando una
// aserción falla. Antes estaba dentro del `try` y después de los asserts, de modo
// que un fallo dejaba la base sembrada en el host. El teardown es el único del
// arnés: borra esta base derivada y nunca la configurada en `MONGO_URL`.
after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  // R3-002: si el setup nunca conectó (base caída, credenciales malas), este
  // archivo no llegó a conectar ni a sembrar, así que no hay nada que borrar.
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, URL_DB);
});
