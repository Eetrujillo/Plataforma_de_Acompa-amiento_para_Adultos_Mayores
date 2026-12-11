/**
 * T2/S8 — la autoridad por RELACIÓN se extiende al cuidador ASIGNADO por HTTP.
 *
 * El puerto `SeniorActorPort` (y su adaptador en el slice seniors) resuelve
 * ahora una cuarta relación — `ASSIGNED_CAREGIVER` — y cada caso de uso aplica
 * SU regla: las lecturas de la rutina, la bitácora, la ubicación y el SOS
 * pasan; la escritura de la bitácora y el atender un SOS pasan; crear
 * actividades pasa (pendiente, o directo con confianza — S6, pineado en
 * `caregiverAssignmentsApi.test.ts`); decidir o confirmar el cumplimiento NO
 * (`403 NOT_TRUSTED_CAREGIVER`, el mismo código del familiar vinculado sin la
 * etiqueta); editar o retirar una actividad NO (`404` del vínculo); el SOS, la
 * ubicación y el consentimiento siguen siendo del adulto mayor.
 *
 * Ninguna ruta nueva inventa su propia regla: los guards existentes se
 * quedan y la decisión fina sigue en el caso de uso con el `404` uniforme.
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
  patch,
  del,
  makeHarness,
  TEST_JWT_SECRET,
  withServer,
  VALID_BODY,
  type Harness,
} from './support/registerHarness.ts';

let idCounter = 0;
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

function linkNetwork(harness: Harness, familiarId: string, caregiverId: string): void {
  harness.networkRepo.seedLink({
    familiarId,
    caregiverId,
    linkedAt: new Date(FIXED_NOW.getTime()),
  });
}

/** Sesión de un adulto mayor sin credenciales (L3), sembrada directo. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

/** Escenario base: familiar OWNER, cuidador ASIGNADO (sin confianza) y perfil. */
async function assignedScenario(
  harness: Harness,
  base: string,
): Promise<{ familiar: Account; cuidador: Account; seniorId: string }> {
  const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Ana Familiar');
  const cuidador = await seedAccount(harness, base, 'cuidador@example.com', 'Juan Cuidador');
  const seniorId = await createSenior(base, familiar.token);
  linkNetwork(harness, familiar.userId, cuidador.userId);
  const assigned = await post(
    base,
    `/api/seniors/${seniorId}/assignments`,
    { caregiverId: cuidador.userId },
    auth(familiar.token),
  );
  assert.equal(assigned.status, 201, `cuerpo: ${assigned.text}`);
  return { familiar, cuidador, seniorId };
}

// ─── Las lecturas que la asignación abre (S8) ────────────────────────────────

test('S8: el cuidador asignado lee rutina, omisiones, bitácora, avance, SOS y ubicación', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);

    const routine = await get(base, `/api/seniors/${seniorId}/activities`, auth(cuidador.token));
    assert.equal(routine.status, 200, `cuerpo: ${routine.text}`);
    // FIXED_NOW es medianoche UTC: el hoy del perfil (America/Bogota) es el
    // 31 de diciembre — el «hoy» es el del PERFIL, no el del servidor.
    assert.deepEqual(routine.json, { date: '2025-12-31', activities: [] });

    const omissions = await get(base, `/api/seniors/${seniorId}/omissions`, auth(cuidador.token));
    assert.equal(omissions.status, 200, `cuerpo: ${omissions.text}`);

    const notes = await get(base, `/api/seniors/${seniorId}/logbook`, auth(cuidador.token));
    assert.equal(notes.status, 200, `cuerpo: ${notes.text}`);

    const progress = await get(base, `/api/seniors/${seniorId}/progress`, auth(cuidador.token));
    assert.equal(progress.status, 200, `cuerpo: ${progress.text}`);

    const sos = await get(base, `/api/seniors/${seniorId}/sos`, auth(cuidador.token));
    assert.equal(sos.status, 200, `cuerpo: ${sos.text}`);

    const location = await get(base, `/api/seniors/${seniorId}/location`, auth(cuidador.token));
    assert.equal(location.status, 200, `cuerpo: ${location.text}`);
  });
});

// ─── Las escrituras que la asignación abre (S7/S8) ───────────────────────────

test('S8: el cuidador asignado escribe la bitácora y la nota lleva su autoría', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);

    const note = await post(
      base,
      `/api/seniors/${seniorId}/logbook`,
      { content: 'Almuerzo completo y paseo vespertino' },
      auth(cuidador.token),
    );
    assert.equal(note.status, 201, `cuerpo: ${note.text}`);
    const created = (note.json as { note: { createdBy: string; content: string } }).note;
    assert.equal(created.createdBy, cuidador.userId);
    assert.equal(created.content, 'Almuerzo completo y paseo vespertino');
  });
});

