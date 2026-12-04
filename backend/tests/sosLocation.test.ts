/**
 * HU-027/T1 — las coordenadas de la alerta SOS por HTTP (S1, D2).
 *
 * `POST /api/seniors/:id/sos` del contrato de `docs/sos-api.md`, contra el
 * servidor Express REAL del arnés (no mocks de `req`/`res`). Un criterio por
 * test:
 *
 * - S1: con `location` válida la alerta nace `201` y `alert.location` sale
 *   EXACTamente como se mandó (los cuatro campos, `capturedAt` ISO); sin
 *   `location` la alerta es válida y el JSON NO trae la clave (C3); cada caso
 *   inválido (lat/lng fuera de rango, accuracy negativa, `capturedAt` sin
 *   zona, en el futuro o demasiado viejo, campo desconocido, no-objeto) es el
 *   UNICO `400 INVALID_LOCATION` con `details.field: "location"` y no
 *   escribe nada;
 * - S1/D2: la ubicación se FIJA AL CREAR — un reenvío que mueve la hora
 *   conserva las coordenadas del primer toque.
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
  // La cuenta del arnés nace evitando el flux del correo real: verificada al
  // instante para que el login la acepte.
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

/** Una sesión `SENIOR` sin credenciales (HU-024/L3): la cuenta se siembra directo. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function sosPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/sos`;
}

/** El adulto mayor activa con su propia sesión. */
async function reportSos(
  base: string,
  seniorToken: string,
  seniorId: string,
  body: unknown,
): Promise<ReturnType<typeof post>> {
  return post(base, sosPath(seniorId), body, auth(seniorToken));
}

/** S1: una medición GPS plausible, 30 s antes del reloj del arnés. */
function validLocation(): { lat: number; lng: number; accuracy: number; capturedAt: string } {
  return {
    lat: 4.711,
    lng: -74.0721,
    accuracy: 12.5,
    capturedAt: new Date(FIXED_NOW.getTime() - 30_000).toISOString(),
  };
}

test('S1: el SOS con una location válida nace 201 y alert.location sale como se mandó', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'ubicada@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-ub@example.com');

    const reported = await reportSos(base, seniorToken, seniorId, { location: validLocation() });

    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    const payload = (reported.json as { alert: Record<string, unknown> }).alert;
    assert.equal(payload['status'], 'ACTIVE');
    // S1: los cinco campos del contrato intactos, y la ubicación de los
    // CUATRO campos — `capturedAt` serializado a ISO, no re-anclado al reloj.
    assert.deepEqual(payload['location'], validLocation());
    // Y lo que queda guardado es el mismo punto.
    const stored = harness.sosAlertRepo.alerts[0];
    assert.ok(stored !== undefined);
    assert.deepEqual(stored.location, {
      lat: 4.711,
      lng: -74.0721,
      accuracy: 12.5,
      capturedAt: new Date(FIXED_NOW.getTime() - 30_000),
    });
  });
});

test('S1/C3: sin location la alerta nace sin coordenadas y el JSON no trae la clave', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'sin-gps@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-sin-gps@example.com');

    const reported = await post(base, sosPath(seniorId), {}, auth(seniorToken));

    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    // C3: la alerta sin coordenadas es una alerta válida y COMPLETA; el JSON
    // no inventa la clave.
    assert.deepEqual((reported.json as { alert: Record<string, unknown> }).alert, {
      id: (reported.json as { alert: { id: string } }).alert.id,
      seniorId,
      status: 'ACTIVE',
      activatedAt: FIXED_NOW.toISOString(),
      reportedAt: FIXED_NOW.toISOString(),
    });
    const stored = harness.sosAlertRepo.alerts[0];
    assert.ok(stored !== undefined);
    assert.equal(stored.location, undefined);
  });
});

test('S1: lat fuera de [-90, 90] es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation({ lat: 91, lng: 0, capturedAt: new Date(FIXED_NOW.getTime() - 30_000).toISOString() });
});

test('S1: lng fuera de [-180, 180] es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation({ lat: 0, lng: -181, capturedAt: new Date(FIXED_NOW.getTime() - 30_000).toISOString() });
});

