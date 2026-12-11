/**
 * T1/S3/S8/S9 — el vínculo cuidador↔familiar por HTTP (contrato público).
 *
 * Cubre: la emisión y regeneración del QR personal del familiar (S3), el
 * canje por parte de un cuidador distinto con su consentimiento (S3), las
 * dos listas (S3) y la desvinculación (S9), con los guards de sesión y rol
 * y la regla de autoridad: NINGUNO de estos endpoints da acceso a perfiles
 * de adultos mayores (S8) — eso llega con la asignación de T2.
 *
 * Los tests corren contra la interfaz HTTP pública sobre el arnés de la
 * composición de prueba (auth + network, mismo guard de sesión).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import {
  errorEnvelope,
  FIXED_NOW,
  get,
  post,
  del,
  makeNetworkHarness,
  TEST_JWT_SECRET,
  withServer,
  type NetworkHarness,
} from './support/networkHarness.ts';
import {
  NETWORK_TOKEN_INVALID_MESSAGE,
  NETWORK_TOKEN_NOT_FOUND_MESSAGE,
  NETWORK_TOKEN_ALREADY_USED_MESSAGE,
} from '../src/modules/network/application/networkMessages.ts';

const HOUR_MS = 60 * 60 * 1000;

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

const BASE_ACCOUNT_BODY = {
  fullName: 'Persona de prueba',
  password: 'clave1234',
  acceptedTerms: true,
};

/**
 * Registra, verifica y loguea una cuenta por HTTP real y le pone un id con
 * forma de ObjectId (los tests distinguen "mal formado" de "sin vínculo").
 */
async function seedAccount(
  harness: NetworkHarness,
  base: string,
  email: string,
  fullName: string,
): Promise<Account> {
  const registered = await post(base, '/api/auth/register', {
    ...BASE_ACCOUNT_BODY,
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
    password: BASE_ACCOUNT_BODY.password,
  });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  return { token, userId: stored.id, email };
}

/** Sesión de un adulto mayor: rol SENIOR, firmada con el secreto de test. */
function seniorSession(userId: string, email: string): string {
  return jwt.sign({ email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET, {
    subject: userId,
    expiresIn: '7d',
  });
}

/** El token en claro del último QR emitido: el test lo lee del codificador. */
function lastQrToken(harness: NetworkHarness): string {
  const payload = harness.qrEncoder.payloads.at(-1);
  assert.ok(payload !== undefined, 'no se codificó ningún QR');
  return (JSON.parse(payload) as { token: string }).token;
}

interface Emission {
  status: number;
  body: Record<string, unknown>;
  json: unknown;
  headers: Headers;
  text: string;
}

async function emitQr(base: string, token: string): Promise<Emission> {
  const response = await post(base, '/api/network/qr', {}, auth(token));
  return {
    status: response.status,
    body: (response.json ?? {}) as Record<string, unknown>,
    json: response.json,
    headers: response.headers,
    text: response.text,
  };
}

async function redeem(
  base: string,
  token: string,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown>; json: unknown; text: string }> {
  const response = await post(base, '/api/network/redeem', body, auth(token));
  return {
    status: response.status,
    body: (response.json ?? {}) as Record<string, unknown>,
    json: response.json,
    text: response.text,
  };
}

// ─── S3: emisión del QR personal del familiar ──────────────────────────────

test('el familiar emite su QR personal: 201 con el cuerpo exacto y sin el token', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const emission = await emitQr(base, familiar.token);
    assert.equal(emission.status, 201, `cuerpo: ${emission.text}`);
    assert.deepEqual(Object.keys(emission.body).sort(), ['expiresAt', 'familiarId', 'qrCodeDataUrl']);
    assert.equal(emission.body['familiarId'], familiar.userId);
    assert.match(String(emission.body['qrCodeDataUrl']), /^data:image\/png;base64,/);
    // La vigencia sale del reloj del servidor + TTL (24 h default): el cliente
    // muestra esa fecha, no un número escrito a mano.
    assert.equal(
      emission.body['expiresAt'],
      new Date(FIXED_NOW.getTime() + 24 * HOUR_MS).toISOString(),
    );
    // S6: el token NUNCA viaja en la respuesta; la única copia en claro está
    // dentro de la imagen del QR.
    assert.equal(emission.text.includes(lastQrToken(harness)), false);
    // S21: el QR es una credencial viva — no se cachea.
    assert.equal(emission.headers.get('cache-control'), 'no-store');
  });
});