test('S8: el cuidador asignado crea actividades y nacen por aprobar (sin confianza)', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);

    const created = await post(
      base,
      `/api/seniors/${seniorId}/activities`,
      { title: 'Ejercicios de respiración', localDateTime: '2026-01-02T09:00' },
      auth(cuidador.token),
    );
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const activity = (created.json as { activity: { status: string; createdBy: string } })
      .activity;
    assert.equal(activity.status, 'PENDING_APPROVAL');
    assert.equal(activity.createdBy, cuidador.userId);
    // Sigue sin estar en la rutina: nadie la aprobó.
    const routine = await get(
      base,
      `/api/seniors/${seniorId}/activities?date=2026-01-02`,
      auth(cuidador.token),
    );
    assert.deepEqual((routine.json as { activities: unknown[] }).activities, []);
  });
});

test('S8: el cuidador asignado atiende una alerta SOS abierta', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);
    const seniorToken = seniorSession(harness, seniorId, 'adulto@manual.test');

    const activated = await post(
      base,
      `/api/seniors/${seniorId}/sos`,
      { activatedAt: new Date(FIXED_NOW.getTime() - 5_000).toISOString() },
      auth(seniorToken),
    );
    assert.equal(activated.status, 201, `cuerpo: ${activated.text}`);

    const attended = await post(
      base,
      `/api/seniors/${seniorId}/sos/attend`,
      {},
      auth(cuidador.token),
    );
    assert.equal(attended.status, 200, `cuerpo: ${attended.text}`);
    const alert = (attended.json as { alert: { attendedBy: string } | null }).alert;
    assert.notEqual(alert, null);
    assert.equal(alert?.attendedBy, cuidador.userId);
  });
});

// ─── Lo que la asignación NO abre (S7) ───────────────────────────────────────

test('S8: el cuidador asignado NO decide ni confirma el cumplimiento — 403 NOT_TRUSTED_CAREGIVER', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { familiar, cuidador, seniorId } = await assignedScenario(harness, base);

    const created = await post(
      base,
      `/api/seniors/${seniorId}/activities`,
      { title: 'Terapia de pie', localDateTime: '2026-01-02T09:00' },
      auth(cuidador.token),
    );
    assert.equal(created.status, 201);
    const activity = (created.json as { activity: { id: string } }).activity;

    const decided = await put(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}/approval`,
      { decision: 'APPROVED' },
      auth(cuidador.token),
    );
    assert.equal(decided.status, 403, `cuerpo: ${decided.text}`);
    const decidedError = errorEnvelope(decided.json);
    assert.equal(decidedError.code, 'NOT_TRUSTED_CAREGIVER');
    // El 404 uniforme protege a los ajenos; acá quien pide ya puede leer el perfil.
    assert.deepEqual(decidedError.details, undefined);

    const completed = await put(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}/completion`,
      {},
      auth(cuidador.token),
    );
    assert.equal(completed.status, 403);
    assert.equal(errorEnvelope(completed.json).code, 'NOT_TRUSTED_CAREGIVER');

    // El familiar (OWNER) conserva la decisión, byte a byte la de siempre.
    const decidedByFamiliar = await put(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}/approval`,
      { decision: 'APPROVED' },
      auth(familiar.token),
    );
    assert.equal(decidedByFamiliar.status, 200, `cuerpo: ${decidedByFamiliar.text}`);
  });
});

test('S8: el cuidador asignado NO edita ni retira actividades — 404 del vínculo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { familiar, cuidador, seniorId } = await assignedScenario(harness, base);

    // La crea el familiar para que el cuidador no pueda ni sobre la suya propia.
    const created = await post(
      base,
      `/api/seniors/${seniorId}/activities`,
      { title: 'Terapia de pie', localDateTime: '2026-01-02T09:00' },
      auth(familiar.token),
    );
    const activity = (created.json as { activity: { id: string } }).activity;

    const edited = await patch(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}`,
      { title: 'Otro título' },
      auth(cuidador.token),
    );
    assert.equal(edited.status, 404, `cuerpo: ${edited.text}`);
    assert.equal(errorEnvelope(edited.json).code, 'SENIOR_NOT_FOUND');

    const retired = await del(
      base,
      `/api/seniors/${seniorId}/activities/${activity.id}`,
      auth(cuidador.token),
    );
    assert.equal(retired.status, 404);
    assert.equal(errorEnvelope(retired.json).code, 'SENIOR_NOT_FOUND');
  });
});

