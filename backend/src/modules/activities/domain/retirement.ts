/**
 * HU-016/S3, S6, S7 — el plan de un retiro suave, en el dominio puro.
 *
 * `planRetirement` no escribe nada: recibe las ocurrencias de la serie tal como
 * están guardadas y devuelve los `id` de las que hay que MARCAR, en orden
 * cronológico. El caso de uso le pone el reloj y la sesión; el adaptador lo
 * ejecuta en una sola escritura condicional.
 *
 * Dos decisiones viven acá y en ningún otro lado:
 * - la frontera es el DÍA LOCAL de cada ocurrencia, leído en el `timezone` que
 *   esa ocurrencia guardó al crearse (el snapshot de HU-013, S6) y no en la zona
 *   actual del perfil: una serie creada en Bogotá y leída desde Madrid sigue
 *   teniendo los días del adulto mayor. Es la misma frontera de la edición
 *   (HU-015 S7) y por la misma razón — el día es la unidad en que se vive la
 *   rutina;
 * - lo de días anteriores NO entra: es el historial que S3 pide conservar, y
 *   nada de este plan lo toca. Lo ya retirado tampoco: el retiro se escribe una
 *   sola vez (S7), así que reintentar no reescribe ninguna marca.
 *
 * Sin Mongoose y sin Express: los errores HTTP los arma el caso de uso.
 */
import { formatInTimeZone } from 'date-fns-tz';

import type { ActivityRecord } from './activity.ts';

const ISO_DATE_FORMAT = 'yyyy-MM-dd';

/** S6: la fecha local de un instante en la zona del snapshot de la ocurrencia. */
function localDay(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, ISO_DATE_FORMAT);
}

/**
 * S3/S6/S7: los `id` que hay que retirar, en orden cronológico.
 *
 * `now` es el reloj del servidor, leído una sola vez por el caso de uso. El día
 * de hoy entra en el retiro: una ocurrencia de hoy ya cumplida sale de la rutina
 * con su documento intacto, así que el historial de hoy tampoco se pierde.
 */
export function planRetirement(
  current: readonly ActivityRecord[],
  now: Date,
): readonly string[] {
  return current
    // S7: lo ya retirado no se vuelve a pedir; el `updateMany` filtra por la
    // misma condición, así que reintentar no escribe nada.
    .filter((occurrence) => occurrence.deletedAt === undefined)
    // S6: la frontera de día se juzga en la zona DE LA OCURRENCIA, no en una
    // sola zona para toda la serie.
    .filter(
      (occurrence) =>
        localDay(occurrence.scheduledAt, occurrence.timezone) >=
        localDay(now, occurrence.timezone),
    )
    // El puerto ya devuelve la serie ordenada, pero el plan no depende de eso.
    .slice()
    .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime())
    .map((occurrence) => occurrence.id);
}
