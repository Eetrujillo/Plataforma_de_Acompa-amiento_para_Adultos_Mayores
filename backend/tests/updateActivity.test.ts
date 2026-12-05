/**
 * HU-015/T4 — caso de uso `UpdateActivity` (S4-S14, S16, S18).
 *
 * Este archivo pina el caso de uso con dobles, sin Express y sin Mongo:
 *
 * - el cuerpo parcial (S5): al menos un campo, sólo los tres del contrato, y un
 *   campo ausente no se toca;
 * - la prelación de los `400` antes de tocar la base (S6) y que ninguno escriba;
 * - los dos `404` del slice (S14): perfil y actividad, cada uno con un solo
 *   cuerpo serializado, sin distinguir «no existe» de «no es tuya»;
 * - el `409` de una serie que ya es toda historia (S13);
 * - el reloj leído UNA sola vez, el snapshot de zona que manda sobre la zona
 *   actual del perfil (S18) y las dos advertencias (S16).
 *
 * El pin HTTP está en `activitiesEditApi.test.ts` y el de persistencia real en
 * `activitySeriesEdit.mongo.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AppError } from '../src/shared/errors/AppError.ts';
import { UpdateActivity } from '../src/modules/activities/application/UpdateActivity.ts';
import {
  ACTIVITY_EDIT_CLOSED_MESSAGE,
  ACTIVITY_NOT_FOUND_MESSAGE,
  INVALID_REPEAT_MESSAGE,
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
  OCCURRENCE_SKIPPED_MESSAGE,
  SCHEDULED_IN_PAST_MESSAGE,
} from '../src/modules/activities/application/activityMessages.ts';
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
/** El `seriesId` que la composición entrega cuando hay que sellar uno nuevo. */
const NEW_SERIES_ID = '507f1f77bcf86cd7994390ee';

/** Sábado 14 de marzo de 2026, 07:00 en Bogotá: antes de la ocurrencia de hoy. */
const NOW = new Date('2026-03-14T12:00:00.000Z');
const TIMEZONE = 'America/Bogota';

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
    createdAt: new Date('2026-03-05T00:00:00.000Z'),
    updatedAt: new Date('2026-03-05T00:00:00.000Z'),
    seriesId: SERIES,
    repeat: { type: 'DAILY', endsAt: '2026-03-14' },
    ...overrides,
  };
}

/** La serie de referencia: cinco días, del 10 al 14, a las 08:30 de Bogotá. */
function series(): ActivityRecord[] {
  return [
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z'),
    occurrence('a13', '2026-03-13T13:30:00.000Z'),
    occurrence('a14', '2026-03-14T13:30:00.000Z'),
  ];
}

function seeded(
  records: readonly ActivityRecord[] = series(),
  profileTimezone = TIMEZONE,
): {
  accessibleSeniors: InMemoryAccessibleSenior;
  activities: InMemoryActivityRepository;
  clock: ManualClock;
  useCase: UpdateActivity;
} {
  const accessibleSeniors = new InMemoryAccessibleSenior();
  accessibleSeniors.seed(SENIOR_ID, OWNER_ID, profileTimezone);
  const activities = new InMemoryActivityRepository();
  for (const record of records) activities.seed(record);
  const clock = new ManualClock(NOW);
  const useCase = new UpdateActivity({
    activities,
    accessibleSeniors,
    clock,
    newSeriesId: () => NEW_SERIES_ID,
  });
  return { accessibleSeniors, activities, clock, useCase };
}

/** Ejecuta el caso de uso con la sesión de la dueña y un cuerpo cualquiera. */
function run(
  harness: ReturnType<typeof seeded>,
  body: unknown,
  options: { activityId?: string; caregiverId?: string } = {},
): Promise<unknown> {
  return harness.useCase.execute({
    seniorId: SENIOR_ID,
    activityId: options.activityId ?? 'a14',
    caregiverId: options.caregiverId ?? OWNER_ID,
    body,
  });
}

const STATUS_OF: Record<string, number> = {
  INVALID_BODY: 400,
  INVALID_TITLE: 400,
  INVALID_SCHEDULED_AT: 400,
  INVALID_REPEAT: 400,
  SENIOR_NOT_FOUND: 404,
  ACTIVITY_NOT_FOUND: 404,
  ACTIVITY_EDIT_CLOSED: 409,
};

