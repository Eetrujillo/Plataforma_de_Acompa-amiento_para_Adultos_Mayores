/**
 * HU-012 / T2 — pin contra MongoDB REAL de la revocación concurrente (S9).
 *
 * El adaptador Mongoose decide la regla del último familiar (S9) sobre una
 * lectura y escribe después. Con dos revocaciones simultáneas sobre los dos
 * vínculos `ACTIVE` del mismo perfil, el «leer y después decidir» deja que las
 * dos pasen la comprobación y que las dos escriban: el perfil termina con CERO
 * vínculos activos, el huérfano permanente que S9 existe para impedir, y
 * ninguna ruta puede repararlo (la invitación de HU-011 exige un invitador ya
 * vinculado).
 *
 * Este archivo pina la única propiedad que importa y que ningún doble en
 * memoria puede ver, porque es una carrera real entre dos peticiones:
 *
 * - nunca quedan cero vínculos `ACTIVE` (S9);
 * - como mucho UNA de las dos revocaciones queda escrita;
 * - el resultado cae en un conjunto cerrado de dos formas seguras: (i) una de
 *   las dos gana y queda 1 `ACTIVE` / 1 `REVOKED`, o (ii) las dos se rechazan y
 *   el efecto neto es cero: 2 `ACTIVE` / 0 `REVOKED`.
 *
 * No se pinea «exactamente un ganador»: cual de las dos formas sale depende del
 * intercalado de milisegundos entre las dos escrituras y los dos conteos, así
 * que sería un pin flaky. Lo que S9 garantiza es la invariante de seguridad
 * —el perfil nunca queda huérfano—, no la elección de un ganador; forzar esa
 * elección exigiría una primitiva de serialización que este slice no tiene.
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

/** Los dos vínculos `ACTIVE` del perfil: el del alta y el del segundo familiar. */
async function seedTwoActiveLinks(seniorProfileEmail: string): Promise<string> {
  const repo = createMongooseSeniorRepository();
  const created = await repo.createSeniorProfile(taggedProfile(seniorProfileEmail), OWNER_ID, NOW);
  await repo.addCaregiverLink(
    createFamilyLink({
      seniorId: created.id,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: NOW,
    }),
  );
  return created.id;
}

after(async () => {
  if (MONGO_URL === '') return;
  await clean();
  const connection = await db();
  await connection.connection.db?.dropDatabase();
  await disconnect();
});