test('regenerar invalida los QR previos: queda un solo QR vigente por familiar', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const first = await emitQr(base, familiar.token);
    assert.equal(first.status, 201);
    const firstToken = lastQrToken(harness);
    harness.clock.now = new Date(FIXED_NOW.getTime() + 60_000);
    const second = await emitQr(base, familiar.token);
    assert.equal(second.status, 201);
    assert.notEqual(second.body['expiresAt'], first.body['expiresAt']);

    // El QR reemplazado no se puede canjear y responde igual que uno vencido.
    const replaced = await redeem(base, caregiver.token, {
      token: firstToken,
      acceptedTerms: true,
    });
    assert.equal(replaced.status, 400, `cuerpo: ${replaced.text}`);
    assert.equal((replaced.body['error'] as { code: string }).code, 'VALIDATION_ERROR');

    // El QR nuevo sí sirve.
    const fresh = await redeem(base, caregiver.token, {
      token: lastQrToken(harness),
      acceptedTerms: true,
    });
    assert.equal(fresh.status, 201, `cuerpo: ${fresh.text}`);
  });
});

test('el QR del familiar es OTRO sobre: nunca es el QR del adulto mayor', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    await emitQr(base, familiar.token);
    const rawPayload = harness.qrEncoder.payloads[0];
    assert.ok(rawPayload !== undefined, 'no se codificó ningún QR');
    const payload = JSON.parse(rawPayload) as { type: string };
    assert.equal(payload['type'], 'caregiver-network');
    assert.notEqual(payload['type'], 'senior-pairing');
  });
});

test('sin sesión no hay emisión ni canje ni listas: 401', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const emit = await post(base, '/api/network/qr', {});
    assert.equal(emit.status, 401);
    const redeemAttempt = await post(base, '/api/network/redeem', {
      token: 'a'.repeat(43),
      acceptedTerms: true,
    });
    assert.equal(redeemAttempt.status, 401);
    const caregivers = await get(base, '/api/network/caregivers');
    assert.equal(caregivers.status, 401);
    const familiars = await get(base, '/api/network/familiars');
    assert.equal(familiars.status, 401);
    const unlink = await del(base, `/api/network/caregivers/${nextId()}`);
    assert.equal(unlink.status, 401);
  });
});

test('una sesión SENIOR no emite, no canjea ni lee listas: 403 FORBIDDEN', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const seniorId = nextId();
    const seniorEmail = 'senior@example.com';
    harness.repo.users.set(seniorEmail, {
      id: seniorId,
      email: seniorEmail,
      fullName: 'Rosa Pérez',
      role: 'SENIOR',
    });
    const senior = seniorSession(seniorId, seniorEmail);

    const emit = await post(base, '/api/network/qr', {}, auth(senior));
    assert.equal(emit.status, 403);
    assert.equal(errorEnvelope(emit.json).code, 'FORBIDDEN');
    const redeemAttempt = await post(
      base,
      '/api/network/redeem',
      { token: 'a'.repeat(43), acceptedTerms: true },
      auth(senior),
    );
    assert.equal(redeemAttempt.status, 403);
    const caregivers = await get(base, '/api/network/caregivers', auth(senior));
    assert.equal(caregivers.status, 403);
    const familiars = await get(base, '/api/network/familiars', auth(senior));
    assert.equal(familiars.status, 403);
  });
});