/** El error esperado, con su status, su código, su mensaje y sus `details`. */
async function fails(
  promise: Promise<unknown>,
  code: string,
  options: { field?: string; message?: string } = {},
): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AppError, `debía ser AppError y fue: ${String(error)}`);
    assert.equal(error.statusCode, STATUS_OF[code], `status de ${code}`);
    assert.equal(error.code, code);
    if (options.field === undefined) {
      assert.equal(error.details, undefined, `${code} no lleva details`);
    } else {
      assert.equal(error.details?.['field'], options.field);
    }
    if (options.message !== undefined) assert.equal(error.message, options.message);
    return true;
  });
}

// ─── S5: el cuerpo es parcial ─────────────────────────────────────────────

test('S5: un cuerpo vacío no es un `PATCH` silencioso, es `INVALID_BODY`', async () => {
  const harness = seeded();

  await fails(run(harness, {}), 'INVALID_BODY');
  assert.equal(harness.activities.applyEditCalls, 0);
  assert.equal(harness.accessibleSeniors.lookups, 0, 'un 400 de forma no consulta el perfil');
});

test('S5: un campo que la ruta no define se rechaza con su nombre', async () => {
  const harness = seeded();

  await fails(run(harness, { status: 'APPROVED' }), 'INVALID_BODY', { field: 'status' });
  assert.equal(harness.activities.applyEditCalls, 0);
});

test('S5: un cuerpo que no es un objeto se rechaza sin `details`', async () => {
  const harness = seeded();

  await fails(run(harness, ['title']), 'INVALID_BODY');
  await fails(run(harness, null), 'INVALID_BODY');
});

// ─── S6: prelación de los 400, ninguno consulta la base ───────────────────

test('S6: el título inválido responde antes de mirar el perfil', async () => {
  const harness = seeded();

  await fails(run(harness, { title: '   ' }), 'INVALID_TITLE', {
    field: 'title',
    message: INVALID_TITLE_MESSAGE,
  });
  assert.equal(harness.accessibleSeniors.lookups, 0);
});

test('S6: la hora de pared inválida responde antes de mirar el perfil', async () => {
  const harness = seeded();

  await fails(run(harness, { localDateTime: '2026-03-14T08:30:00Z' }), 'INVALID_SCHEDULED_AT', {
    field: 'localDateTime',
    message: INVALID_SCHEDULED_AT_MESSAGE,
  });
  assert.equal(harness.accessibleSeniors.lookups, 0);
});

test('S6: la regla inválida responde antes de mirar el perfil', async () => {
  const harness = seeded();

  await fails(run(harness, { repeat: { type: 'WEEKLY' } }), 'INVALID_REPEAT', {
    field: 'repeat',
    message: INVALID_REPEAT_MESSAGE,
  });
  assert.equal(harness.accessibleSeniors.lookups, 0);
});

// ─── S14: los dos 404 del slice ───────────────────────────────────────────

test('S14: un perfil ajeno responde el mismo `SENIOR_NOT_FOUND` de la creación', async () => {
  const harness = seeded();

  await fails(run(harness, { title: 'Caminata con bastón' }, { caregiverId: STRANGER_ID }), 'SENIOR_NOT_FOUND', {
    message: SENIOR_NOT_FOUND_MESSAGE,
  });
  assert.equal(harness.activities.applyEditCalls, 0);
});

test('S14: inexistente, mal formada y de otro perfil son el mismo `ACTIVITY_NOT_FOUND`', async () => {
  const ajeno = occurrence('b16', '2026-03-16T13:30:00.000Z', { seniorId: OTHER_SENIOR_ID });
  const harness = seeded([...series(), ajeno]);

  for (const activityId of [UNKNOWN_ACTIVITY_ID, MALFORMED_ID, 'b16']) {
    await fails(run(harness, { title: 'Caminata con bastón' }, { activityId }), 'ACTIVITY_NOT_FOUND', {
      message: ACTIVITY_NOT_FOUND_MESSAGE,
    });
  }
  assert.equal(harness.activities.applyEditCalls, 0, 'ningún 404 escribe');
});

// ─── S13: una serie que ya es toda historia ──────────────────────────────

