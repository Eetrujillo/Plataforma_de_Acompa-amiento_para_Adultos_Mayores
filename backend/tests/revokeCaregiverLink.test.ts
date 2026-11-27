/**
 * HU-012 / T2 — revocar el vínculo de un familiar, por unidad (S7-S10, S14).
 *
 * Dos capas:
 * - la **regla del `OWNER`** (S9): el principal no se revoca, se transfiere;
 * - el **contrato del puerto** `revokeCaregiverLink` y el caso de uso
 *   `RevokeCaregiverLink`, afirmados contra el doble en memoria que espeja al
 *   adaptador Mongoose.
 *
 * Los pines de persistencia real están en `seniorRepository.mongo.test.ts` y
 * los de HTTP en `revokeCaregiverLinkApi.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AppError } from '../src/shared/errors/AppError.ts';
import {
  canCaregiverAccessSenior,
  createFamilyLink,
  createOwnerLink,
} from '../src/modules/seniors/domain/seniorLink.ts';
import type { SeniorLinkRecord } from '../src/modules/seniors/domain/seniorLink.ts';
import type { SeniorProfileRecord } from '../src/modules/seniors/domain/seniorProfile.ts';
import { RevokeCaregiverLink } from '../src/modules/seniors/application/RevokeCaregiverLink.ts';
import {
  CAREGIVER_NOT_LINKED_MESSAGE,
  CURRENT_OWNER_MESSAGE,
} from '../src/modules/seniors/application/invitationMessages.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { InMemorySeniorRepository } from './support/seniorFakes.ts';

const SENIOR_ID = '507f1f77bcf86cd799439011';
const OWNER_ID = '507f1f77bcf86cd7994390aa';
const FAMILY_ID = '507f1f77bcf86cd7994390bb';
/** Un id con forma de ObjectId que no es ningún vínculo del perfil. */
const UNLINKED_ID = '507f1f77bcf86cd7994390cc';
/** Una sesión de familiar que no tiene vínculo con este perfil. */
const STRANGER_ID = '507f1f77bcf86cd7994390dd';
const MALFORMED_ID = 'no-es-un-id';
const CREATED_AT = new Date('2026-11-05T20:41:00.000Z');

function seniorRecord(): SeniorProfileRecord {
  return {
    id: SENIOR_ID,
    fullName: 'Rosa Pérez',
    timezone: 'America/Bogota',
    linkStatus: 'PENDING',
    createdAt: CREATED_AT,
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: ['hipertensión'],
    medications: ['losartán'],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+57 300 1234567' },
  };
}

/** Un perfil con N familiares activos: el OWNER del alta y un FAMILY invitado. */
function seededSeniors(extraFamilyIds: readonly string[] = []): InMemorySeniorRepository {
  const seniors = new InMemorySeniorRepository();
  seniors.profiles.set(SENIOR_ID, seniorRecord());
  // La colección `users` de la que el listado toma el nombre.
  seniors.caregiverNames.set(OWNER_ID, 'Esteban Trujillo');
  seniors.caregiverNames.set(FAMILY_ID, 'Ana Pérez');
  seniors.links.push(
    createOwnerLink({ seniorId: SENIOR_ID, caregiverId: OWNER_ID, createdAt: CREATED_AT }),
    createFamilyLink({
      seniorId: SENIOR_ID,
      caregiverId: FAMILY_ID,
      invitedBy: OWNER_ID,
      createdAt: CREATED_AT,
    }),
    ...extraFamilyIds.map((caregiverId) =>
      createFamilyLink({
        seniorId: SENIOR_ID,
        caregiverId,
        invitedBy: OWNER_ID,
        createdAt: CREATED_AT,
      }),
    ),
  );
  return seniors;
}

/** El sobre del error tal como el cliente lo compara: byte a byte. */
function envelope(error: AppError): string {
  return JSON.stringify({
    statusCode: error.statusCode,
    code: error.code,
    message: error.message,
    details: error.details ?? null,
  });
}

async function captureError(operation: () => Promise<unknown>): Promise<AppError> {
  try {
    await operation();
  } catch (error: unknown) {
    assert.ok(error instanceof AppError, 'el caso de uso debe responder un AppError');
    return error;
  }
  assert.fail('se esperaba un error y la operación resolvió');
}

function linkOf(seniors: InMemorySeniorRepository, caregiverId: string): SeniorLinkRecord {
  const link = seniors.links.find(
    (candidate) => candidate.seniorId === SENIOR_ID && candidate.caregiverId === caregiverId,
  );
  assert.ok(link !== undefined, `falta el vínculo de ${caregiverId}`);
  return link;
}