test('si el codificador falla, no hay credencial: 503 y la base queda intacta', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    harness.qrEncoder.failNext = true;
    const failed = await emitQr(base, familiar.token);
    assert.equal(failed.status, 503);
    assert.equal(errorEnvelope(failed.json).code, 'NETWORK_QR_UNAVAILABLE');
    // No se creó ningún token: el pedido se arma completo antes de tocar la base.
    assert.equal(harness.networkTokenRepo.tokens.size, 0);
    // Y el familiar puede reintentar: el fallo del codificador no invalidó nada.
    harness.qrEncoder.failNext = false;
    const retry = await emitQr(base, familiar.token);
    assert.equal(retry.status, 201, `cuerpo: ${retry.text}`);
  });
});

// ─── S3: canje del QR por el cuidador ──────────────────────────────────────

test('el cuidador canjea el QR del familiar y aparece en las dos listas', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);

    const linked = await redeem(base, caregiver.token, {
      token: lastQrToken(harness),
      acceptedTerms: true,
    });
    assert.equal(linked.status, 201, `cuerpo: ${linked.text}`);
    assert.deepEqual(Object.keys(linked.body), ['familiar']);
    const familiarSummary = linked.body['familiar'] as Record<string, unknown>;
    assert.deepEqual(Object.keys(familiarSummary).sort(), ['fullName', 'id', 'linkedAt']);
    assert.equal(familiarSummary['id'], familiar.userId);
    assert.equal(familiarSummary['fullName'], 'Familiar Uno');
    assert.equal(familiarSummary['linkedAt'], FIXED_NOW.toISOString());

    // S3: queda en la «Lista de Cuidadores Vinculados» del familiar…
    const caregiversOfFamiliar = await get(
      base,
      '/api/network/caregivers',
      auth(familiar.token),
    );
    assert.equal(caregiversOfFamiliar.status, 200);
    assert.deepEqual(caregiversOfFamiliar.json, {
      caregivers: [
        { id: caregiver.userId, fullName: 'Cuidador Uno', linkedAt: FIXED_NOW.toISOString() },
      ],
    });
    // …y el familiar aparece en la lista propia del cuidador.
    const familiarsOfCaregiver = await get(
      base,
      '/api/network/familiars',
      auth(caregiver.token),
    );
    assert.equal(familiarsOfCaregiver.status, 200);
    assert.deepEqual(familiarsOfCaregiver.json, {
      familiars: [
        { id: familiar.userId, fullName: 'Familiar Uno', linkedAt: FIXED_NOW.toISOString() },
      ],
    });
  });
});

test('sin la bandera de consentimiento no hay canje y el QR no se quema', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    const token = lastQrToken(harness);

    for (const acceptedTerms of [false, undefined]) {
      const rejected = await redeem(base, caregiver.token, { token, acceptedTerms });
      assert.equal(rejected.status, 400, `cuerpo: ${rejected.text}`);
      assert.equal(errorEnvelope(rejected.json).code, 'TERMS_NOT_ACCEPTED');
    }
    // El token sigue vivo: el consentimiento se pide de nuevo, no se pierde el QR.
    const after = await redeem(base, caregiver.token, { token, acceptedTerms: true });
    assert.equal(after.status, 201, `cuerpo: ${after.text}`);
  });
});

test('un token malformado responde 400 genérico antes de tocar la base', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const rejected = await redeem(base, caregiver.token, {
      token: 'no-es-un-token',
      acceptedTerms: true,
    });
    assert.equal(rejected.status, 400);
    assert.equal(errorEnvelope(rejected.json).code, 'VALIDATION_ERROR');
    assert.equal(harness.networkTokenRepo.tokens.size, 0);
  });
});

test('un token bien formado que la base no conoce responde 404', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const unknown = 'u'.repeat(43);
    const response = await redeem(base, caregiver.token, {
      token: unknown,
      acceptedTerms: true,
    });
    assert.equal(response.status, 404);
    const envelope = errorEnvelope(response.json);
    assert.equal(envelope.code, 'NOT_FOUND');
    assert.equal(envelope.message, NETWORK_TOKEN_NOT_FOUND_MESSAGE);
  });
});

