/**
 * HU-017/T1 — decidir una ocurrencia por HTTP (S1, S2, S4, S6-S13).
 *
 * `PUT /api/seniors/:id/activities/:activityId/approval` del contrato de
 * `docs/activities-api.md`, contra el servidor Express REAL del arnés
 * (`makeHarness`), con el reloj inyectable y el doble del repositorio. Cada test
 * dice qué `S#` pina y afirma TODOS los efectos observables: el status, el
 * cuerpo, el estado persistido en `harness.activityRepo.activities` y los
 * contadores de escritura. Los criterios del backlog, uno por test:
 *
 * 1. S1 — «queda en estado "por aprobar" hasta que el adulto mayor o el cuidador
 *    de confianza la acepte»: las dos sesiones que pueden aceptar;
 * 2. S2 — «el cuidador de confianza es un familiar designado y no puede ser
 *    cualquier vinculado»: el `403` del familiar que no es el principal;
 * 3. S4 — «la aprobación queda registrada con quién la dio y cuándo».
 *
 * Y las decisiones del contrato: quién es el de confianza (S6, el `role: OWNER`
 * de HU-011), las tres relaciones de S7, el `PUT` idempotente (S8), el registro
 * con el reloj leído una sola vez (S9), la serialización que sólo suma campos en
 * una ocurrencia decidida (S10), la decisión que no se reescribe (S11), la
 * ocurrencia retirada que no se resucita (S12) y la decisión que no arrastra a la
 * serie (S13). El guard de sesión de la ruta va en el último test; el 403 del
 * guard de rol no se pina acá —esta ruta admite los dos roles reales (S7)— y lo
 * cubre `tests/seniorsApi.test.ts` (S20).
 *
 * La persistencia real vive en `activityApprovalDecide.mongo.test.ts` (S9, S11,
 * S12) —NO se duplica el mismo caso acá—: el plan del dominio (`domain/approval.ts`)
 * se ejercita por estas mismas rutas, porque el `200` idempotente (S8) y el `409`
 * (S11) son sus dos ramas de no escritura.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { ACTIVITY_NOT_FOUND_MESSAGE } from '../src/modules/activities/application/activityMessages.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import type { ActivityStatus } from '../src/modules/activities/domain/activity.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  makeHarness,
  post,
  put,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
/** El «ahora» del arnés es el 1 de enero de 2026; la rutina sembrada es de marzo. */
const LATER = new Date('2026-03-12T13:30:00.000Z');

let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

