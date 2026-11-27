/**
 * HU-011 / T3 — pines de persistencia de la red de cuidadores contra MongoDB REAL.
 *
 * Cubre la emisión que revoca la pendiente anterior (S23), el reclamo atómico de
 * un solo uso (S22), que una invitación vencida, revocada o desconocida no se
 * queme (S6), el listado de pendientes (S15), la revocación (S16) y la
 * asignación del cuidador principal como etiqueta atómica (S20/S21).
 *
 * Misma disciplina del resto de los pines: sin `MONGO_URL` se saltea, se niega a
 * correr contra una base que no empiece con `chk-`, y usa una base propia del
 * archivo porque `node --test` corre los archivos en paralelo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, disconnect, type Mongoose } from 'mongoose';

import { createMongooseCaregiverInvitationRepository } from '../src/modules/seniors/infrastructure/MongooseCaregiverInvitationRepository.ts';
import { createMongooseSeniorRepository } from '../src/modules/seniors/infrastructure/MongooseSeniorRepository.ts';
import { canCaregiverAccessSenior } from '../src/modules/seniors/domain/seniorLink.ts';
import { CaregiverInvitationModel } from '../src/shared/models/CaregiverInvitation.ts';
import { SeniorLinkModel } from '../src/shared/models/SeniorLink.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const TTL_MS = 72 * HOUR;

const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439022';
const INVITER_ID = '507f1f77bcf86cd7994390aa';
const ANA_ID = '507f1f77bcf86cd7994390bb';
const BETO_ID = '507f1f77bcf86cd7994390cc';
const ANA_EMAIL = 'ana@example.com';
const BETO_EMAIL = 'beto@example.com';

function extractDbName(url: string): string | null {
  try {
    const parsed = new URL(url);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    return dbName === '' ? null : dbName;
  } catch {
    return null;
  }
}

/** Base propia del archivo: comparte host pero no base con los demás pines. */
function isolatedUrl(url: string, suffix: string): string {
  const parsed = new URL(url);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  parsed.pathname = `/${dbName}-${suffix}`;
  return parsed.toString();
}

const INVITATION_MONGO_URL = MONGO_URL === '' ? '' : isolatedUrl(MONGO_URL, 'invite');

let connecting: Promise<Mongoose> | null = null;

function db(): Promise<Mongoose> {
  if (connecting === null) {
    connecting = (async () => {
      const connection = await connect(INVITATION_MONGO_URL);
      await CaregiverInvitationModel.init();
      await SeniorLinkModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await Promise.all([
    CaregiverInvitationModel.deleteMany({}),
    SeniorLinkModel.deleteMany({}),
  ]);
}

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
    await db();
    await clean();
    await body();
  });
}

after(async () => {
  if (MONGO_URL !== '' && connecting !== null) {
    await clean();
    await disconnect();
  }
});

/** Emisión con el hash ya calculado: el adaptador no conoce tokens en claro. */
async function issue(options: {
  email?: string;
  tokenHash: string;
  seniorId?: string;
  now?: Date;
}) {
  const repo = createMongooseCaregiverInvitationRepository();
  return repo.issueInvitation({
    seniorId: options.seniorId ?? SENIOR_ID,
    invitedBy: INVITER_ID,
    email: options.email ?? ANA_EMAIL,
    tokenHash: options.tokenHash,
    expiresAt: new Date((options.now ?? NOW).getTime() + TTL_MS),
    now: options.now ?? NOW,
  });
}

mongoTest('S23: emitir revoca la pendiente anterior del mismo par', async () => {
  const first = await issue({ tokenHash: 'a'.repeat(64) });
  const second = await issue({ tokenHash: 'b'.repeat(64), now: new Date(NOW.getTime() + HOUR) });

  assert.notEqual(second.id, first.id);
  const stored = await CaregiverInvitationModel.findById(first.id).lean();
  assert.ok(stored?.revokedAt instanceof Date, 'la invitación anterior tiene que quedar revocada');
  assert.equal(stored.revokedAt.getTime(), NOW.getTime() + HOUR);

  const pending = await CaregiverInvitationModel.countDocuments({
    seniorId: SENIOR_ID,
    email: ANA_EMAIL,
    usedAt: null,
    revokedAt: null,
  });
  assert.equal(pending, 1);
});

