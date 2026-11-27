/**
 * HU-005/HU-007 — pines de persistencia del slice seniors contra MongoDB REAL.
 * Los dobles en memoria no ven índices únicos ni el orden de escritura, y las
 * dos veces anteriores un defecto del adaptador escapó por ahí (HU-002, HU-004).
 *
 * Reglas del arnés (las mismas que HU-004):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu005-` y se limpia al final.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, disconnect, type Mongoose } from 'mongoose';

import { createMongooseSeniorRepository } from '../src/modules/seniors/infrastructure/MongooseSeniorRepository.ts';
import {
  createSenior,
  DEFAULT_TIMEZONE,
  type SeniorProfileDocument,
} from '../src/modules/seniors/domain/seniorProfile.ts';
import { createFamilyLink } from '../src/modules/seniors/domain/seniorLink.ts';
import { SeniorLinkModel } from '../src/shared/models/SeniorLink.ts';
import { UserModel } from '../src/shared/models/User.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const EMAIL_PREFIX = 'chk-hu005-';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const OWNER_ID = '507f1f77bcf86cd7994390a1';
const FAMILY_ID = '507f1f77bcf86cd7994390a2';
const STRANGER_ID = '507f1f77bcf86cd7994390a3';

function extractDbName(url: string): string | null {
  try {
    const parsed = new URL(url);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    return dbName === '' ? null : dbName;
  } catch {
    return null;
  }
}

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza
 * en paralelo: compartir la base con otro archivo que la dropea (HU-004) hace
 * que los índices desaparezcan a mitad de carrera. La base de este archivo se
 * deriva del nombre configurado y sigue empezando con `chk-`.
 */
function isolatedUrl(url: string): string {
  const parsed = new URL(url);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  parsed.pathname = `/${dbName}-seniors`;
  return parsed.toString();
}

const SENIORS_MONGO_URL = MONGO_URL === '' ? '' : isolatedUrl(MONGO_URL);

function mongoTest(name: string, body: () => Promise<void>): void {
  test(name, async (t) => {
    if (MONGO_URL === '') {
      t.skip('MONGO_URL no está definida: este pin exige Mongo real');
      return;
    }
    const dbName = extractDbName(MONGO_URL);
    if (dbName === null || !dbName.startsWith('chk-')) {
      throw new Error(
        `El arnés se niega a correr contra la base "${dbName ?? 'desconocida'}" de MONGO_URL: ` +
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
      const connection = await connect(SENIORS_MONGO_URL);
      // Los índices únicos son el sujeto de dos pines: hay que construirlos.
      await Promise.all([UserModel.init(), SeniorLinkModel.init()]);
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await UserModel.deleteMany({ email: { $regex: `^${EMAIL_PREFIX}` } });
  await SeniorLinkModel.deleteMany({});
}

function profileInput(): Parameters<typeof createSenior>[0] {
  return {
    fullName: 'Rosa Pérez',
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: ['hipertensión'],
    medications: ['losartán'],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
  };
}

/** El perfil sintético lleva el prefijo de la casa para que `clean` lo borre. */
function taggedProfile(email: string): SeniorProfileDocument {
  const senior = createSenior(profileInput());
  return { ...senior, email: `${EMAIL_PREFIX}${email}` };
}

after(async () => {
  if (MONGO_URL === '') return;
  await clean();
  const connection = await db();
  await SeniorLinkModel.deleteMany({});
  await connection.connection.db?.dropDatabase();
  await disconnect();
});

// S1, S6 — el alta escribe el perfil y el primer vínculo.
mongoTest('createSeniorProfile persiste el perfil y el vínculo OWNER del alta', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const profile = taggedProfile('alta@seniors.local');

  const created = await repo.createSeniorProfile(profile, OWNER_ID, NOW);

  assert.equal(created.fullName, 'Rosa Pérez');
  assert.equal(created.timezone, DEFAULT_TIMEZONE);
  assert.equal(created.linkStatus, 'PENDING');
  assert.deepEqual(created.allergies, ['penicilina']);
  assert.deepEqual(created.emergencyContact, { fullName: 'Ana Pérez', phone: '+573001234567' });

  const links = await SeniorLinkModel.find({ seniorId: created.id }).lean();
  assert.equal(links.length, 1);
  assert.equal(links[0]?.role, 'OWNER');
  assert.equal(links[0]?.status, 'ACTIVE');
  assert.equal(links[0]?.caregiverId.toString(), OWNER_ID);
});

// S1, S3 — dos familiares conviven; agregar no revoca.
mongoTest('addCaregiverLink suma un segundo familiar sin tocar el vínculo existente', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile('dos@seniors.local'), OWNER_ID, NOW);

  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );

  const links = await SeniorLinkModel.find({ seniorId: created.id }).lean();
  assert.equal(links.length, 2);
  const owner = links.find((link) => link.role === 'OWNER');
  const family = links.find((link) => link.role === 'FAMILY');
  assert.equal(owner?.status, 'ACTIVE');
  assert.equal(owner?.caregiverId.toString(), OWNER_ID);
  assert.equal(family?.caregiverId.toString(), FAMILY_ID);

  // Repetir el alta del mismo familiar no duplica ni revoca (índice único + upsert).
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );
  assert.equal(await SeniorLinkModel.countDocuments({ seniorId: created.id }), 2);
});

