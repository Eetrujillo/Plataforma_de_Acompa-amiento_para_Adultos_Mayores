/**
 * HU-019/T1 — el plan del cumplimiento (`domain/completion.ts`), S1, S3, S4 y S5.
 *
 * Dominio puro, sin Express y sin Mongoose: recibe la ocurrencia tal como está
 * guardada, la dirección y el instante del reloj, y devuelve qué escribir. Los
 * criterios que pina este archivo son los de las specs, en el orden en que el
 * plan los aplica:
 *
 * - S1: confirmar escribe el instante del reloj del servidor, el mismo que el
 *   caso de uso leyó una sola vez;
 * - S5: la marca no se reescribe — confirmar lo confirmado y deshacer lo no
 *   confirmado no escriben nada;
 * - S2: deshacer pide BORRAR la marca, no escribir otra cosa;
 * - S3: sólo una ocurrencia `APPROVED` entra; por aprobar y rechazada no;
 * - S4: la frontera es el día local de la ocurrencia leído en su `timezone`, y
 *   sólo el de hoy; el borde se juzga con el día, no con el instante;
 * - S3 manda sobre S4: una ocurrencia por aprobar de ayer es un estado, no un
 *   día cerrado;
 * - una retirada no se confirma ni se deshace (S7: para la API ya no existe).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  COMPLETED_AT_FUTURE_SKEW_SECONDS,
  COMPLETED_AT_MAX_AGE_HOURS,
  isWithinCompletionWindow,
  isValidCompletedAt,
  planCompletion,
} from '../src/modules/activities/domain/completion.ts';
import type { ActivityRecord } from '../src/modules/activities/domain/activity.ts';

const SENIOR = '507f1f77bcf86cd799439011';
const CAREGIVER = '507f1f77bcf86cd799439012';
const SERIES = '507f1f77bcf86cd799439013';
const TIMEZONE = 'America/Bogota';
/** Las 07:00 del sábado 14 de marzo de 2026 en Bogotá (UTC-5). */
const NOW = new Date('2026-03-14T12:00:00.000Z');
/** La ocurrencia del día: 08:30 del sábado 14 en Bogotá es `13:30Z`. */
const TODAY = '2026-03-14T13:30:00.000Z';
/** La de ayer: 08:30 del viernes 13 en Bogotá. */
const YESTERDAY = '2026-03-13T13:30:00.000Z';

/** Una ocurrencia aprobada —lo único que se puede confirmar— con la forma del registro. */
function approved(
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
    status: 'APPROVED',
    createdBy: CAREGIVER,
    createdAt: new Date('2026-03-01T00:00:00.000Z'),
    updatedAt: new Date('2026-03-01T00:00:00.000Z'),
    seriesId: SERIES,
    repeat: { type: 'DAILY', endsAt: '2026-03-20' },
    ...overrides,
  };
}

/** S1: el plan de confirmar una ocurrencia de hoy escribe el instante del reloj. */
test('S1: confirmar la ocurrencia aprobada de hoy escribe el instante del reloj', () => {
  const plan = planCompletion(approved('a1', TODAY), 'CONFIRM', NOW);

  assert.equal(plan.kind, 'CONFIRM');
  assert.ok(plan.kind === 'CONFIRM');
  // El MISMO instante que el reloj del caso de uso: no hay una segunda lectura
  // ni un sello propio del plan.
  assert.equal(plan.completedAt.getTime(), NOW.getTime());
});

/** S5: la marca es evidencia y no se reescribe; repetir no escribe nada. */
test('S5: confirmar lo ya confirmado no reescribe la marca', () => {
  const marked = approved('a1', TODAY, { completedAt: new Date('2026-03-14T12:05:00.000Z') });

  const plan = planCompletion(marked, 'CONFIRM', NOW);

  assert.equal(plan.kind, 'IDEMPOTENT');
});

/** S5: deshacer lo que nunca se confirmó tampoco escribe. */
test('S5: deshacer una ocurrencia sin marca no escribe nada', () => {
  const plan = planCompletion(approved('a1', TODAY), 'UNDO', NOW);

  assert.equal(plan.kind, 'IDEMPOTENT');
});

