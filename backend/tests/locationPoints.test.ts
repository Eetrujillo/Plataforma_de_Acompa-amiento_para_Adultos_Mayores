/**
 * HU-027/T2 — el punto de seguimiento por HTTP (S2, S3).
 *
 * `POST /api/seniors/:id/location` del contrato de `docs/location-api.md`,
 * contra el servidor Express REAL del arnés (no mocks de `req`/`res`). Un
 * criterio por test:
 *
 * - S3: el punto lo manda el teléfono DEL ADULTO MAYOR (`SENIOR_SELF`) con
 *   su propia sesión; un familiar vinculado recibe `403
 *   LOCATION_SENIOR_ONLY` y un perfil ajeno el `404 SENIOR_NOT_FOUND`
 *   uniforme; sin sesión `401`;
 * - S3: la forma — un campo que el contrato no define es `400 INVALID_BODY`
 *   con `details.field`; `capturedAt` faltante o una coordenada inválida son
 *   el único `400 INVALID_LOCATION` con `details.field: "location"`; un
 *   punto fuera de la ventana (más de 60 s al futuro, más de 30 días al
 *   pasado) también, y NADA de eso escribe;
 * - S3: el rastreo es agregado — dos envíos guardan dos puntos, nunca un
 *   update.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  INVALID_BODY_MESSAGE,
  LOCATION_SENIOR_ONLY_MESSAGE,
} from '../src/modules/location/application/locationMessages.ts';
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

function locationPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/location`;
}

/** S3: una medición GPS plausible, 60 s antes del reloj del arnés. */
function validBody(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    lat: 4.711,
    lng: -74.0721,
    accuracy: 8,
    capturedAt: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
    ...extra,
  };
}

test('S3: el adulto mayor envía su punto y queda con recordedAt del reloj del servidor', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'punto-ok@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-punto@example.com');

    const recorded = await post(base, locationPath(seniorId), validBody(), auth(seniorToken));

    assert.equal(recorded.status, 201, `cuerpo: ${recorded.text}`);
    // S3: el sobre `{ location }` con los SEIS campos; `recordedAt` es del
    // reloj del servidor (el del arnés), `capturedAt` del cliente.
    assert.deepEqual(recorded.json, {
      location: {
        id: (recorded.json as { location: { id: string } }).location.id,
        seniorId,
        lat: 4.711,
        lng: -74.0721,
        accuracy: 8,
        capturedAt: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
        recordedAt: FIXED_NOW.toISOString(),
      },
    });
    // Guardado campo por campo: un solo punto, un solo create.
    assert.equal(harness.locationPointRepo.points.length, 1);
    assert.equal(harness.locationPointRepo.createCalls, 1);
    const stored = harness.locationPointRepo.points[0];
    assert.ok(stored !== undefined);
    assert.equal(
      stored.capturedAt.toISOString(),
      new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
    );
    assert.equal(stored.recordedAt.toISOString(), FIXED_NOW.toISOString());
  });
});

test('S3: un familiar vinculado no escribe puntos — 403 LOCATION_SENIOR_ONLY y nada guardado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'familiar-punto@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    linkCaregiver(harness, seniorId, caregiver, 'FAMILY');

    const recorded = await post(base, locationPath(seniorId), validBody(), auth(caregiver.token));

    assert.equal(recorded.status, 403, `cuerpo: ${recorded.text}`);
    const envelope = errorEnvelope(recorded.json);
    assert.equal(envelope.code, 'LOCATION_SENIOR_ONLY');
    assert.equal(envelope.message, LOCATION_SENIOR_ONLY_MESSAGE);
    // Un 403 confirma que el perfil existe: el familiar ya lo sabe. Nada se
    // escribió.
    assert.equal(envelope.details, undefined);
    assert.equal(harness.locationPointRepo.points.length, 0);
    assert.equal(harness.locationPointRepo.createCalls, 0);
  });
});

test('S3: un perfil ajeno es el 404 uniforme y no escribe nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const owner = await seedCaregiver(harness, base, 'dueno-ajeno@example.com');
    const seniorId = await createSenior(base, owner.token);
    const stranger = await seedCaregiver(harness, base, 'ajeno-punto@example.com');

    const recorded = await post(base, locationPath(seniorId), validBody(), auth(stranger.token));

    assert.equal(recorded.status, 404, `cuerpo: ${recorded.text}`);
    const envelope = errorEnvelope(recorded.json);
    assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
    // El 404 del slice no lleva `details`: no confirma nada del perfil.
    assert.equal(envelope.details, undefined);
    assert.equal(harness.locationPointRepo.createCalls, 0);

    // Un id mal formado es el mismo 404, byte a byte.
    const malformed = await post(base, locationPath('no-es-un-id'), validBody(), auth(owner.token));
    assert.equal(malformed.status, 404, `cuerpo: ${malformed.text}`);
    assert.equal(errorEnvelope(malformed.json).code, 'SENIOR_NOT_FOUND');
    assert.equal(errorEnvelope(malformed.json).message, SENIOR_NOT_FOUND_MESSAGE);
  });
});

