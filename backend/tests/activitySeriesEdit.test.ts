/**
 * HU-015/T3 — el plan de una edición de serie (`domain/seriesEdit.ts`).
 *
 * Los criterios de la HU, uno por test, sobre el dominio puro: la frontera de
 * día local (S7), la re-expansión con las funciones de HU-014 (S8), la
 * reconciliación que conserva documentos (S9), lo que la edición no cambia
 * (S10) y las dos formas de pasar a `ONCE` (S17).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { planSeriesEdit } from '../src/modules/activities/domain/seriesEdit.ts';
import type { ActivityRecord, ActivityRepeat } from '../src/modules/activities/domain/activity.ts';

const SENIOR = '507f1f77bcf86cd799439011';
const CAREGIVER = '507f1f77bcf86cd799439012';
const SERIES = '507f1f77bcf86cd799439013';
const TIMEZONE = 'America/Bogota';

/** Sábado 14 de marzo de 2026, 10:00 en Bogotá: el «hoy» de casi todos los tests. */
const NOW = new Date('2026-03-14T15:00:00.000Z');

/**
 * Una ocurrencia guardada. En Bogotá (UTC-5) la hora de pared `08:30` es
 * `13:30Z`, y ese es el instante de los fixtures salvo que se diga otra cosa.
 */
function occurrence(
  id: string,
  scheduledAt: string,
  overrides: Partial<ActivityRecord> = {},
): ActivityRecord {
  return {
    id,
    seniorId: SENIOR,
    title: 'Caminata matutina',
    scheduledAt: new Date(scheduledAt),
    timezone: TIMEZONE,
    status: 'PENDING_APPROVAL',
    createdBy: CAREGIVER,
    createdAt: new Date('2026-03-01T00:00:00.000Z'),
    updatedAt: new Date('2026-03-01T00:00:00.000Z'),
    seriesId: SERIES,
    repeat: { type: 'DAILY', endsAt: '2026-03-20' },
    ...overrides,
  };
}

/** Las ocurrencias de los días 10 a 14 de marzo, todas a las 08:30 de Bogotá. */
function fiveDays(): ActivityRecord[] {
  return [
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z'),
    occurrence('a13', '2026-03-13T13:30:00.000Z'),
    occurrence('a14', '2026-03-14T13:30:00.000Z'),
  ];
}

interface FlatUpdate {
  id: string;
  scheduledAt: string;
  title?: string;
  series: { seriesId: string; repeat: ActivityRepeat } | null;
}

/** El plan con los instantes como ISO, que es como se comparan en todo el archivo. */
function flat(plan: ReturnType<typeof planSeriesEdit>): {
  updates: FlatUpdate[];
  insertions: string[];
  deletions: string[];
} {
  return {
    updates: plan.updates.map((update) => ({
      id: update.id,
      scheduledAt: update.scheduledAt.toISOString(),
      ...(update.title === undefined ? {} : { title: update.title }),
      series: update.series,
    })),
    insertions: plan.insertions.map((instant) => instant.toISOString()),
    deletions: [...plan.deletions],
  };
}

// ─── S1/S9: el título cambia para las ocurrencias presentes y futuras ──────

test('S1/S9: editar el título de una serie no mueve un solo documento', () => {
  const plan = planSeriesEdit({
    current: fiveDays(),
    seriesId: SERIES,
    title: 'Caminata con bastón',
    repeat: { type: 'DAILY', endsAt: '2026-03-14' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [
      {
        id: 'a14',
        scheduledAt: '2026-03-14T13:30:00.000Z',
        title: 'Caminata con bastón',
        series: { seriesId: SERIES, repeat: { type: 'DAILY', endsAt: '2026-03-14' } },
      },
    ],
    insertions: [],
    deletions: [],
  });
  assert.equal(plan.editableFirst?.toISOString(), '2026-03-14T13:30:00.000Z');
  assert.equal(plan.skipped, 0);
});

test('S5: un cuerpo sin título no toca el título de ninguna ocurrencia', () => {
  const plan = planSeriesEdit({
    current: fiveDays(),
    seriesId: SERIES,
    repeat: { type: 'DAILY', endsAt: '2026-03-14' },
    now: NOW,
  });

  assert.equal(plan.updates.length, 1);
  assert.ok(!('title' in (plan.updates[0] as object)), 'el plan no debe escribir un título');
});

// ─── S2/S7: el pasado no entra en el plan ─────────────────────────────────

test('S2/S7: las ocurrencias de días pasados no se actualizan ni se borran', () => {
  const current = fiveDays();
  // La regla nueva es de lunes solos: ningún día de los cinco es lunes.
  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    title: 'Caminata con bastón',
    repeat: { type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-03-20' },
    now: NOW,
  });

  const touched = new Set([
    ...plan.updates.map((update) => update.id),
    ...plan.deletions,
  ]);
  for (const past of ['a10', 'a11', 'a12', 'a13']) {
    assert.ok(!touched.has(past), `${past} es historia y no puede tocarse`);
  }
});

