/**
 * HU-016/T2 — el plan del retiro suave (`domain/retirement.ts`).
 *
 * Dominio puro, sin Express y sin Mongoose. Los criterios que pina este archivo:
 * la frontera es el DÍA LOCAL de cada ocurrencia leído en su propio snapshot de
 * zona (S6), lo de días anteriores es historia y no se toca (S3), lo ya retirado
 * no se vuelve a pedir (S7) y el resultado sale en orden cronológico.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { planRetirement } from '../src/modules/activities/domain/retirement.ts';
import type { ActivityRecord } from '../src/modules/activities/domain/activity.ts';

const SENIOR = '507f1f77bcf86cd799439011';
const CAREGIVER = '507f1f77bcf86cd799439012';
const SERIES = '507f1f77bcf86cd799439013';
const TIMEZONE = 'America/Bogota';

/**
 * Sábado 14 de marzo de 2026, 12:00Z: las 07:00 del 14 en Bogotá (UTC-5), antes
 * de la ocurrencia de las 08:30. El «hoy» de todos los tests.
 */
const NOW = new Date('2026-03-14T12:00:00.000Z');

/** En Bogotá (UTC-5) la hora de pared `08:30` es `13:30Z`. */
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
    repeat: { type: 'DAILY', endsAt: '2026-03-15' },
    ...overrides,
  };
}

/** Los días 10 a 15 de marzo, todos a las 08:30 de Bogotá. */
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

// ─── S6/S3: la frontera es el día local, y el pasado no se toca ───────────

test('S6: retira de hoy en adelante y deja intactos los días anteriores', () => {
  const retired = planRetirement(sixDays(), NOW);

  assert.deepEqual([...retired], ['a14', 'a15']);
});

test('S6: el resultado sale en orden cronológico, no en el del arreglo recibido', () => {
  // El puerto devuelve la serie en orden, pero el plan no puede depender de eso:
  // con la misma serie al revés, lo retirado sale igual en orden cronológico.
  const desordenada = [...sixDays()].reverse();

  assert.deepEqual([...planRetirement(desordenada, NOW)], ['a14', 'a15']);
});

test('S7: una ocurrencia ya retirada no vuelve a aparecer en el plan', () => {
  const yaRetirada = new Date('2026-03-13T09:00:00.000Z');
  const serie = sixDays().map((record) =>
    record.id === 'a14' ? { ...record, deletedAt: yaRetirada, deletedBy: CAREGIVER } : record,
  );

  assert.deepEqual([...planRetirement(serie, NOW)], ['a15']);
});

test('S3: una serie entera en el pasado no retira nada', () => {
  const pasado = [
    occurrence('a10', '2026-03-10T13:30:00.000Z'),
    occurrence('a11', '2026-03-11T13:30:00.000Z'),
    occurrence('a12', '2026-03-12T13:30:00.000Z'),
  ];

  assert.deepEqual([...planRetirement(pasado, NOW)], []);
});

// ─── S6: la zona es la de la propia ocurrencia ───────────────────────────

test('S6: cada ocurrencia se juzga en el snapshot de su propia zona', () => {
  // Tokio no tiene horario de verano: `now` son las 21:00 del 14, y el instante
  // del 13 a las 16:00Z ya es el 14 a la 01:00 en Tokio — hoy, así que se retira.
  const tokio = occurrence('t01', '2026-03-13T16:00:00.000Z', { timezone: 'Asia/Tokyo' });
  // Phoenix tampoco: `now` son las 05:00 del 14, y el instante del 14 a las
  // 05:00Z todavía es el 13 a las 22:00 allá — ayer, así que NO se retira, aunque
  // en Bogotá ese mismo instante sea las 00:00 del 14.
  const phoenix = occurrence('p01', '2026-03-14T05:00:00.000Z', { timezone: 'America/Phoenix' });

  assert.deepEqual([...planRetirement([phoenix, tokio], NOW)], ['t01']);
});