/**
 * S5 manda sobre S4 cuando no hay nada que escribir. Un reintento de red que
 * cruza la medianoche del adulto mayor no puede convertirse en un `409`
 * visible: la marca ya está como el pedido la quiere, así que se responde por
 * ella. El día sigue mandando cuando de verdad hay algo que escribir.
 */
test('S5: un reintento que cruza la medianoche responde por lo que ya estaba', () => {
  const marked = approved('a1', TODAY, { completedAt: new Date('2026-03-14T12:05:00.000Z') });
  const tomorrow = new Date('2026-03-15T12:00:00.000Z');

  assert.equal(planCompletion(marked, 'CONFIRM', tomorrow).kind, 'IDEMPOTENT');
  assert.equal(planCompletion(approved('a1', TODAY), 'UNDO', tomorrow).kind, 'IDEMPOTENT');
  // Y el día sigue cerrando la ocurrencia de ayer cuando SÍ hay algo que escribir.
  assert.equal(planCompletion(approved('a1', TODAY), 'CONFIRM', tomorrow).kind, 'DAY_CLOSED');
  assert.equal(planCompletion(marked, 'UNDO', tomorrow).kind, 'DAY_CLOSED');
});

/** S2: deshacer pide borrar la marca —la clave deja de existir—, no otra fecha. */
test('S2: deshacer una ocurrencia confirmada pide borrar la marca', () => {
  const marked = approved('a1', TODAY, { completedAt: new Date('2026-03-14T12:05:00.000Z') });

  const plan = planCompletion(marked, 'UNDO', NOW);

  assert.equal(plan.kind, 'CLEAR');
});

/** S3: por aprobar no se confirma ni se deshace, en ninguna dirección. */
test('S3: una ocurrencia por aprobar no se confirma ni se deshace', () => {
  const pending = approved('a1', TODAY, { status: 'PENDING_APPROVAL' });

  assert.equal(planCompletion(pending, 'CONFIRM', NOW).kind, 'NOT_APPROVED');
  assert.equal(planCompletion(pending, 'UNDO', NOW).kind, 'NOT_APPROVED');
});

/** S3: rechazada tampoco: la aprobación es lo único que habilita el cumplimiento. */
test('S3: una ocurrencia rechazada no se confirma ni se deshace', () => {
  const rejected = approved('a1', TODAY, {
    status: 'REJECTED',
    approvedBy: CAREGIVER,
    approvedAt: new Date('2026-03-14T11:00:00.000Z'),
  });

  assert.equal(planCompletion(rejected, 'CONFIRM', NOW).kind, 'NOT_APPROVED');
  assert.equal(planCompletion(rejected, 'UNDO', NOW).kind, 'NOT_APPROVED');
});

/** S4: el pasado es historial; no se reescribe confirmando ni deshaciendo. */
test('S4: la ocurrencia de ayer no se confirma: su día local ya cerró', () => {
  assert.equal(planCompletion(approved('a0', YESTERDAY), 'CONFIRM', NOW).kind, 'DAY_CLOSED');

  const marked = approved('a0', YESTERDAY, {
    completedAt: new Date('2026-03-13T13:35:00.000Z'),
  });
  assert.equal(planCompletion(marked, 'UNDO', NOW).kind, 'DAY_CLOSED');
});

/**
 * S4: la frontera se juzga por DÍA LOCAL, no por el instante. Un segundo antes
 * de la medianoche del adulto mayor todavía es hoy; la medianoche exacta ya no.
 */
