/**
 * HU-019/T3 — confirmar y deshacer una ocurrencia por HTTP (S1-S9).
 *
 * `PUT`/`DELETE /api/seniors/:id/activities/:activityId/completion` del contrato
 * de `docs/activities-api.md`, contra el servidor Express REAL del arnés
 * (`makeHarness`), con el reloj inyectable y el doble del repositorio. Cada test
 * dice qué `S#` pina y afirma TODOS los efectos observables: el status, el
 * cuerpo, el estado persistido en `harness.activityRepo.activities` y los
 * contadores de escritura.
 *
 * Los criterios del backlog que toca el servidor:
 *
 * 1. C3 — «Registra la marca de tiempo exacta (`completedAt`) del toque» → S1;
 * 2. C2 — «Habilita "Deshacer" durante 10 segundos» → S2 (el servidor acepta la
 *    vuelta; la ventana es del cliente).
 *
 * Y las decisiones del contrato: quién confirma (S7), sólo `APPROVED` (S3), sólo
 * el día local de hoy (S4), idempotencia sin reescribir la marca (S5), la
 * relectura cuando la escritura condicional no matchea (S6), la forma de la ruta
 * y del sobre (S8) y la serialización aditiva (S9).
 *
 * La persistencia real vive en `activityCompletion.mongo.test.ts` (S1, S2, S5,
 * S6, S10, S11) —NO se duplica el mismo caso acá—: el plan del dominio
 * (`domain/completion.ts`) se ejercita por estas mismas rutas, porque el `200`
 * idempotente (S5) y los tres rechazos son sus ramas de no escritura.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  ACTIVITY_COMPLETION_CONFLICT_MESSAGE,
  ACTIVITY_NOT_APPROVED_MESSAGE,
  ACTIVITY_NOT_FOUND_MESSAGE,
  ACTIVITY_DAY_CLOSED_MESSAGE,
  INVALID_COMPLETED_AT_MESSAGE,
  NOT_TRUSTED_CAREGIVER_COMPLETION_MESSAGE,
} from '../src/modules/activities/application/activityMessages.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import type { ActivityStatus } from '../src/modules/activities/domain/activity.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  del,
  errorEnvelope,
  makeHarness,
  post,
  put,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
/** El «ahora» del arnés es el 1 de enero de 2026; la ocurrencia es de marzo. */
const NOW = new Date('2026-03-14T12:00:00.000Z');
/** La ocurrencia del día: 08:30 del sábado 14 de marzo en Bogotá es `13:30Z`. */
const TODAY = '2026-03-14';
const YESTERDAY = '2026-03-13';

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

/** El vínculo `ACTIVE` que `seniorlinks` guarda después de aceptar (HU-011). */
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

function completionPath(seniorId: string, activityId: string): string {
  return `${SENIORS}/${seniorId}/activities/${activityId}/completion`;
}

/** Una ocurrencia aprobada —lo que la rutina sirve— a las 08:30 de Bogotá. */
function seedActivity(
  harness: Harness,
  options: {
    seniorId: string;
    createdBy: string;
    day?: string;
    status?: ActivityStatus;
    deletedAt?: Date;
    completedAt?: Date;
  },
): string {
  const scheduledAt = resolveScheduledAt(`${options.day ?? TODAY}T08:30`, BOGOTA);
  assert.ok(scheduledAt !== null);
  const id = nextActivityId();
  harness.activityRepo.seed({
    id,
    seniorId: options.seniorId,
    title: 'Caminata matutina',
    scheduledAt,
    timezone: BOGOTA,
    status: options.status ?? 'APPROVED',
    createdBy: options.createdBy,
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
    ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
    ...(options.completedAt === undefined ? {} : { completedAt: options.completedAt }),
  });
  return id;
}

interface PersistedActivity {
  status: string;
  completedAt?: Date;
  approvedBy?: string;
  deletedAt?: Date;
  updatedAt: Date;
}

