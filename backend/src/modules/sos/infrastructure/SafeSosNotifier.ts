/**
 * HU-026/T3 — el envoltorio seguro del notificador (S6).
 *
 * La entrega no puede romper la respuesta: el controlador hace `await` del
 * publish antes del `201`/`200`, así que este envoltorio es el que garantiza que el
 * puerto consume el canal caído sin rechazar — queda un `warn` y la alerta ya
 * persistida sigue visible por el `GET` (S6). En producción es el que compone
 * `server.ts` sobre el notifier del realtime.
 */
import type { AuthLogger } from '../../auth/index.ts';
import type { SosNotifierPort } from '../application/SosNotifierPort.ts';

export function createSafeSosNotifier(inner: SosNotifierPort, logger: AuthLogger): SosNotifierPort {
  return {
    async publish(event): Promise<void> {
      try {
        await inner.publish(event);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`sos notify failed: ${message}`);
      }
    },
  };
}