mongoTest('S23: emitir para otro correo no toca la invitación de Ana', async () => {
  const ana = await issue({ tokenHash: 'a'.repeat(64) });
  await issue({ tokenHash: 'b'.repeat(64), email: BETO_EMAIL });

  const storedAna = await CaregiverInvitationModel.findById(ana.id).lean();
  assert.equal(storedAna?.revokedAt, null);
  const pending = await CaregiverInvitationModel.countDocuments({ revokedAt: null });
  assert.equal(pending, 2);
});

mongoTest('S23: emitir para otro perfil no toca la invitación del anterior', async () => {
  const first = await issue({ tokenHash: 'a'.repeat(64) });
  await issue({ tokenHash: 'b'.repeat(64), seniorId: OTHER_SENIOR_ID });

  const stored = await CaregiverInvitationModel.findById(first.id).lean();
  assert.equal(stored?.revokedAt, null);
});

mongoTest('S22: ocho reclamaciones simultáneas del mismo token dejan un solo ganador', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  const tokenHash = 'a'.repeat(64);
  await issue({ tokenHash });

  const claims = await Promise.all(
    Array.from({ length: 8 }, () => repo.claimInvitation(tokenHash, NOW)),
  );

  const winners = claims.filter((claim) => claim !== null);
  assert.equal(winners.length, 1);
  assert.equal(winners[0]?.usedAt?.getTime(), NOW.getTime());
});

mongoTest('S6: una invitación vencida no se reclama ni se quema', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  const tokenHash = 'b'.repeat(64);
  await issue({ tokenHash, now: new Date(NOW.getTime() - 2 * TTL_MS) });

  const claim = await repo.claimInvitation(tokenHash, NOW);
  assert.equal(claim, null);

  const stored = await CaregiverInvitationModel.findOne({ tokenHash }).lean();
  assert.equal(stored?.usedAt, null, 'una invitación vencida no puede quedar usada');
});

mongoTest('S6: una invitación revocada no se reclama', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  const tokenHash = 'c'.repeat(64);
  const issued = await issue({ tokenHash });
  await repo.revokeInvitation(SENIOR_ID, issued.id, NOW);

  const claim = await repo.claimInvitation(tokenHash, NOW);
  assert.equal(claim, null);
  const stored = await CaregiverInvitationModel.findOne({ tokenHash }).lean();
  assert.equal(stored?.usedAt, null);
});

mongoTest('S18: un token desconocido no reclama nada', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  assert.equal(await repo.claimInvitation('d'.repeat(64), NOW), null);
  assert.equal(await repo.findByTokenHash('d'.repeat(64)), null);
});

mongoTest('S15: el listado de pendientes excluye usadas, revocadas y vencidas', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  const viva = await issue({ tokenHash: 'a'.repeat(64), email: ANA_EMAIL });
  const usada = await issue({ tokenHash: 'b'.repeat(64), email: BETO_EMAIL });
  await repo.claimInvitation('b'.repeat(64), NOW);
  const revocada = await issue({ tokenHash: 'c'.repeat(64), email: 'caro@example.com' });
  await repo.revokeInvitation(SENIOR_ID, revocada.id, NOW);
  await issue({
    tokenHash: 'd'.repeat(64),
    email: 'dani@example.com',
    now: new Date(NOW.getTime() - 2 * TTL_MS),
  });

  const pending = await repo.listPendingInvitations(SENIOR_ID, NOW);
  assert.deepEqual(
    pending.map((invitation) => invitation.id),
    [viva.id],
  );
  assert.equal(pending[0]?.email, ANA_EMAIL);
  assert.equal(pending[0]?.invitedBy, INVITER_ID);
  assert.equal(usada.usedAt, null);
});

