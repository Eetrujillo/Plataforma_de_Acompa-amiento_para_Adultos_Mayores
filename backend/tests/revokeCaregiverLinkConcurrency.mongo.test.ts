/**
 * HU-012 / T2 — pin contra MongoDB REAL de la revocación concurrente (S9).
 *
 * La regla del `OWNER` sostiene la invariante **por construcción**: el alta
 * escribe un `OWNER` `ACTIVE`, `assignPrimaryCaregiver` deja exactamente uno, la
 * reactivación sólo vuelve como `FAMILY` y revocar es UNA escritura condicionada
 * a `{ status: 'ACTIVE', role: 'FAMILY' }`. No hay conteo ni deshacer, así que
 * ninguna carrera puede dejar el perfil sin principal.
 *
 * Este archivo pina lo que ningún doble en memoria puede ver, porque es una
 * carrera real entre dos peticiones:
 *
 * - dos revocaciones simultáneas de vínculos `FAMILY` no tocan al `OWNER`: los
 *   dos ganan, el `OWNER` sigue `ACTIVE` y nunca quedan cero `ACTIVE`;
 * - revocar al `OWNER` en paralelo con otra revocación siempre se rechaza y no
 *   escribe nada, haya los vínculos que haya.
 *
 * Misma disciplina que los demás pines: sin `MONGO_URL` se saltea entero, se
 * niega a correr contra una base que no empiece con `chk-`, usa el prefijo
 * `chk-` en todo lo que siembra y una base propia del archivo, porque
 * `node --test` corre los archivos en paralelo y cada uno dropea la suya.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, disconnect, type Mongoose } from 'mongoose';

import { createMongooseSeniorRepository } from '../src/modules/seniors/infrastructure/MongooseSeniorRepository.ts';
import {
  createSenior,
  type SeniorProfileDocument,
} from '../src/modules/seniors/domain/seniorProfile.ts';
import { createFamilyLink } from '../src/modules/seniors/domain/seniorLink.ts';
import { SeniorLinkModel } from '../src/shared/models/SeniorLink.ts';
import { UserModel } from '../src/shared/models/User.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const EMAIL_PREFIX = 'chk-hu012-race-';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const OWNER_ID = '507f1f77bcf86cd7994390b1';
const FAMILY_ID = '507f1f77bcf86cd7994390b2';
const OTHER_FAMILY_ID = '507f1f77bcf86cd7994390b3';

function extractDbName(url: string): string | null {
  try {
    const parsed = new URL(url);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    return dbName === '' ? null : dbName;
  } catch {
    return null;
  }
}

/** Base propia del archivo: la del `MONGO_URL` más un sufijo, sin perder el `chk-`. */
function isolatedUrl(url: string): string {
  const parsed = new URL(url);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  parsed.pathname = `/${dbName}-race`;
  return parsed.toString();
}

const RACE_MONGO_URL = MONGO_URL === '' ? '' : isolatedUrl(MONGO_URL);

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
      const connection = await connect(RACE_MONGO_URL);
      // El índice único `(seniorId, caregiverId)` es parte del sujeto: se construye.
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

/** El `OWNER` del alta y dos `FAMILY`: el mínimo para dos revocaciones legales. */
async function seedLinks(seniorProfileEmail: string): Promise<string> {
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile(seniorProfileEmail), OWNER_ID, NOW);
  for (const caregiverId of [FAMILY_ID, OTHER_FAMILY_ID]) {
    await repo.addCaregiverLink(
      createFamilyLink({ seniorId: created.id, caregiverId, invitedBy: OWNER_ID, createdAt: NOW }),
    );
  }
  return created.id;
}

after(async () => {
  if (MONGO_URL === '') return;
  await clean();
  const connection = await db();
  await connection.connection.db?.dropDatabase();
  await disconnect();
});

