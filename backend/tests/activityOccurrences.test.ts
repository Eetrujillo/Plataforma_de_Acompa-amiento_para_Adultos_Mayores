/**
 * HU-014/T3 — S10-S11 y S15: la expansión de la serie, en el dominio.
 *
 * `expandOccurrences` convierte una regla normalizada en instantes UTC. Tres
 * cosas se pinean acá y ninguna es cosmética:
 * - la hora de pared de `localDateTime` se conserva día por día y el instante
 *   UTC se resuelve CONTRA LA ZONA: cruzando un cambio de horario real el reloj
 *   de pared no se mueve y el instante sí (`Europe/Madrid` 2026-03-29,
 *   `America/New_York` 2026-11-01);
 * - la primera ocurrencia es exactamente el instante que recibió la función, y
 *   no se omite nunca;
 * - el hueco de un cambio de horario omite esa ocurrencia (S15), la cuenta en
 *   `skipped` y NO consume el cupo de `maxOccurrences`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatInTimeZone } from 'date-fns-tz';

import {
  expandOccurrences,
  normalizeRepeat,
  resolveScheduledAt,
} from '../src/modules/activities/domain/activity.ts';
import type { ActivityRepeat } from '../src/modules/activities/domain/activity.ts';

const BOGOTA = 'America/Bogota';
const MADRID = 'Europe/Madrid';
const NEW_YORK = 'America/New_York';

interface First {
  readonly localDateTime: string;
  readonly timezone: string;
  readonly scheduledAt: Date;
}

/** La primera ocurrencia tal como llega: hora de pared, zona e instante ya resuelto. */
function first(localDateTime: string, timezone: string): First {
  const scheduledAt = resolveScheduledAt(localDateTime, timezone);
  assert.ok(scheduledAt !== null, `el test parte de una primera ocurrencia válida: ${localDateTime} ${timezone}`);
  return { localDateTime, timezone, scheduledAt };
}

function repeat(raw: unknown): ActivityRepeat {
  const normalized = normalizeRepeat(raw);
  assert.ok(normalized !== null, `regla de test inválida: ${JSON.stringify(raw)}`);
  return normalized;
}

/** Las horas de pared de las ocurrencias, en su zona: es lo que S10 promete. */
function wallClocks(input: First, occurrences: readonly Date[]): string[] {
  return occurrences.map((instant) => formatInTimeZone(instant, input.timezone, "yyyy-MM-dd'T'HH:mm"));
}

function isos(occurrences: readonly Date[]): string[] {
  return occurrences.map((instant) => instant.toISOString());
}

// S5/S11 — una sola vez es una sola ocurrencia, y es el instante recibido.
test('S5: ONCE devuelve sólo el primer instante, idéntico y sin omisiones', () => {
  const base = first('2026-03-14T08:30', BOGOTA);
  const { occurrences, skipped } = expandOccurrences(base, repeat(undefined));

  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0], base.scheduledAt, 'es el mismo `Date`, no una copia');
  assert.equal(skipped, 0);
});

test('S11: la primera ocurrencia de una serie es el instante recibido, verbatim', () => {
  const base = first('2026-03-14T08:30', BOGOTA); // sábado = 6
  for (const rule of [
    repeat({ type: 'DAILY', maxOccurrences: 3 }),
    repeat({ type: 'WEEKLY', daysOfWeek: [3, 6], maxOccurrences: 3 }),
  ]) {
    const { occurrences } = expandOccurrences(base, rule);
    assert.equal(occurrences[0], base.scheduledAt);
  }
});

// R3-001 — el pedido aporta la fecha de arranque y la hora de pared; en WEEKLY la
// primera ocurrencia es el primer día ELEGIDO, no el día del pedido.
test('S11: WEEKLY que no incluye el día del pedido arranca en el primer día elegido', () => {
  const base = first('2026-03-16T08:00', BOGOTA); // lunes = 1
  const { occurrences, skipped } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [3, 5], maxOccurrences: 1 }),
  );

  assert.deepEqual(wallClocks(base, occurrences), ['2026-03-18T08:00'], 'miércoles, no el lunes');
  assert.equal(skipped, 0, 'un día no elegido no es una omisión');
});

