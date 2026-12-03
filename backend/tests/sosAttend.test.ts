/**
 * HU-026/T2 — el «Atendida» por HTTP (S2, S3, S4, S7).
 *
 * `POST /api/seniors/:id/sos/attend` del contrato de `docs/sos-api.md`, contra
 * el servidor Express REAL del arnés (no mocks de `req`/`res`). Un criterio por
 * test, uno por S del round:
 *
 * - S2: `200` con la alerta ya cerrada —`status: 'ATTENDED'`, `attendedBy` de la
 *   SESIÓN y `attendedAt` del reloj del servidor—, un segundo pedido no
 *   reescribe y responde `{ alert: null }`, y «no había ninguna abierta» es el
 *   mismo `null` (no un `409` ni un `404`); un campo en el cuerpo es `400
 *   INVALID_BODY` con `details.field` y sin sesión es `401`;
 * - S3: las TRES relaciones atienden; un perfil ajeno, mal formado o de otro
 *   adulto es el `404 SENIOR_NOT_FOUND` uniforme, sin escribir;
 * - S4: atendida una alerta, la siguiente presión crea una alerta NUEVA (id
 *   distinto, `ACTIVE`) y la atendida conserva su historia;
 * - S7: nada más se toca: vínculos, actividades y bitácora quedan igual.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { INVALID_BODY_MESSAGE } from '../src/modules/sos/application/sosMessages.ts';
import { RecordingSosNotifier } from './support/sosFakes.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  get,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';

let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7995${String(caregiverIdCounter).padStart(5, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface CaregiverSession {
  token: string;
  userId: string;
}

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
  return { token, userId };
}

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

function linkCaregiver(
  harness: Harness,
  seniorId: string,
  caregiver: CaregiverSession,
  role: 'OWNER' | 'FAMILY',
): void {
  harness.seniorRepo.links.push({
    seniorId,
    caregiverId: caregiver.userId,
    role,
    status: 'ACTIVE',
    invitedBy: null,
    createdAt: FIXED_NOW,
  });
}

/** Una sesión `SENIOR` sin credenciales (L3): la cuenta se siembra directamente. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function sosPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/sos`;
}

function attendPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/sos/attend`;
}

/** El camino real de la emergencia: el adulto mayor activa y la alerta queda abierta. */
async function openAlert(harness: Harness, base: string, seniorId: string): Promise<string> {
  const seniorToken = seniorSession(harness, seniorId, `senior-${seniorId}@example.com`);
  const reported = await post(base, sosPath(seniorId), {}, auth(seniorToken));
  assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
  return (reported.json as { alert: { id: string } }).alert.id;
}

test('S2: el familiar vinculado marca Atendida y el servidor guarda quién y cuándo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'ana@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');
    const alertId = await openAlert(harness, base, seniorId);

    const attended = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));

    assert.equal(attended.status, 200, `cuerpo: ${attended.text}`);
    assert.deepEqual(attended.json, {
      alert: {
        id: alertId,
        seniorId,
        status: 'ATTENDED',
        // S2: la hora de activación no se toca y `reportedAt` sigue siendo del
        // pedido que la creó; los dos son del reloj del arnés.
        activatedAt: FIXED_NOW.toISOString(),
        reportedAt: FIXED_NOW.toISOString(),
        // S2: QUIÉN es la sesión, CUÁNDO es el reloj del servidor.
        attendedBy: caregiver.userId,
        attendedAt: FIXED_NOW.toISOString(),
      },
    });

    // Una sola fila y una sola escritura: atender no duplica la alerta.
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    assert.equal(harness.sosAlertRepo.attendCalls, 1);
    assert.equal(harness.sosAlertRepo.alerts[0]?.status, 'ATTENDED');
  });
});

test('S2: atender dos veces no reescribe nada y el segundo responde alert null', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'beatriz@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'OWNER');
    await openAlert(harness, base, seniorId);

    const first = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));
    assert.equal(first.status, 200, `cuerpo: ${first.text}`);
    const attendedAt = (first.json as { alert: { attendedAt: string } }).alert.attendedAt;

    // El reloj avanza: si el segundo pedido reescribiera, `attendedAt` cambiaría.
    harness.clock.now = new Date(FIXED_NOW.getTime() + 60_000);
    const second = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));

    assert.equal(second.status, 200, `cuerpo: ${second.text}`);
    // S2: «ya la atendió otro» y «nunca hubo» son el MISMO estado normal.
    assert.deepEqual(second.json, { alert: null });
    const stored = harness.sosAlertRepo.alerts[0];
    assert.ok(stored !== undefined);
    // La historia de la primera atención queda intacta.
    assert.equal(stored.attendedAt?.toISOString(), attendedAt);
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    assert.equal(harness.sosAlertRepo.attendCalls, 2);
  });
});

