/**
 * HU-017/T2 — reabrir las decisiones al reasignar el cuidador de confianza
 * (S5, S15, S16).
 *
 * `PUT /api/seniors/:id/primary-caregiver` del contrato de `docs/seniors-api.md`
 * contra el servidor Express REAL del arnés (`makeHarness`): el reloj inyectable,
 * el doble del repositorio de actividades y el adaptador REAL del puerto de
 * reapertura sobre ese doble. Cada test dice qué `S#` pina y afirma TODOS los
 * efectos observables: el status, el cuerpo, el estado persistido ocurrencia por
 * ocurrencia, el total de documentos y el contador de escrituras del doble.
 *
 * - S15: al reasignar, lo NO retirado de hoy en adelante vuelve a
 *   `PENDING_APPROVAL` y pierde `approvedBy`/`approvedAt`; lo de días anteriores
 *   queda intacto, campo por campo.
 * - S5: «deja las actividades en "por aprobar", no las borra» — el total de
 *   documentos no cambia.
 * - S16: desvincular al de confianza sigue siendo `409 CURRENT_OWNER` y no
 *   dispara ninguna reapertura: el único camino real es transferir la etiqueta
 *   primero.
 *
 * La persistencia real del `$unset` vive en `activityApprovalReset.mongo.test.ts`
 * —no se duplica acá— y el dominio puro, en `activityApprovalReset.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CAREGIVER_NOT_LINKED_MESSAGE,
  CURRENT_OWNER_MESSAGE,
} from '../src/modules/seniors/application/invitationMessages.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import type { ActivityStatus } from '../src/modules/activities/domain/activity.ts';
import {
  FIXED_NOW,
  VALID_BODY,
  del,
  errorEnvelope,
  makeHarness,
  post,
  put,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
/** Las 07:00 del jueves 12 de marzo de 2026 en Bogotá: el «hoy» del reset. */
const NOW = new Date('2026-03-12T12:00:00.000Z');
/** Lo que el registro de S4 guardó cuando esas ocurrencias se decidieron. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');
/** El retiro de HU-016 de la ocurrencia futura: tampoco se mueve. */
const DELETED_AT = new Date('2026-03-10T18:00:00.000Z');
/** Un id con forma de ObjectId que no es ningún vínculo. */
const UNKNOWN_CAREGIVER = '507f1f77bcf86cd799439099';

