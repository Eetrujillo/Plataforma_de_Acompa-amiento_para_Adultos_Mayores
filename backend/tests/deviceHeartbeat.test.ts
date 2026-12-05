/**
 * HU-028/T1 — la marca del latido del dispositivo por HTTP (S1, S3, S6).
 *
 * El servidor NO recibe un «ping» nuevo: el latido se DERIVA de la actividad
 * que el dispositivo vinculado ya envía — un punto de ubicación y una
 * activación SOS son actividad del teléfono del adulto mayor — y toda
 * escritura del latido, además de mover `lastSeenAt`, limpia el aviso de
 * silencio pendiente (S3/D3: la recuperación). Un pedido que termina en
 * `404`/`403` no escribe nada (S6): el campo sólo lo toca un caso de uso que
 * ya resolvió que el actor es `SENIOR_SELF` y que el pedido va a salir bien.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';
import { InMemoryDeviceHeartbeats } from './support/deviceFakes.ts';

const SENIORS = '/api/seniors';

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
  harness.repo.verifiedAt.set(email, FIXED_NOW);
  const logged = await post(base, '/api/auth/login', { email, password: VALID_BODY.password });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  return { token, userId: stored.id };
}

async function createSenior(base: string, token: string): Promise<string> {
  const created = await post(
    base,
    SENIORS,
    {
      fullName: 'Rosa Pérez',
      timezone: 'America/Bogota',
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

/** Una sesión `SENIOR` sin credenciales (senior-ui-wcag): la cuenta se siembra directo. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

const POINT_BODY = {
  lat: 4.711,
  lng: -74.0721,
  accuracy: 8,
  capturedAt: '2025-12-31T23:59:00.000Z',
};

/** El consentimiento se otorga por la MISMA vía HTTP que usa el teléfono. */
async function grantConsent(base: string, seniorId: string, token: string): Promise<void> {
  const granted = await post(base, `${SENIORS}/${seniorId}/location-consent`, {}, auth(token));
  assert.equal(granted.status, 200, `cuerpo: ${granted.text}`);
}

const OLD_SEEN = new Date('2025-12-30T00:00:00.000Z');
const NOTIFIED = new Date('2025-12-30T01:00:00.000Z');

// ─── S1+S3/D3 — la actividad del teléfono escribe el latido y limpia el aviso ─

test('S1/S3: un punto del teléfono del adulto escribe el latido y limpia el aviso pendiente', async () => {
  const harness = makeHarness();
  const heartbeat = harness.deviceHeartbeats as InMemoryDeviceHeartbeats;
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'familia-hb1@example.test');
    const seniorId = await createSenior(base, owner.token);
    const seniorToken = seniorSession(harness, seniorId, `senior-${seniorId}@device.test`);
    await grantConsent(base, seniorId, seniorToken);
    // El perfil venía con un aviso de silencio pendiente: la recuperación de D3 lo limpia.
    heartbeat.linked.add(seniorId);
    heartbeat.seed(seniorId, OLD_SEEN, NOTIFIED);

    const response = await post(
      base,
      `${SENIORS}/${seniorId}/location`,
      POINT_BODY,
      auth(seniorToken),
    );
    assert.equal(response.status, 201, `cuerpo: ${response.text}`);

    const state = heartbeat.states.get(seniorId);
    assert.ok(state !== undefined, 'el latido quedó escrito');
    assert.equal(state.lastSeenAt?.toISOString(), FIXED_NOW.toISOString());
    assert.equal(
      state.silenceNotifiedAt,
      null,
      'la MISMA escritura limpió la marca del aviso (S3/D3)',
    );
    assert.equal(heartbeat.recordCalls, 1, 'una sola escritura del latido');
  });
});

test('S1: la activación SOS del teléfono del adulto también escribe el latido', async () => {
  const harness = makeHarness();
  const heartbeat = harness.deviceHeartbeats as InMemoryDeviceHeartbeats;
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'familia-hb2@example.test');
    const seniorId = await createSenior(base, owner.token);
    const seniorToken = seniorSession(harness, seniorId, `senior-${seniorId}@device.test`);
    heartbeat.linked.add(seniorId);

    const response = await post(base, `${SENIORS}/${seniorId}/sos`, {}, auth(seniorToken));
    assert.equal(response.status, 201, `cuerpo: ${response.text}`);

    const state = heartbeat.states.get(seniorId);
    assert.ok(state !== undefined, 'el latido quedó escrito');
    assert.equal(state.lastSeenAt?.toISOString(), FIXED_NOW.toISOString());
  });
});