test('S13: sin ocurrencias de hoy en adelante responde `ACTIVITY_EDIT_CLOSED`', async () => {
  const harness = seeded([
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z', { repeat: { type: 'DAILY', endsAt: '2026-03-12' } }),
  ]);

  await fails(run(harness, { title: 'Caminata con bastón' }, { activityId: 'a12' }), 'ACTIVITY_EDIT_CLOSED', {
    message: ACTIVITY_EDIT_CLOSED_MESSAGE,
  });
  assert.equal(harness.activities.applyEditCalls, 0);
});

// ─── S8: la regla se juzga con la zona del snapshot ──────────────────────

test('S8: un `endsAt` anterior al primer día es `INVALID_REPEAT`', async () => {
  const harness = seeded();

  await fails(run(harness, { repeat: { type: 'DAILY', endsAt: '2026-03-09' } }), 'INVALID_REPEAT', {
    field: 'repeat',
    message: INVALID_REPEAT_MESSAGE,
  });
});

// ─── S1/S2/S9/S18: qué se escribe, y con qué zona ────────────────────────

test('S1/S2: el título se escribe de hoy en adelante y el pasado queda intacto', async () => {
  const harness = seeded();

  const result = (await run(harness, { title: 'Caminata con bastón' })) as {
    activity: ActivityRecord;
    occurrences: ActivityRecord[];
    warnings: unknown[];
  };

  assert.deepEqual(
    result.occurrences.map((record) => record.id),
    ['a14'],
  );
  assert.equal(result.activity.id, 'a14');
  assert.equal(result.activity.title, 'Caminata con bastón');
  assert.deepEqual(result.warnings, []);
  // S2: los días pasados conservan título y sello de tiempo originales.
  for (const record of harness.activities.activities.filter((item) => item.id !== 'a14')) {
    assert.equal(record.title, 'Caminata matutina');
    assert.equal(record.updatedAt.toISOString(), '2026-03-05T00:00:00.000Z');
  }
  assert.equal(harness.clock.reads, 1, 'el reloj se lee una sola vez por pedido');
});

test('S18: los instantes nuevos se resuelven contra el snapshot, no contra el perfil', async () => {
  // El perfil se mudó a Madrid después de crear la serie en Bogotá.
  const harness = seeded(series(), 'Europe/Madrid');

  const result = (await run(harness, {
    localDateTime: '2026-03-14T09:00',
    repeat: { type: 'DAILY', endsAt: '2026-03-14' },
  })) as { occurrences: ActivityRecord[] };

  assert.equal(
    result.occurrences[0]?.scheduledAt.toISOString(),
    '2026-03-14T14:00:00.000Z',
    '09:00 en Bogotá es 14:00Z; en Madrid habría sido 08:00Z',
  );
  assert.equal(result.occurrences[0]?.timezone, TIMEZONE);
});

// ─── S16: las dos advertencias ───────────────────────────────────────────

test('S16: la primera ocurrencia editable ya pasada avisa y se escribe igual', async () => {
  const harness = seeded();
  // El reloj marca las 10:00 y la ocurrencia de hoy es de las 08:30.
  harness.clock.advanceTo(new Date('2026-03-14T15:00:00.000Z'));

  const result = (await run(harness, { title: 'Caminata con bastón' })) as {
    warnings: { code: string; message: string }[];
  };

  assert.deepEqual(result.warnings, [
    { code: 'SCHEDULED_IN_PAST', message: SCHEDULED_IN_PAST_MESSAGE },
  ]);
});

test('S16: un día sin hora de pared se omite, se avisa y no rompe la edición', async () => {
  const newYork = [
    occurrence('n07', '2026-03-07T07:30:00.000Z', { timezone: 'America/New_York' }),
    occurrence('n09', '2026-03-09T06:30:00.000Z', { timezone: 'America/New_York' }),
  ];
  const harness = seeded(newYork);
  // Las 00:00 del 7 en Nueva York: hoy es el 7 y la ocurrencia de las 02:30 todavía no pasó.
  harness.clock.advanceTo(new Date('2026-03-07T05:00:00.000Z'));

  const result = (await run(harness, { repeat: { type: 'DAILY', endsAt: '2026-03-09' } }, { activityId: 'n09' })) as {
    occurrences: ActivityRecord[];
    warnings: { code: string; message: string }[];
  };

  assert.deepEqual(
    result.occurrences.map((record) => record.id),
    ['n07', 'n09'],
  );
  assert.deepEqual(result.warnings, [
    { code: 'OCCURRENCE_SKIPPED', message: OCCURRENCE_SKIPPED_MESSAGE },
  ]);
});