test('S2: sin ninguna alerta abierta responde 200 con alert null y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'carla@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');

    const attended = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));

    assert.equal(attended.status, 200, `cuerpo: ${attended.text}`);
    assert.deepEqual(attended.json, { alert: null });
    assert.equal(harness.sosAlertRepo.alerts.length, 0);
    // El caso de uso llegó al puerto: una sola llamada, sin escritura.
    assert.equal(harness.sosAlertRepo.attendCalls, 1);
  });
});

test('S3: las TRES relaciones atienden — el adulto mayor, el OWNER y el familiar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'dueno@example.com');
    const seniorId = await createSenior(base, owner.token);
    const family = await seedCaregiver(harness, base, 'familia@example.com');
    linkCaregiver(harness, seniorId, owner, 'OWNER');
    linkCaregiver(harness, seniorId, family, 'FAMILY');

    // 1) el adulto mayor cierra su propia emergencia con su propia sesión (L3)
    await openAlert(harness, base, seniorId);
    const seniorToken = seniorSession(harness, seniorId, 'rosa@example.com');
    const bySenior = await post(base, attendPath(seniorId), undefined, auth(seniorToken));
    assert.equal(bySenior.status, 200, `cuerpo: ${bySenior.text}`);
    assert.equal(
      (bySenior.json as { alert: { attendedBy: string } }).alert.attendedBy,
      seniorId,
    );

    // 2) el cuidador de confianza
    await openAlert(harness, base, seniorId);
    const byOwner = await post(base, attendPath(seniorId), undefined, auth(owner.token));
    assert.equal(byOwner.status, 200, `cuerpo: ${byOwner.text}`);
    assert.equal(
      (byOwner.json as { alert: { attendedBy: string } }).alert.attendedBy,
      owner.userId,
    );

    // 3) un familiar cualquiera: no se exige la etiqueta OWNER (L14)
    await openAlert(harness, base, seniorId);
    const byFamily = await post(base, attendPath(seniorId), undefined, auth(family.token));
    assert.equal(byFamily.status, 200, `cuerpo: ${byFamily.text}`);
    assert.equal(
      (byFamily.json as { alert: { attendedBy: string } }).alert.attendedBy,
      family.userId,
    );
  });
});

test('S3: un perfil ajeno es el 404 uniforme y no escribe nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'elena@example.com');
    const seniorId = await createSenior(base, owner.token);
    const stranger = await seedCaregiver(harness, base, 'ajeno@example.com');
    await openAlert(harness, base, seniorId);

    const attended = await post(base, attendPath(seniorId), undefined, auth(stranger.token));

    assert.equal(attended.status, 404, `cuerpo: ${attended.text}`);
    const envelope = errorEnvelope(attended.json);
    assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
    // S3: el 404 del slice no lleva `details` — no confirma nada del perfil.
    assert.equal(envelope.details, undefined);
    // Ni el puerto se tocó: la autoridad va antes de cualquier escritura.
    assert.equal(harness.sosAlertRepo.attendCalls, 0);
    assert.equal(harness.sosAlertRepo.alerts[0]?.status, 'ACTIVE');

    // Un id mal formado es el mismo 404, byte a byte.
    const malformed = await post(base, attendPath('no-es-un-id'), undefined, auth(owner.token));
    assert.equal(malformed.status, 404, `cuerpo: ${malformed.text}`);
    assert.equal(errorEnvelope(malformed.json).code, envelope.code);
    assert.equal(errorEnvelope(malformed.json).message, envelope.message);
  });
});