// ─── S8: la misma expansión de HU-014 ─────────────────────────────────────

test('S8: mover la hora del día conserva los días y los documentos', () => {
  const plan = planSeriesEdit({
    current: fiveDays(),
    seriesId: SERIES,
    localDateTime: '2026-03-10T09:00',
    repeat: { type: 'DAILY', endsAt: '2026-03-14' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [
      {
        id: 'a14',
        scheduledAt: '2026-03-14T14:00:00.000Z',
        series: { seriesId: SERIES, repeat: { type: 'DAILY', endsAt: '2026-03-14' } },
      },
    ],
    insertions: [],
    deletions: [],
  });
});

test('S8: mover el ancla corre la serie entera desde el día nuevo', () => {
  const plan = planSeriesEdit({
    current: fiveDays(),
    seriesId: SERIES,
    localDateTime: '2026-03-14T08:30',
    repeat: { type: 'DAILY', maxOccurrences: 3 },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [{ id: 'a14', scheduledAt: '2026-03-14T13:30:00.000Z', series: { seriesId: SERIES, repeat: { type: 'DAILY', maxOccurrences: 3 } } }],
    insertions: ['2026-03-15T13:30:00.000Z', '2026-03-16T13:30:00.000Z'],
    deletions: [],
  });
});

test('S8: `maxOccurrences` cuenta también las ocurrencias que ya pasaron', () => {
  const current = [
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z'),
    occurrence('a13', '2026-03-13T13:30:00.000Z'),
    occurrence('a14', '2026-03-14T13:30:00.000Z'),
    occurrence('a15', '2026-03-15T13:30:00.000Z'),
    occurrence('a16', '2026-03-16T13:30:00.000Z'),
    occurrence('a17', '2026-03-17T13:30:00.000Z'),
    occurrence('a18', '2026-03-18T13:30:00.000Z'),
    occurrence('a19', '2026-03-19T13:30:00.000Z'),
  ];

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    repeat: { type: 'DAILY', maxOccurrences: 12 },
    now: NOW,
  });

  // El cupo nuevo son 12 días desde el 10: los seis editables siguen ahí y
  // entran dos más, no doce más.
  assert.equal(plan.updates.length, 6);
  assert.deepEqual(flat(plan).insertions, [
    '2026-03-20T13:30:00.000Z',
    '2026-03-21T13:30:00.000Z',
  ]);
  assert.deepEqual(plan.deletions, []);
});

test('S16: un día sin hora de pared se omite y se cuenta', () => {
  // Nueva York adelanta el reloj el 8 de marzo de 2026: las 02:30 no existen.
  const current = [
    occurrence('a07', '2026-03-07T07:30:00.000Z', { timezone: 'America/New_York' }),
    occurrence('a09', '2026-03-09T06:30:00.000Z', { timezone: 'America/New_York' }),
    occurrence('a10', '2026-03-10T06:30:00.000Z', { timezone: 'America/New_York' }),
  ];

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    repeat: { type: 'DAILY', endsAt: '2026-03-10' },
    now: new Date('2026-03-07T12:00:00.000Z'),
  });

  assert.equal(plan.skipped, 1);
  assert.deepEqual(flat(plan), {
    updates: [
      { id: 'a07', scheduledAt: '2026-03-07T07:30:00.000Z', series: { seriesId: SERIES, repeat: { type: 'DAILY', endsAt: '2026-03-10' } } },
      { id: 'a09', scheduledAt: '2026-03-09T06:30:00.000Z', series: { seriesId: SERIES, repeat: { type: 'DAILY', endsAt: '2026-03-10' } } },
      { id: 'a10', scheduledAt: '2026-03-10T06:30:00.000Z', series: { seriesId: SERIES, repeat: { type: 'DAILY', endsAt: '2026-03-10' } } },
    ],
    insertions: [],
    deletions: [],
  });
});

// ─── S9: la reconciliación conserva identidad ─────────────────────────────