test('S1: accuracy negativa es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation({ lat: 0, lng: 0, accuracy: -1, capturedAt: new Date(FIXED_NOW.getTime() - 30_000).toISOString() });
});

test('S1: capturedAt sin zona es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation({ lat: 0, lng: 0, capturedAt: '2025-12-31T23:59:30' });
});

test('S1: capturedAt a 61 s en el futuro es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation({ lat: 0, lng: 0, capturedAt: new Date(FIXED_NOW.getTime() + 61_000).toISOString() });
});

test('S1: capturedAt de más de 24 horas es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation({ lat: 0, lng: 0, capturedAt: new Date(FIXED_NOW.getTime() - 25 * 60 * 60 * 1000).toISOString() });
});

test('S1: un campo que el contrato no define dentro de location es 400 INVALID_LOCATION', async () => {
  await assertInvalidLocation({
    lat: 0,
    lng: 0,
    capturedAt: new Date(FIXED_NOW.getTime() - 30_000).toISOString(),
    zone: 'America/Bogota',
  });
});

test('S1: location que no es un objeto es 400 INVALID_LOCATION y no escribe', async () => {
  await assertInvalidLocation('no-soy-objeto');
});

/**
 * S1: el camino compartido de los casos inválidos. Un SOS con `location`
 * rota responde el ÚNICO código del contrato, con `details.field` y sin
 * escribir — la alerta de la emergencia no nace con una ubicación que no es
 * real.
 */
async function assertInvalidLocation(location: unknown): Promise<void> {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'sos-invalido@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-invalido@example.com');

    const reported = await reportSos(base, seniorToken, seniorId, { location });

    assert.equal(reported.status, 400, `cuerpo: ${reported.text}`);
    const envelope = errorEnvelope(reported.json);
    assert.equal(envelope.code, 'INVALID_LOCATION');
    assert.deepEqual(envelope.details, { field: 'location' });
    // Nada se escribió: la ubicación rota no nace alerta.
    assert.equal(harness.sosAlertRepo.alerts.length, 0);
    assert.equal(harness.sosAlertRepo.createCalls, 0);
  });
}

test('S1/D2: el reenvío que mueve la hora conserva las coordenadas del primer toque', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'reenvio@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-reenvio@example.com');

    const primera = await post(base, sosPath(seniorId), { location: validLocation() }, auth(seniorToken));
    assert.equal(primera.status, 201, `cuerpo: ${primera.text}`);
    const alertId = (primera.json as { alert: { id: string } }).alert.id;

    // El reloj avanza y el teléfono reenvía con hora nueva y coordenadas
    // distintas (un segundo toque con ya-GPS): la hora se MUEVE, la ubicación
    // NO se reescribe (D2) — la coordenada pertenece al primer toque.
    harness.clock.now = new Date(FIXED_NOW.getTime() + 60_000);
    const reenvio = await post(
      base,
      sosPath(seniorId),
      {
        activatedAt: new Date(FIXED_NOW.getTime() + 60_000).toISOString(),
        location: { lat: 6.2442, lng: -75.5812, capturedAt: '2025-12-31T23:59:32.000Z' },
      },
      auth(seniorToken),
    );

    assert.equal(reenvio.status, 200, `cuerpo: ${reenvio.text}`);
    const alert = (reenvio.json as { alert: { id: string; activatedAt: string; location?: unknown } }).alert;
    assert.equal(alert.id, alertId, 'el reenvío mueve la hora de la MISMA alerta, no crea otra');
    assert.equal(alert.activatedAt, new Date(FIXED_NOW.getTime() + 60_000).toISOString());
    assert.deepEqual(alert.location, validLocation());
    // Una sola alerta en la base, con las coordenadas del primer toque.
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    const stored = harness.sosAlertRepo.alerts[0];
    assert.ok(stored !== undefined);
    assert.deepEqual(stored.location, {
      lat: 4.711,
      lng: -74.0721,
      accuracy: 12.5,
      capturedAt: new Date(FIXED_NOW.getTime() - 30_000),
    });
  });
});
