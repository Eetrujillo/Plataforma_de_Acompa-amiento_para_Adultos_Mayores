/**
 * HU-012 / T3 — desvincular el dispositivo, por unidad (S2, S6, S8, S12-S13).
 *
 * El caso de uso `UnlinkSeniorDevice` tiene exactamente dos deberes y este
 * archivo los pina por separado:
 *
 * - la AUTORIZACIÓN, que vive en el slice seniors: perfil ajeno, inexistente
 *   o con un id mal formado responde el mismo `404 SENIOR_NOT_FOUND` sin
 *   `details` (S6/S14) y **sin tocar el puerto del dispositivo** — la escritura
 *   del slice `pairing` no puede ser el camino por el que se filtra un id;
 * - el EFECTO, delegado en el puerto: una escritura condicional que deja
 *   `linkStatus` en `PENDING` y sube `sessionVersion` (S2/S12/S13). Un perfil ya
 *   desvinculado responde `204` sin efectos nuevos (S8).
 *
 * El caso de uso no escribe el perfil: `linkStatus` lo escribe sólo el slice
 * `pairing`, y por eso el doble del repositorio de seniors se mira intacto. El
 * pin de persistencia real está en `pairingSeniorDevice.mongo.test.ts` y el de
 * HTTP en `unlinkSeniorDeviceApi.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AppError } from '../src/shared/errors/AppError.ts';
import { createOwnerLink } from '../src/modules/seniors/domain/seniorLink.ts';
import type { SeniorProfileRecord } from '../src/modules/seniors/domain/seniorProfile.ts';
import { UnlinkSeniorDevice } from '../src/modules/seniors/application/UnlinkSeniorDevice.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { InMemorySeniorDevice, InMemorySeniorRepository } from './support/seniorFakes.ts';

const SENIOR_ID = '507f1f77bcf86cd799439011';
const OWNER_ID = '507f1f77bcf86cd7994390aa';
/** Una sesión de familiar sin vínculo con este perfil. */
const STRANGER_ID = '507f1f77bcf86cd7994390bb';
/** Un id con forma de ObjectId que no es ningún perfil. */
const UNKNOWN_ID = '507f1f77bcf86cd7994390cc';
const MALFORMED_ID = 'no-es-un-id';
const CREATED_AT = new Date('2026-11-05T20:41:00.000Z');
/** El `sv` con el que el teléfono obtuvo su JWT en el canje. */
const LINKED_SESSION_VERSION = 2;

/**
 * Un perfil `LINKED` con su vínculo `ACTIVE` y el estado del dispositivo en el
 * doble del puerto: el punto de partida de un adulto mayor ya vinculado.
 */
function seeded(): { seniors: InMemorySeniorRepository; device: InMemorySeniorDevice } {
  const seniors = new InMemorySeniorRepository();
  const profile: SeniorProfileRecord = {
    id: SENIOR_ID,
    fullName: 'Rosa Pérez',
    timezone: 'America/Bogota',
    // El perfil LEÍDO como vinculado: el caso de uso no lo escribe.
    linkStatus: 'LINKED',
    createdAt: CREATED_AT,
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: ['hipertensión'],
    medications: ['losartán'],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+57 300 1234567' },
  };
  seniors.profiles.set(SENIOR_ID, profile);
  seniors.links.push(
    createOwnerLink({ seniorId: SENIOR_ID, caregiverId: OWNER_ID, createdAt: CREATED_AT }),
  );
  const device = new InMemorySeniorDevice();
  device.seed(SENIOR_ID, {
    linkStatus: 'LINKED',
    sessionVersion: LINKED_SESSION_VERSION,
  });
  return { seniors, device };
}

