/**
 * R3-F3/F4 — pines contra MongoDB REAL de la lectura de la ficha médica y de
 * `findSeniorProfileById`, la ÚNICA lectura de producción de una sesión
 * `SENIOR` después de R3/F2.
 *
 * El gemelo HTTP (`seniorMedicalRead.test.ts`) compara una instantánea del
 * DOBLE en memoria: no puede ver lo que un write del driver cambia en el
 * documento persistido. Acá se lee el documento crudo de `users` antes y
 * después de la lectura — `updatedAt`, `linkStatus` y `sessionVersion`
 * incluidos en la comparación de documento entero — porque CUALQUIER
 * escritura accidental de la lectura tiene que partir este pin.
 *
 * Y R3/F4: `findSeniorProfileById` del adaptador Mongoose filtraba
 * `role: 'SENIOR'` sin pin ninguno — el doble en memoria no filtra por rol ni
 * puede fallar, así que ninguna prueba de la suite lo veía. Los dos casos de
 * abajo cierran ese agujero por mutación: el perfil SENIOR real se encuentra
 * y el `_id` de una cuenta `CAREGIVER` NO.
 *
 * Misma disciplina que los demás pines Mongo: sin `MONGO_URL` se saltea,
 * nunca corre contra una base que no empiece con `chk-`, todo lo sembrado
 * lleva el prefijo `chk-r3-ficha-` y la base es derivada propia del archivo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { GetSeniorMedicalRecord } from '../src/modules/seniors/application/GetSeniorMedicalRecord.ts';
import {
  createSenior,
  type SeniorProfileDocument,
} from '../src/modules/seniors/domain/seniorProfile.ts';
import { createMongooseSeniorRepository } from '../src/modules/seniors/infrastructure/MongooseSeniorRepository.ts';
import { SeniorLinkModel } from '../src/shared/models/SeniorLink.ts';
import { UserModel } from '../src/shared/models/User.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const EMAIL_PREFIX = 'chk-r3-ficha-';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const OWNER_ID = '507f1f77bcf86cd7994390e1';

/** Base propia del archivo: la del `MONGO_URL` más un sufijo, sin perder el `chk-`. */
const MEDICAL_MONGO_URL = isolatedUrl(MONGO_URL, '-medical') ?? '';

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
      const connection = await connect(MEDICAL_MONGO_URL);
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

/** El perfil sintético lleva el prefijo de la casa para que `clean` lo borre. */
function taggedProfile(email: string): SeniorProfileDocument {
  const senior = createSenior({
    fullName: 'Rosa Pérez',
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: ['hipertensión'],
    medications: ['losartán'],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
  });
  return { ...senior, email: `${EMAIL_PREFIX}${email}` };
}

/** El documento crudo de `users`, tal como el driver lo guarda (con `__v` y sellos). */
async function rawDocument(id: string): Promise<Record<string, unknown> | null> {
  return (await UserModel.findById(id).lean()) as Record<string, unknown> | null;
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  await teardownTestDb(MONGO_URL, MEDICAL_MONGO_URL);
});

// R3-F3 — la lectura de la ficha propia NO escribe NADA en el documento
// persistido: el documento crudo de `users` queda byte a byte igual después
// de la lectura, con `updatedAt`, `linkStatus` y `sessionVersion` incluidos.
mongoTest('la lectura de la ficha propia no escribe nada en el documento de users', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(
    taggedProfile('lectura-propia@seniors.local'),
    OWNER_ID,
    NOW,
  );
  const useCase = new GetSeniorMedicalRecord({ seniorRepository: repo });

  const antes = await rawDocument(created.id);
  assert.ok(antes !== null, 'el perfil se sembró');

  const record = await useCase.execute({
    seniorId: created.id,
    actorId: created.id,
    actorRole: 'SENIOR',
  });

  // S5: la proyección sigue siendo la de siempre — los mismos cinco campos.
  assert.equal(record.bloodType, 'O+');
  assert.deepEqual(record.allergies, ['penicilina']);
  assert.deepEqual(record.conditions, ['hipertensión']);
  assert.deepEqual(record.medications, ['losartán']);
  assert.deepEqual(record.emergencyContact, {
    fullName: 'Ana Pérez',
    phone: '+573001234567',
  });

  const despues = await rawDocument(created.id);
  // La comparación es de documento ENTERO: cualquier write del caso de uso —
  // un `updatedAt` nuevo, un `linkStatus` tocado, un `sessionVersion` sumado —
  // rompe esta igualdad, porque `timestamps: true` sella toda escritura.
  assert.deepEqual(despues, antes);
});

// R3-F4 — el perfil SENIOR real se encuentra por id, con su ficha mapeada.
mongoTest('findSeniorProfileById encuentra el perfil SENIOR real', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(
    taggedProfile('encontrado@seniors.local'),
    OWNER_ID,
    NOW,
  );

  const found = await repo.findSeniorProfileById(created.id);
  assert.ok(found !== null, 'el perfil SENIOR real se encuentra');
  assert.equal(found.id, created.id);
  assert.equal(found.fullName, 'Rosa Pérez');
  assert.equal(found.bloodType, 'O+');
  assert.deepEqual(found.allergies, ['penicilina']);
  assert.deepEqual(found.emergencyContact, { fullName: 'Ana Pérez', phone: '+573001234567' });
});

// R3-F4 — consultado por el `_id` de una cuenta que NO es SENIOR responde
// `null`. La cuenta lleva ficha médica VÁLIDA a propósito: así el filtro
// `role: 'SENIOR'` es la ÚNICA barrera de esta lectura — `tryMapSeniorProfile`
// ya no puede taparla, y una mutación que quite el filtro tiene que romper
// este pin con un 200 (perfil mapeado) en vez de `null`.
mongoTest('findSeniorProfileById ignora el _id de una cuenta CAREGIVER', async () => {
  await clean();
  await db();
  const repo = createMongooseSeniorRepository();
  const caregiver = await UserModel.create({
    email: `${EMAIL_PREFIX}cuidador-segun-rol@seniors.local`,
    fullName: 'Juan Gómez',
    role: 'CAREGIVER',
    // Se siembran a mano: el registro de auth no los escribe para un
    // CAREGIVER, pero el schema de `users` los permite en cualquier rol.
    bloodType: 'O+',
    allergies: ['sulfas'],
    conditions: ['migraña'],
    medications: ['ibuprofeno'],
    emergencyContact: { fullName: 'Luisa Gómez', phone: '+573007654321' },
  });

  assert.equal(await repo.findSeniorProfileById(caregiver._id.toString()), null);
});
