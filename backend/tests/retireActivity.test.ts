/**
 * HU-016/T2 — caso de uso `RetireActivity` (S3, S5-S10).
 *
 * Este archivo pina el retiro con dobles, sin Express y sin Mongo:
 *
 * - S6/S3: se retira de hoy en adelante, con el reloj del servidor como
 *   `deletedAt` y la sesión como `deletedBy`; los días anteriores quedan
 *   intactos, con su sello original y sin `deletedAt`;
 * - S5: ningún documento se destruye y el `status` no se toca;
 * - S7: reintentar es otro éxito sin efectos nuevos y una serie toda pasada no
 *   escribe nada;
 * - S8: los tres `:activityId` inválidos son el mismo `404 ACTIVITY_NOT_FOUND`
 *   y el perfil ajeno es el `404 SENIOR_NOT_FOUND` del slice;
 * - S9/S10: una ocurrencia retirada ya no se puede editar, y una serie retirada
 *   tampoco —ni editando la ocurrencia pasada que el retiro dejó viva—.
 *
 * El pin HTTP y el de persistencia real son de T3.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AppError } from '../src/shared/errors/AppError.ts';
import { RetireActivity } from '../src/modules/activities/application/RetireActivity.ts';
import { UpdateActivity } from '../src/modules/activities/application/UpdateActivity.ts';
import { ACTIVITY_NOT_FOUND_MESSAGE } from '../src/modules/activities/application/activityMessages.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import type { ActivityRecord } from '../src/modules/activities/domain/activity.ts';
import {
  InMemoryAccessibleSenior,
  InMemoryActivityRepository,
  ManualClock,
} from './support/activityFakes.ts';

const SENIOR_ID = '507f1f77bcf86cd799439011';
const OWNER_ID = '507f1f77bcf86cd7994390aa';
/** Una sesión de familiar sin vínculo con este perfil. */
const STRANGER_ID = '507f1f77bcf86cd7994390bb';
const OTHER_SENIOR_ID = '507f1f77bcf86cd7994390dd';
/** Un id con forma de ObjectId que no es ninguna actividad. */
const UNKNOWN_ACTIVITY_ID = '507f1f77bcf86cd7994390cc';
const MALFORMED_ID = 'no-es-un-id';
const SERIES = '507f1f77bcf86cd799439013';
/** El `seriesId` que la composición entrega cuando la edición sella uno nuevo. */
const NEW_SERIES_ID = '507f1f77bcf86cd7994390ee';

/** Sábado 14 de marzo de 2026, 07:00 en Bogotá: antes de la ocurrencia de hoy. */
const NOW = new Date('2026-03-14T12:00:00.000Z');
const TIMEZONE = 'America/Bogota';
/** El sello con el que nacieron todas las ocurrencias sembradas. */
const BORN_AT = '2026-03-05T00:00:00.000Z';

function occurrence(
  id: string,
  scheduledAt: string,
  overrides: Partial<ActivityRecord> = {},
): ActivityRecord {
  return {
    id,
    seniorId: SENIOR_ID,
    title: 'Caminata matutina',
    scheduledAt: new Date(scheduledAt),
    timezone: TIMEZONE,
    status: 'PENDING_APPROVAL',
    createdBy: OWNER_ID,
    createdAt: new Date(BORN_AT),
    updatedAt: new Date(BORN_AT),
    seriesId: SERIES,
    repeat: { type: 'DAILY', endsAt: '2026-03-15' },
    ...overrides,
  };
}

/** La serie de referencia: seis días, del 10 al 15, a las 08:30 de Bogotá. */
function sixDays(): ActivityRecord[] {
  return [
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z'),
    occurrence('a13', '2026-03-13T13:30:00.000Z'),
    occurrence('a14', '2026-03-14T13:30:00.000Z'),
    occurrence('a15', '2026-03-15T13:30:00.000Z'),
  ];
}

function seeded(records: readonly ActivityRecord[] = sixDays()): {
  accessibleSeniors: InMemoryAccessibleSenior;
  activities: InMemoryActivityRepository;
  clock: ManualClock;
  useCase: RetireActivity;
} {
  const accessibleSeniors = new InMemoryAccessibleSenior();
  accessibleSeniors.seed(SENIOR_ID, OWNER_ID, TIMEZONE);
  const activities = new InMemoryActivityRepository();
  for (const record of records) activities.seed(record);
  const clock = new ManualClock(NOW);
  const useCase = new RetireActivity({ activities, accessibleSeniors, clock });
  return { accessibleSeniors, activities, clock, useCase };
}

