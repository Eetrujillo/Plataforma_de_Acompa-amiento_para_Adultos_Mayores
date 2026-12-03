/**
 * HU-024/T1 — el dominio puro del SOS por presión sostenida (S1, S3, S4).
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - la hora de activación la manda el CLIENTE (S3) porque es la única forma de
 *   conservar la hora real de un toque encolado sin red (lo exige HU-029):
 *   instante ISO-8601 con zona, no más de 60 segundos en el futuro y no más de
 *   24 horas en el pasado; `reportedAt` SIEMPRE es del servidor;
 * - una sola alerta abierta por perfil (S4): el reenvío mueve la hora SÓLO si
 *   la nueva es estrictamente más reciente — la más vieja no la hace
 *   retroceder, y la igual no la reescribe;
 * - la fábrica no lee el reloj: el instante llega ya fijado por el caso de uso,
 *   como `createdAt` en la bitácora.
 *
 * Sin Mongoose, sin Express, sin leer el reloj: TODAS las funciones que acá se
 * ejercitan son puras y reciben el `now` por parámetro.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SOS_ACTIVATED_AT_FUTURE_SKEW_SECONDS,
  SOS_ACTIVATED_AT_MAX_AGE_HOURS,
  createSosAlert,
  isActivationInstant,
  isWithinActivationWindow,
  isValidActivatedAt,
  planActivatedAtMove,
} from '../src/modules/sos/domain/sosAlert.ts';

/** El reloj fijo del round. */
const NOW = new Date('2026-01-01T00:00:00.000Z');

// ─── S3: la forma del instante, antes de mirar ninguna ventana ─────────────

test('S3: activatedAt tiene que ser un texto ISO-8601 con zona; sin forma entra igual', () => {
  // Formas válidas: 'Z' o offset explícito, con o sin segundos y fracción.
  assert.ok(isActivationInstant('2026-01-01T00:00:00Z'));
  assert.ok(isActivationInstant('2026-01-01T00:00:00.500Z'));
  assert.ok(isActivationInstant('2026-01-01T00:00Z'));
  assert.ok(isActivationInstant('2025-12-31T19:00:00-05:00'));

  // Falta la zona, falta la hora, no es fecha: son el mismo error del caso de
  // uso (INVALID_ACTIVATED_AT), porque para el cliente el problema es el campo.
  assert.ok(!isActivationInstant('2026-01-01')); // sólo fecha
  assert.ok(!isActivationInstant('2026-01-01T00:00:00')); // sin zona
  assert.ok(!isActivationInstant('2026-01-01 00:00:00Z')); // espacio, no 'T'
  assert.ok(!isActivationInstant('2026-13-01T00:00:00Z')); // mes inexistente
  assert.ok(!isActivationInstant('2026-02-30T00:00:00Z')); // fecha inexistente
  assert.ok(!isActivationInstant(''));
  assert.ok(!isActivationInstant('no-es-hora'));

  // Mandarlo como número u objeto también es un texto que no calza.
  assert.ok(!isActivationInstant(123));
  assert.ok(!isActivationInstant(null));
  assert.ok(!isActivationInstant(undefined));
});

// ─── S3: la ventana contra el reloj del pedido ─────────────────────────────

test('S3: la ventana es inclusiva en los dos bordes — 60 s y 24 h exactos entran', () => {
  const limiteFuturo = new Date(
    NOW.getTime() + SOS_ACTIVATED_AT_FUTURE_SKEW_SECONDS * 1000,
  );
  const limitePasado = new Date(NOW.getTime() - SOS_ACTIVATED_AT_MAX_AGE_HOURS * 60 * 60 * 1000);
  assert.equal(limiteFuturo.toISOString(), '2026-01-01T00:01:00.000Z');
  assert.equal(limitePasado.toISOString(), '2025-12-31T00:00:00.000Z');
  assert.ok(isWithinActivationWindow(limiteFuturo, NOW));
  assert.ok(isWithinActivationWindow(limitePasado, NOW));
  // El propio instante del reloj también entra.
  assert.ok(isWithinActivationWindow(NOW, NOW));
});