test('un QR vencido y uno reemplazado responden el MISMO 400 genérico', async () => {
  const harness = makeNetworkHarness({ networkQrTtlMinutes: 1 });
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');

    await emitQr(base, familiar.token);
    const expiredToken = lastQrToken(harness);
    harness.clock.now = new Date(FIXED_NOW.getTime() + 2 * 60_000);
    const expired = await redeem(base, caregiver.token, {
      token: expiredToken,
      acceptedTerms: true,
    });
    assert.equal(expired.status, 400);
    assert.equal(errorEnvelope(expired.json).code, 'VALIDATION_ERROR');

    // El vencido y el reemplazado son indistinguibles para el cliente.
    await emitQr(base, familiar.token);
    const replacedToken = lastQrToken(harness);
    await emitQr(base, familiar.token);
    const replaced = await redeem(base, caregiver.token, {
      token: replacedToken,
      acceptedTerms: true,
    });
    assert.equal(replaced.status, 400);
    assert.equal(
      JSON.stringify(replaced.body),
      JSON.stringify(expired.body),
      'vencido y reemplazado tienen que ser la misma respuesta',
    );
  });
});

test('un QR ya canjeado responde 409 y no crea un segundo vínculo', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    const token = lastQrToken(harness);

    const first = await redeem(base, caregiver.token, { token, acceptedTerms: true });
    assert.equal(first.status, 201);
    const replay = await redeem(base, caregiver.token, { token, acceptedTerms: true });
    assert.equal(replay.status, 409);
    const envelope = errorEnvelope(replay.json);
    assert.equal(envelope.code, 'CONFLICT');
    assert.equal(envelope.message, NETWORK_TOKEN_ALREADY_USED_MESSAGE);

    const caregivers = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.equal((caregivers.json as { caregivers: unknown[] }).caregivers.length, 1);
  });
});

test('el familiar no puede canjear su propio QR, y el QR no se quema por intentarlo', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    await emitQr(base, familiar.token);
    const token = lastQrToken(harness);

    const self = await redeem(base, familiar.token, { token, acceptedTerms: true });
    assert.equal(self.status, 409);
    assert.equal(errorEnvelope(self.json).code, 'NETWORK_SELF_LINK');

    // El intento fallido no quemó la credencial: otro cuidador sí puede canjear.
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const other = await redeem(base, caregiver.token, { token, acceptedTerms: true });
    assert.equal(other.status, 201, `cuerpo: ${other.text}`);
  });
});

test('un par ya vinculado no se vincula dos veces: 409 y el QR no se quema', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const otherCaregiver = await seedAccount(
      harness,
      base,
      'otro@example.com',
      'Cuidador Dos',
    );

    // Primer vínculo.
    await emitQr(base, familiar.token);
    const first = await redeem(base, caregiver.token, {
      token: lastQrToken(harness),
      acceptedTerms: true,
    });
    assert.equal(first.status, 201);

    // QR nuevo para el segundo cuidador; el primero vuelve a escanearlo.
    await emitQr(base, familiar.token);
    const token = lastQrToken(harness);
    const repeat = await redeem(base, caregiver.token, { token, acceptedTerms: true });
    assert.equal(repeat.status, 409);
    assert.equal(errorEnvelope(repeat.json).code, 'NETWORK_ALREADY_LINKED');

    // El intento repetido no quemó el QR: el segundo cuidador sí canjea.
    const fresh = await redeem(base, otherCaregiver.token, { token, acceptedTerms: true });
    assert.equal(fresh.status, 201, `cuerpo: ${fresh.text}`);

    const caregivers = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.equal((caregivers.json as { caregivers: unknown[] }).caregivers.length, 2);
  });
});