const PROFILE_BODY = {
  fullName: 'Rosa Pérez',
  timezone: BOGOTA,
  bloodType: 'O+',
  allergies: ['penicilina'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

let activityIdCounter = 0;
function nextActivityId(): string {
  activityIdCounter += 1;
  return `507f1f77bcf86cd79943${String(activityIdCounter).padStart(4, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface CaregiverSession {
  token: string;
  userId: string;
  email: string;
}

/** Registra, verifica y loguea un familiar por HTTP real, con id de ObjectId. */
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

/** Da de alta un perfil por HTTP: quien lo crea queda `OWNER` (el de confianza). */
async function createSenior(harness: Harness, base: string, token: string): Promise<string> {
  const created = await post(base, SENIORS, PROFILE_BODY, auth(token));
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  const seniorId = (created.json as { id: string }).id;
  // El alta ya deja el vínculo `OWNER` en el doble; el perfil sembrado lo usa
  // además para que un `SENIOR` inexistente no aparezca por accidente.
  assert.ok(harness.seniorRepo.profiles.has(seniorId.toLowerCase()));
  return seniorId;
}

/** Vincula a un familiar `ACTIVE` sin pasar por la invitación (el estado post-aceptación). */
function linkCaregiver(
  harness: Harness,
  seniorId: string,
  caregiverId: string,
  role: 'OWNER' | 'FAMILY',
): void {
  harness.seniorRepo.links.push({
    seniorId,
    caregiverId,
    role,
    status: 'ACTIVE',
    invitedBy: null,
    createdAt: FIXED_NOW,
  });
}

/** Una ocurrencia persistida como la dejaría su caso de uso de origen. */
function seedOccurrence(
  harness: Harness,
  options: {
    seniorId: string;
    createdBy: string;
    day: string;
    status: ActivityStatus;
    approvedBy?: string;
    deletedAt?: Date;
  },
): string {
  const scheduledAt = resolveScheduledAt(`${options.day}T08:30`, BOGOTA);
  assert.ok(scheduledAt !== null, `la hora de pared ${options.day}T08:30 debería existir`);
  const id = nextActivityId();
  const decided = options.status !== 'PENDING_APPROVAL';
  harness.activityRepo.seed({
    id,
    seniorId: options.seniorId,
    title: 'Caminata matutina',
    scheduledAt,
    timezone: BOGOTA,
    status: options.status,
    createdBy: options.createdBy,
    createdAt: FIXED_NOW,
    updatedAt: decided ? DECIDED_AT : FIXED_NOW,
    ...(decided
      ? { approvedBy: options.approvedBy ?? options.createdBy, approvedAt: DECIDED_AT }
      : {}),
    ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
  });
  return id;
}

interface PersistedActivity {
  status: string;
  approvedBy?: string;
  approvedAt?: Date;
  deletedAt?: Date;
  updatedAt: Date;
}

function persisted(harness: Harness, id: string): PersistedActivity {
  const record = harness.activityRepo.activities.find((activity) => activity.id === id);
  assert.ok(record !== undefined, `la ocurrencia ${id} debería seguir en el repositorio`);
  return record;
}

// ─── S5/S15: la reapertura de hoy en adelante ─────────────────────────────

test('S5/S15: reasignar reabre lo decidido de hoy en adelante y conserva el pasado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-reset@example.com');
    const cuñada = await seedCaregiver(harness, base, 'cunada-reset@example.com');
    const seniorId = await createSenior(harness, base, dueña.token);
    linkCaregiver(harness, seniorId, cuñada.userId, 'FAMILY');

    // Cinco ocurrencias: dos del pasado aprobadas, una de HOY aprobada por el
    // adulto mayor, una futura rechazada y una futura retirada y decidida.
    const pasado10 = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-10',
      status: 'APPROVED',
    });
    const pasado11 = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-11',
      status: 'APPROVED',
    });
    const hoy = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-12',
      status: 'APPROVED',
      approvedBy: seniorId,
    });
    const futuraRechazada = seedOccurrence(harness, {
      seniorId,
      createdBy: cuñada.userId,
      day: '2026-03-13',
      status: 'REJECTED',
    });
    const futuraRetirada = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-14',
      status: 'APPROVED',
      deletedAt: DELETED_AT,
    });

    // El estado del pasado y de la retirada ANTES: es lo que no se toca.
    const pasadoAntes = [pasado10, pasado11].map((id) => persisted(harness, id));
    const retiradaAntes = persisted(harness, futuraRetirada);
    const totalAntes = harness.activityRepo.activities.length;

    harness.clock.now = NOW;
    const assigned = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: cuñada.userId },
      auth(dueña.token),
    );

    // S20 de HU-011: la etiqueta se transfiere y la respuesta no cambia.
    assert.equal(assigned.status, 200, `cuerpo: ${assigned.text}`);
    assert.deepEqual(assigned.json, { primaryCaregiverId: cuñada.userId });
    assert.equal(
      harness.seniorRepo.links.find((link) => link.caregiverId === cuñada.userId)?.role,
      'OWNER',
    );

    // S15: lo de HOY y de adelante vuelve a por aprobar, sin registro de autor.
    for (const [label, id] of [
      ['hoy', hoy],
      ['futura rechazada', futuraRechazada],
    ] as const) {
      const after = persisted(harness, id);
      assert.equal(after.status, 'PENDING_APPROVAL', `status de ${label}`);
      assert.equal(after.approvedBy, undefined, `approvedBy de ${label}`);
      assert.equal(after.approvedAt, undefined, `approvedAt de ${label}`);
      // El sello es el reloj del servidor, leído una sola vez en el camino exitoso.
      assert.equal(after.updatedAt.toISOString(), NOW.toISOString(), `updatedAt de ${label}`);
    }

    // S15: los días anteriores son historial y quedan campo por campo iguales.
    for (const [index, id] of [pasado10, pasado11].entries()) {
      const antes = pasadoAntes[index];
      assert.ok(antes !== undefined);
      const after = persisted(harness, id);
      assert.equal(after.status, antes.status, `status del pasado ${index}`);
      assert.equal(after.approvedBy, antes.approvedBy, `approvedBy del pasado ${index}`);
      assert.equal(after.approvedAt?.toISOString(), antes.approvedAt?.toISOString());
      assert.equal(after.updatedAt.toISOString(), antes.updatedAt.toISOString());
    }

    // S5: la retirada Conserva su decisión, su autor y su marca de retiro.
    const retiradaDespues = persisted(harness, futuraRetirada);
    assert.equal(retiradaDespues.status, retiradaAntes.status);
    assert.equal(retiradaDespues.approvedBy, retiradaAntes.approvedBy);
    assert.equal(retiradaDespues.deletedAt?.toISOString(), DELETED_AT.toISOString());
    assert.equal(retiradaDespues.updatedAt.toISOString(), retiradaAntes.updatedAt.toISOString());

    // S5: reabrir no borra nada — el total de documentos no cambia.
    assert.equal(harness.activityRepo.activities.length, totalAntes);
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.id).sort(),
      [pasado10, pasado11, hoy, futuraRechazada, futuraRetirada].sort(),
    );

    // Una sola lectura de lo decidido y una sola escritura de reapertura.
    assert.equal(harness.activityRepo.resetCalls, 1);
  });
});

// ─── S15: el reintento de la misma designación no reabre ─────────────────

test('S15: reasignar al mismo cuidador de confianza no reabre lo ya decidido', async () => {
  // Un reintento del cliente —`PUT` con el que YA es el `OWNER`— no es un cambio
  // de cuidador de confianza: la etiqueta no se mueve y reabrir destruiría el
  // registro de S4 sin que nadie haya cambiado de designación. La reapertura
  // acompaña un CAMBIO de cuidador de confianza, no un pedido idempotente.
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-idem@example.com');
    const seniorId = await createSenior(harness, base, dueña.token);
    const hoy = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-12',
      status: 'APPROVED',
      approvedBy: seniorId,
    });
    const manana = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-13',
      status: 'REJECTED',
    });
    const antes = [hoy, manana].map((id) => persisted(harness, id));
    const totalAntes = harness.activityRepo.activities.length;

    harness.clock.now = NOW;
    const again = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: dueña.userId },
      auth(dueña.token),
    );

    // El mismo `200 { primaryCaregiverId }` de siempre: la ruta es idempotente.
    assert.equal(again.status, 200, `cuerpo: ${again.text}`);
    assert.deepEqual(again.json, { primaryCaregiverId: dueña.userId });
    assert.equal(
      harness.seniorRepo.links.find((link) => link.caregiverId === dueña.userId)?.role,
      'OWNER',
    );

    // S4: la decisión y su autor siguen intactos, campo por campo.
    for (const [index, id] of [hoy, manana].entries()) {
      const previo = antes[index];
      assert.ok(previo !== undefined);
      const after = persisted(harness, id);
      assert.equal(after.status, previo.status, `status de la ocurrencia ${index}`);
      assert.equal(after.approvedBy, previo.approvedBy, `approvedBy de la ocurrencia ${index}`);
      assert.equal(
        after.approvedAt?.toISOString(),
        previo.approvedAt?.toISOString(),
        `approvedAt de la ocurrencia ${index}`,
      );
      assert.equal(
        after.updatedAt.toISOString(),
        previo.updatedAt.toISOString(),
        `updatedAt de la ocurrencia ${index}`,
      );
    }

    // Ni una escritura de reapertura, y UNA sola lectura del rol: la que decide
    // si la etiqueta se movió.
    assert.equal(harness.activityRepo.resetCalls, 0);
    assert.equal(harness.seniorRepo.findRoleCalls, 1);
    // S5: reabrir o no, nada se borra.
    assert.equal(harness.activityRepo.activities.length, totalAntes);
  });
});

test('S15: un 404 de la reasignación no reabre nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-404@example.com');
    const seniorId = await createSenior(harness, base, dueña.token);
    const decidida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-12',
      status: 'APPROVED',
    });
    const antes = persisted(harness, decidida);

    harness.clock.now = NOW;
    const failed = await put(
      base,
      `${SENIORS}/${seniorId}/primary-caregiver`,
      { caregiverId: UNKNOWN_CAREGIVER },
      auth(dueña.token),
    );

    // El 404 del slice, sin reset: la etiqueta no se movió.
    assert.equal(failed.status, 404, `cuerpo: ${failed.text}`);
    assert.equal(errorEnvelope(failed.json).code, 'NOT_FOUND');
    assert.equal(errorEnvelope(failed.json).message, CAREGIVER_NOT_LINKED_MESSAGE);
    assert.equal(harness.activityRepo.resetCalls, 0);
    const after = persisted(harness, decidida);
    assert.equal(after.status, antes.status);
    assert.equal(after.approvedBy, antes.approvedBy);
    assert.equal(after.approvedAt?.toISOString(), antes.approvedAt?.toISOString());
    assert.equal(after.updatedAt.toISOString(), antes.updatedAt.toISOString());
    // Y la etiqueta sigue donde estaba: el principal es quien creó el perfil.
    assert.equal(
      harness.seniorRepo.links.find((link) => link.caregiverId === dueña.userId)?.role,
      'OWNER',
    );
  });
});

// ─── S16: la revocación no dispara ninguna reapertura ─────────────────────

test('S16: desvincular al de confianza sigue siendo 409 y no toca ninguna actividad', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-s16@example.com');
    const seniorId = await createSenior(harness, base, dueña.token);
    const hoy = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-12',
      status: 'APPROVED',
    });
    const manana = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      day: '2026-03-13',
      status: 'REJECTED',
    });
    const antes = [hoy, manana].map((id) => persisted(harness, id));

    harness.clock.now = NOW;
    const denied = await del(base, `${SENIORS}/${seniorId}/caregivers/${dueña.userId}`, auth(dueña.token));

    // S9 de HU-012: el `OWNER` no se revoca; la etiqueta se transfiere primero.
    assert.equal(denied.status, 409, `cuerpo: ${denied.text}`);
    assert.equal(errorEnvelope(denied.json).code, 'CURRENT_OWNER');
    assert.equal(errorEnvelope(denied.json).message, CURRENT_OWNER_MESSAGE);
    // Y la revocación NO es un disparador de reapertura (S16): sin saltos.
    assert.equal(harness.activityRepo.resetCalls, 0);
    for (const [index, id] of [hoy, manana].entries()) {
      const previo = antes[index];
      assert.ok(previo !== undefined);
      const after = persisted(harness, id);
      assert.equal(after.status, previo.status, `status de la ocurrencia ${index}`);
      assert.equal(after.approvedBy, previo.approvedBy);
      assert.equal(after.approvedAt?.toISOString(), previo.approvedAt?.toISOString());
      assert.equal(after.updatedAt.toISOString(), previo.updatedAt.toISOString());
    }
    assert.equal(
      harness.seniorRepo.links.find((link) => link.caregiverId === dueña.userId)?.status,
      'ACTIVE',
    );
  });
});
