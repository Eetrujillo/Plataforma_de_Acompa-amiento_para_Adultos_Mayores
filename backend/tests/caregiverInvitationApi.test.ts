/**
 * HU-011 / T5 — la red de cuidadores por invitación por HTTP (S13-S20, S24).
 *
 * Los cinco pedidos del contrato de `docs/seniors-api.md`, con los guards y los
 * cuerpos exactos: el `202` uniforme de S14, el listado de pendientes (S15), la
 * revocación (S16), la aceptación (S18/S19) y el cuidador principal (S20/S21).
 *
 * El criterio de este archivo es el de los contratos que no delatan: donde el
 * contrato promete que dos pedidos son indistinguibles, se compara el cuerpo
 * SERIALIZADO completo, no el status ni el mensaje — una clave o un campo de más
 * filtraría la diferencia sin que una aserción más laxa lo note.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { generateInvitationToken } from '../src/modules/seniors/domain/caregiverInvitation.ts';
import { createFamilyLink } from '../src/modules/seniors/domain/seniorLink.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  INVALID_EMAIL_MESSAGE,
  INVITATION_NOT_FOUND_MESSAGE,
  INVITATION_NOT_USABLE_MESSAGE,
  INVITE_IP_LIMIT_MESSAGE,
  INVITE_LIMIT_MESSAGE,
} from '../src/modules/seniors/application/invitationMessages.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  del,
  errorEnvelope,
  get,
  makeHarness,
  post,
  put,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const ACCEPT = '/api/invitations/accept';

const PROFILE_BODY = {
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  bloodType: 'O+',
  allergies: ['penicilina'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

/** Un id con forma de ObjectId que no es ningún documento. */
const UNKNOWN_OBJECT_ID = '507f1f77bcf86cd799439099';

/** Ids con forma de ObjectId para los familiares: el contrato habla en 24 hex. */
let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

const HOUR_MS = 60 * 60 * 1000;

interface CaregiverSession {
  token: string;
  userId: string;
  email: string;
}

function at(offsetMs: number): Date {
  return new Date(FIXED_NOW.getTime() + offsetMs);
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/**
 * Registra, verifica y loguea un familiar por HTTP real (mismo pipeline que
 * `seniorsApi.test.ts`) y siembra su nombre en el doble de seniors, que es la
 * colección `users` de la que el listado de vínculos toma el nombre.
 */
async function seedCaregiver(
  harness: Harness,
  base: string,
  email: string,
): Promise<CaregiverSession> {
  const registered = await post(base, '/api/auth/register', { ...VALID_BODY, email });
  assert.equal(registered.status, 201, `cuerpo: ${registered.text}`);
  assert.equal((registered.json as { user: { id: string } }).user.id.length > 0, true);
  // Los ids de la suite tienen la forma de un ObjectId: el contrato distingue
  // "mal formado" de "sin vínculo" y acá se prueba lo segundo (S20).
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

/** Da de alta un perfil por HTTP (el que lo crea queda `OWNER`) y devuelve su id. */
async function createSenior(base: string, token: string): Promise<string> {
  const created = await post(base, SENIORS, PROFILE_BODY, auth(token));
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { id: string }).id;
}

/** Invita por HTTP y devuelve el token en claro que viajó en el correo (S4). */
async function inviteAndToken(
  harness: Harness,
  base: string,
  seniorId: string,
  token: string,
  email: string,
): Promise<string> {
  const invited = await post(base, `${SENIORS}/${seniorId}/invitations`, { email }, auth(token));
  assert.equal(invited.status, 202, `cuerpo: ${invited.text}`);
  const sent = harness.sender.caregiverInvitations.at(-1);
  assert.ok(sent !== undefined, 'la invitación tiene que salir por correo');
  assert.equal(sent.to, email);
  const plain = new URL(sent.link).searchParams.get('token');
  assert.ok(plain !== null, 'el enlace del correo lleva el token');
  return plain;
}

/** Las claves que el panel ve de una invitación pendiente (S15), en orden alfabético. */
const INVITATION_KEYS = ['createdAt', 'email', 'expiresAt', 'id', 'invitedBy'];

test('S14: el 202 es byte a byte el mismo exista o no una cuenta con ese correo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const inviter = await seedCaregiver(harness, base, 'invitador@example.com');
    // La cuenta que ya existe: es la de otro familiar registrado.
    const conCuenta = await seedCaregiver(harness, base, 'con-cuenta@example.com');
    const seniorId = await createSenior(base, inviter.token);

    const conocido = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: conCuenta.email },
      auth(inviter.token),
    );
    const desconocido = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'sin-cuenta@example.com' },
      auth(inviter.token),
    );

    assert.equal(conocido.status, 202, `cuerpo: ${conocido.text}`);
    assert.equal(desconocido.status, 202, `cuerpo: ${desconocido.text}`);
    // El cuerpo SERIALIZADO completo: una clave o un campo de diferencia
    // convertiría la ruta en un verificador de cuentas.
    assert.equal(conocido.text, desconocido.text);
    const body = conocido.json as Record<string, unknown>;
    assert.deepEqual(Object.keys(body), ['expiresAt']);
    assert.match(String(body['expiresAt']), /^\d{4}-\d{2}-\d{2}T[0-9:.]+Z$/);
    assert.equal(String(body['expiresAt']), at(4320 * 60_000).toISOString());

    // El correo sale en los dos casos (L5.d): el invitado se registra después.
    assert.deepEqual(
      harness.sender.caregiverInvitations.map((message) => message.to),
      [conCuenta.email, 'sin-cuenta@example.com'],
    );

    // S14: un correo mal formado es 400 INVALID_EMAIL ANTES de tocar nada.
    const issueCalls = harness.invitationRepo.issueCalls;
    const invalido = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'no-es-un-correo' },
      auth(inviter.token),
    );
    assert.equal(invalido.status, 400, `cuerpo: ${invalido.text}`);
    const envelope = errorEnvelope(invalido.json);
    assert.equal(envelope.code, 'INVALID_EMAIL');
    assert.equal(envelope.message, INVALID_EMAIL_MESSAGE);
    assert.equal(harness.invitationRepo.issueCalls, issueCalls, 'sin forma no se escribe nada');
    assert.equal(harness.sender.caregiverInvitations.length, 2, 'sin forma no se envía nada');
  });
});