test('S3: sin sesión es 401 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'sin-sesion-punto@example.com');
    const seniorId = await createSenior(base, caregiver.token);

    const recorded = await post(base, locationPath(seniorId), validBody(), {});

    assert.equal(recorded.status, 401, `cuerpo: ${recorded.text}`);
    assert.equal(errorEnvelope(recorded.json).code, 'UNAUTHORIZED');
    assert.equal(harness.locationPointRepo.createCalls, 0);
  });
});

test('S3: capturedAt faltante es 400 INVALID_LOCATION y no escribe', async () => {
  await assertRejected({ lat: 4.711, lng: -74.0721 }, 'INVALID_LOCATION', { field: 'location' });
});

test('S3: una coordenada inválida es 400 INVALID_LOCATION y no escribe', async () => {
  await assertRejected(validBody({ lat: 91 }), 'INVALID_LOCATION', { field: 'location' });
});

test('S3: un campo que el contrato no define es 400 INVALID_BODY con details.field', async () => {
  await assertRejected(validBody({ reportedAt: FIXED_NOW.toISOString() }), 'INVALID_BODY', {
    field: 'reportedAt',
  });
});

test('S3: un punto de hace 31 días es 400 INVALID_LOCATION (la purga no siembra)', async () => {
  await assertRejected(
    validBody({ capturedAt: new Date(FIXED_NOW.getTime() - 31 * 24 * 60 * 60 * 1000).toISOString() }),
    'INVALID_LOCATION',
    { field: 'location' },
  );
});

test('S3: un punto a 61 s en el futuro es 400 INVALID_LOCATION', async () => {
  await assertRejected(
    validBody({ capturedAt: new Date(FIXED_NOW.getTime() + 61_000).toISOString() }),
    'INVALID_LOCATION',
    { field: 'location' },
  );
});

/**
 * S3: el camino compartido de los casos rechazados. Un punto rechazado no
 * escribe — el rastreo no guarda basura que la purga de S5 tendría que borrar
 * enseguida.
 */
async function assertRejected(
  body: unknown,
  expectedCode: string,
  expectedDetails: unknown,
): Promise<void> {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'punto-rechazado@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-rechazado@example.com');

    const recorded = await post(base, locationPath(seniorId), body, auth(seniorToken));

    assert.equal(recorded.status, 400, `cuerpo: ${recorded.text}`);
    const envelope = errorEnvelope(recorded.json);
    assert.equal(envelope.code, expectedCode);
    if (expectedCode === 'INVALID_BODY') {
      assert.equal(envelope.message, INVALID_BODY_MESSAGE);
    }
    assert.deepEqual(envelope.details, expectedDetails);
    assert.equal(harness.locationPointRepo.points.length, 0);
    assert.equal(harness.locationPointRepo.createCalls, 0);
  });
}

test('S3: dos envíos guardan dos puntos — rastrear es agregar, nunca actualizar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedCaregiver(harness, base, 'dos-puntos@example.com');
    const seniorId = await createSenior(base, caregiver.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-dos@example.com');

    const first = await post(base, locationPath(seniorId), validBody(), auth(seniorToken));
    assert.equal(first.status, 201, `cuerpo: ${first.text}`);

    // Un minuto después, otra medición: el segundo es un punto NUEVO, no un
    // update del primero — un punto es historia (S3).
    harness.clock.now = new Date(FIXED_NOW.getTime() + 60_000);
    const second = await post(
      base,
      locationPath(seniorId),
      validBody({ capturedAt: new Date(FIXED_NOW.getTime() + 30_000).toISOString() }),
      auth(seniorToken),
    );

    assert.equal(second.status, 201, `cuerpo: ${second.text}`);
    assert.equal(harness.locationPointRepo.points.length, 2);
    assert.notEqual(
      (second.json as { location: { id: string } }).location.id,
      (first.json as { location: { id: string } }).location.id,
    );
    // `recordedAt` del segundo es del reloj avançado, no del primero.
    assert.equal(
      (second.json as { location: { recordedAt: string } }).location.recordedAt,
      new Date(FIXED_NOW.getTime() + 60_000).toISOString(),
    );
  });
});
