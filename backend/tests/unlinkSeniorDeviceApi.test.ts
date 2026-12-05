/**
 * HU-012 / T3 — desvincular el dispositivo por HTTP (S2, S6, S8, S12-S13).
 *
 * `DELETE /api/seniors/:id/device` del contrato de `docs/seniors-api.md`: el
 * `204` sin cuerpo, el `204` idempotente del reintento, el `404
 * SENIOR_NOT_FOUND` de un perfil ajeno / inexistente / mal formado y los dos
 * guards de la ruta (`401` sin sesión, `403` con rol `SENIOR`).
 *
 * Criterio del archivo, el mismo de `revokeCaregiverLinkApi.test.ts`: donde el
 * contrato promete que dos casos son indistinguibles se compara el cuerpo
 * SERIALIZADO completo, no el status ni el mensaje — una clave o un campo de
 * más filtraría la diferencia sin que una aserción más laxa lo note.
 *
 * Los dos dobles modelan los dos escritores de la plataforma: el repositorio de
 * seniors guarda perfiles y vínculos, y el puerto del dispositivo es el único
 * que escribe `linkStatus` y `sessionVersion` (el adaptador real es el del
 * slice pairing).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { createFamilyLink } from '../src/modules/seniors/domain/seniorLink.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  del,
  errorEnvelope,
  get,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';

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
/** El `sv` que el teléfono del adulto mayor llevaba en su JWT. */
const LINKED_SESSION_VERSION = 4;

/** Ids con forma de ObjectId para los familiares: el contrato habla en 24 hex. */
let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

interface CaregiverSession {
  token: string;
  userId: string;
  email: string;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/**
 * Registra, verifica y loguea un familiar por HTTP real (mismo pipeline que
 * `revokeCaregiverLinkApi.test.ts`) y le da un id con forma de ObjectId.
 */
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

/** Da de alta un perfil por HTTP (el que lo crea queda `OWNER`) y devuelve su id. */
async function createSenior(base: string, token: string): Promise<string> {
  const created = await post(base, SENIORS, PROFILE_BODY, auth(token));
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { id: string }).id;
}

/** Siembra el vínculo `FAMILY` que la aceptación de HU-011 tendría (S19). */
function linkFamily(harness: Harness, seniorId: string, familyId: string, inviterId: string): void {
  void harness.seniorRepo.addCaregiverLink(
    createFamilyLink({
      seniorId,
      caregiverId: familyId,
      invitedBy: inviterId,
      createdAt: FIXED_NOW,
    }),
  );
}

/** El teléfono ya canjeó su QR: el perfil está `LINKED` con ese `sv`. */
function markLinked(harness: Harness, seniorId: string): void {
  harness.seniorDevice.seed(seniorId, {
    linkStatus: 'LINKED',
    sessionVersion: LINKED_SESSION_VERSION,
  });
}