// ─── Puerto: el contrato del adaptador, contra el doble en memoria ─────────

test('S7/S10: revokeCaregiverLink desactiva el par y el documento sigue existiendo', async () => {
  const seniors = seededSeniors();

  const outcome = await seniors.revokeCaregiverLink(SENIOR_ID, FAMILY_ID);

  assert.equal(outcome, 'REVOKED');
  // Nada se borra: los dos vínculos siguen ahí y sólo cambió el estado del par.
  assert.equal(seniors.links.length, 2);
  const revoked = linkOf(seniors, FAMILY_ID);
  assert.equal(revoked.status, 'REVOKED');
  assert.equal(revoked.role, 'FAMILY');
  assert.equal(revoked.invitedBy, OWNER_ID);
  assert.equal(revoked.createdAt, CREATED_AT);
  assert.equal(linkOf(seniors, OWNER_ID).status, 'ACTIVE');

  // El revocado ya no autoriza ni figura en el listado de familiares.
  assert.equal(await seniors.findSeniorForCaregiver(SENIOR_ID, FAMILY_ID), null);
  assert.deepEqual(
    (await seniors.listCaregiversOfSenior(SENIOR_ID)).map((caregiver) => caregiver.id),
    [OWNER_ID],
  );
  // El perfil no se tocó: sigue accesible para el otro familiar.
  assert.equal((await seniors.findSeniorForCaregiver(SENIOR_ID, OWNER_ID))?.linkStatus, 'PENDING');
});

test('S8: revocar lo ya revocado devuelve ALREADY_REVOKED sin escribir de nuevo', async () => {
  const seniors = seededSeniors();

  assert.equal(await seniors.revokeCaregiverLink(SENIOR_ID, FAMILY_ID), 'REVOKED');
  assert.equal(await seniors.revokeCaregiverLink(SENIOR_ID, FAMILY_ID), 'ALREADY_REVOKED');

  // Una sola escritura para dos pedidos, y el vínculo sigue existiendo.
  assert.equal(seniors.revokeWrites, 1);
  assert.equal(seniors.links.length, 2);
  assert.equal(linkOf(seniors, FAMILY_ID).status, 'REVOKED');
});

test('S9: el OWNER activo no se revoca y no escribe nada (CURRENT_OWNER)', async () => {
  const seniors = seededSeniors();

  assert.equal(await seniors.revokeCaregiverLink(SENIOR_ID, OWNER_ID), 'CURRENT_OWNER');
  // La negativa no escribe: el principal sigue `ACTIVE` y sigue autorizando.
  assert.equal(seniors.revokeWrites, 0);
  assert.equal(linkOf(seniors, OWNER_ID).status, 'ACTIVE');
  assert.equal(linkOf(seniors, OWNER_ID).role, 'OWNER');
  assert.equal(canCaregiverAccessSenior(seniors.links, OWNER_ID), true);
  // Y el FAMILY del mismo perfil se revoca igual, sin tocar al principal.
  assert.equal(await seniors.revokeCaregiverLink(SENIOR_ID, FAMILY_ID), 'REVOKED');
  assert.equal(seniors.revokeWrites, 1);
  assert.equal(linkOf(seniors, OWNER_ID).status, 'ACTIVE');
});

test('S8: sin vínculo con el perfil, o con un id mal formado, devuelve NOT_LINKED', async () => {
  const seniors = seededSeniors();

  assert.equal(await seniors.revokeCaregiverLink(SENIOR_ID, UNLINKED_ID), 'NOT_LINKED');
  assert.equal(await seniors.revokeCaregiverLink(SENIOR_ID, MALFORMED_ID), 'NOT_LINKED');
  assert.equal(await seniors.revokeCaregiverLink(MALFORMED_ID, FAMILY_ID), 'NOT_LINKED');
  // Los dos vínculos del perfil quedaron intactos.
  assert.equal(seniors.revokeWrites, 0);
  assert.equal(linkOf(seniors, FAMILY_ID).status, 'ACTIVE');
});

// ─── Caso de uso: los códigos del contrato ─────────────────────────────────