mongoTest('S16: revocar fija revokedAt y la segunda vez ya no hay nada pendiente', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  const issued = await issue({ tokenHash: 'a'.repeat(64) });

  const revoked = await repo.revokeInvitation(SENIOR_ID, issued.id, NOW);
  assert.equal(revoked?.revokedAt?.getTime(), NOW.getTime());

  const again = await repo.revokeInvitation(SENIOR_ID, issued.id, new Date(NOW.getTime() + HOUR));
  assert.equal(again, null);
  const stored = await CaregiverInvitationModel.findById(issued.id).lean();
  assert.equal(stored?.revokedAt?.getTime(), NOW.getTime(), 'la fecha no se puede reescribir');
});

mongoTest('S16: revocar una invitación de otro perfil no la alcanza', async () => {
  const repo = createMongooseCaregiverInvitationRepository();
  const issued = await issue({ tokenHash: 'a'.repeat(64) });

  const revoked = await repo.revokeInvitation(OTHER_SENIOR_ID, issued.id, NOW);
  assert.equal(revoked, null);
  const stored = await CaregiverInvitationModel.findById(issued.id).lean();
  assert.equal(stored?.revokedAt, null);
});

async function link(caregiverId: string, role: 'OWNER' | 'FAMILY') {
  await SeniorLinkModel.create({
    seniorId: SENIOR_ID,
    caregiverId,
    role,
    status: 'ACTIVE',
    invitedBy: null,
    createdAt: NOW,
  });
}

async function roles(): Promise<Record<string, string>> {
  const docs = await SeniorLinkModel.find({ seniorId: SENIOR_ID }).lean();
  return Object.fromEntries(docs.map((doc) => [doc.caregiverId.toString(), doc.role]));
}

mongoTest('S20: asignar principal deja OWNER al indicado y FAMILY al anterior', async () => {
  const repo = createMongooseSeniorRepository();
  await link(INVITER_ID, 'OWNER');
  await link(ANA_ID, 'FAMILY');

  assert.equal(await repo.assignPrimaryCaregiver(SENIOR_ID, ANA_ID), ANA_ID);
  assert.deepEqual(await roles(), { [INVITER_ID]: 'FAMILY', [ANA_ID]: 'OWNER' });
});

mongoTest('S20: un caregiverId sin vínculo activo no toca ningún rol', async () => {
  const repo = createMongooseSeniorRepository();
  await link(INVITER_ID, 'OWNER');

  assert.equal(await repo.assignPrimaryCaregiver(SENIOR_ID, ANA_ID), null);
  assert.deepEqual(await roles(), { [INVITER_ID]: 'OWNER' });
});

mongoTest('S20: un vínculo REVOKED no puede ser principal', async () => {
  const repo = createMongooseSeniorRepository();
  await link(INVITER_ID, 'OWNER');
  await SeniorLinkModel.create({
    seniorId: SENIOR_ID,
    caregiverId: ANA_ID,
    role: 'FAMILY',
    status: 'REVOKED',
    invitedBy: null,
    createdAt: NOW,
  });

  assert.equal(await repo.assignPrimaryCaregiver(SENIOR_ID, ANA_ID), null);
  assert.deepEqual(await roles(), { [INVITER_ID]: 'OWNER', [ANA_ID]: 'FAMILY' });
});