test('el cuidador del canje sale de la sesión, nunca del cuerpo', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const impostor = await seedAccount(harness, base, 'impostor@example.com', 'Impostor');
    await emitQr(base, familiar.token);
    const token = lastQrToken(harness);

    // El cuerpo manda el id de otro: se ignora; el vínculo es de la sesión.
    const redeemed = await redeem(base, caregiver.token, {
      token,
      acceptedTerms: true,
      caregiverId: impostor.userId,
    });
    assert.equal(redeemed.status, 201);
    const caregivers = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.deepEqual(caregivers.json, {
      caregivers: [
        { id: caregiver.userId, fullName: 'Cuidador Uno', linkedAt: FIXED_NOW.toISOString() },
      ],
    });
  });
});

// ─── S3: las dos listas ────────────────────────────────────────────────────

test('la lista del familiar arranca vacía y se ordena por la fecha del vínculo', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const empty = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.json, { caregivers: [] });

    const first = await seedAccount(harness, base, 'uno@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    assert.equal(
      (await redeem(base, first.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );
    harness.clock.now = new Date(FIXED_NOW.getTime() + HOUR_MS);
    const second = await seedAccount(harness, base, 'dos@example.com', 'Cuidador Dos');
    await emitQr(base, familiar.token);
    assert.equal(
      (await redeem(base, second.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );

    const listed = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.deepEqual(listed.json, {
      caregivers: [
        { id: first.userId, fullName: 'Cuidador Uno', linkedAt: FIXED_NOW.toISOString() },
        {
          id: second.userId,
          fullName: 'Cuidador Dos',
          linkedAt: new Date(FIXED_NOW.getTime() + HOUR_MS).toISOString(),
        },
      ],
    });
  });
});

test('la lista del cuidador lista los familiares vinculados, sin repetir', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const familiarA = await seedAccount(harness, base, 'a@example.com', 'Familiar A');
    const familiarB = await seedAccount(harness, base, 'b@example.com', 'Familiar B');

    await emitQr(base, familiarA.token);
    assert.equal(
      (await redeem(base, caregiver.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );
    harness.clock.now = new Date(FIXED_NOW.getTime() + HOUR_MS);
    await emitQr(base, familiarB.token);
    assert.equal(
      (await redeem(base, caregiver.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );

    const listed = await get(base, '/api/network/familiars', auth(caregiver.token));
    assert.deepEqual(listed.json, {
      familiars: [
        { id: familiarA.userId, fullName: 'Familiar A', linkedAt: FIXED_NOW.toISOString() },
        {
          id: familiarB.userId,
          fullName: 'Familiar B',
          linkedAt: new Date(FIXED_NOW.getTime() + HOUR_MS).toISOString(),
        },
      ],
    });
  });
});

// ─── S9: desvinculación ────────────────────────────────────────────────────

test('desvincular responde 204 y saca al cuidador de las dos listas', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    const token = lastQrToken(harness);
    assert.equal(
      (await redeem(base, caregiver.token, { token, acceptedTerms: true })).status,
      201,
    );

    const unlinked = await del(
      base,
      `/api/network/caregivers/${caregiver.userId}`,
      auth(familiar.token),
    );
    assert.equal(unlinked.status, 204);
    assert.equal(unlinked.text, '');

    const caregivers = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.deepEqual(caregivers.json, { caregivers: [] });
    const familiars = await get(base, '/api/network/familiars', auth(caregiver.token));
    assert.deepEqual(familiars.json, { familiars: [] });
  });
});

test('desvincular es idempotente sobre lo ya desvinculado (204) y 404 para el que nunca estuvo', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    assert.equal(
      (await redeem(base, caregiver.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );
    const first = await del(
      base,
      `/api/network/caregivers/${caregiver.userId}`,
      auth(familiar.token),
    );
    assert.equal(first.status, 204);
    const again = await del(
      base,
      `/api/network/caregivers/${caregiver.userId}`,
      auth(familiar.token),
    );
    assert.equal(again.status, 204);

    // Nunca vinculado y mal formado: el mismo 404 uniforme, byte a byte.
    const stranger = await del(
      base,
      `/api/network/caregivers/${nextId()}`,
      auth(familiar.token),
    );
    assert.equal(stranger.status, 404);
    const malformed = await del(base, '/api/network/caregivers/no-es-un-id', auth(familiar.token));
    assert.equal(malformed.status, 404);
    assert.equal(JSON.stringify(stranger.json), JSON.stringify(malformed.json));
  });
});

