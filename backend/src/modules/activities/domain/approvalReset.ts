/**
 * HU-017/S5, S15 — el plan de la reapertura, en el dominio puro.
 *
 * `planApprovalReset` no escribe nada: recibe las ocurrencias DECIDIDAS del
 * perfil tal como están guardadas y devuelve los `id` de las que hay que reabrir,
 * en orden cronológico. El caso de uso del cambio de cuidador de confianza le
 * pone el reloj; el adaptador lo ejecuta en una sola escritura condicional.
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - la frontera es el DÍA LOCAL de cada ocurrencia, leída en el `timezone` que
 *   esa ocurrencia guardó al crearse (el snapshot de HU-013, S6) y no en la zona
 *   actual del perfil: es la MISMA frontera del retiro (`domain/retirement.ts`)
 *   y por la misma razón — el día es la unidad en que se vive la rutina;
 * - lo de días anteriores NO entra: es el historial de HU-015/S8 y HU-016/S3, y
 *   un cambio de designación de hoy no reescribe lo que el adulto mayor ya vivió;
 * - el alcance no mira quién aprobó ni con qué signo (S15): reabre lo aprobado
 *   por el de confianza, lo rechazado y también lo que aprobó el adulto mayor.
 *   La función no recibe la sesión justamente para que no haya autor eximido;
 * - una ocurrencia retirada tampoco entra: reabrirla la devolvería a la rutina sin
 *   que nadie lo pida, y S5 pide dejarlas «por aprobar», no resucitarlas.
 *
 * Sin Mongoose y sin Express: el puerto de persistencia hace la lectura, el
 * adaptador ejecuta este plan y el slice `seniors` sólo dispara el cambio.
 */
import { formatInTimeZone } from 'date-fns-tz';

import type { ActivityRecord } from './activity.ts';

const ISO_DATE_FORMAT = 'yyyy-MM-dd';

/** S15: la fecha local de un instante en la zona del snapshot de la ocurrencia. */
function localDay(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, ISO_DATE_FORMAT);
}

/**
 * S15: los `id` que hay que reabrir, en orden cronológico.
 *
 * `now` es el reloj del servidor, leído una sola vez por el caso de uso. El día
 * de hoy entra: una ocurrencia de hoy sigue siendo rutina —lo de ayer es lo que
 * ya se vivió— y el nuevo de confianza tiene que poder decidir sobre ella.
 */
export function planApprovalReset(
  current: readonly ActivityRecord[],
  now: Date,
): readonly string[] {
  return current
    // S5: lo retirado no vuelve a la rutina; la marca es la decisión de HU-016.
    .filter((occurrence) => occurrence.deletedAt === undefined)
    // Reabrir lo que ya está por aprobar sería una escritura que no cambia nada,
    // y el reintento de la reasignación dejaría de ser un no-op.
    .filter((occurrence) => occurrence.status !== 'PENDING_APPROVAL')
    // S15: la frontera de día se juzga en la zona DE LA OCURRENCIA, no en una
    // sola zona para toda la serie.
    .filter(
      (occurrence) =>
        localDay(occurrence.scheduledAt, occurrence.timezone) >=
        localDay(now, occurrence.timezone),
    )
    // El puerto ya devuelve lo decidido en orden, pero el plan no depende de eso.
    .slice()
    .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime())
    .map((occurrence) => occurrence.id);
}
