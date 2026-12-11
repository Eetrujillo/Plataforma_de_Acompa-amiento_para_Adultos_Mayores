/**
 * T2/S4/S5/S6/S9 — las asignaciones cuidador×adulto mayor por HTTP (contrato
 * público).
 *
 * Cubre: la asignación explícita de un cuidador de la red T1 a un perfil
 * concreto (S4), la lectura del Espacio Cuidador del cuidador (S4), la
 * desasignación con la regla de transición S5 (las `PENDING_APPROVAL` del
 * cuidador saliente pasan al familiar; las `APPROVED` no se tocan), el
 * interruptor de confianza por asignación con la publicación directa y su
 * aviso informativo (S6), y la desvinculación de la red T1 que cae TODAS las
 * asignaciones con la misma transición (S9).
 *
 * Los tests corren contra la interfaz HTTP pública sobre el arnés completo
 * (auth + seniors + network + activities): la asignación cruza los tres
 * slices y la autoridad se ejercita por el camino canónico real.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import {
  errorEnvelope,
  FIXED_NOW,
  get,
  post,
  put,
  del,
  makeHarness,
  TEST_JWT_SECRET,
  withServer,
  VALID_BODY,
  type Harness,
} from './support/registerHarness.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';

// Los textos del contrato T2 van inline a propósito: el RED de esta suite se
// observa contra el árbol SIN las rutas nuevas (404 genéricas), así que el
// archivo no importa módulos que todavía no existen.
const ASSIGNMENT_ALREADY_ACTIVE_MESSAGE = 'El cuidador ya está asignado a este perfil';
const ASSIGNMENT_NOT_FOUND_MESSAGE = 'El cuidador no está asignado a este perfil';
const NETWORK_LINK_NOT_FOUND_MESSAGE = 'El cuidador no está en tu red';

let idCounter = 0;
/** Un id con forma de ObjectId: el contrato distingue malformado de ajeno. */
function nextId(): string {
  idCounter += 1;
  return `507f1f77bcf86cd7994${String(idCounter).padStart(5, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface Account {
  token: string;
  userId: string;
  email: string;
}

/** Registra, verifica y loguea una cuenta por HTTP real, con id de ObjectId. */
async function seedAccount(
  harness: Harness,
  base: string,
  email: string,
  fullName = 'Persona de prueba',
): Promise<Account> {
  const registered = await post(base, '/api/auth/register', {
    ...VALID_BODY,
    email,
    fullName,
  });
  assert.equal(registered.status, 201, `cuerpo: ${registered.text}`);
  const stored = harness.repo.users.get(email);
  assert.ok(stored !== undefined);
  stored.id = nextId();
  harness.repo.verifiedAt.set(email, FIXED_NOW);
  const logged = await post(base, '/api/auth/login', {
    email,
    password: VALID_BODY.password,
  });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  harness.seniorRepo.caregiverNames.set(stored.id, fullName);
  return { token, userId: stored.id, email };
}

/** Da de alta un perfil por HTTP: quien lo crea queda el familiar vinculado. */
async function createSenior(
  base: string,
  token: string,
  fullName = 'Rosa Pérez',
): Promise<string> {
  const created = await post(
    base,
    '/api/seniors',
    {
      fullName,
      bloodType: 'O+',
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    },
    auth(token),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { id: string }).id;
}

/** Vincula cuidador↔familiar en la red T1 sin pasar por el QR (S3 ya pineado). */
function linkNetwork(
  harness: Harness,
  familiarId: string,
  caregiverId: string,
): void {
  harness.networkRepo.seedLink({
    familiarId,
    caregiverId,
    linkedAt: new Date(FIXED_NOW.getTime()),
  });
}

/** Asigna por HTTP y devuelve la respuesta cruda. */
async function assign(
  base: string,
  token: string,
  seniorId: string,
  caregiverId: string,
): Promise<{ status: number; json: unknown; text: string }> {
  const response = await post(
    base,
    `/api/seniors/${seniorId}/assignments`,
    { caregiverId },
    auth(token),
  );
  return { status: response.status, json: response.json, text: response.text };
}

interface AssignmentShape {
  seniorId: string;
  caregiverId: string;
  fullName: string;
  trusted: boolean;
  assignedAt: string;
}

function assignmentOf(json: unknown): AssignmentShape {
  assert.ok(json !== null && typeof json === 'object' && 'assignment' in json);
  const assignment = (json as { assignment: Record<string, unknown> }).assignment;
  assert.equal(typeof assignment['seniorId'], 'string');
  assert.equal(typeof assignment['caregiverId'], 'string');
  assert.equal(typeof assignment['fullName'], 'string');
  assert.equal(typeof assignment['trusted'], 'boolean');
  assert.equal(typeof assignment['assignedAt'], 'string');
  return assignment as unknown as AssignmentShape;
}

/** Crea una actividad por HTTP (pendiente por defecto) y devuelve su sobre. */
async function createActivity(
  base: string,
  token: string,
  seniorId: string,
  title = 'Caminar media hora',
): Promise<{ status: number; json: unknown; text: string }> {
  const response = await post(
    base,
    `/api/seniors/${seniorId}/activities`,
    { title, localDateTime: '2026-01-02T10:00' },
    auth(token),
  );
  return { status: response.status, json: response.json, text: response.text };
}

// ─── S4: la asignación explícita ─────────────────────────────────────────────

test('S4: el familiar asigna a un cuidador de SU red y 201 con la proyección', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Ana Familiar');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com', 'Juan Cuidador');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);

    const response = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(response.status, 201, `cuerpo: ${response.text}`);
    const assignment = assignmentOf(response.json);
    assert.equal(assignment.seniorId, seniorId);
    assert.equal(assignment.caregiverId, cuidador.userId);
    assert.equal(assignment.fullName, 'Juan Cuidador');
    // La confianza nace apagada: el interruptor es otro acto (S6).
    assert.equal(assignment.trusted, false);
    assert.equal(assignment.assignedAt, FIXED_NOW.toISOString());
  });
});

test('S4: el perfil asignado aparece en el Espacio Cuidador del cuidador', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com', 'Juan Cuidador');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);

    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201, `cuerpo: ${assigned.text}`);

    const mine = await get(base, '/api/network/assignments', auth(cuidador.token));
    assert.equal(mine.status, 200, `cuerpo: ${mine.text}`);
    assert.deepEqual(mine.json, {
      assignments: [
        {
          seniorId,
          fullName: 'Rosa Pérez',
          trusted: false,
          assignedAt: FIXED_NOW.toISOString(),
        },
      ],
    });
  });
});

test('S4: el familiar ve las asignaciones del perfil, las más antiguas primero', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const uno = await seedAccount(harness, base, 'uno@example.com', 'Juan Uno');
    const dos = await seedAccount(harness, base, 'dos@example.com', 'María Dos');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, uno.userId);
    linkNetwork(harness, familiar.userId, dos.userId);

    const first = await assign(base, familiar.token, seniorId, uno.userId);
    assert.equal(first.status, 201, `cuerpo: ${first.text}`);
    harness.clock.now = new Date(FIXED_NOW.getTime() + 60_000);
    const second = await assign(base, familiar.token, seniorId, dos.userId);
    assert.equal(second.status, 201, `cuerpo: ${second.text}`);

    const listed = await get(base, `/api/seniors/${seniorId}/assignments`, auth(familiar.token));
    assert.equal(listed.status, 200, `cuerpo: ${listed.text}`);
    const assignments = (listed.json as { assignments: AssignmentShape[] }).assignments;
    assert.deepEqual(
      assignments.map((entry) => entry.caregiverId),
      [uno.userId, dos.userId],
    );
    assert.equal(assignments[0]?.fullName, 'Juan Uno');
    assert.equal(assignments[1]?.trusted, false);
  });
});

test('S4: un cuidador fuera de la red del familiar responde el 404 uniforme', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const ajeno = await seedAccount(harness, base, 'ajeno@example.com');
    const seniorId = await createSenior(base, familiar.token);

    const response = await assign(base, familiar.token, seniorId, ajeno.userId);
    assert.equal(response.status, 404, `cuerpo: ${response.text}`);
    const error = errorEnvelope(response.json);
    assert.equal(error.code, 'NOT_FOUND');
    assert.equal(error.message, NETWORK_LINK_NOT_FOUND_MESSAGE);
  });
});

test('S4: un caregiverId mal formado responde el MISMO 404 byte a byte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, familiar.token);

    const malformed = await assign(base, familiar.token, seniorId, 'no-es-hex');
    const unknown = await assign(
      base,
      familiar.token,
      seniorId,
      '507f1f77bcf86cd7994390ff',
    );
    assert.equal(malformed.status, 404);
    assert.equal(unknown.status, 404);
    // Uniforme: la respuesta nunca confirma que un id exista.
    assert.deepEqual(malformed.json, unknown.json);
  });
});

test('S4: un familiar sin vínculo con el perfil responde el 404 del slice', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const otro = await seedAccount(harness, base, 'otro@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, otro.userId, cuidador.userId);

    const unlinked = await assign(base, otro.token, seniorId, cuidador.userId);
    assert.equal(unlinked.status, 404, `cuerpo: ${unlinked.text}`);
    const error = errorEnvelope(unlinked.json);
    assert.equal(error.code, 'SENIOR_NOT_FOUND');
    assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(error.details, undefined);
  });
});

test('S4: la forma del cuerpo — falta, no es texto o sobra un campo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, familiar.token);

    const missing = await post(
      base,
      `/api/seniors/${seniorId}/assignments`,
      {},
      auth(familiar.token),
    );
    assert.equal(missing.status, 400);
    const missingError = errorEnvelope(missing.json);
    assert.equal(missingError.code, 'INVALID_BODY');
    assert.deepEqual(missingError.details, { field: 'caregiverId' });

    const notText = await post(
      base,
      `/api/seniors/${seniorId}/assignments`,
      { caregiverId: 42 },
      auth(familiar.token),
    );
    assert.equal(notText.status, 400);
    assert.equal(errorEnvelope(notText.json).code, 'INVALID_BODY');

    const extra = await post(
      base,
      `/api/seniors/${seniorId}/assignments`,
      { caregiverId: '507f1f77bcf86cd7994390ba', trusted: true },
      auth(familiar.token),
    );
    assert.equal(extra.status, 400);
    assert.deepEqual(errorEnvelope(extra.json).details, { field: 'trusted' });
  });
});

test('S4: reasignar a un cuidador ya asignado responde 409 y no escribe nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);

    const first = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(first.status, 201, `cuerpo: ${first.text}`);
    const writes = harness.assignmentRepo.assignWrites;

    const repeat = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(repeat.status, 409, `cuerpo: ${repeat.text}`);
    const error = errorEnvelope(repeat.json);
    assert.equal(error.code, 'ASSIGNMENT_ALREADY_ACTIVE');
    assert.equal(error.message, ASSIGNMENT_ALREADY_ACTIVE_MESSAGE);
    // No se escribió nada: el estado es persistente y el reintento da el mismo error.
    assert.equal(harness.assignmentRepo.assignWrites, writes);
  });
});

test('S4: los guards — sin token 401, con sesión SENIOR 403', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, familiar.token);

    const anonymous = await post(base, `/api/seniors/${seniorId}/assignments`, {
      caregiverId: '507f1f77bcf86cd7994390ba',
    });
    assert.equal(anonymous.status, 401);

    harness.repo.users.set('adulto@manual.test', {
      id: seniorId,
      email: 'adulto@manual.test',
      fullName: 'Rosa Pérez',
      role: 'SENIOR',
    });
    const seniorToken = jwt.sign(
      { sub: seniorId, email: 'adulto@manual.test', role: 'SENIOR', sv: 0 },
      TEST_JWT_SECRET,
    );
    const asSenior = await post(
      base,
      `/api/seniors/${seniorId}/assignments`,
      { caregiverId: '507f1f77bcf86cd7994390ba' },
      auth(seniorToken),
    );
    assert.equal(asSenior.status, 403);
    assert.equal(errorEnvelope(asSenior.json).code, 'FORBIDDEN');
  });
});

// ─── S5: la desasignación y su regla de transición ───────────────────────────

test('S5: al desasignar, las pendientes del cuidador quedan a nombre del familiar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    // El cuidador asignado crea una actividad: nace por aprobar (S7, sin confianza).
    const created = await createActivity(base, cuidador.token, seniorId);
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const activity = (created.json as { activity: { id: string; createdBy: string } }).activity;
    assert.equal(activity.createdBy, cuidador.userId);

    const removed = await del(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      auth(familiar.token),
    );
    assert.equal(removed.status, 204, `cuerpo: ${removed.text}`);

    // La pendiente sobrevive y queda a nombre del FAMILIAR, lista para SU
    // decisión: todavía no está en la rutina (sólo APPROVED la sirve).

    // El FAMILIAR decide la ocurrencia que quedó pendiente: es SUYA ahora.
    const decided = await put(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}/approval`,
      { decision: 'APPROVED' },
      auth(familiar.token),
    );
    assert.equal(decided.status, 200, `cuerpo: ${decided.text}`);
    const decidedActivity = (decided.json as { activity: { createdBy: string; approvedBy: string } })
      .activity;
    assert.equal(decidedActivity.createdBy, familiar.userId);
    assert.equal(decidedActivity.approvedBy, familiar.userId);
  });
});