// S1, S4, S5 — la lista y el detalle se acotan por vínculo.
mongoTest('listSeniorsForCaregiver y findSeniorForCaregiver se acotan por vínculo activo', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile('acota@seniors.local'), OWNER_ID, NOW);
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );

  assert.deepEqual(
    (await repo.listSeniorsForCaregiver(OWNER_ID)).map((senior) => senior.id),
    [created.id],
  );
  // S2: el segundo familiar ve lo mismo que el primero.
  assert.deepEqual(
    (await repo.listSeniorsForCaregiver(FAMILY_ID)).map((senior) => senior.id),
    [created.id],
  );
  // S5: el no vinculado no ve nada.
  assert.deepEqual(await repo.listSeniorsForCaregiver(STRANGER_ID), []);
  assert.equal(await repo.findSeniorForCaregiver(created.id, STRANGER_ID), null);

  const found = await repo.findSeniorForCaregiver(created.id, FAMILY_ID);
  assert.equal(found?.id, created.id);
  assert.equal(found?.bloodType, 'O+');
});

// Falla cerrado: un vínculo revocado no autoriza nada.
mongoTest('un vínculo REVOKED no autoriza la lectura del perfil', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile('revoca@seniors.local'), OWNER_ID, NOW);
  await SeniorLinkModel.updateMany({ seniorId: created.id }, { $set: { status: 'REVOKED' } });

  assert.equal(await repo.findSeniorForCaregiver(created.id, OWNER_ID), null);
  assert.deepEqual(await repo.listSeniorsForCaregiver(OWNER_ID), []);
});

// S4 — el listado de familiares de un adulto, con nombre y rol.
mongoTest('listCaregiversOfSenior devuelve los N familiares vinculados', async () => {
  await clean();
  await db();
  await UserModel.create({
    email: `${EMAIL_PREFIX}owner@seniors.local`,
    fullName: 'Esteban Trujillo',
    role: 'CAREGIVER',
  });
  const owner = await UserModel.findOne({ email: `${EMAIL_PREFIX}owner@seniors.local` }).lean();
  assert.ok(owner !== null);
  const ownerId = owner._id.toString();
  await UserModel.create({
    email: `${EMAIL_PREFIX}family@seniors.local`,
    fullName: 'Ana Pérez',
    role: 'CAREGIVER',
  });
  const family = await UserModel.findOne({ email: `${EMAIL_PREFIX}family@seniors.local` }).lean();
  assert.ok(family !== null);

  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile('familia@seniors.local'), ownerId, NOW);
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: family._id.toString(),
      invitedBy: ownerId,
      createdAt: NOW,
    }),
  );

  const caregivers = await repo.listCaregiversOfSenior(created.id);
  assert.equal(caregivers.length, 2);
  assert.deepEqual(
    caregivers.map((caregiver) => caregiver.fullName).sort(),
    ['Ana Pérez', 'Esteban Trujillo'],
  );
  assert.deepEqual(caregivers.map((caregiver) => caregiver.role).sort(), ['FAMILY', 'OWNER']);
});