test('S4: el último segundo del día local es hoy y la medianoche siguiente ya no', () => {
  // 23:59:59.999 del viernes 13 en Bogotá es `04:59:59.999Z` del sábado 14.
  const lastSecond = new Date('2026-03-14T04:59:59.999Z');
  // La ocurrencia del viernes 13 a las 08:30 de Bogotá sigue siendo «hoy».
  assert.equal(
    planCompletion(approved('a0', YESTERDAY), 'CONFIRM', lastSecond).kind,
    'CONFIRM',
  );

  // Las 00:00 exactas del sábado 14 en Bogotá son `05:00Z`: el día de la
  // ocurrencia del viernes ya cerró.
  const midnight = new Date('2026-03-14T05:00:00.000Z');
  assert.equal(planCompletion(approved('a0', YESTERDAY), 'CONFIRM', midnight).kind, 'DAY_CLOSED');
});

/**
 * S4: el día se lee en el `timezone` de la ocurrencia, no en UTC. Las 21:00 del
 * viernes en Bogotá ya son sábado en UTC: con el día de UTC la ocurrencia sería
 * «de hoy» y el adulto mayor estaría confirmando lo de ayer.
 */
test('S4: el día se juzga en la zona de la ocurrencia y no en UTC', () => {
  // `2026-03-14T02:00Z` = viernes 13, 21:00 en Bogotá. En UTC es sábado 14.
  const lateNight = approved('a0', '2026-03-14T02:00:00.000Z');
  assert.equal(lateNight.scheduledAt.toISOString().slice(0, 10), '2026-03-14');

  // El «ahora» es el sábado 14 a las 07:00 de Bogotá: el día LOCAL de la
  // ocurrencia (viernes 13) ya pasó, aunque en UTC los dos sean el día 14.
  assert.equal(planCompletion(lateNight, 'CONFIRM', NOW).kind, 'DAY_CLOSED');
});

/** El estado manda sobre el reloj: por aprobar de ayer es un estado, no un día cerrado. */
test('S3 manda sobre S4: una ocurrencia por aprobar de ayer no es un día cerrado', () => {
  const pendingYesterday = approved('a0', YESTERDAY, { status: 'PENDING_APPROVAL' });

  assert.equal(planCompletion(pendingYesterday, 'CONFIRM', NOW).kind, 'NOT_APPROVED');
});

/** S7: para la API una retirada ya no existe —el mismo `404` de la edición—. */
test('S7: una ocurrencia retirada no se confirma ni se deshace', () => {
  const retired = approved('a1', TODAY, {
    deletedAt: new Date('2026-03-14T09:00:00.000Z'),
    deletedBy: CAREGIVER,
  });

  assert.equal(planCompletion(retired, 'CONFIRM', NOW).kind, 'RETIRED');
  assert.equal(planCompletion(retired, 'UNDO', NOW).kind, 'RETIRED');
});

// ─── S9/HU-029: el instante del toque que viaja desde la cola offline ────────

/**
 * S9: la marca se escribe con el instante del toque, NO con el reloj del
 * pedido. Es la segunda excepción declarada del repo, hermana de `activatedAt`
 * del SOS: una confirmación hecha sin red conserva SU hora.
 */
test('S9: confirmar con instante del cliente escribe ESE instante, no el del reloj', () => {
  /** El toque: 09:00 de Bogotá, cinco horas antes del reloj del pedido. */
  const toque = new Date('2026-03-14T14:00:00.000Z');

  const plan = planCompletion(approved('a1', TODAY), 'CONFIRM', NOW, toque);

  assert.equal(plan.kind, 'CONFIRM');
  assert.ok(plan.kind === 'CONFIRM');
  assert.equal(plan.completedAt.getTime(), toque.getTime());
  assert.notEqual(plan.completedAt.getTime(), NOW.getTime());
});

/**
 * S9: la frontera de día se juzga con el DÍA DEL TOQUE, no con el de la
 * sincronización. El caso que S9 existe para resolver: el adulto marcó el
 * sábado 22:00, la cola sincronizó después de la medianoche. Con el reloj del
 * pedido sería `DAY_CLOSED` y la confirmación hecha de buena fe se perdería.
 */
