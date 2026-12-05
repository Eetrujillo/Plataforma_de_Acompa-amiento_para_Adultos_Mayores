/**
 * HU-012 / T2 — desvincular a un familiar por HTTP (S7-S10, S14).
 *
 * `DELETE /api/seniors/:id/caregivers/:caregiverId` del contrato de
 * `docs/seniors-api.md`: el `204` sin cuerpo, el `204` idempotente sobre lo ya
 * revocado, el `409 CURRENT_OWNER` que no escribe nada y las dos familias de
 * `404`.
 *
 * Criterio del archivo, el mismo de `caregiverInvitationApi.test.ts`: donde el
 * contrato promete que dos casos son indistinguibles se compara el cuerpo
 * SERIALIZADO completo, no el status ni el mensaje — una clave o un campo de
 * más filtraría la diferencia sin que una aserción más laxa lo note.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { createFamilyLink } from '../src/modules/seniors/domain/seniorLink.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  CAREGIVER_NOT_LINKED_MESSAGE,
  CURRENT_OWNER_MESSAGE,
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
 * `caregiverInvitationApi.test.ts`) y le da un id con forma de ObjectId.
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

function revokePath(seniorId: string, caregiverId: string): string {
  return `${SENIORS}/${seniorId}/caregivers/${caregiverId}`;
}

test('S7/S10: revocar responde 204 sin cuerpo, deja el vínculo y no toca el perfil', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, familiar.userId, dueña.userId);

    // La foto del perfil ANTES de revocar (S10: no cambia nada del perfil).
    const antes = await get(base, `${SENIORS}/${seniorId}`, auth(dueña.token));
    assert.equal(antes.status, 200, `cuerpo: ${antes.text}`);

    const revoked = await del(base, revokePath(seniorId, familiar.userId), auth(dueña.token));
    assert.equal(revoked.status, 204, `cuerpo: ${revoked.text}`);
    assert.equal(revoked.text, '', 'el 204 no lleva cuerpo');

    // Revocar es desactivar: los dos vínculos siguen en la colección.
    assert.equal(harness.seniorRepo.links.length, 2);
    const link = harness.seniorRepo.links.find(
      (candidate) => candidate.caregiverId === familiar.userId,
    );
    assert.ok(link !== undefined);
    assert.equal(link.status, 'REVOKED');
    // El documento conserva rol, invitador y fecha del alta.
    assert.equal(link.role, 'FAMILY');
    assert.equal(link.invitedBy, dueña.userId);
    assert.equal(link.createdAt, FIXED_NOW);

    // El revocado desaparece del listado (enumera sólo ACTIVE) y pierde el acceso.
    const caregivers = await get(base, `${SENIORS}/${seniorId}/caregivers`, auth(dueña.token));
    assert.equal(caregivers.status, 200, `cuerpo: ${caregivers.text}`);
    const listed = caregivers.json as { caregivers: { id: string }[] };
    assert.deepEqual(
      listed.caregivers.map((caregiver) => caregiver.id),
      [dueña.userId],
    );
    const sinAcceso = await get(base, `${SENIORS}/${seniorId}`, auth(familiar.token));
    assert.equal(sinAcceso.status, 404, `cuerpo: ${sinAcceso.text}`);
    assert.equal(errorEnvelope(sinAcceso.json).code, 'SENIOR_NOT_FOUND');

    // S10: el perfil y la ficha médica quedan idénticos para el otro familiar.
    const despues = await get(base, `${SENIORS}/${seniorId}`, auth(dueña.token));
    assert.equal(despues.status, 200, `cuerpo: ${despues.text}`);
    assert.equal(despues.text, antes.text, 'el perfil no cambia al revocar a un familiar');
    const ficha = await get(base, `${SENIORS}/${seniorId}/medical`, auth(dueña.token));
    assert.equal(ficha.status, 200, `cuerpo: ${ficha.text}`);
    assert.equal(harness.seniorRepo.profiles.size, 1, 'el perfil no se borra');
  });
});

test('S8: el segundo DELETE sobre lo ya revocado es 204 y no escribe de nuevo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, familiar.userId, dueña.userId);
    const path = revokePath(seniorId, familiar.userId);

    const primera = await del(base, path, auth(dueña.token));
    assert.equal(primera.status, 204, `cuerpo: ${primera.text}`);
    const segunda = await del(base, path, auth(dueña.token));
    assert.equal(segunda.status, 204, `cuerpo: ${segunda.text}`);
    assert.equal(segunda.text, '');

    // Sin efectos nuevos: una sola escritura de revocación y el registro intacto.
    assert.equal(harness.seniorRepo.revokeWrites, 1);
    assert.equal(harness.seniorRepo.links.length, 2);
  });
});

test('S9: revocar al OWNER es 409 CURRENT_OWNER; transferir la etiqueta y entonces sí revocarlo es 204', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, familiar.userId, dueña.userId);
    const writesBefore = harness.seniorRepo.revokeWrites;

    // (1) El principal no se revoca: 409 del contrato y CERO escrituras.
    const negada = await del(base, revokePath(seniorId, dueña.userId), auth(dueña.token));
    assert.equal(negada.status, 409, `cuerpo: ${negada.text}`);
    assert.equal(errorEnvelope(negada.json).code, 'CURRENT_OWNER');
    assert.equal(errorEnvelope(negada.json).message, CURRENT_OWNER_MESSAGE);
    assert.equal(harness.seniorRepo.revokeWrites, writesBefore);
    // El perfil sigue administrable: su vínculo `ACTIVE` sigue ahí.
    const detalle = await get(base, `${SENIORS}/${seniorId}`, auth(dueña.token));
    assert.equal(detalle.status, 200, `cuerpo: ${detalle.text}`);

    // (2) Se transfiere la etiqueta: el principal pasa a ser el familiar.
    const asignado = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: familiar.userId },
      auth(dueña.token),
    );
    assert.equal(asignado.status, 200, `cuerpo: ${asignado.text}`);

    // (3) El que era principal ya es `FAMILY`: su propia revocación es 204.
    const revocada = await del(base, revokePath(seniorId, dueña.userId), auth(familiar.token));
    assert.equal(revocada.status, 204, `cuerpo: ${revocada.text}`);
    assert.equal(revocada.text, '');
    assert.equal(harness.seniorRepo.revokeWrites, writesBefore + 1);
    // El nuevo principal sigue activo: el perfil nunca quedó sin vínculos.
    const vigente = await get(base, `${SENIORS}/${seniorId}`, auth(familiar.token));
    assert.equal(vigente.status, 200, `cuerpo: ${vigente.text}`);
  });
});

test('S14: un FAMILY revoca a otro FAMILY: el rol es una etiqueta, no un privilegio', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const otra = await seedCaregiver(harness, base, 'otra@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, familiar.userId, dueña.userId);
    linkFamily(harness, seniorId, otra.userId, dueña.userId);

    // `otra` no es principal y aun así revoca: la etiqueta no da privilegios.
    const revoked = await del(base, revokePath(seniorId, familiar.userId), auth(otra.token));
    assert.equal(revoked.status, 204, `cuerpo: ${revoked.text}`);

    const sinAcceso = await get(base, `${SENIORS}/${seniorId}`, auth(familiar.token));
    assert.equal(sinAcceso.status, 404, `cuerpo: ${sinAcceso.text}`);
    assert.equal(harness.seniorRepo.links.length, 3);
  });
});

test('S7/S14: el perfil ajeno, inexistente o mal formado es el MISMO 404 SENIOR_NOT_FOUND', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const ajena = await seedCaregiver(harness, base, 'ajena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, ajena.userId, dueña.userId);
    const writesBefore = harness.seniorRepo.revokeWrites;

    // (a) un familiar de OTRO perfil; (b) un perfil inexistente; (c) un id sin forma.
    const ajeno = await del(base, revokePath(seniorId, dueña.userId), auth(
      (await seedCaregiver(harness, base, 'intrusa@example.com')).token,
    ));
    const inexistente = await del(
      base,
      revokePath(UNKNOWN_OBJECT_ID, dueña.userId),
      auth(dueña.token),
    );
    const malFormado = await del(
      base,
      `${SENIORS}/no-es-un-id/caregivers/${dueña.userId}`,
      auth(dueña.token),
    );
    // Sin sesión es el 401 del guard, no un 404: la sesión va primero.
    const sinSesion = await del(base, revokePath(seniorId, ajena.userId));
    assert.equal(sinSesion.status, 401, `cuerpo: ${sinSesion.text}`);
    assert.equal(errorEnvelope(sinSesion.json).code, 'UNAUTHORIZED');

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

    // Nada se revocó: el perfil sigue igual para sus familiares.
    assert.equal(harness.seniorRepo.revokeWrites, writesBefore);
    const detalle = await get(base, `${SENIORS}/${seniorId}`, auth(dueña.token));
    assert.equal(detalle.status, 200, `cuerpo: ${detalle.text}`);
  });
});

test('S8: un caregiverId sin vínculo o mal formado es el MISMO 404 NOT_FOUND', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar@example.com');
    const ajena = await seedCaregiver(harness, base, 'ajena@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkFamily(harness, seniorId, familiar.userId, dueña.userId);
    const writesBefore = harness.seniorRepo.revokeWrites;

    // (a) un familiar con cuenta pero sin vínculo con ESTE perfil;
    // (b) un id con forma de ObjectId que nunca fue vínculo;
    // (c) un id que no son 24 hex (no llega al driver).
    const sinVinculo = await del(base, revokePath(seniorId, ajena.userId), auth(dueña.token));
    const desconocido = await del(
      base,
      revokePath(seniorId, UNKNOWN_OBJECT_ID),
      auth(dueña.token),
    );
    const malFormado = await del(
      base,
      `${SENIORS}/${seniorId}/caregivers/no-es-un-id`,
      auth(dueña.token),
    );

    for (const result of [sinVinculo, desconocido, malFormado]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'NOT_FOUND');
      assert.equal(envelope.message, CAREGIVER_NOT_LINKED_MESSAGE);
      assert.equal(envelope.details, undefined);
    }
    assert.equal(desconocido.text, sinVinculo.text);
    assert.equal(malFormado.text, sinVinculo.text);

    // El `NOT_FOUND` de estos tres SÍ es distinguible del `SENIOR_NOT_FOUND`:
    // son dos códigos distintos a propósito (S8), no un mismo 404 mudo.
    assert.notEqual(
      errorEnvelope(sinVinculo.json).code,
      errorEnvelope(
        (await del(base, revokePath(UNKNOWN_OBJECT_ID, dueña.token), auth(dueña.token))).json,
      ).code,
    );

    assert.equal(harness.seniorRepo.revokeWrites, writesBefore);
    // El vínculo real del familiar sigue activo pese a los intentos.
    const detalle = await get(base, `${SENIORS}/${seniorId}`, auth(familiar.token));
    assert.equal(detalle.status, 200, `cuerpo: ${detalle.text}`);
  });
});

test('S14: con una sesión de rol SENIOR la revocación es 403 FORBIDDEN', async () => {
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

    const result = await del(base, revokePath(seniorId, dueña.userId), auth(seniorToken));
    assert.equal(result.status, 403, `cuerpo: ${result.text}`);
    assert.equal(errorEnvelope(result.json).code, 'FORBIDDEN');
  });
});

/** Invita por HTTP y devuelve el token en claro que viajó en el correo (S4 de HU-011). */
async function inviteToken(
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
  const plain = new URL(sent.link).searchParams.get('token');
  assert.ok(plain !== null, 'el enlace del correo lleva el token');
  return plain;
}