test('S7: el caso de uso revoca el vínculo de un familiar vinculado', async () => {
  const seniors = seededSeniors();
  const revoke = new RevokeCaregiverLink({ seniorRepository: seniors });

  await revoke.execute({
    seniorId: SENIOR_ID,
    caregiverId: OWNER_ID,
    targetCaregiverId: FAMILY_ID,
  });

  assert.equal(linkOf(seniors, FAMILY_ID).status, 'REVOKED');
  // Revocar al otro no toca el vínculo de quien pide.
  assert.equal(linkOf(seniors, OWNER_ID).status, 'ACTIVE');
});

test('S8: el caso de uso es idempotente y no vuelve a escribir', async () => {
  const seniors = seededSeniors();
  const revoke = new RevokeCaregiverLink({ seniorRepository: seniors });
  const command = {
    seniorId: SENIOR_ID,
    caregiverId: OWNER_ID,
    targetCaregiverId: FAMILY_ID,
  };

  await revoke.execute(command);
  await revoke.execute(command);

  assert.equal(seniors.revokeWrites, 1);
  assert.equal(linkOf(seniors, FAMILY_ID).status, 'REVOKED');
});

test('S14: quien pide sin vínculo recibe el mismo 404 SENIOR_NOT_FOUND', async () => {
  const seniors = seededSeniors();
  const revoke = new RevokeCaregiverLink({ seniorRepository: seniors });

  const ajeno = await captureError(() =>
    revoke.execute({
      seniorId: SENIOR_ID,
      caregiverId: STRANGER_ID,
      targetCaregiverId: FAMILY_ID,
    }),
  );
  const malformado = await captureError(() =>
    revoke.execute({
      seniorId: 'no-es-un-id',
      caregiverId: OWNER_ID,
      targetCaregiverId: FAMILY_ID,
    }),
  );
  const inexistente = await captureError(() =>
    revoke.execute({
      seniorId: UNLINKED_ID,
      caregiverId: OWNER_ID,
      targetCaregiverId: FAMILY_ID,
    }),
  );

  for (const error of [ajeno, malformado, inexistente]) {
    assert.equal(error.statusCode, 404);
    assert.equal(error.code, 'SENIOR_NOT_FOUND');
    assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(error.details, undefined, 'el 404 no delata cuál de los casos fue');
  }
  // Byte a byte: ajeno, mal formado e inexistente son indistinguibles.
  assert.equal(envelope(malformado), envelope(ajeno));
  assert.equal(envelope(inexistente), envelope(ajeno));
  // Nada se escribió.
  assert.equal(seniors.revokeWrites, 0);
});

test('S8: un caregiverId sin vínculo, o mal formado, es 404 NOT_FOUND', async () => {
  const seniors = seededSeniors();
  const revoke = new RevokeCaregiverLink({ seniorRepository: seniors });

  const sinVinculo = await captureError(() =>
    revoke.execute({
      seniorId: SENIOR_ID,
      caregiverId: OWNER_ID,
      targetCaregiverId: UNLINKED_ID,
    }),
  );
  const malformado = await captureError(() =>
    revoke.execute({
      seniorId: SENIOR_ID,
      caregiverId: OWNER_ID,
      targetCaregiverId: MALFORMED_ID,
    }),
  );

  for (const error of [sinVinculo, malformado]) {
    assert.equal(error.statusCode, 404);
    assert.equal(error.code, 'NOT_FOUND');
    assert.equal(error.message, CAREGIVER_NOT_LINKED_MESSAGE);
    assert.equal(error.details, undefined);
  }
  // El id mal formado no llega al adaptador: no hay escritura que fallar.
  assert.equal(envelope(malformado), envelope(sinVinculo));
  assert.equal(seniors.revokeWrites, 0);
});

test('S9: el caso de uso responde 409 CURRENT_OWNER sin escribir nada', async () => {
  const seniors = seededSeniors();
  const revoke = new RevokeCaregiverLink({ seniorRepository: seniors });
  await revoke.execute({
    seniorId: SENIOR_ID,
    caregiverId: OWNER_ID,
    targetCaregiverId: FAMILY_ID,
  });

  const owner = await captureError(() =>
    revoke.execute({
      seniorId: SENIOR_ID,
      caregiverId: OWNER_ID,
      targetCaregiverId: OWNER_ID,
    }),
  );

  assert.equal(owner.statusCode, 409);
  assert.equal(owner.code, 'CURRENT_OWNER');
  assert.equal(owner.message, CURRENT_OWNER_MESSAGE);
  assert.equal(owner.details, undefined);
  // Sólo la revocación anterior escribió: el 409 no dejó rastro.
  assert.equal(seniors.revokeWrites, 1);
  assert.equal(linkOf(seniors, OWNER_ID).status, 'ACTIVE');
});
