/**
 * HU-013/T3 — reglas puras del dominio de actividades.
 * S7-S9 y S13-S14 de odd/tasks/hu-013-crear-actividad.md.
 *
 * Nada de esta tabla toca Mongo ni Express: el dominio decide la hora de pared,
 * la zona y el estado de nacimiento, y el caso de uso (T4) traduce sus fallos.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ACTIVITY_STATUSES,
  MAX_TITLE_LENGTH,
  countCodePoints,
  createActivity,
  isValidTitle,
  isValidWallClockDateTime,
  normalizeTitle,
  resolveScheduledAt,
} from '../src/modules/activities/domain/activity.ts';
import type { ActivityCreateInput } from '../src/modules/activities/domain/activity.ts';

const NOW = new Date('2026-11-05T20:41:00.000Z');
const SENIOR_ID = '507f1f77bcf86cd799439011';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';

function input(overrides: Partial<ActivityCreateInput> = {}): ActivityCreateInput {
  return {
    seniorId: SENIOR_ID,
    title: 'Caminata matutina',
    scheduledAt: new Date('2026-03-14T13:30:00.000Z'),
    timezone: 'America/Bogota',
    createdBy: CAREGIVER_ID,
    clock: { now: () => NOW },
    ...overrides,
  };
}

// S9 — obligatorio y normalizado antes de contarse: la misma regla del nombre.
test('S9: el título se normaliza con collapseSpaces antes de contarse', () => {
  assert.equal(normalizeTitle('  Caminata   matutina  '), 'Caminata matutina');
  // 61 caracteres crudos que quedan en 60 tras normalizar: válido, porque el
  // máximo se cuenta sobre el título ya normalizado.
  const raw = `${'a'.repeat(30)}  ${'b'.repeat(29)}`;
  assert.equal(raw.length, 61);
  assert.equal(normalizeTitle(raw).length, 60);
  assert.equal(isValidTitle(raw), true);
});

// S9 — los dos extremos del rango, con el vacío puesto antes del conteo.
test('S9: vacío tras normalizar se rechaza y 60 se acepta', () => {
  assert.equal(isValidTitle(''), false);
  assert.equal(isValidTitle('     '), false);
  assert.equal(isValidTitle('   \n\t  '), false);
  assert.equal(isValidTitle('a'), true);
  assert.equal(isValidTitle('a'.repeat(MAX_TITLE_LENGTH)), true);
  assert.equal(isValidTitle('a'.repeat(MAX_TITLE_LENGTH + 1)), false);
});

// S9 — se cuenta en puntos de código, no en unidades UTF-16: un emoji es uno.
test('S9: el máximo se cuenta en puntos de código (un emoji no es dos)', () => {
  assert.equal(countCodePoints('🍂'), 1);
  assert.equal('🍂'.length, 2, 'la unidad UTF-16 sí lo cuenta doble');
  assert.equal(isValidTitle(`${'a'.repeat(MAX_TITLE_LENGTH - 1)}🍂`), true);
  assert.equal(isValidTitle(`${'a'.repeat(MAX_TITLE_LENGTH)}🍂`), false);
  assert.equal(countCodePoints(`${'a'.repeat(MAX_TITLE_LENGTH)}🍂`), MAX_TITLE_LENGTH + 1);
});

// S7 — forma exacta `YYYY-MM-DDTHH:mm`, 16 caracteres y ninguna variante.
test('S7: sólo la hora de pared exacta es válida; Z, offset, segundos y fecha sola no', () => {
  assert.equal(isValidWallClockDateTime('2026-03-14T08:30'), true);
  for (const rejected of [
    '2026-03-14T08:30Z',
    '2026-03-14T08:30:00',
    '2026-03-14T08:30-05:00',
    '2026-03-14T08:30+00:00',
    '2026-03-14',
    '2026-03-14 08:30',
    '2026-03-14T08:30:00.000Z',
    '14/03/2026 08:30',
    '2026-3-14T08:30',
    '2026-03-14T8:30',
    '2026-03-14T08',
    '',
  ]) {
    assert.equal(isValidWallClockDateTime(rejected), false, `debería rechazar "${rejected}"`);
  }
});

// S7 — una fecha que no existe en el calendario no es una hora de pared válida.
test('S7: 2026-02-30 no existe y se rechaza; el 29 de febrero bisiesto sí', () => {
  assert.equal(isValidWallClockDateTime('2026-02-30T08:30'), false);
  assert.equal(isValidWallClockDateTime('2026-02-29T08:30'), false);
  assert.equal(isValidWallClockDateTime('2024-02-29T08:30'), true);
  assert.equal(isValidWallClockDateTime('2026-13-01T08:30'), false);
  assert.equal(isValidWallClockDateTime('2026-04-31T08:30'), false);
  assert.equal(isValidWallClockDateTime('2026-03-14T24:00'), false);
  assert.equal(isValidWallClockDateTime('2026-03-14T23:60'), false);
  assert.equal(isValidWallClockDateTime('2026-03-14T23:59'), true);
});

// S1/S7 — la tabla del contrato: el mismo texto, dos zonas, dos instantes.
test('S1/S7: la zona del perfil resuelve el instante UTC del mismo texto', () => {
  assert.equal(
    resolveScheduledAt('2026-03-14T08:30', 'America/Bogota')?.toISOString(),
    '2026-03-14T13:30:00.000Z',
  );
  assert.equal(
    resolveScheduledAt('2026-03-14T08:30', 'Europe/Madrid')?.toISOString(),
    '2026-03-14T07:30:00.000Z',
  );
});

// S8 — el hueco del cambio de horario no existe: se rechaza, no se corre.
test('S8: una hora de pared inexistente en la zona se rechaza', () => {
  // America/New_York salta de 02:00 a 03:00 el 2026-03-08.
  assert.equal(resolveScheduledAt('2026-03-08T02:30', 'America/New_York'), null);
  // Europe/Madrid salta de 02:00 a 03:00 el 2026-03-29.
  assert.equal(resolveScheduledAt('2026-03-29T02:30', 'Europe/Madrid'), null);
  // La hora de pared inválida de forma también falla acá.
  assert.equal(resolveScheduledAt('2026-02-30T08:30', 'America/Bogota'), null);
});

// S8 — la hora ambigua se resuelve en su PRIMERA ocurrencia y no es error.
test('S8: una hora ambigua se resuelve en su primera ocurrencia', () => {
  // America/New_York repite 01:30 el 2026-11-01: EDT (-04:00) primero, EST (-05:00) después.
  assert.equal(
    resolveScheduledAt('2026-11-01T01:30', 'America/New_York')?.toISOString(),
    '2026-11-01T05:30:00.000Z',
  );
  // Europe/Madrid repite 02:30 el 2026-10-25: CEST (+02:00) primero.
  assert.equal(
    resolveScheduledAt('2026-10-25T02:30', 'Europe/Madrid')?.toISOString(),
    '2026-10-25T00:30:00.000Z',
  );
});

// S13 — enumeración cerrada, en el orden del contrato.
test('S13: los estados son los tres del contrato, ni uno más', () => {
  assert.deepEqual([...ACTIVITY_STATUSES], ['PENDING_APPROVAL', 'APPROVED', 'REJECTED']);
});

// S13 — nace SIEMPRE por aprobar y no hay parámetro que permita pedir otro estado.
test('S13: la fábrica siempre devuelve PENDING_APPROVAL, aunque el input lo pida', () => {
  assert.equal(createActivity(input()).status, 'PENDING_APPROVAL');
  assert.equal(
    createActivity(input({ scheduledAt: new Date('2020-01-01T00:00:00.000Z') })).status,
    'PENDING_APPROVAL',
    'una actividad pasada también nace por aprobar',
  );
  // Un `status` colado en el input es un campo que esta HU no define (S15): la
  // fábrica no lo copia. El tipo no lo admite; el runtime tampoco lo respeta.
  const rogue = { ...input(), status: 'APPROVED' } as unknown as ActivityCreateInput;
  assert.equal(createActivity(rogue).status, 'PENDING_APPROVAL');
});

// S14 — la forma persistida exacta, con el reloj inyectado.
test('S14: la fábrica entrega la forma persistida completa y sin campos de más', () => {
  const activity = createActivity(input({ title: '  Caminata   matutina ' }));

  assert.deepEqual(activity, {
    seniorId: SENIOR_ID,
    title: 'Caminata matutina',
    scheduledAt: new Date('2026-03-14T13:30:00.000Z'),
    timezone: 'America/Bogota',
    status: 'PENDING_APPROVAL',
    createdBy: CAREGIVER_ID,
    createdAt: NOW,
    updatedAt: NOW,
  });
  assert.deepEqual(Object.keys(activity).sort(), [
    'createdAt',
    'createdBy',
    'scheduledAt',
    'seniorId',
    'status',
    'timezone',
    'title',
    'updatedAt',
  ]);
});

// Invariantes de la fábrica: el caso de uso ya tradujo el 400, así que un input
// inválido que llegue hasta acá es un bug del caller.
test('la fábrica rechaza un título inválido y un instante que no es fecha', () => {
  assert.throws(() => createActivity(input({ title: '   ' })), /título/);
  assert.throws(() => createActivity(input({ title: 'a'.repeat(61) })), /título/);
  assert.throws(
    () => createActivity(input({ scheduledAt: new Date(Number.NaN) })),
    /instante|scheduledAt/,
  );
});