function devicePath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/device`;
}

test('S6/S12/S13: desvincular responde 204 sin cuerpo y desvincula el dispositivo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    markLinked(harness, seniorId);
    // La foto del perfil ANTES de desvincular (S10: el perfil no cambia de forma).
    const antes = await get(base, `${SENIORS}/${seniorId}`, auth(dueña.token));
    assert.equal(antes.status, 200, `cuerpo: ${antes.text}`);

    const unlinked = await del(base, devicePath(seniorId), auth(dueña.token));
    assert.equal(unlinked.status, 204, `cuerpo: ${unlinked.text}`);
    assert.equal(unlinked.text, '', 'el 204 no lleva cuerpo');

    // S13: el panel puede pedir un QR nuevo, porque la emisión exige PENDING.
    const state = harness.seniorDevice.seniors.get(seniorId);
    assert.equal(state?.linkStatus, 'PENDING');
    // S12: sube la versión, o sea que el JWT del teléfono deja de valer.
    assert.equal(state?.sessionVersion, LINKED_SESSION_VERSION + 1);
    assert.equal(harness.seniorDevice.unlinkWrites, 1, 'una sola escritura');

    // S6/S10: ningún vínculo de familiar se revoca y el perfil sigue igual.
    assert.equal(harness.seniorRepo.links.length, 1);
    assert.equal(harness.seniorRepo.links[0]?.status, 'ACTIVE');
    assert.equal(harness.seniorRepo.revokeWrites, 0);
    assert.equal(harness.seniorRepo.profiles.size, 1, 'el perfil no se borra');
    const despues = await get(base, `${SENIORS}/${seniorId}`, auth(dueña.token));
    assert.equal(despues.status, 200, `cuerpo: ${despues.text}`);
    assert.equal(despues.text, antes.text, 'el perfil no cambia al desvincular');
  });
});

test('S8: el segundo DELETE es 204 y no tiene efectos nuevos', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    markLinked(harness, seniorId);
    const path = devicePath(seniorId);

    const primera = await del(base, path, auth(dueña.token));
    assert.equal(primera.status, 204, `cuerpo: ${primera.text}`);
    const segunda = await del(base, path, auth(dueña.token));
    assert.equal(segunda.status, 204, `cuerpo: ${segunda.text}`);
    assert.equal(segunda.text, '');

    // Sin efectos nuevos: una sola escritura y la versión subió una única vez.
    assert.equal(harness.seniorDevice.unlinkCalls, 2);
    assert.equal(harness.seniorDevice.unlinkWrites, 1);
    const state = harness.seniorDevice.seniors.get(seniorId);
    assert.equal(state?.linkStatus, 'PENDING');
    assert.equal(state?.sessionVersion, LINKED_SESSION_VERSION + 1);
  });
});

test('S6/S14: cualquier familiar vinculado desvincula el dispositivo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, familiar.userId, dueña.userId);
    markLinked(harness, seniorId);

    // S14: el `OWNER` es etiqueta, no privilegio; un `FAMILY` puede desvincular.
    const unlinked = await del(base, devicePath(seniorId), auth(familiar.token));

    assert.equal(unlinked.status, 204, `cuerpo: ${unlinked.text}`);
    assert.equal(harness.seniorDevice.seniors.get(seniorId)?.linkStatus, 'PENDING');
  });
});

test('S6: el perfil ajeno, inexistente o mal formado es el MISMO 404 SENIOR_NOT_FOUND', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const seniorId = await createSenior(base, dueña.token);
    markLinked(harness, seniorId);

    // (a) un familiar con cuenta pero sin vínculo con ese perfil;
    // (b) un perfil que no existe; (c) un id que no son 24 hex.
    const ajeno = await del(base, devicePath(seniorId), auth(intrusa.token));
    const inexistente = await del(base, devicePath(UNKNOWN_OBJECT_ID), auth(dueña.token));
    const malFormado = await del(base, `${SENIORS}/no-es-un-id/device`, auth(dueña.token));

    for (const result of [ajeno, inexistente, malFormado]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');
    }
    // Byte a byte: los tres cuerpos son el mismo texto, no sólo el mismo mensaje.
    assert.equal(inexistente.text, ajeno.text);
    assert.equal(malFormado.text, ajeno.text);

    // Nada se desvinculó: el puerto del dispositivo no llegó a llamarse.
    assert.equal(harness.seniorDevice.unlinkCalls, 0);
    assert.equal(harness.seniorDevice.seniors.get(seniorId)?.linkStatus, 'LINKED');
    assert.equal(
      harness.seniorDevice.seniors.get(seniorId)?.sessionVersion,
      LINKED_SESSION_VERSION,
    );
  });
});

test('S6: sin sesión es 401 y con rol SENIOR es 403, sin tocar el dispositivo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    markLinked(harness, seniorId);

    const sinSesion = await del(base, devicePath(seniorId));
    assert.equal(sinSesion.status, 401, `cuerpo: ${sinSesion.text}`);
    assert.equal(errorEnvelope(sinSesion.json).code, 'UNAUTHORIZED');

    const seniorEmail = 'senior-de-prueba@example.com';
    harness.repo.users.set(seniorEmail, {
      id: 'senior-0000000000000001',
      email: seniorEmail,
      fullName: 'Rosa Pérez',
      role: 'SENIOR',
    });
    const seniorToken = jwt.sign(
      // `sv` es la versión de la CUENTA del adulto mayor (0 por default), no la
      // del dispositivo del perfil: el guard compara contra la cuenta.
      { sub: 'senior-0000000000000001', email: seniorEmail, role: 'SENIOR', sv: 0 },
      TEST_JWT_SECRET,
    );
    const conRolSenior = await del(base, devicePath(seniorId), auth(seniorToken));
    assert.equal(conRolSenior.status, 403, `cuerpo: ${conRolSenior.text}`);
    assert.equal(errorEnvelope(conRolSenior.json).code, 'FORBIDDEN');

    // El adulto mayor no puede desvincularse a sí mismo por esta ruta.
    assert.equal(harness.seniorDevice.unlinkCalls, 0);
    assert.equal(harness.seniorDevice.seniors.get(seniorId)?.linkStatus, 'LINKED');
  });
});