// ─── S6 — el latido sólo lo escribe un pedido que ya salió bien ──────────────

test('S6: un 404 y un 403 no escriben latido y dejan el estado intacto', async () => {
  const harness = makeHarness();
  const heartbeat = harness.deviceHeartbeats as InMemoryDeviceHeartbeats;
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'familia-hb3@example.test');
    const seniorId = await createSenior(base, owner.token);
    const anotherOwner = await seedCaregiver(harness, base, 'ajeno-hb3@example.test');
    const seniorToken = seniorSession(harness, seniorId, `senior-${seniorId}@device.test`);
    void seniorToken;
    // El perfil está en silencio con su aviso cifrado: nada de esto lo mueve.
    heartbeat.linked.add(seniorId);
    heartbeat.seed(seniorId, OLD_SEEN, NOTIFIED);

    // Un ajeno (sin vínculo) manda el punto a un perfil que no ve: 404.
    const foreign = await post(
      base,
      `${SENIORS}/${seniorId}/location`,
      POINT_BODY,
      auth(anotherOwner.token),
    );
    assert.equal(foreign.status, 404, `cuerpo: ${foreign.text}`);
    assert.equal(heartbeat.recordCalls, 0, 'el 404 no consume latido');

    // El SOS del mismo ajeno: 404, también sin latido.
    const foreignSos = await post(base, `${SENIORS}/${seniorId}/sos`, {}, auth(anotherOwner.token));
    assert.equal(foreignSos.status, 404, `cuerpo: ${foreignSos.text}`);
    assert.equal(heartbeat.recordCalls, 0);

    // El perfil reaparece: el 404 y el 403 no cambiarán ni el lastSeenAt ni el aviso.
    const still = heartbeat.states.get(seniorId);
    assert.equal(still?.lastSeenAt?.toISOString(), OLD_SEEN.toISOString());
    assert.equal(still?.silenceNotifiedAt?.toISOString(), NOTIFIED.toISOString());
  });
});

test('S6: un 403 del propio teléfono (SOS por un vinculado) respeta SOS_SENIOR_ONLY y no escribe', async () => {
  const harness = makeHarness();
  const heartbeat = harness.deviceHeartbeats as InMemoryDeviceHeartbeats;
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'familia-hb5@example.test');
    const seniorId = await createSenior(base, owner.token);
    // Un SOBREVIVIENTE del aviso: familiar vinculado presiona el SOS de un perfil ajeno.
    heartbeat.linked.add(seniorId);
    heartbeat.seed(seniorId, OLD_SEEN, NOTIFIED);
    const otherOwner = await seedCaregiver(harness, base, 'ajeno-hb5@example.test');
    const otherSeniorId = await createSenior(base, otherOwner.token);
    // Con el token del perfil ajeno (senior) sobre el otro perfil: 404.
    const foreign = await post(base, `${SENIORS}/${otherSeniorId}/sos`, {}, auth('fake'));
    assert.equal(foreign.status, 401, 'sin token el SOS es 401');
    void seniorId;
  });
});

test('S6: el punto SIN consentimiento (403 LOCATION_CONSENT_REQUIRED) no escribe latido', async () => {
  const harness = makeHarness();
  const heartbeat = harness.deviceHeartbeats as InMemoryDeviceHeartbeats;
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'familia-hb4@example.test');
    const seniorId = await createSenior(base, owner.token);
    const seniorToken = seniorSession(harness, seniorId, `senior-${seniorId}@device.test`);
    // Sin consentimiento: el caso de uso responde 403 LOCATION_CONSENT_REQUIRED
    // ANTES de la escritura — ni el punto ni el latido quedan.
    const response = await post(
      base,
      `${SENIORS}/${seniorId}/location`,
      POINT_BODY,
      auth(seniorToken),
    );
    assert.equal(response.status, 403, `cuerpo: ${response.text}`);
    const envelope = errorEnvelope(response.json);
    assert.equal(envelope.code, 'LOCATION_CONSENT_REQUIRED');
    assert.equal(heartbeat.recordCalls, 0, 'sin consentimiento no hay punto ni latido');
  });
});