function useCase(deps: {
  seniors: InMemorySeniorRepository;
  device: InMemorySeniorDevice;
}): UnlinkSeniorDevice {
  return new UnlinkSeniorDevice({
    seniorRepository: deps.seniors,
    seniorDevice: deps.device,
  });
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

// ─── Efecto: una sola escritura condicional en el slice pairing ────────────

test('S2/S12/S13: desvincular deja el dispositivo PENDING y sube sessionVersion', async () => {
  const { seniors, device } = seeded();

  await useCase({ seniors, device }).execute({
    seniorId: SENIOR_ID,
    caregiverId: OWNER_ID,
  });

  // S13: el panel puede emitir un QR nuevo, porque la emisión exige PENDING.
  const state = device.seniors.get(SENIOR_ID);
  assert.equal(state?.linkStatus, 'PENDING');
  // S12: el `sv` viejo del teléfono deja de coincidir con el del documento.
  assert.equal(state?.sessionVersion, LINKED_SESSION_VERSION + 1);
  // Una sola escritura para los dos efectos: nunca dos.
  assert.equal(device.unlinkCalls, 1);
  assert.equal(device.unlinkWrites, 1);

  // S6/S10: el caso de uso no toca el perfil ni el vínculo del familiar — el
  // `linkStatus` del perfil lo escribe sólo el slice pairing.
  assert.equal(seniors.profiles.get(SENIOR_ID)?.linkStatus, 'LINKED');
  assert.equal(seniors.links.length, 1);
  assert.equal(seniors.links[0]?.status, 'ACTIVE');
  assert.equal(seniors.revokeWrites, 0);
});

test('S8: NOT_LINKED también es 204 y no escribe nada', async () => {
  const { seniors, device } = seeded();
  device.seed(SENIOR_ID, { linkStatus: 'PENDING', sessionVersion: LINKED_SESSION_VERSION });

  // No lanza: el perfil ya está desvinculado y el reintento es idempotente.
  await useCase({ seniors, device }).execute({
    seniorId: SENIOR_ID,
    caregiverId: OWNER_ID,
  });

  const state = device.seniors.get(SENIOR_ID);
  assert.equal(state?.linkStatus, 'PENDING');
  assert.equal(state?.sessionVersion, LINKED_SESSION_VERSION, 'sin efectos nuevos');
  assert.equal(device.unlinkWrites, 0, 'un perfil ya desvinculado no se reescribe');
});

// ─── Autorización: el 404 del slice y el puerto intacto ────────────────────

test('S6/S14: ajeno, inexistente y mal formado son el MISMO 404 sin tocar el puerto', async () => {
  const { seniors, device } = seeded();
  const unlink = useCase({ seniors, device });

  const ajeno = await captureError(() =>
    unlink.execute({ seniorId: SENIOR_ID, caregiverId: STRANGER_ID }),
  );
  const inexistente = await captureError(() =>
    unlink.execute({ seniorId: UNKNOWN_ID, caregiverId: OWNER_ID }),
  );
  const malformado = await captureError(() =>
    unlink.execute({ seniorId: MALFORMED_ID, caregiverId: OWNER_ID }),
  );

  for (const error of [ajeno, inexistente, malformado]) {
    assert.equal(error.statusCode, 404);
    assert.equal(error.code, 'SENIOR_NOT_FOUND');
    assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(error.details, undefined, 'el 404 no delata cuál de los casos fue');
  }
  // Byte a byte: ajeno, inexistente y mal formado son indistinguibles.
  assert.equal(envelope(inexistente), envelope(ajeno));
  assert.equal(envelope(malformado), envelope(ajeno));

  // Nada se desvinculó: el puerto del dispositivo no llegó a llamarse, así que
  // el teléfono del adulto mayor sigue con su sesión viva.
  assert.equal(device.unlinkCalls, 0);
  assert.equal(device.unlinkWrites, 0);
  assert.equal(device.seniors.get(SENIOR_ID)?.linkStatus, 'LINKED');
  assert.equal(device.seniors.get(SENIOR_ID)?.sessionVersion, LINKED_SESSION_VERSION);
});