mongoTest('S21: el principal es etiqueta: los dos vínculos siguen autorizando', async () => {
  const repo = createMongooseSeniorRepository();
  await link(INVITER_ID, 'OWNER');
  await link(ANA_ID, 'FAMILY');
  await repo.assignPrimaryCaregiver(SENIOR_ID, ANA_ID);

  const docs = await SeniorLinkModel.find({ seniorId: SENIOR_ID }).lean();
  const links = docs.map((doc) => ({
    seniorId: doc.seniorId.toString(),
    caregiverId: doc.caregiverId.toString(),
    role: doc.role as 'OWNER' | 'FAMILY',
    status: doc.status as 'ACTIVE' | 'REVOKED',
    invitedBy: null,
    createdAt: doc.createdAt,
  }));

  assert.equal(links.every((doc) => doc.status === 'ACTIVE'), true);
  assert.equal(canCaregiverAccessSenior(links, INVITER_ID), true);
  assert.equal(canCaregiverAccessSenior(links, ANA_ID), true);
});

mongoTest('S20: ocho asignaciones simultáneas dejan un solo OWNER', async () => {
  const repo = createMongooseSeniorRepository();
  await link(INVITER_ID, 'OWNER');
  await link(ANA_ID, 'FAMILY');
  await link(BETO_ID, 'FAMILY');

  await Promise.all(
    Array.from({ length: 8 }, () => repo.assignPrimaryCaregiver(SENIOR_ID, ANA_ID)),
  );

  const current = await roles();
  const owners = Object.values(current).filter((role) => role === 'OWNER');
  assert.equal(owners.length, 1);
  assert.equal(current[ANA_ID], 'OWNER');
});

mongoTest('S23: dos emisiones simultáneas del mismo par dejan un solo token vivo', async () => {
  // Advisory R3-001: el barrido previo sólo alcanza a las filas ya escritas, así
  // que sin una garantía de la base las dos emisiones pueden crear dos tokens
  // vivos y el superado sigue sirviendo después de re-invitar.
  await Promise.all([
    issue({ tokenHash: 'a'.repeat(64) }),
    issue({ tokenHash: 'b'.repeat(64) }),
  ]);

  const pending = await CaregiverInvitationModel.countDocuments({
    seniorId: SENIOR_ID,
    email: ANA_EMAIL,
    usedAt: null,
    revokedAt: null,
  });
  assert.equal(pending, 1);

  const revoked = await CaregiverInvitationModel.countDocuments({
    seniorId: SENIOR_ID,
    email: ANA_EMAIL,
    revokedAt: { $ne: null },
  });
  assert.equal(revoked, 1, 'el token superado tiene que quedar revocado, no vivo');
});

mongoTest('S23: un tokenHash repetido no deja al par sin ningún token vivo', async () => {
  // Regresión R3-REG-001, la que encontró el validador dirigido: si el reintento
  // confunde el choque del índice de `tokenHash` con la carrera del par, el
  // segundo barrido revoca a la que ganó y el pedido igual falla, así que el par
  // queda con CERO tokens vivos en lugar de uno.
  const repo = createMongooseCaregiverInvitationRepository();
  const tokenHash = 'e'.repeat(64);

  const results = await Promise.allSettled([
    repo.issueInvitation({
      seniorId: SENIOR_ID,
      invitedBy: INVITER_ID,
      email: ANA_EMAIL,
      tokenHash,
      expiresAt: new Date(NOW.getTime() + TTL_MS),
      now: NOW,
    }),
    repo.issueInvitation({
      seniorId: SENIOR_ID,
      invitedBy: INVITER_ID,
      email: ANA_EMAIL,
      tokenHash,
      expiresAt: new Date(NOW.getTime() + TTL_MS),
      now: NOW,
    }),
  ]);

  const pending = await CaregiverInvitationModel.countDocuments({
    seniorId: SENIOR_ID,
    email: ANA_EMAIL,
    usedAt: null,
    revokedAt: null,
  });
  assert.equal(pending, 1, 'el par no puede quedar sin ningún token vivo');

  // Al menos una emisión se resolvió: un hash repetido no puede perder las dos.
  assert.equal(results.some((result) => result.status === 'fulfilled'), true);
});