let activityIdCounter = 0;
function nextActivityId(): string {
  activityIdCounter += 1;
  return `507f1f77bcf86cd79943${String(activityIdCounter).padStart(4, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface CaregiverSession {
  token: string;
  userId: string;
  email: string;
}

/** Registra, verifica y loguea un familiar por HTTP real, con id de ObjectId. */
async function seedCaregiver(
  harness: Harness,
  base: string,
  email: string,
): Promise<CaregiverSession> {
  const registered = await post(base, '/api/auth/register', { ...VALID_BODY, email });
  assert.equal(registered.status, 201, `cuerpo: ${registered.text}`);
  const stored = harness.repo.users.get(email);
  assert.ok(stored !== undefined);
  const userId = nextCaregiverId();
  stored.id = userId;
  harness.repo.verifiedAt.set(email, FIXED_NOW);
  const logged = await post(base, '/api/auth/login', { email, password: VALID_BODY.password });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  harness.seniorRepo.caregiverNames.set(userId, VALID_BODY.fullName);
  return { token, userId, email };
}

/** Da de alta un perfil por HTTP: quien lo crea queda `OWNER` (el de confianza). */
async function createSenior(base: string, token: string, timezone = BOGOTA): Promise<string> {
  const created = await post(
    base,
    SENIORS,
    {
      fullName: 'Rosa Pérez',
      timezone,
      bloodType: 'O+',
      allergies: ['penicilina'],
      conditions: ['hipertensión'],
      medications: ['losartán'],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    },
    auth(token),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { id: string }).id;
}

/**
 * Vincula a un familiar sin pasar por la invitación: siembra el vínculo
 * `ACTIVE` en el doble del slice `seniors`, que es exactamente lo que
 * `seniorlinks` guarda después de aceptar (HU-011).
 */
function linkCaregiver(
  harness: Harness,
  seniorId: string,
  caregiverId: string,
  role: 'OWNER' | 'FAMILY',
): void {
  harness.seniorRepo.links.push({
    seniorId,
    caregiverId,
    role,
    status: 'ACTIVE',
    invitedBy: null,
    createdAt: FIXED_NOW,
  });
}

/** Una sesión `SENIOR` sin credenciales (L3): la cuenta se siembra directamente. */
function seniorSession(harness: Harness, seniorId: string): string {
  const email = 'rosaperez@example.com';
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function approvalPath(seniorId: string, activityId: string): string {
  return `${SENIORS}/${seniorId}/activities/${activityId}/approval`;
}

/** Una ocurrencia por aprobar, igual que la deja HU-013: a las 08:30 de Bogotá. */
function seedPending(
  harness: Harness,
  options: {
    seniorId: string;
    createdBy: string;
    day?: string;
    status?: ActivityStatus;
    seriesId?: string;
    deletedAt?: Date;
    title?: string;
  },
): string {
  const day = options.day ?? '2026-03-14';
  const scheduledAt = resolveScheduledAt(`${day}T08:30`, BOGOTA);
  assert.ok(scheduledAt !== null);
  const id = nextActivityId();
  harness.activityRepo.seed({
    id,
    seniorId: options.seniorId,
    title: options.title ?? 'Caminata matutina',
    scheduledAt,
    timezone: BOGOTA,
    status: options.status ?? 'PENDING_APPROVAL',
    createdBy: options.createdBy,
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
    ...(options.seriesId === undefined ? {} : { seriesId: options.seriesId }),
    ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
  });
  return id;
}

interface PersistedActivity {
  status: string;
  approvedBy?: string;
  approvedAt?: Date;
  /** HU-016/S12: la retirada que la decisión no resucita. */
  deletedAt?: Date;
  updatedAt: Date;
}

function persisted(harness: Harness, id: string): PersistedActivity {
  const record = harness.activityRepo.activities.find((activity) => activity.id === id);
  assert.ok(record !== undefined, `la ocurrencia ${id} debería seguir en el repositorio`);
  return record;
}

interface ApprovalBody {
  activity: Record<string, unknown>;
}

// ─── S1/S4/S7/S9/S10: la aprobación del cuidador de confianza ──────────────

test('S1/S4/S9/S10: el cuidador de confianza aprueba y queda registrado quién y cuándo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });
    assert.equal(persisted(harness, activityId).status, 'PENDING_APPROVAL');

    harness.clock.now = LATER;
    const decided = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );

    assert.equal(decided.status, 200, `cuerpo: ${decided.text}`);
    const body = decided.json as ApprovalBody;
    // S10: la ocurrencia decidida suma los dos campos del registro.
    assert.equal(body.activity['status'], 'APPROVED');
    assert.equal(body.activity['approvedBy'], dueña.userId);
    assert.equal(body.activity['approvedAt'], LATER.toISOString());
    // S10: los nueve campos de HU-013 siguen ahí, sin cambiar de forma.
    assert.deepEqual(Object.keys(body.activity).sort(), [
      'approvedAt',
      'approvedBy',
      'createdAt',
      'createdBy',
      'id',
      'scheduledAt',
      'seniorId',
      'status',
      'timezone',
      'title',
      'updatedAt',
    ]);
    assert.equal(body.activity['id'], activityId);

    // S4/S9: el registro persistido, con el reloj del servidor leído una sola vez.
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'APPROVED');
    assert.equal(after.approvedBy, dueña.userId);
    assert.equal(after.approvedAt?.toISOString(), LATER.toISOString());
    assert.equal(after.updatedAt.toISOString(), LATER.toISOString());
  });
});

test('S1/S7: el adulto mayor aprueba su propio perfil con su sesión, sin credenciales', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, familiar.token);
    const activityId = seedPending(harness, { seniorId, createdBy: familiar.userId });
    const seniorToken = seniorSession(harness, seniorId);

    harness.clock.now = LATER;
    const decided = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(seniorToken),
    );

    assert.equal(decided.status, 200, `cuerpo: ${decided.text}`);
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'APPROVED');
    // S4: el autor es la sesión del adulto mayor, no el familiar que la creó.
    assert.equal(after.approvedBy, seniorId);
    assert.equal(after.approvedAt?.toISOString(), LATER.toISOString());
  });
});

test('S1/S4: rechazar también queda registrado con quién y cuándo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'rechaza@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = LATER;
    const decided = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'REJECTED' },
      auth(dueña.token),
    );

    assert.equal(decided.status, 200, `cuerpo: ${decided.text}`);
    assert.equal((decided.json as ApprovalBody).activity['status'], 'REJECTED');
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'REJECTED');
    assert.equal(after.approvedBy, dueña.userId);
    assert.equal(after.approvedAt?.toISOString(), LATER.toISOString());
  });
});

// ─── S2/S6/S7: quién puede decidir ────────────────────────────────────────

test('S2/S6/S7: un familiar vinculado que no es el de confianza recibe 403 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena2@example.com');
    const otro = await seedCaregiver(harness, base, 'cuñado@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // HU-011: el segundo familiar se vincula con permisos equivalentes… menos
    // decidir sobre las actividades, que es lo propio del de confianza (S2).
    linkCaregiver(harness, seniorId, otro.userId, 'FAMILY');
    const activityId = seedPending(harness, { seniorId, createdBy: otro.userId });

    const denied = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(otro.token),
    );

    assert.equal(denied.status, 403, `cuerpo: ${denied.text}`);
    const envelope = errorEnvelope(denied.json);
    assert.equal(envelope.code, 'NOT_TRUSTED_CAREGIVER');
    // El mensaje no nombra al de confianza: a una sesión vinculada no se le
    // cuenta quién es, igual que el 403 del guard no nombra el rol.
    assert.equal(envelope.message, 'Sólo el cuidador de confianza puede decidir sobre una actividad');
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'PENDING_APPROVAL');
    assert.equal(after.approvedBy, undefined);
    assert.equal(after.approvedAt, undefined);
    assert.equal(after.updatedAt.toISOString(), FIXED_NOW.toISOString());
  });
});

test('S7: perfil ajeno, inexistente y mal formado son el mismo 404 del slice', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena3@example.com');
    const ajeno = await seedCaregiver(harness, base, 'ajeno@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    const bodies: unknown[] = [];
    for (const path of [
      approvalPath(seniorId, activityId), // ajeno: no tiene vínculo
      approvalPath('507f1f77bcf86cd799439099', activityId), // inexistente
      approvalPath('no-es-un-object-id', activityId), // mal formado
    ]) {
      const response = await put(base, path, { decision: 'APPROVED' }, auth(ajeno.token));
      assert.equal(response.status, 404, `cuerpo: ${response.text}`);
      assert.equal(errorEnvelope(response.json).code, 'SENIOR_NOT_FOUND');
      bodies.push(response.json);
    }
    assert.equal(new Set(bodies.map((body) => JSON.stringify(body))).size, 1);
    assert.equal(persisted(harness, activityId).status, 'PENDING_APPROVAL');
  });
});

test('S7: una sesión SENIOR no decide sobre el perfil de otro adulto mayor', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena4@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });
    // Otro adulto mayor, con su propia sesión válida: el mismo 404, nunca un 403
    // que confirme que ese perfil existe.
    const otroSenior = '507f1f77bcf86cd799439055';
    const seniorToken = seniorSession(harness, otroSenior);

    const denied = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(seniorToken),
    );
    assert.equal(denied.status, 404, `cuerpo: ${denied.text}`);
    assert.equal(errorEnvelope(denied.json).code, 'SENIOR_NOT_FOUND');
    assert.equal(errorEnvelope(denied.json).message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(persisted(harness, activityId).status, 'PENDING_APPROVAL');
  });
});

// ─── S8/S11: idempotencia y decisión que no se reescribe ──────────────────

test('S8: reintentar la misma decisión responde 200 y no reescribe el registro', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'idempotente@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = LATER;
    const first = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );
    assert.equal(first.status, 200, `cuerpo: ${first.text}`);

    // El reloj avanza: si el reintento reescribiera, `approvedAt` se movería.
    harness.clock.now = new Date('2026-03-13T09:00:00.000Z');
    const replay = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );

    assert.equal(replay.status, 200, `cuerpo: ${replay.text}`);
    assert.deepEqual(replay.json, first.json);
    const after = persisted(harness, activityId);
    assert.equal(after.approvedAt?.toISOString(), LATER.toISOString());
    assert.equal(after.updatedAt.toISOString(), LATER.toISOString());
  });
});

test('S11: el signo contrario sobre una ocurrencia decidida es 409 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'reverso@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = LATER;
    const approved = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );
    assert.equal(approved.status, 200, `cuerpo: ${approved.text}`);

    const reversed = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'REJECTED' },
      auth(dueña.token),
    );

    assert.equal(reversed.status, 409, `cuerpo: ${reversed.text}`);
    assert.equal(errorEnvelope(reversed.json).code, 'ACTIVITY_ALREADY_DECIDED');
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'APPROVED');
    assert.equal(after.approvedAt?.toISOString(), LATER.toISOString());
  });
});

// ─── S8/S11/S12: la carrera entre la lectura y la escritura ───────────────

test('S8: si la carrera la gana la MISMA decisión, el PUT idempotente responde 200', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'carrera@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    // Otra sesión idéntica escribió primero: la escritura condicional no matchea.
    harness.activityRepo.decideRace = 'SAME';
    harness.clock.now = LATER;
    const response = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );

    // S8: es el `PUT` idempotente, no un conflicto, y el `200` devuelve el
    // registro del que llegó primero —su sello, no el del perdedor (LATER)—.
    const winnerAt = new Date(LATER.getTime() - 60_000);
    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as ApprovalBody;
    assert.equal(body.activity['status'], 'APPROVED');
    assert.equal(body.activity['approvedBy'], dueña.userId);
    assert.equal(body.activity['approvedAt'], winnerAt.toISOString());
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'APPROVED');
    assert.equal(after.approvedAt?.toISOString(), winnerAt.toISOString());
  });
});

test('S12: si la carrera la gana una retirada, la respuesta es el 404 de la retirada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'carrera-retiro@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    harness.activityRepo.decideRace = 'RETIRE';
    harness.clock.now = LATER;
    const response = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );

    // S12: retirada es «ya no existe», no «ya fue decidida».
    assert.equal(response.status, 404, `cuerpo: ${response.text}`);
    assert.equal(errorEnvelope(response.json).code, 'ACTIVITY_NOT_FOUND');
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'PENDING_APPROVAL');
    assert.equal(after.deletedAt?.toISOString(), LATER.toISOString());
  });
});

test('S11: si la carrera la gana el signo contrario, la respuesta es 409', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'carrera-opuesta@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    harness.activityRepo.decideRace = 'OPPOSITE';
    harness.clock.now = LATER;
    const response = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );

    assert.equal(response.status, 409, `cuerpo: ${response.text}`);
    assert.equal(errorEnvelope(response.json).code, 'ACTIVITY_ALREADY_DECIDED');
    // El registro del que ganó queda intacto: no se pisa.
    assert.equal(persisted(harness, activityId).status, 'REJECTED');
  });
});

// ─── S12: una ocurrencia retirada no se decide ────────────────────────────

test('S12: aprobar una ocurrencia retirada es el mismo 404 de la edición', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'retirada@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, {
      seniorId,
      createdBy: dueña.userId,
      deletedAt: FIXED_NOW,
    });

    const response = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );

    assert.equal(response.status, 404, `cuerpo: ${response.text}`);
    assert.equal(errorEnvelope(response.json).code, 'ACTIVITY_NOT_FOUND');
    assert.equal(errorEnvelope(response.json).message, ACTIVITY_NOT_FOUND_MESSAGE);
    const after = persisted(harness, activityId);
    assert.equal(after.status, 'PENDING_APPROVAL');
    assert.equal(after.deletedAt?.toISOString(), FIXED_NOW.toISOString());
  });
});

// ─── S8: el cuerpo del pedido ─────────────────────────────────────────────

test('S8: una decisión ausente o fuera de la enumeración es 400 INVALID_DECISION', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'cuerpo@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    for (const body of [
      {},
      { decision: 'PENDING_APPROVAL' },
      { decision: 'approved' },
      { decision: 42 },
      { decision: null },
    ]) {
      const response = await put(
        base,
        approvalPath(seniorId, activityId),
        body,
        auth(dueña.token),
      );
      assert.equal(response.status, 400, `cuerpo de ${JSON.stringify(body)}: ${response.text}`);
      const envelope = errorEnvelope(response.json);
      assert.equal(envelope.code, 'INVALID_DECISION');
      const details = envelope.details as Record<string, unknown> | undefined;
      assert.deepEqual(details?.['field'], 'decision');
    }
    // Un campo que el cuerpo no define se rechaza, no se ignora (S8).
    const unknown = await put(
      base,
      approvalPath(seniorId, activityId),
      { decision: 'APPROVED', status: 'APPROVED' },
      auth(dueña.token),
    );
    assert.equal(unknown.status, 400, `cuerpo: ${unknown.text}`);
    assert.equal(errorEnvelope(unknown.json).code, 'INVALID_BODY');
    const unknownDetails = errorEnvelope(unknown.json).details as
      | Record<string, unknown>
      | undefined;
    assert.equal(unknownDetails?.['field'], 'status');
    assert.equal(persisted(harness, activityId).status, 'PENDING_APPROVAL');
  });
});

// ─── S13: la decisión no arrastra a la serie ──────────────────────────────

test('S13: aprobar una ocurrencia no arrastra al resto de la serie', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'serie@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seriesId = nextActivityId();
    const ids = ['2026-03-14', '2026-03-15', '2026-03-16'].map((day) =>
      seedPending(harness, { seniorId, createdBy: dueña.userId, day, seriesId }),
    );

    harness.clock.now = LATER;
    const decided = await put(
      base,
      approvalPath(seniorId, ids[1]!),
      { decision: 'APPROVED' },
      auth(dueña.token),
    );
    assert.equal(decided.status, 200, `cuerpo: ${decided.text}`);

    assert.deepEqual(
      ids.map((id) => persisted(harness, id).status),
      ['PENDING_APPROVAL', 'APPROVED', 'PENDING_APPROVAL'],
    );
    assert.deepEqual(
      ids.map((id) => persisted(harness, id).approvedBy ?? null),
      [null, dueña.userId, null],
    );
  });
});

// ─── El guard de sesión de la ruta ─────────────────────────────────────────

test('S7: sin token la ruta responde 401 UNAUTHORIZED y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'guards@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedPending(harness, { seniorId, createdBy: dueña.userId });

    const sinToken = await put(base, approvalPath(seniorId, activityId), {
      decision: 'APPROVED',
    });
    assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
    assert.equal(errorEnvelope(sinToken.json).code, 'UNAUTHORIZED');
    assert.equal(persisted(harness, activityId).status, 'PENDING_APPROVAL');

    // La rama 403 del guard NO se pina acá: `UserRole` es `CAREGIVER | SENIOR`
    // y esta ruta admite los dos (S7), así que ninguna sesión real la alcanza.
    // El guard es el `requireRole` de siempre y su 403 ya está pineado sobre las
    // rutas de sólo cuidador (`tests/seniorsApi.test.ts`, S20).
  });
});