// HU-012/S7-S10 — revocar es desactivar: el documento del vínculo queda.
mongoTest('revokeCaregiverLink escribe REVOKED y conserva el documento del vínculo', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(
    taggedProfile('revoca-familiar@seniors.local'),
    OWNER_ID,
    NOW,
  );
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );

  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'REVOKED');

  // El documento NO se borra: quedan los dos vínculos y sólo cambió el `status`.
  const links = await SeniorLinkModel.find({ seniorId: created.id }).lean();
  assert.equal(links.length, 2, 'revocar no borra el documento del vínculo');
  const family = links.find((link) => link.caregiverId.toString() === FAMILY_ID);
  assert.ok(family !== undefined);
  assert.equal(family.status, 'REVOKED');
  // Rol, invitador y fecha del alta sobreviven a la revocación (S7).
  assert.equal(family.role, 'FAMILY');
  assert.equal(family.invitedBy?.toString(), OWNER_ID);
  assert.equal(family.createdAt.toISOString(), NOW.toISOString());
  // El otro vínculo no se tocó.
  assert.equal(
    links.find((link) => link.caregiverId.toString() === OWNER_ID)?.status,
    'ACTIVE',
  );

  // El revocado deja de autorizar y desaparece del listado (sólo ACTIVE).
  assert.equal(await repo.findSeniorForCaregiver(created.id, FAMILY_ID), null);
  // El perfil sigue accesible para el otro familiar: revocar no lo tocó (S10).
  assert.notEqual(await repo.findSeniorForCaregiver(created.id, OWNER_ID), null);

  // S8: repetirlo es idempotente y no reescribe; S9: el último activo no se revoca.
  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'ALREADY_REVOKED');
  assert.equal(await repo.revokeCaregiverLink(created.id, OWNER_ID), 'LAST_CAREGIVER');
  const owner = await SeniorLinkModel.findOne({
    seniorId: created.id,
    caregiverId: OWNER_ID,
  }).lean();
  assert.equal(owner?.status, 'ACTIVE');
  // S9 «no escribe nada»: el 409 deja el efecto neto en cero. El par rechazado
  // sigue `ACTIVE`, el perfil conserva exactamente ese único vínculo activo y
  // el vínculo revocado antes sigue revocado.
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, status: 'ACTIVE' }),
    1,
    'tras el 409 el perfil conserva su único vínculo activo',
  );
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, status: 'REVOKED' }),
    1,
  );

  // S8: sin vínculo, o con un id que no son 24 hex, no se toca la base.
  assert.equal(await repo.revokeCaregiverLink(created.id, STRANGER_ID), 'NOT_LINKED');
  assert.equal(await repo.revokeCaregiverLink(created.id, 'no-es-un-id'), 'NOT_LINKED');
  assert.equal(await SeniorLinkModel.countDocuments({ seniorId: created.id }), 2);
});

// HU-012/S9 — el deshacer del 409 es de SU documento, no del perfil: una
// revocación concurrente (o anterior) no se resucita. Sin esta separación, una
// revocación que ya se había ganado volvería a `ACTIVE` y el familiar
// desvinculado recuperaría el acceso sin que nadie lo pidiera.
mongoTest('el 409 deshace sólo su propia escritura y no resucita al revocado', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(
    taggedProfile('deshace@seniors.local'),
    OWNER_ID,
    NOW,
  );
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );

  // (1) El segundo familiar se revoca y queda un solo `ACTIVE` (el del alta).
  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'REVOKED');
  // (2) Revocar al último se rechaza (S9): su escritura se deshace.
  assert.equal(await repo.revokeCaregiverLink(created.id, OWNER_ID), 'LAST_CAREGIVER');

  const links = await SeniorLinkModel.find({ seniorId: created.id }).lean();
  const owner = links.find((link) => link.caregiverId.toString() === OWNER_ID);
  const family = links.find((link) => link.caregiverId.toString() === FAMILY_ID);
  assert.equal(owner?.status, 'ACTIVE', 'el deshacer devuelve su vínculo a ACTIVE');
  assert.equal(family?.status, 'REVOKED', 'el deshacer no toca al familiar ya revocado');
  assert.equal(links.length, 2, 'el deshacer no borra ni crea documentos');
  // El familiar revocado sigue sin acceso: su revocación no se perdió (S7/S10).
  assert.equal(await repo.findSeniorForCaregiver(created.id, FAMILY_ID), null);

  // (3) La otra revocación sigue devolviendo su 204 idempotente, es decir el
  // vínculo sigue `REVOKED` y no hubo ninguna transición nueva (S8).
  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'ALREADY_REVOKED');
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, status: 'ACTIVE' }),
    1,
  );

  // (4) Y no queda nada trabado: cuando el familiar vuelve a estar vinculado por
  // aceptar una invitación (S11), su revocación vuelve a funcionar.
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, status: 'ACTIVE' }),
    2,
  );
  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'REVOKED');
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, status: 'ACTIVE' }),
    1,
  );
});

