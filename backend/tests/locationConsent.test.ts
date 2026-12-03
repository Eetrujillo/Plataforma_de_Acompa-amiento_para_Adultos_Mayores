/**
 * HU-027/T3 — el consentimiento de ubicación por HTTP (S4, C4, C6).
 *
 * `POST` / `DELETE /api/seniors/:id/location-consent` del contrato de
 * `docs/location-api.md`, contra el servidor Express REAL del arnés. Un
 * criterio por test:
 *
 * - S4: otorgar responde `200 { locationConsent }` con `grantedAt` del RELOJ
 *   del arnés y `revokedAt: null`; otorgar dos veces conserva el PRIMER
 *   `grantedAt` y escribe UNA sola vez (el momento del consentimiento es
 *   historia);
 * - S4: revocar responde `revokedAt`, es idempotente y BORRA los puntos de
 *   ese perfil — y de ese perfil SOLAMENTE — sin tocar el vínculo, las
 *   actividades, la bitácora ni la alerta (C6, C8);
 * - S4: las dos rutas tienen la MISMA autoridad fina del punto (S3): sólo
 *   `SENIOR_SELF`; un familiar vinculado `403 LOCATION_SENIOR_ONLY`, un
 *   perfil ajeno el `404 SENIOR_NOT_FOUND` uniforme, sin sesión `401`;
 * - S4: el cuerpo del `POST` es VACÍO; un campo que el contrato no define
 *   es `400 INVALID_BODY` con `details.field` y no escribe.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  LOCATION_SENIOR_ONLY_MESSAGE,
  INVALID_BODY_MESSAGE,
} from '../src/modules/location/application/locationMessages.ts';
import { createLocationPoint } from '../src/modules/location/domain/locationPoint.ts';
import type { ActivityRecord } from '../src/modules/activities/domain/activity.ts';
import type { LogEntryRecord } from '../src/modules/logbook/domain/logEntry.ts';
import type { SosAlertRecord } from '../src/modules/sos/domain/sosAlert.ts';
import type { GeoPoint } from '../src/shared/domain/geoPoint.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  del,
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

/** Una sesión `SENIOR` sin credenciales (senior-ui-wcag): la cuenta se siembra directo. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function consentPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/location-consent`;
}

/** S4: otorga el consentimiento por la MISMA vía HTTP que usa el teléfono. */
async function grantConsent(base: string, seniorId: string, seniorToken: string): Promise<void> {
  const granted = await post(base, consentPath(seniorId), {}, auth(seniorToken));
  assert.equal(granted.status, 200, `cuerpo: ${granted.text}`);
}

/** Un punto sembrado por el camino canónico: la fábrica del slice. */
const POINT_CAPTURED = new Date(FIXED_NOW.getTime() - 60_000);

function seedPoint(harness: Harness, seniorId: string, idHex: string, capturedAt: Date): void {
  const created = createLocationPoint({
    seniorId,
    point: { lat: 4.711, lng: -74.0721, capturedAt },
    recordedAt: capturedAt,
  });
  harness.locationPointRepo.points.push({ id: idHex, ...created });
}

function seedActivity(harness: Harness, seniorId: string, createdBy: string): void {
  const activity: ActivityRecord = {
    id: 'aaaa'.repeat(6),
    seniorId,
    title: 'Caminar en el parque',
    scheduledAt: FIXED_NOW,
    timezone: 'America/Bogota',
    status: 'PENDING_APPROVAL',
    createdBy,
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
  };
  harness.activityRepo.activities.push(activity);
}

function seedLogEntry(harness: Harness, seniorId: string, createdBy: string): void {
  const entry: LogEntryRecord = {
    id: 'bbbb'.repeat(6),
    seniorId,
    date: '2025-12-31',
    timezone: 'America/Bogota',
    content: 'Se peleó con el veggies',
    createdBy,
    createdAt: FIXED_NOW,
  };
  harness.logEntryRepo.entries.push(entry);
}