test('S9: mover una actividad de día conserva su documento', () => {
  const current = [
    occurrence('a16', '2026-03-16T13:30:00.000Z', { seriesId: undefined, repeat: undefined }),
  ];

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    localDateTime: '2026-03-20T08:30',
    repeat: { type: 'ONCE' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [{ id: 'a16', scheduledAt: '2026-03-20T13:30:00.000Z', series: null }],
    insertions: [],
    deletions: [],
  });
});

test('S9: una serie que se acorta borra sólo el excedente editable', () => {
  const current = [
    occurrence('a09', '2026-03-09T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a13', '2026-03-13T13:30:00.000Z'),
    occurrence('a16', '2026-03-16T13:30:00.000Z'),
    occurrence('a18', '2026-03-18T13:30:00.000Z'),
    occurrence('a20', '2026-03-20T13:30:00.000Z'),
  ].map((item) => ({ ...item, repeat: { type: 'WEEKLY' as const, daysOfWeek: [1, 3, 5], endsAt: '2026-03-20' } }));

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    repeat: { type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-03-20' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [
      { id: 'a16', scheduledAt: '2026-03-16T13:30:00.000Z', series: { seriesId: SERIES, repeat: { type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-03-20' } } },
    ],
    insertions: [],
    deletions: ['a18', 'a20'],
  });
});

test('S9: una serie que se alarga inserta sólo lo que falta', () => {
  const current = [
    occurrence('a09', '2026-03-09T13:30:00.000Z', { repeat: { type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-03-20' } }),
    occurrence('a16', '2026-03-16T13:30:00.000Z', { repeat: { type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-03-20' } }),
  ];

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    repeat: { type: 'WEEKLY', daysOfWeek: [1, 3, 5], endsAt: '2026-03-20' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [
      { id: 'a16', scheduledAt: '2026-03-16T13:30:00.000Z', series: { seriesId: SERIES, repeat: { type: 'WEEKLY', daysOfWeek: [1, 3, 5], endsAt: '2026-03-20' } } },
    ],
    insertions: ['2026-03-18T13:30:00.000Z', '2026-03-20T13:30:00.000Z'],
    deletions: [],
  });
});

// ─── S13: sin nada de hoy en adelante no hay plan ─────────────────────────

test('S13: una serie que ya es toda historia no tiene nada editable', () => {
  const plan = planSeriesEdit({
    current: [
      occurrence('a10', '2026-03-10T13:30:00.000Z'),
      occurrence('a12', '2026-03-12T13:30:00.000Z'),
    ],
    seriesId: SERIES,
    title: 'Caminata con bastón',
    repeat: { type: 'DAILY', endsAt: '2026-03-12' },
    now: NOW,
  });

  assert.equal(plan.editableFirst, null);
  assert.deepEqual(flat(plan), { updates: [], insertions: [], deletions: [] });
});

// ─── S17: pasar a una sola vez y volver a serie ───────────────────────────

test('S17: pasar a `ONCE` deja la primera ocurrencia editable y borra el resto', () => {
  const current = fiveDays();

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    repeat: { type: 'ONCE' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [{ id: 'a14', scheduledAt: '2026-03-14T13:30:00.000Z', series: null }],
    insertions: [],
    deletions: [],
  });
});

test('S17: pasar a `ONCE` con ancla explícita conserva el documento de ese día', () => {
  const current = fiveDays();

  const plan = planSeriesEdit({
    current,
    seriesId: SERIES,
    localDateTime: '2026-03-16T08:30',
    repeat: { type: 'ONCE' },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [{ id: 'a14', scheduledAt: '2026-03-16T13:30:00.000Z', series: null }],
    insertions: [],
    deletions: [],
  });
});

test('S17: de una sola vez a diaria, todas las ocurrencias comparten el `seriesId` nuevo', () => {
  const current = [
    occurrence('a16', '2026-03-16T13:30:00.000Z', { seriesId: undefined, repeat: undefined }),
  ];

  const plan = planSeriesEdit({
    current,
    seriesId: '507f1f77bcf86cd799439999',
    repeat: { type: 'DAILY', maxOccurrences: 2 },
    now: NOW,
  });

  assert.deepEqual(flat(plan), {
    updates: [
      {
        id: 'a16',
        scheduledAt: '2026-03-16T13:30:00.000Z',
        series: { seriesId: '507f1f77bcf86cd799439999', repeat: { type: 'DAILY', maxOccurrences: 2 } },
      },
    ],
    insertions: ['2026-03-17T13:30:00.000Z'],
    deletions: [],
  });
});
