/**
 * HU-014/T3 — S5-S9: la regla de repetición, validada y normalizada una sola vez.
 *
 * `normalizeRepeat` es la única función que decide qué es una regla válida y
 * cómo se guarda: devuelve la forma normalizada (días ordenados y sin
 * repetidos, sólo los campos que el tipo usa) o `null`, que el caso de uso (T4)
 * traduce a `400 INVALID_REPEAT`. Nada de esta tabla toca Mongo ni Express.
 *
 * El orden de `endsAt` contra la primera ocurrencia es aparte —
 * `isEndsAtBeforeFirstDay`— porque `normalizeRepeat` no ve `localDateTime` y no
 * tiene por qué: la regla no depende de la hora de pared hasta que se compara
 * con ella, y ahí sí manda la zona del perfil, no UTC.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ACTIVITY_REPEAT_TYPES,
  MAX_OCCURRENCES,
  isEndsAtBeforeFirstDay,
  normalizeRepeat,
} from '../src/modules/activities/domain/activity.ts';

const BOGOTA = 'America/Bogota';
const TOKYO = 'Asia/Tokyo';

// S5 — la enumeración cerrada y el tope defensivo de un año.
test('S5: los tres tipos y el tope de ocurrencias son constantes del dominio', () => {
  assert.deepEqual([...ACTIVITY_REPEAT_TYPES], ['ONCE', 'DAILY', 'WEEKLY']);
  assert.equal(MAX_OCCURRENCES, 366);
});

// S5 — el campo ausente es «una sola vez»: no hay una cuarta forma.
test('S5: la repetición ausente se normaliza a ONCE', () => {
  assert.deepEqual(normalizeRepeat(undefined), { type: 'ONCE' });
});

test('S5: ONCE explícito se normaliza a ONCE sin campos extra', () => {
  assert.deepEqual(normalizeRepeat({ type: 'ONCE' }), { type: 'ONCE' });
});

test('S5: la enumeración de tipos es cerrada', () => {
  for (const type of ['MONTHLY', 'once', 'daily', 'WEEKLY ', '', 1, null, true]) {
    assert.equal(normalizeRepeat({ type, maxOccurrences: 2 }), null, `type=${String(type)}`);
  }
  assert.equal(normalizeRepeat({ maxOccurrences: 2 }), null, 'type ausente');
});

test('S5: lo que no es un objeto no es una regla', () => {
  for (const raw of [null, 'DAILY', 42, true, [], [{ type: 'DAILY', maxOccurrences: 2 }]]) {
    assert.equal(normalizeRepeat(raw), null);
  }
});

// S6 — WEEKLY: no vacío, entero, único, 1..7, y el orden recibido no se guarda.
test('S6: WEEKLY exige daysOfWeek no vacío', () => {
  assert.equal(normalizeRepeat({ type: 'WEEKLY', maxOccurrences: 2 }), null, 'ausente');
  assert.equal(normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [], maxOccurrences: 2 }), null);
});

test('S6: WEEKLY normaliza daysOfWeek ordenado, con el orden recibido ignorado', () => {
  const repeat = normalizeRepeat({
    type: 'WEEKLY',
    daysOfWeek: [5, 1, 3],
    maxOccurrences: 2,
  });
  assert.deepEqual(repeat, { type: 'WEEKLY', daysOfWeek: [1, 3, 5], maxOccurrences: 2 });
  // El orden recibido se ignora: [3, 1] y [1, 3] son la misma regla.
  assert.deepEqual(
    normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [3, 1], endsAt: '2026-04-01' }),
    normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [1, 3], endsAt: '2026-04-01' }),
  );
});

test('S6: WEEKLY rechaza un día repetido, porque el arreglo es un conjunto', () => {
  assert.equal(normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [1, 1], maxOccurrences: 2 }), null);
});

test('S6: WEEKLY rechaza un día fuera de 1..7', () => {
  for (const day of [0, 8, -1, 100]) {
    assert.equal(normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [day], maxOccurrences: 2 }), null);
  }
});

test('S6: WEEKLY rechaza un día que no es entero', () => {
  for (const daysOfWeek of [[1.5], ['1'], [true], [null], [1, 2.5], 1, '1234567'] as unknown[]) {
    assert.equal(normalizeRepeat({ type: 'WEEKLY', daysOfWeek, maxOccurrences: 2 }), null);
  }
});

// S6 — un campo que el tipo no usa no se ignora.
test('S6: DAILY rechaza daysOfWeek', () => {
  assert.equal(normalizeRepeat({ type: 'DAILY', daysOfWeek: [1], maxOccurrences: 2 }), null);
  assert.equal(normalizeRepeat({ type: 'DAILY', daysOfWeek: [], maxOccurrences: 2 }), null);
});

// S9 — ONCE (o el campo ausente) no lleva ninguno de los tres campos.
test('S9: ONCE rechaza daysOfWeek, endsAt y maxOccurrences', () => {
  assert.equal(normalizeRepeat({ type: 'ONCE', daysOfWeek: [1] }), null);
  assert.equal(normalizeRepeat({ type: 'ONCE', endsAt: '2026-04-01' }), null);
  assert.equal(normalizeRepeat({ type: 'ONCE', maxOccurrences: 2 }), null);
  // Un campo presente con `undefined` es el campo ausente, no un valor.
  assert.deepEqual(normalizeRepeat({ type: 'ONCE', endsAt: undefined }), { type: 'ONCE' });
});

test('S5/S6: un campo que la regla no define se rechaza en cualquier tipo', () => {
  assert.equal(normalizeRepeat({ type: 'DAILY', maxOccurrences: 2, every: 2 }), null);
  assert.equal(normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [1], maxOccurrences: 2, until: 'x' }), null);
});

// S7 — exactamente uno de endsAt o maxOccurrences: no hay series abiertas.
test('S7: DAILY y WEEKLY exigen exactamente uno de endsAt o maxOccurrences', () => {
  assert.equal(normalizeRepeat({ type: 'DAILY' }), null, 'ninguno');
  assert.equal(
    normalizeRepeat({ type: 'DAILY', endsAt: '2026-04-01', maxOccurrences: 2 }),
    null,
    'los dos',
  );
  assert.equal(normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [1] }), null, 'ninguno');
  assert.equal(
    normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-04-01', maxOccurrences: 2 }),
    null,
    'los dos',
  );
});

test('S7/S8: endsAt solo, y maxOccurrences solo, son ambas reglas válidas', () => {
  assert.deepEqual(normalizeRepeat({ type: 'DAILY', endsAt: '2026-04-01' }), {
    type: 'DAILY',
    endsAt: '2026-04-01',
  });
  assert.deepEqual(normalizeRepeat({ type: 'DAILY', maxOccurrences: 2 }), {
    type: 'DAILY',
    maxOccurrences: 2,
  });
  assert.deepEqual(normalizeRepeat({ type: 'WEEKLY', daysOfWeek: [2], endsAt: '2026-04-01' }), {
    type: 'WEEKLY',
    daysOfWeek: [2],
    endsAt: '2026-04-01',
  });
});

// S8 — endsAt es una fecha local con forma exacta y que exista en el calendario.
test('S8: endsAt malformado o inexistente es inválido', () => {
  for (const endsAt of [
    '2026-4-01',
    '2026-04-1',
    '26-04-01',
    '2026/04/01',
    '2026-04-01T00:00',
    '2026-04-01Z',
    '2026-13-01',
    '2026-02-30',
    '2026-00-10',
    20260401,
    '',
    null,
  ]) {
    assert.equal(normalizeRepeat({ type: 'DAILY', endsAt }), null, `endsAt=${String(endsAt)}`);
  }
});

test('S8: endsAt acepta el 29 de febrero de un año bisiesto', () => {
  assert.deepEqual(normalizeRepeat({ type: 'DAILY', endsAt: '2028-02-29' }), {
    type: 'DAILY',
    endsAt: '2028-02-29',
  });
  assert.equal(normalizeRepeat({ type: 'DAILY', endsAt: '2026-02-29' }), null);
});

// S8 — maxOccurrences es entero entre 1 y 366.
test('S8: maxOccurrences fuera de 1..366 o no entero es inválido', () => {
  for (const maxOccurrences of [0, -1, 367, 1000, 1.5, '5', true, null, Number.NaN]) {
    assert.equal(
      normalizeRepeat({ type: 'DAILY', maxOccurrences }),
      null,
      `maxOccurrences=${String(maxOccurrences)}`,
    );
  }
  assert.equal(MAX_OCCURRENCES, 366);
});

test('S8: los bordes 1 y 366 son válidos', () => {
  assert.deepEqual(normalizeRepeat({ type: 'DAILY', maxOccurrences: 1 }), {
    type: 'DAILY',
    maxOccurrences: 1,
  });
  assert.deepEqual(normalizeRepeat({ type: 'DAILY', maxOccurrences: MAX_OCCURRENCES }), {
    type: 'DAILY',
    maxOccurrences: MAX_OCCURRENCES,
  });
});

// S8 — el orden de endsAt se juzga contra la fecha LOCAL de la primera
// ocurrencia, que es justo lo que `normalizeRepeat` no puede ver.
test('S8: endsAt anterior a la fecha local de la primera ocurrencia es inválido', () => {
  const daily = normalizeRepeat({ type: 'DAILY', endsAt: '2026-03-13' });
  assert.ok(daily !== null);
  assert.equal(isEndsAtBeforeFirstDay(daily, '2026-03-14T08:30', BOGOTA), true);

  const sameDay = normalizeRepeat({ type: 'DAILY', endsAt: '2026-03-14' });
  assert.ok(sameDay !== null);
  // El fin es inclusivo: el mismo día de la primera ocurrencia es válido.
  assert.equal(isEndsAtBeforeFirstDay(sameDay, '2026-03-14T08:30', BOGOTA), false);
});

test('S8: la fecha local es la de la zona, no la de UTC', () => {
  // 2026-01-01 00:30 en Tokio es 2025-12-31T15:30Z: el día local manda.
  const endsAt = normalizeRepeat({ type: 'DAILY', endsAt: '2025-12-31' });
  assert.ok(endsAt !== null);
  assert.equal(isEndsAtBeforeFirstDay(endsAt, '2026-01-01T00:30', TOKYO), true);

  const ok = normalizeRepeat({ type: 'DAILY', endsAt: '2026-01-01' });
  assert.ok(ok !== null);
  assert.equal(isEndsAtBeforeFirstDay(ok, '2026-01-01T00:30', TOKYO), false);
});

test('S8: sin endsAt no hay fecha anterior que comparar', () => {
  const once = normalizeRepeat(undefined);
  const byCount = normalizeRepeat({ type: 'DAILY', maxOccurrences: 3 });
  assert.ok(once !== null && byCount !== null);
  assert.equal(isEndsAtBeforeFirstDay(once, '2026-03-14T08:30', BOGOTA), false);
  assert.equal(isEndsAtBeforeFirstDay(byCount, '2026-03-14T08:30', BOGOTA), false);
});
