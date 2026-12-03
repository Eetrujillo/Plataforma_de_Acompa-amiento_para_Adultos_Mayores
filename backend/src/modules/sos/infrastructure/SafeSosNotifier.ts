/**
 * HU-026/T3 — el envoltorio seguro del notificador (S6).
 *
 * La entrega no puede romper la respuesta: el controlador hace `await` del
 * publish antes del `201`/`200`, así que este envoltorio es el que garantiza que el
 * puerto consume el canal caído sin rechazar — queda un `warn` y la alerta ya
 * persistida sigue visible por el `GET` (S6). En producción es el que compone
 * `server.ts` sobre el notifier del realtime.
 *
 * Además del rechazo, acota el `await` en el tiempo (R4-001 de la revisión del
 * round): publicar incluye una lectura de `seniorlinks`, y una lectura de Mongo
 * colgada no puede dejar al adulto mayor esperando su `201` con la emergencia ya
 * guardada. Pasado el tope se registra un `warn` y la respuesta sale igual: el
 * canal acelera, no es la fuente de verdad (`GET …/sos` la tiene).
 */
import type { AuthLogger } from '../../auth/index.ts';
import type { SosNotifierPort } from '../application/SosNotifierPort.ts';

/** R4-001: lo que el pedido está dispuesto a esperar por el canal. */
export const SOS_NOTIFY_TIMEOUT_MS = 1000;

/**
 * R4-001: la carrera del `publish` contra un tope. El temporizador va `unref`
 * para que un canal colgado no mantenga vivo al proceso, y se limpia siempre:
 * el que pierde la carrera no deja basura.
 */
async function withTimeout(work: Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`el canal no respondió en ${timeoutMs}ms`));
    }, timeoutMs);
    // Sin `unref` un publish colgado retendría el event loop del backend.
    if (typeof timer === 'object' && timer !== null && 'unref' in timer) timer.unref();
  });
  try {
    await Promise.race([work, deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function createSafeSosNotifier(
  inner: SosNotifierPort,
  logger: AuthLogger,
  timeoutMs: number = SOS_NOTIFY_TIMEOUT_MS,
): SosNotifierPort {
  return {
    async publish(event): Promise<void> {
      try {
        await withTimeout(inner.publish(event), timeoutMs);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`sos notify failed: ${message}`);
      }
    },
  };
}