test('S8: el SOS, los puntos y el consentimiento siguen siendo del adulto mayor', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);

    const sos = await post(
      base,
      `/api/seniors/${seniorId}/sos`,
      { activatedAt: new Date(FIXED_NOW.getTime()).toISOString() },
      auth(cuidador.token),
    );
    assert.equal(sos.status, 403, `cuerpo: ${sos.text}`);
    assert.equal(errorEnvelope(sos.json).code, 'SOS_SENIOR_ONLY');

    const point = await post(
      base,
      `/api/seniors/${seniorId}/location`,
      // El cuerpo ENTERO es el punto (el mismo contrato de HU-027): el cuidador
      // asignado tampoco lo manda — la ubicación es del adulto mayor.
      {
        lat: 4.711,
        lng: -74.0721,
        accuracy: 8,
        capturedAt: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
      },
      auth(cuidador.token),
    );
    assert.equal(point.status, 403, `cuerpo: ${point.text}`);
    assert.equal(errorEnvelope(point.json).code, 'LOCATION_SENIOR_ONLY');

    const consent = await post(
      base,
      `/api/seniors/${seniorId}/location-consent`,
      {},
      auth(cuidador.token),
    );
    assert.equal(consent.status, 403, `cuerpo: ${consent.text}`);
    assert.equal(errorEnvelope(consent.json).code, 'LOCATION_SENIOR_ONLY');
  });
});

test('S8: la ficha médica y la administración del perfil no abren por asignación', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);

    const medical = await get(base, `/api/seniors/${seniorId}/medical`, auth(cuidador.token));
    assert.equal(medical.status, 404, `cuerpo: ${medical.text}`);
    assert.equal(errorEnvelope(medical.json).code, 'SENIOR_NOT_FOUND');

    // Un cuidador asignado no puede asignar a nadie: el `404` del vínculo
    // (no es un `403` que confirme que el id del perfil existe).
    const other = nextId();
    const assigned = await post(
      base,
      `/api/seniors/${seniorId}/assignments`,
      { caregiverId: other },
      auth(cuidador.token),
    );
    assert.equal(assigned.status, 404, `cuerpo: ${assigned.text}`);
    assert.equal(errorEnvelope(assigned.json).code, 'SENIOR_NOT_FOUND');
  });
});

test('S8: el Espacio Familiar del cuidador asignado no gana perfiles', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { cuidador, seniorId } = await assignedScenario(harness, base);

    const list = await get(base, '/api/seniors', auth(cuidador.token));
    assert.equal(list.status, 200);
    assert.deepEqual((list.json as { seniors: unknown[] }).seniors, []);

    const detail = await get(base, `/api/seniors/${seniorId}`, auth(cuidador.token));
    assert.equal(detail.status, 404);
    assert.equal(errorEnvelope(detail.json).code, 'SENIOR_NOT_FOUND');
  });
});

test('S8: un cuidador sin asignación ni vínculo no ve nada — el 404 uniforme se mantiene', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com');
    const ajeno = await seedAccount(harness, base, 'ajeno@example.com');
    const seniorId = await createSenior(base, familiar.token);

    const routine = await get(base, `/api/seniors/${seniorId}/activities`, auth(ajeno.token));
    assert.equal(routine.status, 404);
    assert.equal(errorEnvelope(routine.json).code, 'SENIOR_NOT_FOUND');

    const notes = await get(base, `/api/seniors/${seniorId}/logbook`, auth(ajeno.token));
    assert.equal(notes.status, 404);
  });
});

test('S8: el adulto mayor conserva TODO su acceso — la sesión SENIOR no cambia', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const { seniorId } = await assignedScenario(harness, base);
    const seniorToken = seniorSession(harness, seniorId, 'adulto@manual.test');

    const routine = await get(base, `/api/seniors/${seniorId}/activities`, auth(seniorToken));
    assert.equal(routine.status, 200, `cuerpo: ${routine.text}`);

    const notes = await get(base, `/api/seniors/${seniorId}/logbook`, auth(seniorToken));
    assert.equal(notes.status, 200, `cuerpo: ${notes.text}`);

    const medical = await get(base, `/api/seniors/${seniorId}/medical`, auth(seniorToken));
    assert.equal(medical.status, 200, `cuerpo: ${medical.text}`);

    // Y sigue sin escribir la bitácora de nadie (el guard de la ruta).
    const write = await post(
      base,
      `/api/seniors/${seniorId}/logbook`,
      { content: 'no debería' },
      auth(seniorToken),
    );
    assert.equal(write.status, 403);
  });
});