test('S5: las APPROVED no se tocan al desasignar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    // El familiar crea y aprueba una actividad ANTES de la desasignación.
    const created = await createActivity(base, familiar.token, seniorId, 'Terapia de pie');
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const activity = (created.json as { activity: { id: string } }).activity;
    const approved = await put(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}/approval`,
      { decision: 'APPROVED' },
      auth(familiar.token),
    );
    assert.equal(approved.status, 200);

    const removed = await del(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      auth(familiar.token),
    );
    assert.equal(removed.status, 204);

    // La actividad aprobada sigue en la rutina, intacta.
    const routine = await get(
      base,
      `/api/seniors/${seniorId}/activities?date=2026-01-02`,
      auth(familiar.token),
    );
    assert.equal(routine.status, 200);
    const activities = (routine.json as { activities: { id: string; status: string }[] })
      .activities;
    assert.deepEqual(
      activities.map((entry) => ({ id: entry.id, status: entry.status })),
      [{ id: activity.id, status: 'APPROVED' }],
    );
  });
});

test('S5: el cuidador desasignado pierde el acceso con el 404 uniforme', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    const removed = await del(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      auth(familiar.token),
    );
    assert.equal(removed.status, 204);

    const routine = await get(
      base,
      `/api/seniors/${seniorId}/activities`,
      auth(cuidador.token),
    );
    assert.equal(routine.status, 404);
    assert.equal(errorEnvelope(routine.json).code, 'SENIOR_NOT_FOUND');

    const mine = await get(base, '/api/network/assignments', auth(cuidador.token));
    assert.deepEqual(mine.json, { assignments: [] });
  });
});

test('S5: los 404 de la desasignación son uniformes y el reintento es 204', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);

    // Nunca asignado y mal formado: el mismo 404 byte a byte.
    const neverAssigned = await del(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      auth(familiar.token),
    );
    const malformed = await del(
      base,
      `/api/seniors/${seniorId}/assignments/no-es-hex`,
      auth(familiar.token),
    );
    assert.equal(neverAssigned.status, 404);
    assert.equal(malformed.status, 404);
    assert.deepEqual(neverAssigned.json, malformed.json);
    const error = errorEnvelope(neverAssigned.json);
    assert.equal(error.code, 'NOT_FOUND');
    assert.equal(error.message, ASSIGNMENT_NOT_FOUND_MESSAGE);

    // Desasignar de verdad y reintentar: otro 204 sin efectos nuevos.
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);
    const removed = await del(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      auth(familiar.token),
    );
    assert.equal(removed.status, 204);
    const writes = harness.assignmentRepo.unassignWrites;
    const retry = await del(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      auth(familiar.token),
    );
    assert.equal(retry.status, 204);
    assert.equal(harness.assignmentRepo.unassignWrites, writes);
  });
});

// ─── S6: el interruptor de confianza por asignación ──────────────────────────

test('S6: el interruptor enciende la confianza y el cuidador publica directo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    const toggled = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: true },
      auth(familiar.token),
    );
    assert.equal(toggled.status, 200, `cuerpo: ${toggled.text}`);
    assert.equal(assignmentOf(toggled.json).trusted, true);

    const created = await createActivity(base, cuidador.token, seniorId);
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const activity = (created.json as { activity: { status: string } }).activity;
    // Publicación directa: sin decisión previa y sin `approvedBy` que nadie dio.
    assert.equal(activity.status, 'APPROVED');
    assert.equal('approvedBy' in activity, false);

    // El familiar recibe el aviso informativo, no bloqueante (S6).
    assert.equal(harness.activityNotices.events.length, 1);
    const event = harness.activityNotices.events[0];
    assert.ok(event !== undefined);
    assert.equal(event.kind, 'published_by_trusted_caregiver');
    assert.equal(event.activity.seniorId, seniorId);
  });
});

test('S6: sin confianza la creación nace por aprobar y no hay aviso', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    const created = await createActivity(base, cuidador.token, seniorId);
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const activity = (created.json as { activity: { status: string } }).activity;
    assert.equal(activity.status, 'PENDING_APPROVAL');
    assert.equal(harness.activityNotices.events.length, 0);
  });
});

test('S6: la confianza es por (cuidador × adulto mayor), no global', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const conConfianza = await createSenior(base, familiar.token, 'Rosa Pérez');
    const sinConfianza = await createSenior(base, familiar.token, 'Jorge Pérez');
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const one = await assign(base, familiar.token, conConfianza, cuidador.userId);
    const other = await assign(base, familiar.token, sinConfianza, cuidador.userId);
    assert.equal(one.status, 201);
    assert.equal(other.status, 201);

    const toggled = await put(
      base,
      `/api/seniors/${conConfianza}/assignments/${cuidador.userId}`,
      { trusted: true },
      auth(familiar.token),
    );
    assert.equal(toggled.status, 200);

    const trusted = await createActivity(base, cuidador.token, conConfianza);
    const untrusted = await createActivity(base, cuidador.token, sinConfianza);
    assert.equal((trusted.json as { activity: { status: string } }).activity.status, 'APPROVED');
    assert.equal(
      (untrusted.json as { activity: { status: string } }).activity.status,
      'PENDING_APPROVAL',
    );
  });
});

test('S6: apagar el interruptor vuelve al estado por aprobar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);
    const on = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: true },
      auth(familiar.token),
    );
    assert.equal(on.status, 200);

    const off = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: false },
      auth(familiar.token),
    );
    assert.equal(off.status, 200);
    assert.equal(assignmentOf(off.json).trusted, false);

    const created = await createActivity(base, cuidador.token, seniorId);
    assert.equal((created.json as { activity: { status: string } }).activity.status, 'PENDING_APPROVAL');
  });
});

test('S6: repetir el mismo valor del interruptor es 200 sin escribir', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    const on = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: true },
      auth(familiar.token),
    );
    assert.equal(on.status, 200);
    const writes = harness.assignmentRepo.trustWrites;

    const repeat = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: true },
      auth(familiar.token),
    );
    assert.equal(repeat.status, 200);
    assert.equal(harness.assignmentRepo.trustWrites, writes);
  });
});

test('S6: la forma del cuerpo del interruptor — falta, no es booleano o sobra', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const assigned = await assign(base, familiar.token, seniorId, cuidador.userId);
    assert.equal(assigned.status, 201);

    const missing = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      {},
      auth(familiar.token),
    );
    assert.equal(missing.status, 400);
    assert.deepEqual(errorEnvelope(missing.json).details, { field: 'trusted' });

    const notBoolean = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: 'sí' },
      auth(familiar.token),
    );
    assert.equal(notBoolean.status, 400);
    assert.equal(errorEnvelope(notBoolean.json).code, 'INVALID_BODY');

    const extra = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: true, status: 'ACTIVE' },
      auth(familiar.token),
    );
    assert.equal(extra.status, 400);
    assert.deepEqual(errorEnvelope(extra.json).details, { field: 'status' });
  });
});

test('S6: el interruptor sobre una asignación inexistente responde el 404 uniforme', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorId = await createSenior(base, familiar.token);

    const neverAssigned = await put(
      base,
      `/api/seniors/${seniorId}/assignments/${cuidador.userId}`,
      { trusted: true },
      auth(familiar.token),
    );
    const malformed = await put(
      base,
      `/api/seniors/${seniorId}/assignments/no-es-hex`,
      { trusted: true },
      auth(familiar.token),
    );
    assert.equal(neverAssigned.status, 404);
    assert.equal(malformed.status, 404);
    assert.deepEqual(neverAssigned.json, malformed.json);
    assert.equal(errorEnvelope(neverAssigned.json).message, ASSIGNMENT_NOT_FOUND_MESSAGE);
  });
});

// ─── S9: la desvinculación de la red cae las asignaciones ────────────────────

test('S9: desvincular de la red cae TODAS las asignaciones con la transición S5', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorA = await createSenior(base, familiar.token, 'Rosa Pérez');
    const seniorB = await createSenior(base, familiar.token, 'Jorge Pérez');
    linkNetwork(harness, familiar.userId, cuidador.userId);
    const one = await assign(base, familiar.token, seniorA, cuidador.userId);
    const two = await assign(base, familiar.token, seniorB, cuidador.userId);
    assert.equal(one.status, 201);
    assert.equal(two.status, 201);

    // Pendientes en los dos perfiles, creadas por el cuidador.
    const pendingA = await createActivity(base, cuidador.token, seniorA, 'Rutina A');
    const pendingB = await createActivity(base, cuidador.token, seniorB, 'Rutina B');
    assert.equal(pendingA.status, 201);
    assert.equal(pendingB.status, 201);
    const activityA = (pendingA.json as { activity: { id: string } }).activity;
    const activityB = (pendingB.json as { activity: { id: string } }).activity;

    const unlinked = await del(
      base,
      `/api/network/caregivers/${cuidador.userId}`,
      auth(familiar.token),
    );
    assert.equal(unlinked.status, 204, `cuerpo: ${unlinked.text}`);

    // Las dos asignaciones cayeron.
    const mine = await get(base, '/api/network/assignments', auth(cuidador.token));
    assert.deepEqual(mine.json, { assignments: [] });

    // El acceso se corta con el 404 uniforme en los dos perfiles.
    const readA = await get(base, `/api/seniors/${seniorA}/activities`, auth(cuidador.token));
    const readB = await get(base, `/api/seniors/${seniorB}/activities`, auth(cuidador.token));
    assert.equal(readA.status, 404);
    assert.equal(readB.status, 404);

    // La transición S5 en cada una: las pendientes quedan a nombre del familiar.
    const decidedA = await put(
      base,
      `/api/seniors/${seniorA}/activities/${activityA.id}/approval`,
      { decision: 'APPROVED' },
      auth(familiar.token),
    );
    const decidedB = await put(
      base,
      `/api/seniors/${seniorB}/activities/${activityB.id}/approval`,
      { decision: 'APPROVED' },
      auth(familiar.token),
    );
    assert.equal(decidedA.status, 200, `cuerpo: ${decidedA.text}`);
    assert.equal(decidedB.status, 200, `cuerpo: ${decidedB.text}`);
    assert.equal(
      (decidedA.json as { activity: { createdBy: string } }).activity.createdBy,
      familiar.userId,
    );
    assert.equal(
      (decidedB.json as { activity: { createdBy: string } }).activity.createdBy,
      familiar.userId,
    );
  });
});

test('S9: sólo caen las asignaciones de ESTE familiar; las de otros sobreviven', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiarA = await seedAccount(harness, base, 'familiar-a@example.com');
    const familiarB = await seedAccount(harness, base, 'familiar-b@example.com');
    const cuidador = await seedAccount(harness, base, 'cuidador@example.com');
    const seniorA = await createSenior(base, familiarA.token, 'Rosa Pérez');
    const seniorB = await createSenior(base, familiarB.token, 'Jorge Pérez');
    linkNetwork(harness, familiarA.userId, cuidador.userId);
    linkNetwork(harness, familiarB.userId, cuidador.userId);
    const one = await assign(base, familiarA.token, seniorA, cuidador.userId);
    const two = await assign(base, familiarB.token, seniorB, cuidador.userId);
    assert.equal(one.status, 201);
    assert.equal(two.status, 201);

    const unlinked = await del(
      base,
      `/api/network/caregivers/${cuidador.userId}`,
      auth(familiarA.token),
    );
    assert.equal(unlinked.status, 204);

    const mine = await get(base, '/api/network/assignments', auth(cuidador.token));
    const assignments = (mine.json as { assignments: { seniorId: string }[] }).assignments;
    assert.deepEqual(
      assignments.map((entry) => entry.seniorId),
      [seniorB],
    );
    // El acceso al perfil de la otra red sigue vivo.
    const readB = await get(base, `/api/seniors/${seniorB}/activities`, auth(cuidador.token));
    assert.equal(readB.status, 200);
  });
});