// HU-012/S11 — reactivar es un acto explícito: la aceptación de una invitación
// del mismo par vuelve a dejar `ACTIVE` el vínculo, sin recrear el documento.
mongoTest('addCaregiverLink reactiva el vínculo REVOKED del par', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(
    taggedProfile('reactiva@seniors.local'),
    OWNER_ID,
    NOW,
  );
  const OTHER_INVITER_ID = '507f1f77bcf86cd7994390a4';
  const LATER = new Date(NOW.getTime() + 60 * 60_000);

  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );
  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'REVOKED');
  assert.equal(await repo.findSeniorForCaregiver(created.id, FAMILY_ID), null);

  // La invitación nueva trae otro invitador y otra hora: ninguno de los dos
  // reescribe la fecha del alta original.
  const reactivated = await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OTHER_INVITER_ID,
      createdAt: LATER,
    }),
  );

  assert.equal(reactivated.status, 'ACTIVE');
  assert.equal(reactivated.role, 'FAMILY');
  assert.equal(reactivated.invitedBy, OTHER_INVITER_ID);
  assert.equal(reactivated.createdAt.toISOString(), NOW.toISOString());

  // Un solo documento para el par: se reactivó, no se duplicó.
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, caregiverId: FAMILY_ID }),
    1,
  );
  assert.equal(await SeniorLinkModel.countDocuments({ seniorId: created.id }), 2);
  const stored = await SeniorLinkModel.findOne({
    seniorId: created.id,
    caregiverId: FAMILY_ID,
  }).lean();
  assert.equal(stored?.status, 'ACTIVE');
  assert.equal(stored?.createdAt.toISOString(), NOW.toISOString());
  // Volver a `ACTIVE` es lo que devuelve el acceso (falla cerrada al revés).
  assert.notEqual(await repo.findSeniorForCaregiver(created.id, FAMILY_ID), null);
  // Ningún otro vínculo del perfil se tocó.
  const owner = await SeniorLinkModel.findOne({
    seniorId: created.id,
    caregiverId: OWNER_ID,
  }).lean();
  assert.equal(owner?.status, 'ACTIVE');
  assert.equal(owner?.role, 'OWNER');

  // Dos aceptaciones simultáneas del par revocado: la escritura condicionada a
  // `status: 'REVOKED'` deja una sola transición y un solo documento.
  assert.equal(await repo.revokeCaregiverLink(created.id, FAMILY_ID), 'REVOKED');
  await Promise.all([
    repo.addCaregiverLink(
      createFamilyLink({
        seniorId: created.id,
        caregiverId: FAMILY_ID,
        invitedBy: OTHER_INVITER_ID,
        createdAt: LATER,
      }),
    ),
    repo.addCaregiverLink(
      createFamilyLink({
        seniorId: created.id,
        caregiverId: FAMILY_ID,
        invitedBy: OWNER_ID,
        createdAt: LATER,
      }),
    ),
  ]);
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId: created.id, caregiverId: FAMILY_ID }),
    1,
  );
  const afterRace = await SeniorLinkModel.findOne({
    seniorId: created.id,
    caregiverId: FAMILY_ID,
  }).lean();
  assert.equal(afterRace?.status, 'ACTIVE');
  assert.equal(afterRace?.createdAt.toISOString(), NOW.toISOString());
});

// El índice único de `email` sigue siendo honesto con el correo sintético.
mongoTest('el correo sintético del perfil es único en la colección users', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const first = await repo.createSeniorProfile(createSenior(profileInput()), OWNER_ID, NOW);
  const second = await repo.createSeniorProfile(createSenior(profileInput()), OWNER_ID, NOW);

  assert.notEqual(first.id, second.id);
  const stored = await UserModel.find({ role: 'SENIOR' }).lean();
  const emails = stored.map((doc) => doc.email);
  assert.equal(new Set(emails).size, emails.length);
});