function seedSosAlert(harness: Harness, seniorId: string): void {
  const location: GeoPoint = {
    lat: 4.711,
    lng: -74.0721,
    accuracy: 8,
    capturedAt: POINT_CAPTURED,
  };
  const alert: SosAlertRecord = {
    id: 'cccc'.repeat(6),
    seniorId,
    status: 'ACTIVE',
    activatedAt: FIXED_NOW,
    reportedAt: FIXED_NOW,
    // C8: la ubicación de la alerta NO es un punto de seguimiento — vive con
    // la alerta y se borra con la alerta (S5), nunca con la revocación (S4).
    location,
  };
  harness.sosAlertRepo.alerts.push(alert);
}

/** El estado que la revocación NO toca, listo para comparar byte a byte. */
function sensitiveState(harness: Harness): string {
  return JSON.stringify([
    harness.seniorRepo.links,
    harness.logEntryRepo.entries,
    harness.activityRepo.activities,
    harness.sosAlertRepo.alerts,
    harness.sosEvents,
  ]);
}

test('S4: el adulto mayor otorga su consentimiento y queda con grantedAt del reloj del servidor', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-ok@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-consentimiento@example.com');

    const granted = await post(base, consentPath(seniorId), {}, auth(seniorToken));

    assert.equal(granted.status, 200, `cuerpo: ${granted.text}`);
    // S4: el sobre `{ locationConsent }` con la pareja de instants, ISO-8601
    // o null — `grantedAt` es del reloj del arnés (UNA lectura del pedido).
    assert.deepEqual(granted.json, {
      locationConsent: {
        grantedAt: FIXED_NOW.toISOString(),
        revokedAt: null,
      },
    });
    // Escrito exactamente una vez.
    assert.equal(harness.locationConsents.grantCalls, 1);
    assert.equal(harness.locationConsents.revokeCalls, 0);
  });
});

test('S4: otorgar dos veces conserva el PRIMER grantedAt y escribe UNA sola vez', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-dos@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-dos-consentimiento@example.com');
    const first = await post(base, consentPath(seniorId), {}, auth(seniorToken));
    assert.equal(first.status, 200, `cuerpo: ${first.text}`);

    // Una hora después, otro otorgamiento: el consentimiento ya está vigente
    // y el instante original es historia que NO se reescribe (S4).
    harness.clock.now = new Date(FIXED_NOW.getTime() + 3_600_000);
    const second = await post(base, consentPath(seniorId), {}, auth(seniorToken));

    assert.equal(second.status, 200, `cuerpo: ${second.text}`);
    assert.deepEqual(second.json, {
      locationConsent: {
        grantedAt: FIXED_NOW.toISOString(),
        revokedAt: null,
      },
    });
    assert.equal(harness.locationConsents.grantCalls, 1, 'una sola escritura, la del primer POST');
  });
});

test('S4: reotorgar después de una revocación fija un grantedAt NUEVO y limpia revokedAt', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-re@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-re@example.com');
    assert.equal((await post(base, consentPath(seniorId), {}, auth(seniorToken))).status, 200);
    harness.clock.now = new Date(FIXED_NOW.getTime() + 3_600_000);
    assert.equal((await del(base, consentPath(seniorId), auth(seniorToken))).status, 200);

    // Una hora más tarde, el adulto cambia de opinión: el consentimiento es
    // un acto NUEVO con su propio instante, no un parche del viejo (S4).
    harness.clock.now = new Date(FIXED_NOW.getTime() + 7_200_000);
    const regiven = await post(base, consentPath(seniorId), {}, auth(seniorToken));

    assert.equal(regiven.status, 200, `cuerpo: ${regiven.text}`);
    assert.deepEqual(regiven.json, {
      locationConsent: {
        grantedAt: new Date(FIXED_NOW.getTime() + 7_200_000).toISOString(),
        revokedAt: null,
      },
    });
    assert.equal(harness.locationConsents.grantCalls, 2);
  });
});