function persisted(harness: Harness, id: string): PersistedActivity {
  const record = harness.activityRepo.activities.find((activity) => activity.id === id);
  assert.ok(record !== undefined, `la ocurrencia ${id} debería seguir en el repositorio`);
  return record;
}

interface ActivityBody {
  activity: Record<string, unknown>;
}

// ─── S1/S8/S9: la confirmación del cuidador de confianza ────────────────────

test('S1/S8/S9: el cuidador de confianza confirma y la marca es del servidor', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const confirmed = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    assert.equal(confirmed.status, 200, `cuerpo: ${confirmed.text}`);
    const body = confirmed.json as ActivityBody;
    // S9: la ocurrencia confirmada suma SÓLO `completedAt` a los nueve campos.
    assert.deepEqual(Object.keys(body.activity).sort(), [
      'completedAt',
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
    assert.equal(body.activity['completedAt'], NOW.toISOString());
    // S1: el sello es el MISMO instante —el reloj se leyó una sola vez—.
    assert.equal(body.activity['updatedAt'], NOW.toISOString());
    // S3: aprobar sigue siendo lo único que transita el estado.
    assert.equal(body.activity['status'], 'APPROVED');
    // S7: la marca no es una decisión: `approvedBy` no se toca ni aparece.
    assert.equal('approvedBy' in body.activity, false);

    const after = persisted(harness, activityId);
    assert.equal(after.completedAt?.toISOString(), NOW.toISOString());
    assert.equal(after.updatedAt.toISOString(), NOW.toISOString());
    assert.equal(after.status, 'APPROVED');
    assert.equal(harness.activityRepo.completionCalls, 1);
  });
});

// ─── S7: quién confirma ────────────────────────────────────────────────────

test('S7: el adulto mayor confirma sobre su perfil con su sesión, sin credenciales', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, familiar.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: familiar.userId });
    const seniorToken = seniorSession(harness, seniorId);

    harness.clock.now = NOW;
    const confirmed = await put(
      base,
      completionPath(seniorId, activityId),
      {},
      auth(seniorToken),
    );

    assert.equal(confirmed.status, 200, `cuerpo: ${confirmed.text}`);
    assert.equal(persisted(harness, activityId).completedAt?.toISOString(), NOW.toISOString());
  });
});

test('S7: un familiar vinculado que no es el de confianza recibe 403 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const otro = await seedCaregiver(harness, base, 'otro@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, otro.userId, 'FAMILY');
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const refused = await put(
      base,
      completionPath(seniorId, activityId),
      {},
      auth(otro.token),
    );

    assert.equal(refused.status, 403, `cuerpo: ${refused.text}`);
    const envelope = errorEnvelope(refused.json);
    assert.equal(envelope.code, 'NOT_TRUSTED_CAREGIVER');
    assert.equal(envelope.message, NOT_TRUSTED_CAREGIVER_COMPLETION_MESSAGE);
    // Quien pide ya sabe que el perfil existe —está vinculado—, pero no escribe.
    assert.equal('completedAt' in persisted(harness, activityId), false);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