// S10/S11 — DAILY sin daysOfWeek genera todos los días, a la misma hora de pared.
test('S11: DAILY con maxOccurrences 3 genera tres días consecutivos', () => {
  const base = first('2026-03-14T08:30', BOGOTA);
  const { occurrences, skipped } = expandOccurrences(base, repeat({ type: 'DAILY', maxOccurrences: 3 }));

  assert.deepEqual(isos(occurrences), [
    '2026-03-14T13:30:00.000Z',
    '2026-03-15T13:30:00.000Z',
    '2026-03-16T13:30:00.000Z',
  ]);
  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-14T08:30',
    '2026-03-15T08:30',
    '2026-03-16T08:30',
  ]);
  assert.equal(skipped, 0);
});

// S10 — el caso que prohíbe sumar 24 h: el reloj de Madrid adelanta el 2026-03-29.
test('S10: DAILY cruza el cambio de horario de Madrid y conserva la hora de pared', () => {
  const base = first('2026-03-28T08:30', MADRID);
  const { occurrences } = expandOccurrences(base, repeat({ type: 'DAILY', maxOccurrences: 3 }));

  assert.deepEqual(isos(occurrences), [
    '2026-03-28T07:30:00.000Z',
    '2026-03-29T06:30:00.000Z',
    '2026-03-30T06:30:00.000Z',
  ]);
  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-28T08:30',
    '2026-03-29T08:30',
    '2026-03-30T08:30',
  ]);
});

test('S10: DAILY cruza el atraso de Nueva York y conserva la hora de pared', () => {
  const base = first('2026-10-31T08:30', NEW_YORK);
  const { occurrences } = expandOccurrences(base, repeat({ type: 'DAILY', maxOccurrences: 2 }));

  assert.deepEqual(isos(occurrences), ['2026-10-31T12:30:00.000Z', '2026-11-01T13:30:00.000Z']);
  assert.deepEqual(wallClocks(base, occurrences), ['2026-10-31T08:30', '2026-11-01T08:30']);
});

// S11 — WEEKLY genera sólo los días elegidos.
test('S11: WEEKLY genera sólo los días elegidos', () => {
  const base = first('2026-03-16T08:00', BOGOTA); // lunes
  const { occurrences } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [3, 5], maxOccurrences: 4 }),
  );

  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-18T08:00', // miércoles: el lunes no está en [3, 5]
    '2026-03-20T08:00', // viernes
    '2026-03-25T08:00', // miércoles
    '2026-03-27T08:00', // viernes
  ]);
});

test('S11: WEEKLY no repite la primera ocurrencia cuando su día está entre los elegidos', () => {
  const base = first('2026-03-16T08:00', BOGOTA); // lunes = 1
  const { occurrences } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [1, 3], maxOccurrences: 3 }),
  );

  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-16T08:00',
    '2026-03-18T08:00',
    '2026-03-23T08:00',
  ]);
  assert.equal(new Set(isos(occurrences)).size, 3, 'ningún instante se repite');
});

test('S11: WEEKLY conserva la hora de pared a través del cambio de horario', () => {
  const base = first('2026-03-25T08:30', MADRID); // miércoles
  const { occurrences } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [3], maxOccurrences: 2 }),
  );

  assert.deepEqual(wallClocks(base, occurrences), ['2026-03-25T08:30', '2026-04-01T08:30']);
  // 2026-03-25 (CET) y 2026-04-01 (CEST): la hora de pared igual, el instante no.
  assert.deepEqual(isos(occurrences), ['2026-03-25T07:30:00.000Z', '2026-04-01T06:30:00.000Z']);
});

// S7/S8 — el fin es inclusivo y es el único criterio cuando no hay cupo.
test('S8: endsAt es inclusivo y detiene la serie sin cupo', () => {
  const base = first('2026-03-14T08:30', BOGOTA);
  const { occurrences, skipped } = expandOccurrences(
    base,
    repeat({ type: 'DAILY', endsAt: '2026-03-16' }),
  );

  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-14T08:30',
    '2026-03-15T08:30',
    '2026-03-16T08:30',
  ]);
  assert.equal(skipped, 0);
});