// ─── S17: la forma guardada de una sola vez ─────────────────────────────

test('S17: pasar a `ONCE` deja el documento con la forma de HU-013', async () => {
  const harness = seeded();

  const result = (await run(harness, { repeat: { type: 'ONCE' } })) as {
    occurrences: ActivityRecord[];
  };

  assert.deepEqual(
    result.occurrences.map((record) => record.id),
    ['a14'],
  );
  assert.equal(result.occurrences[0]?.seriesId, undefined);
  assert.equal(result.occurrences[0]?.repeat, undefined);
  assert.equal(result.occurrences[0]?.status, 'PENDING_APPROVAL');
});

test('S10: la edición no reescribe el estado de ninguna ocurrencia', async () => {
  const harness = seeded([
    occurrence('a13', '2026-03-13T13:30:00.000Z', { status: 'APPROVED' }),
    occurrence('a14', '2026-03-14T13:30:00.000Z', { status: 'REJECTED' }),
  ]);

  const result = (await run(harness, { title: 'Caminata con bastón' })) as {
    occurrences: ActivityRecord[];
  };

  assert.equal(result.occurrences[0]?.status, 'REJECTED');
  assert.equal(
    harness.activities.activities.find((record) => record.id === 'a13')?.status,
    'APPROVED',
  );
});

// ─── R2-001/R3-002: el ancla es la primera ocurrencia de la serie ─────────

test('S8: acortar la serie desde una ocurrencia futura se juzga contra el ancla', async () => {
  // El path apunta a la ÚLTIMA ocurrencia (el 20) y la serie arranca el 10.
  const diezDias = Array.from({ length: 11 }, (_, index) =>
    occurrence(
      `a${String(10 + index).padStart(2, '0')}`,
      new Date(Date.UTC(2026, 2, 10 + index, 13, 30)).toISOString(),
      { repeat: { type: 'DAILY', endsAt: '2026-03-20' } },
    ),
  );
  const harness = seeded(diezDias);

  // `endsAt: '2026-03-15'` es válido desde el ancla (el 10) y sería inválido
  // desde la ocurrencia del path (el 20): se juzga contra el ancla.
  const result = (await run(
    harness,
    { repeat: { type: 'DAILY', endsAt: '2026-03-15' } },
    { activityId: 'a20' },
  )) as { occurrences: ActivityRecord[] };

  assert.deepEqual(
    result.occurrences.map((record) => record.id),
    ['a14', 'a15'],
  );
  // El excedente editable se borró y el pasado quedó intacto.
  assert.deepEqual(
    harness.activities.activities.map((record) => record.id),
    ['a10', 'a11', 'a12', 'a13', 'a14', 'a15'],
  );
});

// ─── R2-002/R3-001/R4-001: un plan que sólo inserta también responde ─────

test('S17: reprogramar una serie entera en el pasado hacia adelante inserta y responde', async () => {
  const harness = seeded([
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z'),
  ]);

  const result = (await run(
    harness,
    { localDateTime: '2026-03-20T08:30', repeat: { type: 'ONCE' } },
    { activityId: 'a12' },
  )) as { activity: ActivityRecord; occurrences: ActivityRecord[]; warnings: unknown[] };

  assert.equal(result.occurrences.length, 1);
  const nacida = result.occurrences[0] as ActivityRecord;
  assert.equal(nacida.scheduledAt.toISOString(), '2026-03-20T13:30:00.000Z');
  assert.equal(nacida.id, result.activity.id);
  assert.match(nacida.id, /^[0-9a-f]{24}$/);
  assert.equal(nacida.timezone, TIMEZONE);
  assert.equal(nacida.status, 'PENDING_APPROVAL');
  assert.equal(nacida.seriesId, undefined);
  assert.equal(nacida.repeat, undefined);
  // La serie vieja sigue siendo historia: no se borró ni un documento pasado.
  assert.deepEqual(
    harness.activities.activities
      .filter((record) => record.id !== nacida.id)
      .map((record) => record.id),
    ['a10', 'a11', 'a12'],
  );
  assert.deepEqual(result.warnings, []);
});