test('S7: un perfil ajeno responde el 404 del slice y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const ajeno = await seedCaregiver(harness, base, 'ajeno@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const refused = await put(
      base,
      completionPath(seniorId, activityId),
      {},
      auth(ajeno.token),
    );

    assert.equal(refused.status, 404, `cuerpo: ${refused.text}`);
    const envelope = errorEnvelope(refused.json);
    assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal('completedAt' in persisted(harness, activityId), false);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

test('S7: inexistente, mal formada, de otro perfil y retirada dan el MISMO 404', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const otroSeniorId = await createSenior(base, dueña.token);
    const deOtroPerfil = seedActivity(harness, { seniorId: otroSeniorId, createdBy: dueña.userId });
    const retirada = seedActivity(harness, {
      seniorId,
      createdBy: dueña.userId,
      deletedAt: FIXED_NOW,
    });

    harness.clock.now = NOW;
    const respuestas = await Promise.all(
      [
        // Un id con forma de ObjectId que no existe.
        `${SENIORS}/${seniorId}/activities/507f1f77bcf86cd7994390ff/completion`,
        // Un id que no tiene forma de ObjectId.
        `${SENIORS}/${seniorId}/activities/no-es-un-id/completion`,
        completionPath(seniorId, deOtroPerfil),
        completionPath(seniorId, retirada),
      ].map((path) => put(base, path, {}, auth(dueña.token))),
    );

    for (const respuesta of respuestas) {
      assert.equal(respuesta.status, 404, `cuerpo: ${respuesta.text}`);
      const envelope = errorEnvelope(respuesta.json);
      assert.equal(envelope.code, 'ACTIVITY_NOT_FOUND');
      assert.equal(envelope.message, ACTIVITY_NOT_FOUND_MESSAGE);
    }
    // Byte a byte: el cliente no puede distinguir «no existe» de «no es mía».
    const cuerpos = new Set(respuestas.map((respuesta) => respuesta.text));
    assert.equal(cuerpos.size, 1);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S9: la marca del cuerpo se valida — forma y ventana, un solo código ────

test('S9: un completedAt fuera de la ventana se rechaza y no se escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const refused = await put(
      base,
      completionPath(seniorId, activityId),
      { completedAt: '2020-01-01T00:00:00.000Z' },
      auth(dueña.token),
    );

    assert.equal(refused.status, 400, `cuerpo: ${refused.text}`);
    const envelope = errorEnvelope(refused.json);
    assert.equal(envelope.code, 'INVALID_COMPLETED_AT');
    assert.equal(envelope.message, INVALID_COMPLETED_AT_MESSAGE);
    assert.deepEqual(envelope.details, { field: 'completedAt' });
    assert.equal('completedAt' in persisted(harness, activityId), false);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

test('S1: un campo que la ruta no define también se rechaza', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const refused = await put(
      base,
      completionPath(seniorId, activityId),
      { status: 'APPROVED' },
      auth(dueña.token),
    );

    assert.equal(refused.status, 400, `cuerpo: ${refused.text}`);
    assert.deepEqual(errorEnvelope(refused.json).details, { field: 'status' });
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S3: sólo lo aprobado se confirma ──────────────────────────────────────

test('S3: por aprobar y rechazada responden 409 y no escriben', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const pendiente = seedActivity(harness, {
      seniorId,
      createdBy: dueña.userId,
      status: 'PENDING_APPROVAL',
    });
    const rechazada = seedActivity(harness, {
      seniorId,
      createdBy: dueña.userId,
      status: 'REJECTED',
    });

    harness.clock.now = NOW;
    for (const activityId of [pendiente, rechazada]) {
      const refused = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));
      assert.equal(refused.status, 409, `cuerpo: ${refused.text}`);
      const envelope = errorEnvelope(refused.json);
      assert.equal(envelope.code, 'ACTIVITY_NOT_APPROVED');
      assert.equal(envelope.message, ACTIVITY_NOT_APPROVED_MESSAGE);
      assert.equal('completedAt' in persisted(harness, activityId), false);
    }
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S4: la frontera es el día local, y sólo el de hoy ─────────────────────

test('S4: la ocurrencia de ayer responde 409 y no se escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const ayer = seedActivity(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: YESTERDAY,
    });

    harness.clock.now = NOW;
    const refused = await put(base, completionPath(seniorId, ayer), {}, auth(dueña.token));

    assert.equal(refused.status, 409, `cuerpo: ${refused.text}`);
    const envelope = errorEnvelope(refused.json);
    assert.equal(envelope.code, 'ACTIVITY_DAY_CLOSED');
    assert.equal(envelope.message, ACTIVITY_DAY_CLOSED_MESSAGE);
    assert.equal('completedAt' in persisted(harness, ayer), false);
    assert.equal(harness.activityRepo.completionCalls, 0);

    // El borde: un segundo antes de la medianoche del adulto mayor sigue siendo
    // su día, así que la misma ocurrencia del viernes se confirma a las 23:59:59.
    harness.clock.now = new Date('2026-03-14T04:59:59.999Z');
    const confirmed = await put(base, completionPath(seniorId, ayer), {}, auth(dueña.token));
    assert.equal(confirmed.status, 200, `cuerpo: ${confirmed.text}`);
    // La marca es el reloj del servidor, no la hora de la ocurrencia.
    assert.equal(
      persisted(harness, ayer).completedAt?.toISOString(),
      '2026-03-14T04:59:59.999Z',
    );
  });
});