test('la lista es de quien la pide: otro familiar no puede desvincular mis cuidadores', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    const stranger = await seedAccount(harness, base, 'otro@example.com', 'Otro Familiar');
    await emitQr(base, familiar.token);
    assert.equal(
      (await redeem(base, caregiver.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );

    // El `caregiverId` no está en la lista del familiar ajeno: 404 uniforme.
    const foreign = await del(
      base,
      `/api/network/caregivers/${caregiver.userId}`,
      auth(stranger.token),
    );
    assert.equal(foreign.status, 404);

    const caregivers = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.equal((caregivers.json as { caregivers: unknown[] }).caregivers.length, 1);
  });
});

test('después de desvincular, el cuidador puede volver a vincularse con un QR nuevo', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    assert.equal(
      (await redeem(base, caregiver.token, {
        token: lastQrToken(harness),
        acceptedTerms: true,
      })).status,
      201,
    );
    assert.equal(
      (await del(
        base,
        `/api/network/caregivers/${caregiver.userId}`,
        auth(familiar.token),
      )).status,
      204,
    );

    await emitQr(base, familiar.token);
    const relink = await redeem(base, caregiver.token, {
      token: lastQrToken(harness),
      acceptedTerms: true,
    });
    assert.equal(relink.status, 201, `cuerpo: ${relink.text}`);
    const caregivers = await get(base, '/api/network/caregivers', auth(familiar.token));
    assert.equal((caregivers.json as { caregivers: unknown[] }).caregivers.length, 1);
  });
});

// ─── S8: la autoridad no se duplica ────────────────────────────────────────

test('la red no da acceso a adultos mayores: los cuerpos no traen datos de perfiles', async () => {
  const harness = makeNetworkHarness();
  await withServer(harness, async (base) => {
    const familiar = await seedAccount(harness, base, 'familiar@example.com', 'Familiar Uno');
    const caregiver = await seedAccount(harness, base, 'cuidador@example.com', 'Cuidador Uno');
    await emitQr(base, familiar.token);
    const redeemed = await redeem(base, caregiver.token, {
      token: lastQrToken(harness),
      acceptedTerms: true,
    });
    assert.equal(redeemed.status, 201);

    // Ningún endpoint del slice expone rutina, bitácora ni ficha: los únicos
    // objetos son cuentas (id/fullName/linkedAt), nunca un perfil senior.
    for (const response of [
      await get(base, '/api/network/caregivers', auth(familiar.token)),
      await get(base, '/api/network/familiars', auth(caregiver.token)),
      redeemed,
    ]) {
      assert.equal(response.text.includes('senior'), false, `cuerpo: ${response.text}`);
      assert.equal(response.text.includes('linkStatus'), false);
      assert.equal(response.text.includes('bloodType'), false);
    }

    // La emisión ignora un `seniorId` en el cuerpo: el QR es de la CUENTA del
    // familiar, no de un perfil (L11).
    const emission = await post(
      base,
      '/api/network/qr',
      { seniorId: nextId() },
      auth(familiar.token),
    );
    assert.equal(emission.status, 201, `cuerpo: ${emission.text}`);
    assert.equal((emission.json as Record<string, unknown>)['familiarId'], familiar.userId);

    // Y no existe ninguna ruta senior dentro del slice: la tabla de rutas no
    // la inventa.
    const noSeniorRoute = await get(base, '/api/network/seniors', auth(familiar.token));
    assert.equal(noSeniorRoute.status, 404);
  });
});

test('los mensajes del canje son los del contrato', async () => {
  assert.equal(NETWORK_TOKEN_INVALID_MESSAGE, 'network token is invalid or expired');
  assert.equal(NETWORK_TOKEN_NOT_FOUND_MESSAGE, 'network token not found');
  assert.equal(NETWORK_TOKEN_ALREADY_USED_MESSAGE, 'network token already used');
});