test('S8: un endsAt igual al día de la primera ocurrencia genera ese día', () => {
  const base = first('2026-03-14T08:30', BOGOTA);
  const { occurrences } = expandOccurrences(
    base,
    repeat({ type: 'DAILY', endsAt: '2026-03-14' }),
  );

  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0], base.scheduledAt);
});

test('S8: WEEKLY con endsAt incluye el día de fin si está entre los elegidos', () => {
  const base = first('2026-03-16T08:00', BOGOTA); // lunes
  const { occurrences } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [3], endsAt: '2026-03-25' }),
  );

  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-18T08:00', // miércoles: el lunes del pedido no está elegido
    '2026-03-25T08:00', // miércoles
  ]);
});

test('S8: maxOccurrences cuenta ocurrencias generadas, no días candidatos', () => {
  const base = first('2026-03-16T08:00', BOGOTA); // lunes
  const { occurrences } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [5], maxOccurrences: 3 }),
  );

  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-20T08:00', // viernes
    '2026-03-27T08:00', // viernes
    '2026-04-03T08:00', // viernes
  ]);
});

// S15 — el hueco de un cambio de horario omite esa ocurrencia.
test('S15: un día sin hora de pared se omite, se cuenta y no consume el cupo', () => {
  // 2026-03-08 02:30 no existe en Nueva York: el reloj salta de 02:00 a 03:00.
  const base = first('2026-03-07T02:30', NEW_YORK);
  const { occurrences, skipped } = expandOccurrences(
    base,
    repeat({ type: 'DAILY', maxOccurrences: 3 }),
  );

  assert.deepEqual(wallClocks(base, occurrences), [
    '2026-03-07T02:30',
    '2026-03-09T02:30',
    '2026-03-10T02:30',
  ]);
  assert.deepEqual(isos(occurrences), [
    '2026-03-07T07:30:00.000Z',
    '2026-03-09T06:30:00.000Z',
    '2026-03-10T06:30:00.000Z',
  ]);
  assert.equal(skipped, 1, 'el día omitido se cuenta');
  assert.equal(occurrences.length, 3, 'el cupo de 3 se cumple igual');
});

test('S15: una omisión no impide crear la serie ni cambia las demás ocurrencias', () => {
  const base = first('2026-03-07T02:30', NEW_YORK); // sábado
  const { occurrences, skipped } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [6, 7], endsAt: '2026-03-08' }),
  );

  // El domingo 2026-03-08 a las 02:30 no existe: queda sólo el sábado, y el
  // domingo se cuenta como omitido.
  assert.deepEqual(wallClocks(base, occurrences), ['2026-03-07T02:30']);
  assert.equal(skipped, 1);
});

// S15 — el caso borde que la corrección introduce: TODOS los días elegidos caen
// en el hueco, así que la serie queda sin ocurrencias y el caso de uso la rechaza.
test('S15: una serie cuyos días elegidos caen todos en el hueco no genera ocurrencias', () => {
  const base = first('2026-03-06T02:30', NEW_YORK); // viernes
  const { occurrences, skipped } = expandOccurrences(
    base,
    repeat({ type: 'WEEKLY', daysOfWeek: [7], endsAt: '2026-03-08' }),
  );

  assert.equal(occurrences.length, 0, 'ningún día elegido tiene esa hora de pared');
  assert.equal(skipped, 1);
});

// S15 — el tope del bucle sigue siendo un invariante para reglas que la
// validación rechaza (sin fin y sin cupo).
test('S15: la expansión se detiene a los 3660 días candidatos', () => {
  const base = first('2026-01-01T08:00', BOGOTA);
  const { occurrences, skipped } = expandOccurrences(
    base,
    repeat({ type: 'DAILY', endsAt: '2040-12-31' }),
  );

  assert.equal(occurrences.length, 3660);
  assert.equal(skipped, 0);
  assert.equal(wallClocks(base, occurrences).at(-1), '2036-01-08T08:00');
});

test('S15: el tope duro vale también para una regla sin fin, sin colgarse', () => {
  const base = first('2026-01-01T08:00', BOGOTA);
  // Una regla que `normalizeRepeat` no aceptaría: el tope es de la expansión.
  const { occurrences } = expandOccurrences(base, { type: 'DAILY' });

  assert.equal(occurrences.length, 3660);
});