test('S2: un campo en el cuerpo es 400 INVALID_BODY con details.field', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'flor@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');
    await openAlert(harness, base, seniorId);

    // Quién atiende sale de la sesión y cuándo del reloj: el cuerpo no define
    // ni un campo, así que `attendedAt` es un 400 y no un dato que se ignora.
    const rejected = await post(
      base,
      attendPath(seniorId),
      { attendedAt: FIXED_NOW.toISOString() },
      auth(caregiver.token),
    );

    assert.equal(rejected.status, 400, `cuerpo: ${rejected.text}`);
    const envelope = errorEnvelope(rejected.json);
    assert.equal(envelope.code, 'INVALID_BODY');
    assert.equal(envelope.message, INVALID_BODY_MESSAGE);
    assert.deepEqual(envelope.details, { field: 'attendedAt' });
    assert.equal(harness.sosAlertRepo.attendCalls, 0);
    assert.equal(harness.sosAlertRepo.alerts[0]?.status, 'ACTIVE');
  });
});

test('S2: sin sesión es 401 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'gaby@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    await openAlert(harness, base, seniorId);

    const anonymous = await post(base, attendPath(seniorId), undefined, {});
    assert.equal(anonymous.status, 401, `cuerpo: ${anonymous.text}`);
    assert.equal(errorEnvelope(anonymous.json).code, 'UNAUTHORIZED');
    assert.equal(harness.sosAlertRepo.attendCalls, 0);
  });
});

test('S4: atendida una alerta, la siguiente presión es una alerta NUEVA', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'helena@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');
    const firstId = await openAlert(harness, base, seniorId);
    const attended = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));
    assert.equal(attended.status, 200, `cuerpo: ${attended.text}`);

    // El reloj avanza: la segunda emergencia es un toque nuevo, no el anterior.
    harness.clock.now = new Date(FIXED_NOW.getTime() + 120_000);
    const seniorToken = seniorSession(harness, seniorId, 'rosa2@example.com');
    const second = await post(base, sosPath(seniorId), {}, auth(seniorToken));

    assert.equal(second.status, 201, `cuerpo: ${second.text}`);
    const secondAlert = (second.json as { alert: { id: string; status: string } }).alert;
    // Documento NUEVO: el atendido es historia y no se reabre.
    assert.notEqual(secondAlert.id, firstId);
    assert.equal(secondAlert.status, 'ACTIVE');
    assert.equal(harness.sosAlertRepo.alerts.length, 2);
    const closed = harness.sosAlertRepo.alerts[0];
    assert.ok(closed !== undefined);
    assert.equal(closed.id, firstId);
    assert.equal(closed.status, 'ATTENDED');
    assert.equal(closed.attendedBy, caregiver.userId);

    // El `GET` de la alerta abierta devuelve la NUEVA, no la atendida.
    const open = await get(base, sosPath(seniorId), auth(caregiver.token));
    assert.equal(open.status, 200, `cuerpo: ${open.text}`);
    assert.equal((open.json as { alert: { id: string } }).alert.id, secondAlert.id);
  });
});

test('S7: atender no toca vínculos, actividades ni bitácora', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'ines@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');
    await openAlert(harness, base, seniorId);

    const linksBefore = JSON.stringify(harness.seniorRepo.links);
    const attended = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));
    assert.equal(attended.status, 200, `cuerpo: ${attended.text}`);

    assert.equal(JSON.stringify(harness.seniorRepo.links), linksBefore);
    assert.equal(harness.activityRepo.createCalls, 0);
    assert.equal(harness.logEntryRepo.createCalls, 0);
  });
});

test('S6: un canal caído no cambia el 201 ni el 200 del pedido', async () => {
  // El controlador espera el publish ANTES de responder: si el canal se cae, la
  // respuesta no puede convertirse en un `500` — la alerta ya está persistida y
  // el panel la ve por el `GET` (S6). La caída es del canal, no del pedido.
  const notifier = new RecordingSosNotifier();
  const harness = makeHarness({ sosNotifier: notifier });
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'canal-caido@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');
    const seniorToken = seniorSession(harness, seniorId, 'canal-senior@example.com');

    notifier.failNext = true;
    const reported = await post(base, sosPath(seniorId), {}, auth(seniorToken));
    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    assert.equal((reported.json as { alert: { status: string } }).alert.status, 'ACTIVE');
    assert.equal(notifier.events.length, 0, 'la entrega se cayó y el pedido respondió igual');

    notifier.failNext = true;
    const attended = await post(base, attendPath(seniorId), undefined, auth(caregiver.token));
    assert.equal(attended.status, 200, `cuerpo: ${attended.text}`);
    assert.equal((attended.json as { alert: { status: string } }).alert.status, 'ATTENDED');
    assert.equal(notifier.events.length, 0);
  });
});