test('S13: sin sesión 401, y sin vínculo con el perfil 404 SENIOR_NOT_FOUND, nunca 403', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const ajena = await seedCaregiver(harness, base, 'ajena@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const sinSesion = await post(base, `${SENIORS}/${seniorId}/invitations`, {
      email: 'ana@example.com',
    });
    assert.equal(sinSesion.status, 401, `cuerpo: ${sinSesion.text}`);
    assert.equal(errorEnvelope(sinSesion.json).code, 'UNAUTHORIZED');

    const sinVinculo = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'ana@example.com' },
      auth(ajena.token),
    );
    assert.equal(sinVinculo.status, 404, `cuerpo: ${sinVinculo.text}`);
    const envelope = errorEnvelope(sinVinculo.json);
    assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');

    // Un id con forma de ObjectId pero inexistente responde lo mismo, byte a byte.
    const inexistente = await post(
      base,
      `${SENIORS}/${UNKNOWN_OBJECT_ID}/invitations`,
      { email: 'ana@example.com' },
      auth(ajena.token),
    );
    assert.equal(inexistente.status, 404, `cuerpo: ${inexistente.text}`);
    assert.equal(inexistente.text, sinVinculo.text);

    // Nada de esto escribió ni envió nada.
    assert.equal(harness.invitationRepo.issueCalls, 0);
    assert.equal(harness.sender.caregiverInvitations.length, 0);
  });
});