test('S3: un segundo de más en cualquiera de los dos lados queda afuera', () => {
  assert.ok(
    !isWithinActivationWindow(new Date(NOW.getTime() + 61_000), NOW),
    'más de 60 s en el futuro es inválido',
  );
  assert.ok(
    !isWithinActivationWindow(new Date(NOW.getTime() - 25 * 60 * 60 * 1000), NOW),
    'más de 24 h en el pasado es inválido',
  );
  assert.ok(
    !isWithinActivationWindow(new Date(NOW.getTime() - 86400_001), NOW),
    'un milisegundo más allá de 24 h es inválido',
  );
});

test('S3: isValidActivatedAt es la validación COMPLETA: forma y ventana juntas', () => {
  // Una forma válida dentro de la ventana.
  assert.ok(isValidActivatedAt('2026-01-01T00:00:30Z', NOW));
  // Forma válida, fuera de la ventana por los dos lados.
  assert.ok(!isValidActivatedAt('2026-01-01T00:02:00Z', NOW));
  assert.ok(!isValidActivatedAt('2025-12-30T23:00:00Z', NOW));
  // Forma rota: inválida aunque la ventana no haya dicho nada.
  assert.ok(!isValidActivatedAt('2026-01-01T00:00:00', NOW));
  // Con offset: un mismo instante, una sola forma válida.
  assert.ok(isValidActivatedAt('2025-12-31T19:00:00-05:00', NOW));
});

// ─── S1/S3: la fábrica, sin reloj y sin id ─────────────────────────────────

test('S1/S3: createSosAlert arma el documento sin id y no lee el reloj', () => {
  const activatedAt = new Date('2025-12-31T23:59:50.000Z');
  const reportedAt = new Date('2026-01-01T00:00:00.000Z');
  const alert = createSosAlert({
    seniorId: '507f1f77bcf86cd799439011',
    activatedAt,
    reportedAt,
  });
  // Los campos exactos del documento, campo por campo (sin spread del input).
  assert.deepEqual(Object.keys(alert).sort(), ['activatedAt', 'reportedAt', 'seniorId', 'status']);
  assert.equal(alert.seniorId, '507f1f77bcf86cd799439011');
  assert.equal(alert.status, 'ACTIVE');
  assert.equal(alert.activatedAt.toISOString(), activatedAt.toISOString());
  assert.equal(alert.reportedAt.toISOString(), reportedAt.toISOString());
  // S1: el documento es congelado — el caller no puede colar un id ni reescribir.
  assert.ok(Object.isFrozen(alert));
  assert.equal((alert as { id?: unknown }).id, undefined);
});

test('S1: la fábrica exige los dos instantes ya fijados: un reloj acá sería la segunda lectura', () => {
  assert.throws(
    () =>
      createSosAlert({
        seniorId: '507f1f77bcf86cd799439011',
        activatedAt: new Date(NaN),
        reportedAt: NOW,
      }),
    /activatedAt/,
  );
  assert.throws(
    () =>
      createSosAlert({
        seniorId: '507f1f77bcf86cd799439011',
        activatedAt: NOW,
        reportedAt: new Date(NaN),
      }),
    /reportedAt/,
  );
  assert.throws(
    () =>
      // Un id con otra forma: la fábrica no consulta la base; el caller ya
      // respondió el 404 antes de llegar.
      createSosAlert({
        seniorId: 'no-es-hex',
        activatedAt: NOW,
        reportedAt: NOW,
      }),
    /seniorId/,
  );
});

// ─── S4: la regla de la más reciente, función pura ─────────────────────────

test('S4: la nueva hora MUEVE la guardada sólo si es estrictamente más reciente', () => {
  const guardada = new Date('2026-01-01T00:00:00.000Z');
  const masReciente = new Date('2026-01-01T00:00:01.000Z');

  const plan = planActivatedAtMove(masReciente, guardada);
  assert.equal(plan.kind, 'MOVE');
  assert.ok(plan.kind === 'MOVE' && plan.activatedAt === masReciente);
});

test('S4: la igual NO reescribe y la más vieja NO retrocede', () => {
  const guardada = new Date('2026-01-01T00:00:00.000Z');
  // Reintento offline que llega con la MISMA hora: no hay nada que escribir.
  assert.deepEqual(planActivatedAtMove(guardada, guardada), { kind: 'KEEP' });
  // Un reintento que aparece después con la hora original más vieja: gana la
  // más reciente, y la alerta no retrocede.
  const masVieja = new Date('2025-12-31T23:59:00.000Z');
  assert.deepEqual(planActivatedAtMove(masVieja, guardada), { kind: 'KEEP' });
});