// HU-012/S9 — dos revocaciones de FAMILY a la vez no tocan al `OWNER`.
mongoTest('dos revocaciones simultáneas de FAMILY dejan al OWNER intacto', async () => {
  await clean();
  const seniorId = await seedLinks('carrera@seniors.local');
  const repo = createMongooseSeniorRepository();

  const outcomes = await Promise.all([
    repo.revokeCaregiverLink(seniorId, FAMILY_ID),
    repo.revokeCaregiverLink(seniorId, OTHER_FAMILY_ID),
  ]);

  const links = await SeniorLinkModel.find({ seniorId }).lean();
  const owner = links.find((link) => link.caregiverId.toString() === OWNER_ID);
  const detail =
    `resultados=${JSON.stringify(outcomes)} ` +
    `vínculos=${JSON.stringify(
      links.map((link) => ({ caregiverId: link.caregiverId.toString(), status: link.status })),
    )}`;

  // Las dos ganan: la escritura está condicionada al par `ACTIVE` y `FAMILY`.
  assert.deepEqual(outcomes, ['REVOKED', 'REVOKED'], detail);
  // Y el `OWNER` no se movió: es lo que mantiene el perfil administrable.
  assert.equal(owner?.status, 'ACTIVE', `el OWNER sigue ACTIVE — ${detail}`);
  assert.equal(owner?.role, 'OWNER', detail);
  // La invariante de S9 sigue en pie por construcción, no por conteo.
  assert.equal(links.filter((link) => link.status === 'ACTIVE').length, 1, detail);
  // Revocar no borra documentos: siguen siendo tres.
  assert.equal(links.length, 3, `revocar no borra documentos — ${detail}`);
  assert.notEqual(await repo.findSeniorForCaregiver(seniorId, OWNER_ID), null);
  assert.equal(await repo.findSeniorForCaregiver(seniorId, FAMILY_ID), null);

  // Y es repetible: sobre lo ya revocado, el 204 idempotente de S8.
  assert.equal(await repo.revokeCaregiverLink(seniorId, FAMILY_ID), 'ALREADY_REVOKED');
  assert.equal(await repo.revokeCaregiverLink(seniorId, OTHER_FAMILY_ID), 'ALREADY_REVOKED');
});

// HU-012/S9 — la negativa al `OWNER` no depende de cuántos vínculos haya: es la
// etiqueta, no el saldo, lo que decide, y por eso no hay carrera posible.
mongoTest('revocar al OWNER en paralelo con un FAMILY siempre se rechaza', async () => {
  await clean();
  const seniorId = await seedLinks('carrera-owner@seniors.local');
  const repo = createMongooseSeniorRepository();

  const outcomes = await Promise.all([
    repo.revokeCaregiverLink(seniorId, OWNER_ID),
    repo.revokeCaregiverLink(seniorId, FAMILY_ID),
  ]);

  const links = await SeniorLinkModel.find({ seniorId }).lean();
  const detail =
    `resultados=${JSON.stringify(outcomes)} ` +
    `vínculos=${JSON.stringify(
      links.map((link) => ({ caregiverId: link.caregiverId.toString(), status: link.status })),
    )}`;

  assert.equal(outcomes[0], 'CURRENT_OWNER', `el OWNER nunca se revoca — ${detail}`);
  assert.equal(outcomes[1], 'REVOKED', `el FAMILY sí se revoca — ${detail}`);
  assert.equal(
    links.find((link) => link.caregiverId.toString() === OWNER_ID)?.status,
    'ACTIVE',
    detail,
  );
  // Quedan el `OWNER` y el tercer `FAMILY`: nunca cero `ACTIVE`.
  assert.equal(links.filter((link) => link.status === 'ACTIVE').length, 2, detail);

  // El 409 es repetible y sigue sin escribir, también después de la carrera.
  assert.equal(await repo.revokeCaregiverLink(seniorId, OWNER_ID), 'CURRENT_OWNER');
  assert.equal(
    await SeniorLinkModel.countDocuments({ seniorId, role: 'OWNER', status: 'ACTIVE' }),
    1,
    'exactamente un OWNER activo',
  );
});