test('S15: el listado trae sólo las pendientes, de la más reciente a la más antigua', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const ajena = await seedCaregiver(harness, base, 'ajena@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const repo = harness.invitationRepo;
    const pendienteVieja = repo.seed({
      token: generateInvitationToken(),
      seniorId,
      invitedBy: dueña.userId,
      email: 'vieja@example.com',
      createdAt: at(-3 * HOUR_MS),
      expiresAt: at(69 * HOUR_MS),
    });
    const pendienteNueva = repo.seed({
      token: generateInvitationToken(),
      seniorId,
      invitedBy: dueña.userId,
      email: 'reciente@example.com',
      createdAt: at(-1 * HOUR_MS),
      expiresAt: at(71 * HOUR_MS),
    });
    // Tres casos que NO son pendientes: usada, revocada y vencida.
    repo.seed({
      token: generateInvitationToken(),
      seniorId,
      invitedBy: dueña.userId,
      email: 'usada@example.com',
      createdAt: at(-2 * HOUR_MS),
      expiresAt: at(70 * HOUR_MS),
      usedAt: at(-2 * HOUR_MS),
    });
    repo.seed({
      token: generateInvitationToken(),
      seniorId,
      invitedBy: dueña.userId,
      email: 'revocada@example.com',
      createdAt: at(-2 * HOUR_MS),
      expiresAt: at(70 * HOUR_MS),
      revokedAt: at(-1 * HOUR_MS),
    });
    repo.seed({
      token: generateInvitationToken(),
      seniorId,
      invitedBy: dueña.userId,
      email: 'vencida@example.com',
      createdAt: at(-4 * HOUR_MS),
      expiresAt: at(-1 * HOUR_MS),
    });
    // La más reciente de todas: emitida ahora por HTTP.
    await inviteAndToken(harness, base, seniorId, dueña.token, 'nueva@example.com');

    const listed = await get(base, `${SENIORS}/${seniorId}/invitations`, auth(dueña.token));
    assert.equal(listed.status, 200, `cuerpo: ${listed.text}`);
    const body = listed.json as { invitations: Record<string, unknown>[] };
    assert.deepEqual(
      body.invitations.map((invitation) => invitation['email']),
      ['nueva@example.com', 'reciente@example.com', 'vieja@example.com'],
    );
    // Ningún campo de más: ni el token, ni el hash, ni estados internos.
    for (const invitation of body.invitations) {
      assert.deepEqual(Object.keys(invitation).sort(), INVITATION_KEYS);
    }
    const reciente = body.invitations[1];
    assert.ok(reciente !== undefined);
    assert.deepEqual(reciente, {
      id: pendienteNueva.id,
      email: 'reciente@example.com',
      invitedBy: dueña.userId,
      createdAt: at(-1 * HOUR_MS).toISOString(),
      expiresAt: at(71 * HOUR_MS).toISOString(),
    });
    const vieja = body.invitations[2];
    assert.ok(vieja !== undefined);
    assert.equal(vieja['id'], pendienteVieja.id);

    // Un familiar ajeno al perfil no ve sus pendientes: el 404 del slice.
    const vacia = await get(base, `${SENIORS}/${seniorId}/invitations`, auth(ajena.token));
    assert.equal(vacia.status, 404, `cuerpo: ${vacia.text}`);
    assert.equal(errorEnvelope(vacia.json).code, 'SENIOR_NOT_FOUND');
  });
});

test('S15: un perfil sin pendientes responde 200 con la lista vacía', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const listed = await get(base, `${SENIORS}/${seniorId}/invitations`, auth(dueña.token));
    assert.equal(listed.status, 200, `cuerpo: ${listed.text}`);
    assert.equal(listed.text, '{"invitations":[]}');
  });
});

test('S16: revocar responde 204 sin cuerpo y 404 para usada, revocada o desconocida', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const ajena = await seedCaregiver(harness, base, 'ajena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    await inviteAndToken(harness, base, seniorId, dueña.token, 'ana@example.com');

    const pending = harness.invitationRepo.all().find((record) => record.usedAt === null);
    assert.ok(pending !== undefined);
    const revokePath = `${SENIORS}/${seniorId}/invitations/${pending.id}`;

    const revoked = await del(base, revokePath, auth(dueña.token));
    assert.equal(revoked.status, 204, `cuerpo: ${revoked.text}`);
    assert.equal(revoked.text, '', 'el 204 no lleva cuerpo');
    // La fila no se borra: se marca.
    assert.equal(harness.invitationRepo.all().length, 1);
    assert.notEqual(harness.invitationRepo.all()[0]?.revokedAt, null);

    // Ya no figura entre las pendientes.
    const listed = await get(base, `${SENIORS}/${seniorId}/invitations`, auth(dueña.token));
    assert.equal(listed.text, '{"invitations":[]}');

    // Los cinco "no hay nada pendiente" son el MISMO 404, byte a byte.
    const yaRevocada = await del(base, revokePath, auth(dueña.token));
    const desconocida = await del(
      base,
      `${SENIORS}/${seniorId}/invitations/${UNKNOWN_OBJECT_ID}`,
      auth(dueña.token),
    );
    const usada = harness.invitationRepo.seed({
      token: generateInvitationToken(),
      seniorId,
      invitedBy: dueña.userId,
      email: 'usada@example.com',
      createdAt: at(-2 * HOUR_MS),
      expiresAt: at(70 * HOUR_MS),
      usedAt: at(-HOUR_MS),
    });
    const yaUsada = await del(
      base,
      `${SENIORS}/${seniorId}/invitations/${usada.id}`,
      auth(dueña.token),
    );
    const malFormada = await del(base, `${SENIORS}/${seniorId}/invitations/no-es-un-id`, auth(dueña.token));

    for (const result of [yaRevocada, desconocida, yaUsada, malFormada]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'NOT_FOUND');
      assert.equal(envelope.message, INVITATION_NOT_FOUND_MESSAGE);
      assert.equal(result.text, yaRevocada.text);
    }

    // Un familiar sin vínculo con el perfil recibe el 404 del slice.
    const sinVinculo = await del(
      base,
      `${SENIORS}/${seniorId}/invitations/${UNKNOWN_OBJECT_ID}`,
      auth(ajena.token),
    );
    assert.equal(sinVinculo.status, 404, `cuerpo: ${sinVinculo.text}`);
    assert.equal(errorEnvelope(sinVinculo.json).code, 'SENIOR_NOT_FOUND');
  });
});