// ─── S5: la marca no se reescribe ──────────────────────────────────────────

test('S5: confirmar dos veces responde el instante del primer toque sin reescribir', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const first = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));
    assert.equal(first.status, 200, `cuerpo: ${first.text}`);

    harness.clock.now = new Date(NOW.getTime() + 60_000);
    const second = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    assert.equal(second.status, 200, `cuerpo: ${second.text}`);
    assert.equal((second.json as ActivityBody).activity['completedAt'], NOW.toISOString());
    assert.equal(persisted(harness, activityId).completedAt?.toISOString(), NOW.toISOString());
    // Una sola escritura: el reintento no sella ni vuelve a marcar.
    assert.equal(harness.activityRepo.completionCalls, 1);
  });
});

// ─── S6: un null no es un conflicto; se responde por lo que ganó ────────────

test('S6: si otra sesión confirmó primero, responde 200 con el instante del ganador', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    harness.activityRepo.completionRace = 'SAME';
    const confirmed = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    // Ni 409 ni marca del perdedor: la del que llegó antes, que es la evidencia.
    assert.equal(confirmed.status, 200, `cuerpo: ${confirmed.text}`);
    const winner = new Date(NOW.getTime() - 60_000).toISOString();
    assert.equal((confirmed.json as ActivityBody).activity['completedAt'], winner);
    assert.equal(persisted(harness, activityId).completedAt?.toISOString(), winner);
  });
});

test('S6: si la retiraron mientras tanto, responde 404 y no un 409', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    harness.activityRepo.completionRace = 'RETIRE';
    const refused = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    assert.equal(refused.status, 404, `cuerpo: ${refused.text}`);
    assert.equal(errorEnvelope(refused.json).code, 'ACTIVITY_NOT_FOUND');
  });
});

test('S6: si la reabrieron mientras tanto, responde 409 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    harness.activityRepo.completionRace = 'REOPEN';
    const refused = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    assert.equal(refused.status, 409, `cuerpo: ${refused.text}`);
    assert.equal(errorEnvelope(refused.json).code, 'ACTIVITY_NOT_APPROVED');
    assert.equal('completedAt' in persisted(harness, activityId), false);
  });
});

test('S6: si la marca cambió de signo dos veces, responde 409 y no adivina', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    harness.activityRepo.completionRace = 'OPPOSITE';
    const refused = await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    // El único desenlace que el contrato no enumera: el `null` de la escritura y
    // una relectura que vuelve a pedir escritura. No se escribe dos veces ni se
    // inventa un `200`: `409` honesto y el cliente repite, que es idempotente.
    assert.equal(refused.status, 409, `cuerpo: ${refused.text}`);
    const envelope = errorEnvelope(refused.json);
    assert.equal(envelope.code, 'ACTIVITY_COMPLETION_CONFLICT');
    assert.equal(envelope.message, ACTIVITY_COMPLETION_CONFLICT_MESSAGE);
    assert.equal('completedAt' in persisted(harness, activityId), false);
    assert.equal(harness.activityRepo.completionCalls, 1);
  });
});

// ─── S2/S8: deshacer ───────────────────────────────────────────────────────