test('S4: revocar responde revokedAt, borra SÓLO los puntos de ese perfil y no toca nada más', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-revo@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const OTHER_SENIOR_ID = '507f1f77bcf86cd799439012';
    const seniorToken = seniorSession(harness, seniorId, 'rosa-revo@example.com');
    await grantConsent(base, seniorId, seniorToken);
    // Dos puntos del perfil y uno de OTRO perfil: la revocación NO es una
    // purga global (S4 vs S5) — el corte del S5 es por fecha, el de la
    // revocación es por perfil.
    seedPoint(harness, seniorId, 'dddd'.repeat(6), POINT_CAPTURED);
    seedPoint(harness, seniorId, 'dddd'.repeat(6), new Date(FIXED_NOW.getTime() - 120_000));
    seedPoint(harness, OTHER_SENIOR_ID, 'dddd'.repeat(6), POINT_CAPTURED);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');
    seedActivity(harness, seniorId, caregiver.userId);
    seedLogEntry(harness, seniorId, caregiver.userId);
    seedSosAlert(harness, seniorId);
    const before = sensitiveState(harness);

    // C6: revocar conserva el vínculo y las actividades — lo comprobamos con
    // el mismo over que el estado completo (byte a byte).
    harness.clock.now = new Date(FIXED_NOW.getTime() + 3_600_000);
    const revoked = await del(base, consentPath(seniorId), auth(seniorToken));

    assert.equal(revoked.status, 200, `cuerpo: ${revoked.text}`);
    assert.deepEqual(revoked.json, {
      locationConsent: {
        grantedAt: FIXED_NOW.toISOString(),
        revokedAt: new Date(FIXED_NOW.getTime() + 3_600_000).toISOString(),
      },
    });
    // S4: SÓLO los dos puntos del perfil salieron; el del otro perfil queda.
    assert.equal(harness.locationPointRepo.deleteSeniorCalls, 1);
    assert.equal(harness.locationPointRepo.points.length, 1);
    assert.equal(harness.locationPointRepo.points[0]?.seniorId, OTHER_SENIOR_ID);
    // C6/C8: vínculo, bitácora, actividades, alertas (y su `location`) y el
    // canal quedan byte-idénticos.
    assert.equal(sensitiveState(harness), before);
  });
});

test('S4: revocar lo ya revocado responde lo mismo y no escribe ni reborra', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-idem@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-idem@example.com');
    await grantConsent(base, seniorId, seniorToken);
    harness.clock.now = new Date(FIXED_NOW.getTime() + 3_600_000);
    const first = await del(base, consentPath(seniorId), auth(seniorToken));
    assert.equal(first.status, 200, `cuerpo: ${first.text}`);

    // Un minuto después, una revocación repetida: responde los MISMOS valores
    // (el instante del primer revoke), sin escribir ni borrar de nuevo (S4).
    harness.clock.now = new Date(FIXED_NOW.getTime() + 3_660_000);
    const second = await del(base, consentPath(seniorId), auth(seniorToken));

    assert.equal(second.status, 200, `cuerpo: ${second.text}`);
    assert.deepEqual(second.json, first.json);
    assert.equal(harness.locationConsents.revokeCalls, 1);
    assert.equal(harness.locationPointRepo.deleteSeniorCalls, 1);
  });
});

test('S4: revocar un consentimiento que nunca se otorgó no escribe nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-nunca@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-nunca@example.com');

    const revoked = await del(base, consentPath(seniorId), auth(seniorToken));

    assert.equal(revoked.status, 200, `cuerpo: ${revoked.text}`);
    // Los dos null: nunca hubo consentimiento, así que no hay nada que
    // revocar ni instante de revocación que inventar (S4).
    assert.deepEqual(revoked.json, {
      locationConsent: { grantedAt: null, revokedAt: null },
    });
    assert.equal(harness.locationConsents.revokeCalls, 0);
    assert.equal(harness.locationPointRepo.deleteSeniorCalls, 0);
  });
});

test('S4: un familiar vinculado no otorga ni revoca — 403 LOCATION_SENIOR_ONLY en las dos rutas', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'familiar-consente@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');

    const granted = await post(base, consentPath(seniorId), {}, auth(caregiver.token));
    assert.equal(granted.status, 403, `cuerpo: ${granted.text}`);
    const grantedEnvelope = errorEnvelope(granted.json);
    assert.equal(grantedEnvelope.code, 'LOCATION_SENIOR_ONLY');
    assert.equal(grantedEnvelope.message, LOCATION_SENIOR_ONLY_MESSAGE);
    assert.equal(grantedEnvelope.details, undefined);

    const revoked = await del(base, consentPath(seniorId), auth(caregiver.token));
    assert.equal(revoked.status, 403, `cuerpo: ${revoked.text}`);
    assert.equal(errorEnvelope(revoked.json).code, 'LOCATION_SENIOR_ONLY');

    // El 403 no escribe: ni el consentimiento ni los puntos se movieron.
    assert.equal(harness.locationConsents.grantCalls, 0);
    assert.equal(harness.locationConsents.revokeCalls, 0);
    assert.equal(harness.locationPointRepo.deleteSeniorCalls, 0);
  });
});

