/**
 * HU-019/S1-S5 — el plan del cumplimiento, en el dominio puro.
 *
 * Cuatro decisiones viven acá y en ningún otro lado:
 * - la marca de cumplimiento (`completedAt`) la escribe el SERVIDOR con el reloj
 *   del caso de uso, leído una vez por pedido; el instante del cuerpo no entra
 *   (S1). La confirmación tardía offline es de HU-020 y va a necesitar su propia
 *   ventana declarada: esta HU no la anticipa aceptando el campo;
 * - la marca NO se reescribe (S5): confirmar lo confirmado y deshacer lo no
 *   confirmado son idempotentes, sin segunda escritura y sin mover el instante
 *   del primer toque, igual que la decisión de HU-017/S11;
 * - sólo una ocurrencia `APPROVED` entra (S3): aprobar es lo único que transita
 *   `status`, así que el cumplimiento no puede adelantarse a la aprobación ni
 *   contradecir un rechazo;
 * - la frontera es el DÍA LOCAL de la ocurrencia, leído en su snapshot de
 *   `timezone`, y sólo el de hoy (S4). Es la misma frontera de la edición
 *   (HU-015/S7), el retiro (HU-016/S6), la reapertura (HU-017/S15) y la rutina
 *   (HU-017/S14) —tanto que se resuelve con la MISMA función, `todayInZone`, para
 *   que no existan dos definiciones de «hoy»—.
 *
 * Sin Mongoose y sin Express: el caso de uso traduce estos planes a errores HTTP
 * y el adaptador los persiste con una escritura condicional.
 */
import type { ActivityRecord } from './activity.ts';
import { todayInZone } from './routine.ts';

/** S8: las dos direcciones de la marca, con la convención del resto del repo. */
export const COMPLETION_DIRECTIONS = ['CONFIRM', 'UNDO'] as const;
export type CompletionDirection = (typeof COMPLETION_DIRECTIONS)[number];

/**
 * Lo que el plan puede decir:
 *
 * - `CONFIRM` — hay que escribir la marca con ESE instante;
 * - `CLEAR` — hay que borrarla: la clave deja de existir, como en una ocurrencia
 *   que nunca se confirmó (mismo criterio que la reapertura de HU-017/S15, que
 *   usa `$unset` y no `$set: null`);
 * - `IDEMPOTENT` — ya está como se pidió: se responde el registro sin escribir;
 * - los tres rechazos, que el caso de uso traduce a `409` (`NOT_APPROVED`,
 *   `DAY_CLOSED`) y a `404` (`RETIRED`).
 */
export type CompletionPlan =
  | { readonly kind: 'CONFIRM'; readonly completedAt: Date }
  | { readonly kind: 'CLEAR' }
  | { readonly kind: 'IDEMPOTENT' }
  | { readonly kind: 'NOT_APPROVED' }
  | { readonly kind: 'DAY_CLOSED' }
  | { readonly kind: 'RETIRED' };

/**
 * S1/S3/S4/S5 — el único lugar que decide si una marca se escribe.
 *
 * El orden de los rechazos es parte del contrato y no es arbitrario:
 *
 * 1. RETIRADA primero: para la API una ocurrencia retirada ya no existe (S7), y
 *    eso vale también para la que quedó marcada antes de retirarse;
 * 2. el ESTADO antes que el día: «por aprobar» o «rechazada» es una propiedad del
 *    registro, no del reloj, y el cliente merece el código que puede corregir
 *    (aprobar) y no el que ya no tiene vuelta («ya cerró»);
 * 3. lo IDEMPOTENTE antes que el día: si la marca ya está como el pedido la
 *    quiere, no hay nada que escribir y el día no tiene nada que cerrar. Al revés,
 *    un reintento de red que cruza la medianoche del adulto mayor devolvía un
 *    `409` visible por algo que ya había pasado — el defecto que encontró la
 *    revisión de esta HU (R3-001);
 * 4. el DÍA al final: es la frontera de lo que SÍ se va a escribir, y es lo único
 *    que depende de `now`.
 *
 * `now` es el reloj del servidor ya leído por el caso de uso. El plan no lee el
 * reloj ni sella `updatedAt`: eso es del caso de uso, que tiene el mismo instante
 * para las dos cosas.
 */
export function planCompletion(
  current: ActivityRecord,
  direction: CompletionDirection,
  now: Date,
): CompletionPlan {
  if (current.deletedAt !== undefined) return { kind: 'RETIRED' };
  if (current.status !== 'APPROVED') return { kind: 'NOT_APPROVED' };

  // S5: si ya está como se pidió, no hay escritura y el día no decide nada. Va
  // ANTES de la frontera de día a propósito: la marca es evidencia y un reintento
  // que cruza la medianoche tiene que responder por ella, no con un `409`.
  const alreadyAsAsked =
    direction === 'CONFIRM'
      ? current.completedAt !== undefined
      : current.completedAt === undefined;
  if (alreadyAsAsked) return { kind: 'IDEMPOTENT' };

  // S4: el día de la ocurrencia y el de hoy, los dos en la zona QUE GUARDÓ la
  // ocurrencia. Un texto de fecha se compara como texto: `YYYY-MM-DD` ordena
  // igual que el calendario, y así el plan no arrastra un reloj de más.
  const day = todayInZone(current.scheduledAt, current.timezone);
  const today = todayInZone(now, current.timezone);
  if (day !== today) return { kind: 'DAY_CLOSED' };

  // S1: el plan no lee el reloj ni sella `updatedAt`; eso es del caso de uso, que
  // tiene el mismo instante para las dos cosas.
  return direction === 'CONFIRM' ? { kind: 'CONFIRM', completedAt: now } : { kind: 'CLEAR' };
}