test('S2/S8: deshacer borra la marca y es idempotente', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    await put(base, completionPath(seniorId, activityId), {}, auth(dueña.token));

    // La vuelta que el «Deshacer» de 10 s del cliente necesita del servidor.
    const undoAt = new Date(NOW.getTime() + 8_000);
    harness.clock.now = undoAt;
    const undone = await del(base, completionPath(seniorId, activityId), auth(dueña.token));

    assert.equal(undone.status, 200, `cuerpo: ${undone.text}`);
    const body = undone.json as ActivityBody;
    // La clave no viaja: la ocurrencia vuelve a tener los nueve campos.
    assert.equal('completedAt' in body.activity, false);
    assert.equal(body.activity['updatedAt'], undoAt.toISOString());
    const after = persisted(harness, activityId);
    assert.equal('completedAt' in after, false);
    assert.equal(after.updatedAt.toISOString(), undoAt.toISOString());
    // S3: deshacer tampoco toca el estado.
    assert.equal(after.status, 'APPROVED');

    // S5/S6: deshacer lo ya deshecho es otro `200` sin escritura.
    const again = await del(base, completionPath(seniorId, activityId), auth(dueña.token));
    assert.equal(again.status, 200, `cuerpo: ${again.text}`);
    assert.equal(harness.activityRepo.completionCalls, 2);
  });
});

test('S2/S4: deshacer la ocurrencia de ayer responde 409 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const marcada = seedActivity(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: YESTERDAY,
      completedAt: new Date('2026-03-13T13:35:00.000Z'),
    });

    harness.clock.now = NOW;
    const refused = await del(base, completionPath(seniorId, marcada), auth(dueña.token));

    assert.equal(refused.status, 409, `cuerpo: ${refused.text}`);
    assert.equal(errorEnvelope(refused.json).code, 'ACTIVITY_DAY_CLOSED');
    assert.equal(harness.activityRepo.completionCalls, 0);
    // La marca del historial sigue donde estaba.
    assert.equal(
      persisted(harness, marcada).completedAt?.toISOString(),
      '2026-03-13T13:35:00.000Z',
    );
  });
});

// ─── El guard de sesión de las dos rutas ───────────────────────────────────

test('S8: sin sesión las dos rutas responden 401', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });
    const path = completionPath(seniorId, activityId);

    const confirmed = await put(base, path, {});
    const undone = await del(base, path);

    assert.equal(confirmed.status, 401, `cuerpo: ${confirmed.text}`);
    assert.equal(undone.status, 401, `cuerpo: ${undone.text}`);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S9/HU-029: el instante del toque que viaja desde la cola offline ────────

/**
 * S9: la confirmación offline manda su hora y el servidor la escribe. Es la
 * segunda excepción declarada del repo (hermana de `activatedAt` del SOS): el
 * cuerpo `PUT` acepta `{ completedAt }` y la marca es ESE instante, no el del
 * reloj. `updatedAt` sigue sellando el reloj del servidor — cuándo llegó la
 * evidencia es historia del servidor, no del cliente.
 */
test('S9: confirmar con completedAt del toque escribe el instante del toque', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    /** El toque: 06:00 de Bogotá, una hora antes del reloj del arnés. */
    const toque = '2026-03-14T11:00:00.000Z';
    harness.clock.now = NOW;
    const confirmed = await put(
      base,
      completionPath(seniorId, activityId),
      { completedAt: toque },
      auth(dueña.token),
    );

    assert.equal(confirmed.status, 200, `cuerpo: ${confirmed.text}`);
    const body = confirmed.json as ActivityBody;
    assert.equal(body.activity['completedAt'], toque);
    // El sello sigue siendo del servidor.
    assert.equal(body.activity['updatedAt'], NOW.toISOString());
    const guardada = persisted(harness, activityId);
    assert.equal(guardada.completedAt?.getTime(), Date.parse(toque));
    assert.equal(guardada.updatedAt.getTime(), NOW.getTime());
  });
});

/**
 * S9: la confirmación encolada que cruzó la medianoche no es un día cerrado.
 * El toque (22:00 del sábado 14) pertenece al día local de la ocurrencia; la
 * sincronización (23:00 del sábado 14 Bogotá = domingo 15 en el reloj)
 * habría rechazado con `DAY_CLOSED` si el servidor juzgara con su reloj.
 */