/** Ejecuta el retiro con la sesión de la dueña y la ocurrencia pedida. */
function run(
  harness: ReturnType<typeof seeded>,
  options: { activityId?: string; caregiverId?: string; seniorId?: string } = {},
): Promise<void> {
  return harness.useCase.execute({
    seniorId: options.seniorId ?? SENIOR_ID,
    activityId: options.activityId ?? 'a14',
    caregiverId: options.caregiverId ?? OWNER_ID,
  });
}

/** Las ocurrencias persistidas, indexadas por id. */
function byId(harness: ReturnType<typeof seeded>): Map<string, ActivityRecord> {
  return new Map(harness.activities.activities.map((record) => [record.id, record]));
}

const STATUS_OF: Record<string, number> = {
  SENIOR_NOT_FOUND: 404,
  ACTIVITY_NOT_FOUND: 404,
};

/** El error esperado, con su status, su código y su mensaje. */
async function fails(
  promise: Promise<unknown>,
  code: string,
  options: { message?: string } = {},
): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AppError, `debía ser AppError y fue: ${String(error)}`);
    assert.equal(error.statusCode, STATUS_OF[code], `status de ${code}`);
    assert.equal(error.code, code);
    if (options.message !== undefined) assert.equal(error.message, options.message);
    return true;
  });
}

// ─── S6/S5/S3: qué se retira, con qué sello y qué no se toca ──────────────

test('S6: retira de hoy en adelante y no destruye ni reescribe el pasado', async () => {
  const harness = seeded();

  await run(harness);

  const stored = byId(harness);
  // S5: el retiro es suave y deja dos marcas; la sesión, nunca el cuerpo.
  for (const id of ['a14', 'a15']) {
    assert.equal(stored.get(id)?.deletedAt?.toISOString(), NOW.toISOString(), `deletedAt de ${id}`);
    assert.equal(stored.get(id)?.deletedBy, OWNER_ID, `deletedBy de ${id}`);
    assert.equal(stored.get(id)?.updatedAt.toISOString(), NOW.toISOString(), `updatedAt de ${id}`);
  }
  // S3: los días anteriores son historia y quedan exactamente como estaban.
  for (const id of ['a10', 'a11', 'a12', 'a13']) {
    assert.equal(stored.get(id)?.deletedAt, undefined, `${id} no se retira`);
    assert.equal(stored.get(id)?.deletedBy, undefined, `${id} no lleva autor`);
    assert.equal(stored.get(id)?.updatedAt.toISOString(), BORN_AT, `${id} conserva su sello`);
  }
  // S3/S5: ningún documento se destruye.
  assert.equal(harness.activities.activities.length, 6);
  assert.equal(harness.clock.reads, 1, 'el reloj se lee una sola vez por pedido');
});

test('S5: el `status` de una ocurrencia retirada no cambia', async () => {
  const harness = seeded([
    occurrence('a13', '2026-03-13T13:30:00.000Z', { status: 'REJECTED' }),
    occurrence('a14', '2026-03-14T13:30:00.000Z', { status: 'APPROVED' }),
    occurrence('a15', '2026-03-15T13:30:00.000Z', { status: 'APPROVED' }),
  ]);

  await run(harness);

  const stored = byId(harness);
  assert.equal(stored.get('a14')?.status, 'APPROVED');
  assert.equal(stored.get('a15')?.status, 'APPROVED');
  assert.equal(stored.get('a13')?.status, 'REJECTED');
});

// ─── S7: reintentar es otro éxito sin efectos nuevos ─────────────────────

test('S7: reintentar no reescribe el retiro y no lanza', async () => {
  const harness = seeded();

  await run(harness);
  const writesAfterFirst = harness.activities.retireCalls;
  harness.clock.advanceTo(new Date('2026-03-15T12:00:00.000Z'));

  await run(harness);

  assert.equal(
    harness.activities.retireCalls,
    writesAfterFirst,
    'un reintento sin ocurrencias que retirar no escribe',
  );
  const stored = byId(harness);
  assert.equal(stored.get('a14')?.deletedAt?.toISOString(), NOW.toISOString(), 'no se reescribe');
  assert.equal(stored.get('a15')?.deletedAt?.toISOString(), NOW.toISOString(), 'no se reescribe');
});

test('S7: una serie toda pasada no escribe nada y sigue siendo éxito', async () => {
  const harness = seeded([
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z', { repeat: { type: 'DAILY', endsAt: '2026-03-12' } }),
  ]);

  await run(harness, { activityId: 'a12' });

  assert.equal(harness.activities.retireCalls, 0);
  for (const record of harness.activities.activities) {
    assert.equal(record.deletedAt, undefined, `${record.id} no gana marcas`);
    assert.equal(record.updatedAt.toISOString(), BORN_AT);
  }
  assert.equal(harness.clock.reads, 1, 'la frontera igual se juzga con una sola lectura');
});

