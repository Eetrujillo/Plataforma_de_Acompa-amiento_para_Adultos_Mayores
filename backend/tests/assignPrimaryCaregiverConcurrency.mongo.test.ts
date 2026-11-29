/**
 * HU-012 — pin contra MongoDB REAL de la reasignación concurrente del principal.
 *
 * La regla del `OWNER` sostiene la invariante **por construcción**: el alta
 * escribe un `OWNER` `ACTIVE`, la reasignación nunca deja el perfil sin
 * principal, la reactivación sólo vuelve como `FAMILY` y revocar es UNA
 * escritura condicionada a `{ status: 'ACTIVE', role: 'FAMILY' }`. Si dos
 * peticiones simultáneas se degradaran el uno al otro, el perfil quedaría sin
 * `OWNER` y la revocación del `OWNER` —que es lo que impide borrar el último
 * vínculo activo— dejaría de proteger nada.
 *
 * Este archivo pina lo que ningún doble en memoria puede ver, porque es una
 * carrera real entre dos peticiones: varias rondas de dos reasignaciones
 * simultáneas a objetivos distintos sobre un perfil con tres vínculos `ACTIVE`.
 * La propiedad que se afirma **no depende de la implementación**: al terminar
 * cada ronda el perfil conserva al menos un `OWNER` `ACTIVE`, y nunca queda con
 * cero vínculos activos. Si una ronda deja cero `OWNER`, eso es el defecto que
 * el pin existe para ver, no un caso a debilitar.
 *
 * Misma disciplina que los demás pines: sin `MONGO_URL` se saltea entero, se
 * niega a correr contra una base que no empiece con `chk-`, usa el prefijo
 * `chk-hu012-swap-` en todo lo que siembra y una base propia del archivo,
 * porque `node --test` corre los archivos en paralelo y cada uno dropea la suya.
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
const EMAIL_PREFIX = 'chk-hu012-swap-';
const HOUR = 60 * 60_000;
const NOW = new Date('2026-01-01T00:00:00.000Z');
const OWNER_ID = '507f1f77bcf86cd7994390c1';
const FAMILY_ID = '507f1f77bcf86cd7994390c2';
const OTHER_FAMILY_ID = '507f1f77bcf86cd7994390c3';
/** Rondas de la carrera: cada una dispara dos reasignaciones a la vez. */
const ROUNDS = 8;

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
  parsed.pathname = `/${dbName}-assign`;
  return parsed.toString();
}

const SWAP_MONGO_URL = MONGO_URL === '' ? '' : isolatedUrl(MONGO_URL);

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
      const connection = await connect(SWAP_MONGO_URL);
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

/**
 * Tres vínculos `ACTIVE` con fechas distintas: el `OWNER` del alta es el más
 * antiguo y los dos `FAMILY` entraron después. La diferencia de fechas importa
 * porque es el criterio con el que se elige a quién se le quita la etiqueta.
 */
async function seedThreeActiveLinks(email: string): Promise<string> {
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile(email), OWNER_ID, NOW);
  for (const [caregiverId, offset] of [
    [FAMILY_ID, 1],
    [OTHER_FAMILY_ID, 2],
  ] as const) {
    await repo.addCaregiverLink(
      createFamilyLink({
        seniorId: created.id,
        caregiverId,
        invitedBy: OWNER_ID,
        createdAt: new Date(NOW.getTime() + offset * HOUR),
      }),
    );
  }
  return created.id;
}

interface LinkShape {
  readonly caregiverId: string;
  readonly role: string;
  readonly status: string;
  readonly createdAt: string;
}

async function linksOf(seniorId: string): Promise<LinkShape[]> {
  const docs = await SeniorLinkModel.find({ seniorId }).sort({ createdAt: 1, _id: 1 }).lean();
  return docs.map((doc) => ({
    caregiverId: doc.caregiverId.toString(),
    role: doc.role,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  }));
}

function activeOwners(links: readonly LinkShape[]): LinkShape[] {
  return links.filter((link) => link.status === 'ACTIVE' && link.role === 'OWNER');
}

function activeLinks(links: readonly LinkShape[]): LinkShape[] {
  return links.filter((link) => link.status === 'ACTIVE');
}

after(async () => {
  if (MONGO_URL === '') return;
  await clean();
  const connection = await db();
  await connection.connection.db?.dropDatabase();
  await disconnect();
});

// HU-012/S9 — dos reasignaciones simultáneas a objetivos distintos convergen:
// cada ronda termina con al menos un `OWNER` `ACTIVE`, nunca con cero.
mongoTest('rondas de dos reasignaciones simultáneas nunca dejan el perfil sin OWNER', async () => {
  await clean();
  const repo = createMongooseSeniorRepository();
  const seniorId = await seedThreeActiveLinks('carrera@seniors.local');

  // Los pares rotan a propósito: una ronda puede terminar con dos principales
  // (estado seguro que la siguiente petición repara) y la siguiente vuelve a
  // apuntar a esos dos. Fijar un solo par dejaría la carrera sin cubrir.
  const pairs: readonly (readonly [string, string])[] = [
    [FAMILY_ID, OTHER_FAMILY_ID],
    [OTHER_FAMILY_ID, OWNER_ID],
    [OWNER_ID, FAMILY_ID],
  ];

  for (let round = 0; round < ROUNDS; round += 1) {
    const pair = pairs[round % pairs.length];
    assert.ok(pair !== undefined);
    const [first, second] = pair;

    const outcomes = await Promise.all([
      repo.assignPrimaryCaregiver(seniorId, first),
      repo.assignPrimaryCaregiver(seniorId, second),
    ]);
    const links = await linksOf(seniorId);
    const detail =
      `ronda=${round + 1}/${ROUNDS} objetivos=${first},${second} ` +
      `resultados=${JSON.stringify(outcomes)} vínculos=${JSON.stringify(links)}`;

    // Las dos reasignaciones encuentran su vínculo `ACTIVE`: el 404 no aplica.
    assert.deepEqual(outcomes, [first, second], `las dos promociones matchan — ${detail}`);
    // La propiedad que sostiene la regla del `OWNER`, sin mirar cómo se logra.
    assert.ok(
      activeOwners(links).length >= 1,
      `la ronda ${round + 1} dejó el perfil sin OWNER activo — ${detail}`,
    );
    // Y el perfil nunca queda sin vínculos activos: sobre eso se apoya S9.
    assert.ok(
      activeLinks(links).length >= 1,
      `la ronda ${round + 1} dejó el perfil sin vínculos activos — ${detail}`,
    );
  }

  // Al final del ciclo el perfil sigue administrable: un solo documento por par
  // (la carrera no duplica) y el `OWNER` vivo no se puede revocar.
  const links = await linksOf(seniorId);
  assert.equal(links.length, 3, `la carrera no duplica vínculos — ${JSON.stringify(links)}`);
  const owner = activeOwners(links)[0];
  assert.ok(owner !== undefined, 'queda un OWNER activo al terminar las rondas');
  assert.equal(await repo.revokeCaregiverLink(seniorId, owner.caregiverId), 'CURRENT_OWNER');
  assert.ok((await linksOf(seniorId)).some((link) => link.role === 'OWNER'));
});