test('S9: la confirmación encolada que cruzó la medianoche se confirma con su hora', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    const toque = '2026-03-15T03:00:00.000Z'; // 22:00 del sábado 14 en Bogotá
    harness.clock.now = new Date('2026-03-15T06:00:00.000Z'); // 01:00 del domingo 15
    const confirmed = await put(
      base,
      completionPath(seniorId, activityId),
      { completedAt: toque },
      auth(dueña.token),
    );

    assert.equal(confirmed.status, 200, `cuerpo: ${confirmed.text}`);
    const body = confirmed.json as ActivityBody;
    assert.equal(body.activity['completedAt'], toque);
  });
});

/** S9: la forma se juzga ANTES de la autoridad — un id ajeno ni siquiera se consulta. */
test('S9: un completedAt sin forma de instante es 400 incluso sobre un perfil ajeno', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');

    harness.clock.now = NOW;
    const ajeno = await put(
      base,
      completionPath('507f1f77bcf86cd799439099', '507f1f77bcf86cd799439098'),
      { completedAt: '2026-03-14T09:00' }, // hora de pared sin zona: forma rota
      auth(dueña.token),
    );

    assert.equal(ajeno.status, 400, `cuerpo: ${ajeno.text}`);
    const sobre = errorEnvelope(ajeno.json);
    assert.equal(sobre.code, 'INVALID_COMPLETED_AT');
    assert.equal(sobre.message, INVALID_COMPLETED_AT_MESSAGE);
    assert.deepEqual((sobre.details as Record<string, unknown>)['field'], 'completedAt');
  });
});

/** S9: la ventana — un solo código para forma y ventana, como en el SOS. */
test('S9: un completedAt fuera de la ventana es 400 INVALID_COMPLETED_AT', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    // Más de 60 s en el futuro.
    const futuro = await put(
      base,
      completionPath(seniorId, activityId),
      { completedAt: new Date(NOW.getTime() + 61_000).toISOString() },
      auth(dueña.token),
    );
    assert.equal(futuro.status, 400, `cuerpo: ${futuro.text}`);
    assert.equal(errorEnvelope(futuro.json).code, 'INVALID_COMPLETED_AT');

    // Más de 24 horas en el pasado — y el día del toque tampoco es el de la
    // ocurrencia: la ventana manda el mismo código.
    const viejo = await put(
      base,
      completionPath(seniorId, activityId),
      { completedAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000).toISOString() },
      auth(dueña.token),
    );
    assert.equal(viejo.status, 400, `cuerpo: ${viejo.text}`);
    const sobre = errorEnvelope(viejo.json);
    assert.equal(sobre.code, 'INVALID_COMPLETED_AT');
    assert.deepEqual((sobre.details as Record<string, unknown>)['field'], 'completedAt');

    // Nada se escribió en ninguno de los dos rechazos.
    const guardada = persisted(harness, activityId);
    assert.equal(guardada.completedAt, undefined);
  });
});

/**
 * S8/S9: el campo que la ruta no define sigue rechazándose — la excepción es
 * SÓLO `completedAt`; `status` viajando sigue siendo `400 INVALID_BODY`.
 */
test('S9: un campo distinto de completedAt sigue siendo 400 INVALID_BODY', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const activityId = seedActivity(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = NOW;
    const rechazado = await put(
      base,
      completionPath(seniorId, activityId),
      { status: 'APPROVED', completedAt: '2026-03-14T14:00:00.000Z' },
      auth(dueña.token),
    );

    assert.equal(rechazado.status, 400, `cuerpo: ${rechazado.text}`);
    const sobre = errorEnvelope(rechazado.json);
    assert.equal(sobre.code, 'INVALID_BODY');
    assert.deepEqual((sobre.details as Record<string, unknown>)['field'], 'status');
    const guardada = persisted(harness, activityId);
    assert.equal(guardada.completedAt, undefined);
  });
});