// HU-012/S9 — la revocación concurrente no puede dejar el perfil huérfano.
mongoTest('dos revocaciones simultáneas nunca dejan el perfil sin vínculos ACTIVE', async () => {
  await clean();
  const seniorId = await seedTwoActiveLinks('carrera@seniors.local');
  const repo = createMongooseSeniorRepository();
  assert.equal(await SeniorLinkModel.countDocuments({ seniorId, status: 'ACTIVE' }), 2);

  // Las dos peticiones revocan un vínculo distinto, a la vez.
  const outcomes = await Promise.all([
    repo.revokeCaregiverLink(seniorId, OWNER_ID),
    repo.revokeCaregiverLink(seniorId, FAMILY_ID),
  ]);

  const links = await SeniorLinkModel.find({ seniorId }).lean();
  const activeCount = links.filter((link) => link.status === 'ACTIVE').length;
  const revokedCount = links.filter((link) => link.status === 'REVOKED').length;
  const detail =
    `resultados=${JSON.stringify(outcomes)} ` +
    `activos=${activeCount} revocados=${revokedCount} ` +
    `vínculos=${JSON.stringify(
      links.map((link) => ({ caregiverId: link.caregiverId.toString(), status: link.status })),
    )}`;

  // S9 es exactamente esta afirmación: nunca cero. Con la lectura previa a la
  // escritura las dos peticiones ganan y el perfil queda sin administración.
  assert.ok(activeCount >= 1, `el perfil nunca queda sin vínculos ACTIVE — ${detail}`);
  // El documento del vínculo nunca se borra: siguen siendo dos.
  assert.equal(links.length, 2, `revocar no borra documentos — ${detail}`);
  // Y como mucho una de las dos transiciones quedó escrita.
  assert.ok(revokedCount <= 1, `como mucho una revocación queda escrita — ${detail}`);

  const revokedOutcomes = outcomes.filter((outcome) => outcome === 'REVOKED').length;
  const lastOutcomes = outcomes.filter((outcome) => outcome === 'LAST_CAREGIVER').length;

  // El conjunto cerrado: o gana una, o se rechazan las dos. No se pinea
  // «exactamente un ganador» porque depende del intercalado de milisegundos
  // entre las escrituras y los conteos, y sería un pin que falla por carga de
  // la máquina. La invariante que importa es que el perfil nunca quede
  // huérfano, y esa ya está arriba.
  assert.ok(
    (revokedOutcomes === 1 && lastOutcomes === 1) ||
      (revokedOutcomes === 0 && lastOutcomes === 2),
    `el resultado está en el conjunto seguro (una gana, o se rechazan las dos) — ${detail}`,
  );

  if (revokedOutcomes === 1) {
    // (i) Una ganó: la otra deshizo su escritura y el perfil conserva un solo
    // vínculo activo, el de la petición rechazada.
    assert.equal(activeCount, 1, `forma (i): queda un vínculo activo — ${detail}`);
    assert.equal(revokedCount, 1, `forma (i): queda una revocación escrita — ${detail}`);
    return;
  }

  // (ii) Las dos se rechazaron: el efecto neto es cero y los dos vínculos
  // siguen `ACTIVE`, así que los dos siguen autorizando.
  assert.equal(activeCount, 2, `forma (ii): los dos vínculos siguen activos — ${detail}`);
  assert.equal(revokedCount, 0, `forma (ii): no quedó ninguna revocación escrita — ${detail}`);
  assert.notEqual(await repo.findSeniorForCaregiver(seniorId, OWNER_ID), null);
  assert.notEqual(await repo.findSeniorForCaregiver(seniorId, FAMILY_ID), null);

  // El 409 dijo la verdad y es repetible: con los dos vínculos activos, revocar
  // uno se permite y deja al otro solo; revocar al que queda vuelve a dar el
  // `LAST_CAREGIVER` con efecto neto cero (el deshacer sigue funcionando después
  // de la carrera); y reintentar el ya revocado es el 204 idempotente de S8.
  assert.equal(await repo.revokeCaregiverLink(seniorId, OWNER_ID), 'REVOKED');
  assert.equal(await repo.revokeCaregiverLink(seniorId, FAMILY_ID), 'LAST_CAREGIVER');
  const afterRetry = await SeniorLinkModel.find({ seniorId }).lean();
  assert.equal(
    afterRetry.filter((link) => link.status === 'ACTIVE').length,
    1,
    'el 409 repetido sigue dejando exactamente un vínculo activo',
  );
  assert.equal(
    afterRetry.find((link) => link.caregiverId.toString() === FAMILY_ID)?.status,
    'ACTIVE',
    'el vínculo del segundo 409 vuelve a quedar ACTIVE',
  );
  assert.equal(await repo.revokeCaregiverLink(seniorId, OWNER_ID), 'ALREADY_REVOKED');
});

// HU-012/S9 — la carrera repetida no acumula daño ni pierde vínculos.
mongoTest('la carrera repetida termina siempre con un vínculo ACTIVE', async () => {
  await clean();
  const seniorId = await seedTwoActiveLinks('carrera-repetida@seniors.local');
  const repo = createMongooseSeniorRepository();

  for (let round = 0; round < 5; round += 1) {
    // Cada vuelta arranca con los dos vínculos activos, como una aceptación
    // de invitación (S11) los devolvería.
    await SeniorLinkModel.updateMany({ seniorId }, { $set: { status: 'ACTIVE' } });
    await Promise.all([
      repo.revokeCaregiverLink(seniorId, OWNER_ID),
      repo.revokeCaregiverLink(seniorId, FAMILY_ID),
    ]);
    const activeCount = await SeniorLinkModel.countDocuments({ seniorId, status: 'ACTIVE' });
    assert.ok(activeCount >= 1, `vuelta ${round}: el perfil conserva al menos un ACTIVE`);
  }
  assert.equal(await SeniorLinkModel.countDocuments({ seniorId }), 2);
});