/**
 * HU-012/S4/S11 de punta a punta por HTTP: revocar corta el acceso en el acto y
 * el mismo par sólo vuelve por la aceptación de una invitación nueva.
 */
test('S4/S11: revocar, reinvitar y aceptar devuelve el acceso al mismo familiar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-circulo@example.com');
    const familiar = await seedCaregiver(harness, base, 'familiar-circulo@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // El primer vínculo nace como en HU-011: invitación real y aceptación real.
    const primerToken = await inviteToken(harness, base, seniorId, dueña.token, familiar.email);
    const aceptada = await post(
      base,
      '/api/invitations/accept',
      { token: primerToken },
      auth(familiar.token),
    );
    assert.equal(aceptada.status, 201, `cuerpo: ${aceptada.text}`);

    const revocada = await del(base, revokePath(seniorId, familiar.userId), auth(dueña.token));
    assert.equal(revocada.status, 204, `cuerpo: ${revocada.text}`);

    // S4: el acceso del anterior queda cortado en el acto, con el 404 del slice.
    const sinAcceso = await get(base, `${SENIORS}/${seniorId}`, auth(familiar.token));
    assert.equal(sinAcceso.status, 404, `cuerpo: ${sinAcceso.text}`);
    assert.equal(errorEnvelope(sinAcceso.json).code, 'SENIOR_NOT_FOUND');

    // S11: el mismo par vuelve, y sólo por el acto que puede devolverlo.
    const segundoToken = await inviteToken(harness, base, seniorId, dueña.token, familiar.email);
    const vuelta = await post(
      base,
      '/api/invitations/accept',
      { token: segundoToken },
      auth(familiar.token),
    );
    assert.equal(vuelta.status, 201, `cuerpo: ${vuelta.text}`);
    const cuerpo = vuelta.json as { link: { role: string; seniorId: string } };
    assert.equal(cuerpo.link.seniorId, seniorId);
    assert.equal(cuerpo.link.role, 'FAMILY');

    // Y el perfil vuelve a estar a su alcance: el acceso volvió de verdad.
    const conAcceso = await get(base, `${SENIORS}/${seniorId}`, auth(familiar.token));
    assert.equal(conAcceso.status, 200, `cuerpo: ${conAcceso.text}`);
  });
});