// ─── S8: los 404 del slice, sin distinguir ───────────────────────────────

test('S8: un perfil ajeno responde el `SENIOR_NOT_FOUND` del slice y no escribe', async () => {
  const harness = seeded();

  await fails(run(harness, { caregiverId: STRANGER_ID }), 'SENIOR_NOT_FOUND', {
    message: SENIOR_NOT_FOUND_MESSAGE,
  });

  assert.equal(harness.activities.retireCalls, 0);
  assert.equal(harness.activities.findByIdCalls, 0, 'sin vínculo no se lee la actividad');
});

test('S8: inexistente, mal formada y de otro perfil son el mismo `ACTIVITY_NOT_FOUND`', async () => {
  const ajeno = occurrence('b16', '2026-03-16T13:30:00.000Z', { seniorId: OTHER_SENIOR_ID });
  const harness = seeded([...sixDays(), ajeno]);

  for (const activityId of [UNKNOWN_ACTIVITY_ID, MALFORMED_ID, 'b16']) {
    await fails(run(harness, { activityId }), 'ACTIVITY_NOT_FOUND', {
      message: ACTIVITY_NOT_FOUND_MESSAGE,
    });
  }

  assert.equal(harness.activities.retireCalls, 0, 'ningún 404 escribe');
  for (const record of harness.activities.activities) {
    assert.equal(record.deletedAt, undefined);
  }
});

// ─── S9: una actividad retirada ya no existe para la API ─────────────────

test('S9: editar una ocurrencia retirada es `ACTIVITY_NOT_FOUND` y no escribe', async () => {
  const harness = seeded([
    occurrence('a13', '2026-03-13T13:30:00.000Z'),
    occurrence('a14', '2026-03-14T13:30:00.000Z', {
      deletedAt: new Date('2026-03-13T09:00:00.000Z'),
      deletedBy: OWNER_ID,
    }),
  ]);
  const update = new UpdateActivity({
    activities: harness.activities,
    accessibleSeniors: harness.accessibleSeniors,
    clock: harness.clock,
    newSeriesId: () => NEW_SERIES_ID,
  });

  await assert.rejects(
    update.execute({
      seniorId: SENIOR_ID,
      activityId: 'a14',
      caregiverId: OWNER_ID,
      body: { title: 'Caminata con bastón' },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.statusCode, 404);
      assert.equal(error.code, 'ACTIVITY_NOT_FOUND');
      assert.equal(error.message, ACTIVITY_NOT_FOUND_MESSAGE);
      return true;
    },
  );

  assert.equal(harness.activities.applyEditCalls, 0, 'una retirada no se edita');
  assert.equal(harness.activities.listSeriesCalls, 1, 'la serie se lee entera: es donde ve la retirada');
  assert.equal(
    byId(harness).get('a14')?.title,
    'Caminata matutina',
    'el título de la retirada no cambia',
  );
});

// ─── S10: lo retirado no vuelve por una edición ──────────────────────────

test('S10: un `PATCH` a la ocurrencia pasada y viva de una serie retirada no la resucita', async () => {
  // R1-001/R3-001: el retiro se pidió por la del 15, así que la del 10 quedó viva
  // y pasada. Editarla es el camino por el que la serie volvía.
  const harness = seeded([
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a14', '2026-03-14T13:30:00.000Z'),
    occurrence('a15', '2026-03-15T13:30:00.000Z'),
  ]);
  await run(harness, { activityId: 'a15' });

  const update = new UpdateActivity({
    activities: harness.activities,
    accessibleSeniors: harness.accessibleSeniors,
    clock: harness.clock,
    newSeriesId: () => NEW_SERIES_ID,
  });
  const body = { title: 'Caminata con bastón' };
  await fails(
    update.execute({ seniorId: SENIOR_ID, activityId: 'a10', caregiverId: OWNER_ID, body }),
    'ACTIVITY_NOT_FOUND',
    { message: ACTIVITY_NOT_FOUND_MESSAGE },
  );

  // S10: la serie retirada no se edita: no nace ninguna ocurrencia viva —ni en
  // las fechas retiradas ni en ninguna otra— y los documentos no cambian.
  assert.deepEqual(
    harness.activities.activities.map((record) => [record.id, record.title, record.deletedAt?.toISOString() ?? null]),
    [
      ['a10', 'Caminata matutina', null],
      ['a14', 'Caminata matutina', NOW.toISOString()],
      ['a15', 'Caminata matutina', NOW.toISOString()],
    ],
  );
  assert.equal(harness.activities.applyEditCalls, 0, 'una serie retirada no se escribe');
});