test('S19: aceptar responde 201 con la proyección pública y el vínculo, sin ficha médica', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const invitador = await seedCaregiver(harness, base, 'invitador@example.com');
    const invitada = await seedCaregiver(harness, base, 'invitada@example.com');
    const seniorId = await createSenior(base, invitador.token);
    const token = await inviteAndToken(
      harness,
      base,
      seniorId,
      invitador.token,
      invitada.email,
    );

    const accepted = await post(base, ACCEPT, { token }, auth(invitada.token));
    assert.equal(accepted.status, 201, `cuerpo: ${accepted.text}`);
    const body = accepted.json as { senior: Record<string, unknown>; link: Record<string, unknown> };

    // S19: proyección pública — nunca la ficha médica.
    assert.deepEqual(Object.keys(body.senior).sort(), [
      'createdAt',
      'fullName',
      'id',
      'linkStatus',
      'timezone',
    ]);
    assert.equal(body.senior['id'], seniorId);
    assert.equal(body.senior['fullName'], 'Rosa Pérez');
    assert.equal(body.senior['timezone'], 'America/Bogota');
    assert.equal(body.senior['linkStatus'], 'PENDING');
    assert.equal(body.senior['createdAt'], FIXED_NOW.toISOString());
    assert.deepEqual(body.link, {
      seniorId,
      caregiverId: invitada.userId,
      role: 'FAMILY',
      invitedBy: invitador.userId,
      createdAt: FIXED_NOW.toISOString(),
    });

    // El vínculo existe: la recién vinculada abre el perfil.
    const detalle = await get(base, `${SENIORS}/${seniorId}`, auth(invitada.token));
    assert.equal(detalle.status, 200, `cuerpo: ${detalle.text}`);
    // S7: el vínculo es aditivo — el invitador conserva el suyo.
    const detalleInvitador = await get(base, `${SENIORS}/${seniorId}`, auth(invitador.token));
    assert.equal(detalleInvitador.status, 200, `cuerpo: ${detalleInvitador.text}`);
    // La invitación quedó usada: un segundo intento no suma dos veces.
    const otraVez = await post(base, ACCEPT, { token }, auth(invitada.token));
    assert.equal(otraVez.status, 409, `cuerpo: ${otraVez.text}`);

    // S17: aceptar exige sesión; sin ella no hay forma de elegir quién acepta.
    const sinSesion = await post(base, ACCEPT, { token });
    assert.equal(sinSesion.status, 401, `cuerpo: ${sinSesion.text}`);
    assert.equal(errorEnvelope(sinSesion.json).code, 'UNAUTHORIZED');
  });
});