test('S9: la confirmación encolada que cruzó la medianoche sigue siendo del día', () => {
  /** El toque: 22:00 del sábado 14 en Bogotá = `2026-03-15T03:00Z`. */
  const toque = new Date('2026-03-15T03:00:00.000Z');
  /** El reloj de la sincronización: 01:00 del domingo 15 en Bogotá. */
  const sync = new Date('2026-03-15T06:00:00.000Z');

  // Contra S1 (el plan sin instante): el día del reloj de sync ya es el 15 y
  // la ocurrencia es del 14 — sería DAY_CLOSED.
  assert.equal(planCompletion(approved('a1', TODAY), 'CONFIRM', sync).kind, 'DAY_CLOSED');
  // Con el instante del toque, el día es el 14 de la ocurrencia: se escribe.
  const plan = planCompletion(approved('a1', TODAY), 'CONFIRM', sync, toque);
  assert.equal(plan.kind, 'CONFIRM');
  assert.ok(plan.kind === 'CONFIRM');
  assert.equal(plan.completedAt.getTime(), toque.getTime());
});

/**
 * S9: el instante del toque no relaja la frontera — un toque fuera del día
 * local de la ocurrencia sigue siendo `DAY_CLOSED`, aunque esté dentro de la
 * ventana de 24 h. La ventana dice «plausible»; el día dice «de esta agenda».
 */
test('S9: un toque del día de ayer sobre la ocurrencia de hoy sigue cerrado', () => {
  /** Ayer 22:00 Bogotá, dentro de la ventana de 24 h del reloj del pedido. */
  const toqueDeAyer = new Date('2026-03-14T03:00:00.000Z');

  const plan = planCompletion(approved('a1', TODAY), 'CONFIRM', NOW, toqueDeAyer);

  assert.equal(plan.kind, 'DAY_CLOSED');
});

/** S9: el deshacer no define campos — un instante no lo honra y no cambia nada. */
test('S9: el deshacer sigue juzgando el día con el reloj del pedido', () => {
  const sync = new Date('2026-03-15T06:00:00.000Z');
  const toque = new Date('2026-03-15T03:00:00.000Z');
  const confirmada = approved('a1', TODAY, {
    completedAt: new Date('2026-03-14T14:00:00.000Z'),
  });

  // Al deshacer, el «hoy» es el del reloj: la ocurrencia del 14 con reloj del
  // 15 está cerrada, con o sin instante en el pedido.
  assert.equal(planCompletion(confirmada, 'UNDO', sync, toque).kind, 'DAY_CLOSED');
});

/** S9: los bordes de la ventana son inclusivos, como en el SOS. */
test('S9: la ventana admite 60 s de futuro y 24 h de pasado exactos', () => {
  const bordeFuturo = new Date(NOW.getTime() + COMPLETED_AT_FUTURE_SKEW_SECONDS * 1000);
  const bordePasado = new Date(NOW.getTime() - COMPLETED_AT_MAX_AGE_HOURS * 60 * 60 * 1000);

  assert.equal(isWithinCompletionWindow(bordeFuturo, NOW), true);
  assert.equal(isWithinCompletionWindow(bordePasado, NOW), true);
  assert.equal(
    isWithinCompletionWindow(new Date(bordeFuturo.getTime() + 1), NOW),
    false,
    'un milisegundo de más en el futuro no entra',
  );
  assert.equal(
    isWithinCompletionWindow(new Date(bordePasado.getTime() - 1), NOW),
    false,
    'un milisegundo de más en el pasado no entra',
  );
});

/** S9: la forma es la MISMA regla del SOS — instante ISO-8601 con zona. */
test('S9: la forma exige instante ISO-8601 con zona', () => {
  const mañana = new Date(NOW.getTime() - 60_000);
  assert.equal(isValidCompletedAt(mañana.toISOString(), NOW), true);
  // Hora de pared sin zona: no se puede resolver contra una zona que no viaja.
  assert.equal(isValidCompletedAt('2026-03-14T09:00', NOW), false);
  assert.equal(isValidCompletedAt('2026-03-14 09:00:00', NOW), false);
  assert.equal(isValidCompletedAt(1234, NOW), false);
  assert.equal(isValidCompletedAt(undefined, NOW), false);
});
