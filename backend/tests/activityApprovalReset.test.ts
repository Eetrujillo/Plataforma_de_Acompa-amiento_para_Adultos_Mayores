/**
 * HU-017/T2 — el plan de la reapertura (`domain/approvalReset.ts`), S5 y S15.
 *
 * Dominio puro, sin Express y sin Mongoose. Los criterios que pina este archivo
 * son los de S15 tal como quedaron decididos en L2/L3:
 * - la frontera es el DÍA LOCAL de cada ocurrencia, leída en el `timezone` que
 *   esa ocurrencia guardó al crearse (el mismo `localDay` del retiro de HU-016);
 * - lo de días anteriores es historial y NO se reabre;
 * - el alcance no mira quién aprobó ni con qué signo: reabre lo aprobado por el
 *   adulto mayor y lo rechazado, igual que lo aprobado por el de confianza;
 * - una ocurrencia retirada no se resucita (S5: no las borra ni las revive) y
 *   una que ya está `PENDING_APPROVAL` no está en el plan;
 * - el plan sale en orden cronológico, como el del retiro.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { planApprovalReset } from '../src/modules/activities/domain/approvalReset.ts';
import type { ActivityRecord } from '../src/modules/activities/domain/activity.ts';

const SENIOR = '507f1f77bcf86cd799439011';
const CAREGIVER = '507f1f77bcf86cd799439012';
const SERIES = '507f1f77bcf86cd799439013';
const TIMEZONE = 'America/Bogota';
/** Lo que el registro de S4 guardó cuando esas ocurrencias se decidieron. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');
/** Las 07:00 del sábado 14 de marzo en Bogotá (UTC-5): el «hoy» de los tests. */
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

/** Una ocurrencia decidida, con su registro de S4. */
function decided(
  id: string,
  scheduledAt: string,
  overrides: Partial<ActivityRecord> = {},
): ActivityRecord {
  return occurrence(id, scheduledAt, {
    status: 'APPROVED',
    approvedBy: CAREGIVER,
    approvedAt: DECIDED_AT,
    updatedAt: DECIDED_AT,
    ...overrides,
  });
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

// ─── S15: hoy y adelante se reabre; el pasado es historial ────────────────

test('S15: reabre lo decidido de hoy en adelante y no toca los días anteriores', () => {
  const serie = [
    decided('a10', '2026-03-10T13:30:00.000Z'),
    decided('a11', '2026-03-11T13:30:00.000Z'),
    decided('a12', '2026-03-12T13:30:00.000Z'),
    decided('a13', '2026-03-13T13:30:00.000Z'),
    decided('a14', '2026-03-14T13:30:00.000Z'),
    decided('a15', '2026-03-15T13:30:00.000Z'),
  ];

  assert.deepEqual([...planApprovalReset(serie, NOW)], ['a14', 'a15']);
});

test('S15: el alcance no mira quién aprobó, así que alcanza al adulto mayor', () => {
  // S15 lo dice explícitamente: un cambio de designación reabre la decisión
  // también para lo que el propio adulto mayor aprobó. El plan no recibe la
  // sesión, y es a propósito: no hay autor que lo exima.
  const delAdultoMayor = decided('propia', '2026-03-14T13:30:00.000Z', {
    approvedBy: SENIOR,
  });

  assert.deepEqual([...planApprovalReset([delAdultoMayor], NOW)], ['propia']);
});

test('S15: lo rechazado también vuelve a por aprobar; la decisión no tiene signo', () => {
  const rechazada = decided('rechazada', '2026-03-15T13:30:00.000Z', {
    status: 'REJECTED',
  });

  assert.deepEqual([...planApprovalReset([rechazada], NOW)], ['rechazada']);
});

test('S5: una ocurrencia retirada no se reabre aunque sea futura y esté decidida', () => {
  // Retirar no resucita nada: su documento es la evidencia del historial de
  // HU-016 y reabrirlo lo devolvería a la rutina sin que nadie lo pida.
  const retirada = decided('retirada', '2026-03-15T13:30:00.000Z', {
    deletedAt: new Date('2026-03-13T09:00:00.000Z'),
    deletedBy: CAREGIVER,
  });

  assert.deepEqual([...planApprovalReset([retirada], NOW)], []);
});

test('S15: lo que ya está PENDING_APPROVAL no se vuelve a pedir', () => {
  // El plan no puede devolver un id que el `updateMany` reescribiría sin
  // cambiar nada: un segundo reset tiene que ser una escritura de cero filas.
  const serie = [
    occurrence('pendienteHoy', '2026-03-14T13:30:00.000Z'),
    occurrence('pendienteManana', '2026-03-15T13:30:00.000Z'),
    decided('decididaManana', '2026-03-15T16:30:00.000Z'),
  ];

  assert.deepEqual([...planApprovalReset(serie, NOW)], ['decididaManana']);
});

// ─── S15: la zona es la de la propia ocurrencia ───────────────────────────

test('S15: cada ocurrencia se juzga en el snapshot de su propia zona', () => {
  // El MISMO instante, dos zonas: en Bogotá (UTC-5) son las 00:00 del 14 y el
  // «hoy» del servidor también es el 14, así que se reabre; en Kiritimati
  // (UTC+14) ese instante ya es el 14 a las 19:00 pero el «hoy» de allá es el
  // 15, así que es historia y no se toca. Una sola zona para toda la serie
  // contestaría las dos igual y este test fallaría.
  const bogota = decided('bogota', '2026-03-14T05:00:00.000Z');
  const kiritimati = decided('kiritimati', '2026-03-14T05:00:00.000Z', {
    timezone: 'Pacific/Kiritimati',
  });

  assert.deepEqual([...planApprovalReset([kiritimati, bogota], NOW)], ['bogota']);
});

// ─── El orden y el caso vacío ─────────────────────────────────────────────

test('S15: el plan sale en orden cronológico, no en el del arreglo recibido', () => {
  // El puerto ya devuelve lo decidido ordenado, pero el plan no depende de eso.
  const desordenada = [...sixDays()]
    .map((record, index) =>
      index >= 4 ? decided(record.id, record.scheduledAt.toISOString()) : record,
    )
    .reverse();

  assert.deepEqual([...planApprovalReset(desordenada, NOW)], ['a14', 'a15']);
});

test('S15: sin nada que reabrir el plan es un arreglo vacío', () => {
  assert.deepEqual([...planApprovalReset([], NOW)], []);
  // Y una serie entera en el pasado tampoco produce ids: la reasignación
  // responde 200 sin escribir una sola fila.
  const pasado = [
    decided('a10', '2026-03-10T13:30:00.000Z'),
    decided('a11', '2026-03-11T13:30:00.000Z'),
    decided('a12', '2026-03-12T13:30:00.000Z'),
    decided('a13', '2026-03-13T13:30:00.000Z'),
  ];
  assert.deepEqual([...planApprovalReset(pasado, NOW)], []);
});