test('S6/S18: usado, vencido, revocado, desconocido y sesión ajena colapsan en un solo 409', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const invitador = await seedCaregiver(harness, base, 'invitador@example.com');
    const invitada = await seedCaregiver(harness, base, 'invitada@example.com');
    const seniorId = await createSenior(base, invitador.token);
    const repo = harness.invitationRepo;

    function seedCase(overrides: {
      email?: string;
      expiresAt?: Date;
      usedAt?: Date;
      revokedAt?: Date;
    }): string {
      const token = generateInvitationToken();
      repo.seed({
        token,
        seniorId,
        invitedBy: invitador.userId,
        email: overrides.email ?? invitada.email,
        createdAt: at(-2 * HOUR_MS),
        expiresAt: overrides.expiresAt ?? at(70 * HOUR_MS),
        usedAt: overrides.usedAt ?? null,
        revokedAt: overrides.revokedAt ?? null,
      });
      return token;
    }

    const cases: Record<string, string> = {
      usado: seedCase({ usedAt: at(-HOUR_MS) }),
      vencido: seedCase({ expiresAt: at(-HOUR_MS) }),
      revocado: seedCase({ revokedAt: at(-HOUR_MS) }),
      // Un token con la forma correcta que la base nunca vio.
      desconocido: generateInvitationToken(),
      // Invitación viva para OTRA persona: la sesión no es la invitada.
      ajeno: seedCase({ email: 'otra-persona@example.com' }),
    };

    const texts: string[] = [];
    for (const [label, token] of Object.entries(cases)) {
      const result = await post(base, ACCEPT, { token }, auth(invitada.token));
      assert.equal(result.status, 409, `${label}: cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVITATION_NOT_USABLE', label);
      assert.equal(envelope.message, INVITATION_NOT_USABLE_MESSAGE, label);
      assert.equal(envelope.details, undefined, label);
      texts.push(result.text);
    }
    // Byte a byte: distinguirlos diría cuál de los cinco pasó.
    assert.equal(new Set(texts).size, 1, `cuerpos distintos: ${JSON.stringify(texts)}`);

    // Nada de lo anterior quemó la invitación ajena: sigue pendiente.
    const pendientes = await get(base, `${SENIORS}/${seniorId}/invitations`, auth(invitador.token));
    const listado = pendientes.json as { invitations: { email: string }[] };
    assert.deepEqual(
      listado.invitations.map((invitation) => invitation.email),
      ['otra-persona@example.com'],
    );

    // S18: la forma del token es pública, así que decirlo no revela nada.
    for (const malformed of ['corto', `${generateInvitationToken()}x`, '']) {
      const result = await post(base, ACCEPT, { token: malformed }, auth(invitada.token));
      assert.equal(result.status, 400, `cuerpo: ${result.text}`);
      assert.equal(errorEnvelope(result.json).code, 'VALIDATION_ERROR');
    }
  });
});

test('S20/S21: el principal es una etiqueta; sin vínculo activo es 404, nunca 403', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const ajena = await seedCaregiver(harness, base, 'ajena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El segundo familiar ya vinculado. La aceptación de la invitación tiene
    // sus propios pines (S18/S19); acá se siembra el vínculo para aislar S20.
    await harness.seniorRepo.addCaregiverLink(
      createFamilyLink({
        seniorId,
        caregiverId: familiar.userId,
        invitedBy: dueña.userId,
        createdAt: FIXED_NOW,
      }),
    );

    const assigned = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: familiar.userId },
      auth(dueña.token),
    );
    assert.equal(assigned.status, 200, `cuerpo: ${assigned.text}`);
    assert.deepEqual(assigned.json, { primaryCaregiverId: familiar.userId });

    // El anterior vuelve a FAMILY y el nuevo queda OWNER: una sola escritura.
    const caregivers = await get(base, `${SENIORS}/${seniorId}/caregivers`, auth(dueña.token));
    assert.equal(caregivers.status, 200, `cuerpo: ${caregivers.text}`);
    const listed = caregivers.json as { caregivers: { id: string; role: string }[] };
    const roles = new Map(listed.caregivers.map((caregiver) => [caregiver.id, caregiver.role]));
    assert.equal(roles.get(familiar.userId), 'OWNER');
    assert.equal(roles.get(dueña.userId), 'FAMILY');

    // S21: etiqueta, no privilegio — los dos siguen leyendo el perfil y la ficha.
    for (const session of [dueña, familiar]) {
      const detalle = await get(base, `${SENIORS}/${seniorId}`, auth(session.token));
      assert.equal(detalle.status, 200, `cuerpo: ${detalle.text}`);
      const ficha = await get(base, `${SENIORS}/${seniorId}/medical`, auth(session.token));
      assert.equal(ficha.status, 200, `cuerpo: ${ficha.text}`);
    }

    // Un objetivo sin vínculo `ACTIVE` (y uno mal formado) es el mismo 404.
    const sinVinculo = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: ajena.userId },
      auth(dueña.token),
    );
    const malFormado = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: 'no-es-un-id' },
      auth(dueña.token),
    );
    const inexistente = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: UNKNOWN_OBJECT_ID },
      auth(dueña.token),
    );
    for (const result of [sinVinculo, malFormado, inexistente]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      assert.equal(errorEnvelope(result.json).code, 'NOT_FOUND');
      assert.equal(result.text, sinVinculo.text);
    }

    // Quien pide el cambio tiene que estar vinculado: 404 SENIOR_NOT_FOUND.
    const ajeno = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: familiar.userId },
      auth(ajena.token),
    );
    assert.equal(ajeno.status, 404, `cuerpo: ${ajeno.text}`);
    assert.equal(errorEnvelope(ajeno.json).code, 'SENIOR_NOT_FOUND');

    // El estado no cambió por los intentos fallidos.
    const after = await get(base, `${SENIORS}/${seniorId}/caregivers`, auth(dueña.token));
    const afterListed = after.json as { caregivers: { id: string; role: string }[] };
    assert.equal(
      afterListed.caregivers.find((caregiver) => caregiver.id === familiar.userId)?.role,
      'OWNER',
    );
  });
});

test('S20: con sesión de rol SENIOR la asignación es 403 FORBIDDEN (el guard de rol)', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seniorEmail = 'senior-de-prueba@example.com';
    harness.repo.users.set(seniorEmail, {
      id: 'senior-0000000000000001',
      email: seniorEmail,
      fullName: 'Rosa Pérez',
      role: 'SENIOR',
    });
    const seniorToken = jwt.sign(
      { sub: 'senior-0000000000000001', email: seniorEmail, role: 'SENIOR', sv: 0 },
      TEST_JWT_SECRET,
    );
    const result = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: dueña.userId },
      auth(seniorToken),
    );
    assert.equal(result.status, 403, `cuerpo: ${result.text}`);
    assert.equal(errorEnvelope(result.json).code, 'FORBIDDEN');
  });
});

test('S24: el límite por cuidador invitador responde 429 con retryAfterSeconds', async () => {
  const harness = makeHarness({ inviteThrottleMax: 1 });
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const primera = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'ana@example.com' },
      auth(dueña.token),
    );
    assert.equal(primera.status, 202, `cuerpo: ${primera.text}`);

    const bloqueada = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'beto@example.com' },
      auth(dueña.token),
    );
    assert.equal(bloqueada.status, 429, `cuerpo: ${bloqueada.text}`);
    const envelope = errorEnvelope(bloqueada.json);
    assert.equal(envelope.code, 'TOO_MANY_REQUESTS');
    assert.equal(envelope.message, INVITE_LIMIT_MESSAGE);
    const details = envelope.details as { retryAfterSeconds: number };
    assert.equal(typeof details.retryAfterSeconds, 'number');
    assert.ok(details.retryAfterSeconds >= 1, `retryAfterSeconds: ${details.retryAfterSeconds}`);
    // El intento bloqueado no se escribe ni se envía (rate-limiting regla 6).
    assert.equal(harness.sender.caregiverInvitations.length, 1);
    assert.equal(harness.invitationRepo.issueCalls, 1);
  });
});

test('S24: el límite por IP del pedido de invitación también es 429', async () => {
  const harness = makeHarness({ inviteIpMaxAttempts: 1 });
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const primera = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'ana@example.com' },
      auth(dueña.token),
    );
    assert.equal(primera.status, 202, `cuerpo: ${primera.text}`);

    const bloqueada = await post(
      base,
      `${SENIORS}/${seniorId}/invitations`,
      { email: 'beto@example.com' },
      auth(dueña.token),
    );
    assert.equal(bloqueada.status, 429, `cuerpo: ${bloqueada.text}`);
    const envelope = errorEnvelope(bloqueada.json);
    assert.equal(envelope.code, 'TOO_MANY_REQUESTS');
    assert.equal(envelope.message, INVITE_IP_LIMIT_MESSAGE);
    assert.ok((envelope.details as { retryAfterSeconds: number }).retryAfterSeconds >= 1);
  });
});

test('S16: el listado y la revocación no cruzan perfiles (una invitación de otro perfil no existe)', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const otra = await seedCaregiver(harness, base, 'otra@example.com');
    const propio = await createSenior(base, dueña.token);
    const ajeno = await createSenior(base, otra.token);
    await inviteAndToken(harness, base, ajeno, otra.token, 'ana@example.com');
    const invitation = harness.invitationRepo.all()[0];
    assert.ok(invitation !== undefined);

    // La dueña del OTRO perfil no puede revocar una invitación ajena.
    const cruzada = await del(
      base,
      `${SENIORS}/${propio}/invitations/${invitation.id}`,
      auth(dueña.token),
    );
    assert.equal(cruzada.status, 404, `cuerpo: ${cruzada.text}`);
    assert.equal(errorEnvelope(cruzada.json).code, 'NOT_FOUND');
    // Y la pendiente ajena sigue intacta.
    assert.equal(harness.invitationRepo.all()[0]?.revokedAt, null);
  });
});
