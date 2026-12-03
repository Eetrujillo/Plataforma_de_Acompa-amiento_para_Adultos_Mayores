/**
 * HU-026/T3 — el envoltorio seguro del notificador (S6).
 *
 * S6: la entrega es del transporte, no del caso de uso — si el canal falla, el
 * sobre HTTP sale igual y queda un `warn`. El caso de uso (y el controlador)
 * consumen un puerto `SosNotifierPort` que NUNCA rechaza; `createSafeSosNotifier`
 * es el único lugar que traduce un canal caído en un `warn`. Un criterio por
 * test: el envoltorio no rechaza y avisa, y entrega el evento cuando el canal
 * está arriba. El pin HTTP (el `201` sale con el notificador caído) vive acá también:
 * el controlador espera el publish ANTES de responder y AUN ASÍ responde.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CapturingLogger } from './support/registerHarness.ts';
import { createSafeSosNotifier } from '../src/modules/sos/infrastructure/SafeSosNotifier.ts';
import type { SosNotifierPort } from '../src/modules/sos/application/SosNotifierPort.ts';
import type { SosAlertRecord } from '../src/modules/sos/domain/sosAlert.ts';

function alert(id: string): SosAlertRecord {
  return {
    id,
    seniorId: '507f1f77bcf86cd799444444',
    status: 'ACTIVE',
    activatedAt: new Date('2026-01-01T00:00:00.000Z'),
    reportedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

/** Un canal que se cae SIEMPRE: simula el Socket.IO caído sin montar un servidor. */
function brokenChannel(): SosNotifierPort {
  return {
    async publish(): Promise<void> {
      throw new Error('websocket roto');
    },
  };
}

test('S6: el envoltorio seguro NUNCA rechaza y registra UN warn cuando el canal se cae', async () => {
  const logger = new CapturingLogger();
  const notifier = createSafeSosNotifier(brokenChannel(), logger);
  await assert.doesNotReject(() => notifier.publish({ kind: 'activated', alert: alert('a1') }));
  assert.equal(logger.warns.length, 1, `warns: ${JSON.stringify(logger.warns)}`);
  assert.match(logger.warns[0] ?? '', /sos notify failed/);
  assert.equal(logger.infos.length, 0);
});

test('S5: el envoltorio entrega el evento completo cuando el canal funciona', async () => {
  const logger = new CapturingLogger();
  const delivered: { kind: string; alert: SosAlertRecord }[] = [];
  const notifier = createSafeSosNotifier(
    {
      async publish(event): Promise<void> {
        delivered.push(event);
      },
    },
    logger,
  );
  await notifier.publish({ kind: 'activated', alert: alert('a2') });
  assert.deepEqual(delivered, [{ kind: 'activated', alert: alert('a2') }]);
  assert.equal(logger.warns.length, 0);
  assert.equal(logger.infos.length, 0);
});

test('S6: el envoltorio avisa una vez por entrega caída, no encadena warns viejos', async () => {
  const logger = new CapturingLogger();
  const notifier = createSafeSosNotifier(brokenChannel(), logger);
  await notifier.publish({ kind: 'activated', alert: alert('a3') });
  await notifier.publish({ kind: 'attended', alert: alert('a3') });
  assert.equal(logger.warns.length, 2);
});