test('S4: un perfil ajeno es el 404 uniforme en las dos rutas, byte a byte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'dueno-consente@example.com');
    const seniorId = await createSenior(base, owner.token);
    const stranger = await seedCaregiver(harness, base, 'ajeno-consente@example.com');

    const granted = await post(base, consentPath(seniorId), {}, auth(stranger.token));
    assert.equal(granted.status, 404, `cuerpo: ${granted.text}`);
    const grantedEnvelope = errorEnvelope(granted.json);
    assert.equal(grantedEnvelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(grantedEnvelope.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(grantedEnvelope.details, undefined);

    const revoked = await del(base, consentPath(seniorId), auth(stranger.token));
    assert.equal(revoked.status, 404, `cuerpo: ${revoked.text}`);
    const revokedEnvelope = errorEnvelope(revoked.json);
    assert.equal(revokedEnvelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(revokedEnvelope.message, SENIOR_NOT_FOUND_MESSAGE);

    // Un id mal formado es el mismo 404, byte a byte.
    const malformed = await del(base, consentPath('no-es-un-id'), auth(owner.token));
    assert.equal(malformed.status, 404, `cuerpo: ${malformed.text}`);
    assert.equal(errorEnvelope(malformed.json).code, 'SENIOR_NOT_FOUND');
    assert.equal(errorEnvelope(malformed.json).message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(harness.locationConsents.grantCalls, 0);
    assert.equal(harness.locationConsents.revokeCalls, 0);
  });
});

test('S4: sin sesión es 401 en las dos rutas y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'sin-sesion-consentimiento@example.com');
    const seniorId = await createSenior(base, caregiver.token);

    const granted = await post(base, consentPath(seniorId), {}, {});
    assert.equal(granted.status, 401, `cuerpo: ${granted.text}`);
    assert.equal(errorEnvelope(granted.json).code, 'UNAUTHORIZED');

    const revoked = await del(base, consentPath(seniorId), {});
    assert.equal(revoked.status, 401, `cuerpo: ${revoked.text}`);
    assert.equal(errorEnvelope(revoked.json).code, 'UNAUTHORIZED');

    assert.equal(harness.locationConsents.grantCalls, 0);
    assert.equal(harness.locationConsents.revokeCalls, 0);
  });
});

test('S4: un campo que el contrato no define en el POST es 400 INVALID_BODY con details.field', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-cuerpo@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-cuerpo@example.com');

    const rejected = await post(
      base,
      consentPath(seniorId),
      { grantedAt: FIXED_NOW.toISOString() },
      auth(seniorToken),
    );

    assert.equal(rejected.status, 400, `cuerpo: ${rejected.text}`);
    const envelope = errorEnvelope(rejected.json);
    assert.equal(envelope.code, 'INVALID_BODY');
    assert.equal(envelope.message, INVALID_BODY_MESSAGE);
    assert.deepEqual(envelope.details, { field: 'grantedAt' });
    // El cuerpo rechazado no escribe, ni siquiera una idempotencia.
    assert.equal(harness.locationConsents.grantCalls, 0);
    assert.equal(harness.locationConsents.findCalls, 0);
  });
});

test('S4: la revocación conserva grantedAt — el consentimiento es historia aunque viva revocado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'consentimiento-puente@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-puente@example.com');
    await grantConsent(base, seniorId, seniorToken);

    harness.clock.now = new Date(FIXED_NOW.getTime() + 3_600_000);
    const revoked = await del(base, consentPath(seniorId), auth(seniorToken));

    assert.equal(revoked.status, 200, `cuerpo: ${revoked.text}`);
    // La historia del consentimiento no se pierde en la revocación: la
    // pareja queda con los DOS instantes (S4).
    assert.deepEqual(harness.locationConsents.consents.get(seniorId), {
      grantedAt: FIXED_NOW,
      revokedAt: new Date(FIXED_NOW.getTime() + 3_600_000),
    });
  });
});
