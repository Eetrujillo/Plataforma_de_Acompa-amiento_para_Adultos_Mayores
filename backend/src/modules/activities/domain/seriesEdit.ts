/**
 * HU-015/S7-S11, S17 — el plan de una edición de serie, en el dominio puro.
 *
 * `planSeriesEdit` no escribe nada: recibe la serie como está guardada y
 * devuelve qué documentos se actualizan EN SU LUGAR, cuáles se insertan, cuáles
 * se borran y qué se omitió. El caso de uso le pone los códigos de error y el
 * adaptador lo ejecuta.
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - la frontera es el DÍA LOCAL del perfil: una ocurrencia de un día anterior a
 *   hoy es historia y no entra en el plan (S7);
 * - la serie se re-expande desde su ancla con las MISMAS funciones de HU-014, así
 *   que `endsAt`, `maxOccurrences`, los días elegidos y el hueco de un cambio de
 *   horario se comportan igual que al crear (S8);
 * - la reconciliación conserva el documento: empareja por día local, después por
 *   orden cronológico, y sólo inserta el excedente y borra el faltante (S9).
 *
 * Sin Mongoose y sin Express: los errores HTTP los arma el caso de uso.
 */
import { formatInTimeZone } from 'date-fns-tz';

import {
  expandOccurrences,
  resolveScheduledAt,
} from './activity.ts';
import type { ActivityRecord, ActivityRepeat } from './activity.ts';

const ISO_DATE_FORMAT = 'yyyy-MM-dd';
const WALL_CLOCK_FORMAT = "yyyy-MM-dd'T'HH:mm";

/** S17: los dos campos que sólo llevan las ocurrencias de una serie. */
export interface SeriesFields {
  readonly seriesId: string;
  readonly repeat: ActivityRepeat;
}

/** S9: una ocurrencia que ya existe y se actualiza en su propio documento. */
export interface SeriesEditUpdate {
  readonly id: string;
  /** S8/S18: el instante nuevo, resuelto contra el snapshot de zona. */
  readonly scheduledAt: Date;
  /** S5: `undefined` cuando el cuerpo no manda título, para no tocarlo. */
  readonly title?: string;
  /** S17: `null` cuando la regla efectiva es `ONCE` — la ocurrencia pierde la serie. */
  readonly series: SeriesFields | null;
}

/** Lo que el adaptador tiene que escribir, y nada más que eso. */
export interface SeriesEditPlan {
  readonly updates: readonly SeriesEditUpdate[];
  /** S9: instantes de las ocurrencias que todavía no existen. */
  readonly insertions: readonly Date[];
  /** S9: ids de las ocurrencias editables que dejan de pertenecer a la serie. */
  readonly deletions: readonly string[];
  /** S16: días omitidos por el hueco de un cambio de horario. */
  readonly skipped: number;
  /**
   * S13: el primer instante editable del resultado. `null` es «esta serie no
   * tiene nada de hoy en adelante» y el caso de uso lo responde `409`.
   */
  readonly editableFirst: Date | null;
  /**
   * S15: el día local de `now` en la zona del snapshot. Es la frontera con la
   * que el caso de uso arma el sobre, para no recalcularla con otra regla.
   */
  readonly today: string;
}

export interface SeriesEditInput {
  /** La serie tal como está guardada, en orden cronológico y con al menos una ocurrencia. */
  readonly current: readonly ActivityRecord[];
  /** S17: el `seriesId` que llevarán las ocurrencias si la regla efectiva es de serie. */
  readonly seriesId: string;
  /** S5: ausente = el título de las ocurrencias no se toca. */
  readonly title?: string;
  /**
   * S5/S8: hora de pared nueva, `YYYY-MM-DDTHH:mm`. Ausente = la del ancla, y el
   * ancla es la primera ocurrencia de la serie.
   */
  readonly localDateTime?: string;
  /** S8/S17: la regla efectiva, ya normalizada por `normalizeRepeat`. */
  readonly repeat: ActivityRepeat;
  /** S7: el reloj del servidor, leído una sola vez por el caso de uso. */
  readonly now: Date;
}

/** S7: la fecha local de un instante en la zona del snapshot. */
function localDay(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, ISO_DATE_FORMAT);
}

/** S8: la hora de pared de una ocurrencia guardada, en su propio snapshot. */
function wallClockOf(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, WALL_CLOCK_FORMAT);
}

/** S7: una ocurrencia es editable si su día local no es anterior a hoy. */
function isEditable(occurrence: ActivityRecord, today: string): boolean {
  return localDay(occurrence.scheduledAt, occurrence.timezone) >= today;
}

interface DesiredOccurrence {
  readonly instant: Date;
  readonly day: string;
}

/**
 * S9: empareja lo deseado con lo existente conservando documentos.
 *
 * Primero por día local —la ocurrencia del 16 se queda con el documento del 16—,
 * después por orden cronológico, para que mover una actividad de un día a otro
 * sin día vacío de por medio no obligue a borrar y recrear. Lo que sobra se
 * inserta o se borra, en ese orden de prioridad: nunca se recrea un documento
 * que todavía sirve.
 */
function reconcile(
  desired: readonly DesiredOccurrence[],
  existing: readonly ActivityRecord[],
): {
  pairs: { desired: DesiredOccurrence; existing: ActivityRecord }[];
  insertions: readonly DesiredOccurrence[];
  deletions: readonly ActivityRecord[];
} {
  const unused = [...existing];
  const pairs: { desired: DesiredOccurrence; existing: ActivityRecord }[] = [];
  const unmatched: DesiredOccurrence[] = [];

  for (const candidate of desired) {
    const sameDay = unused.findIndex(
      (occurrence) => localDay(occurrence.scheduledAt, occurrence.timezone) === candidate.day,
    );
    if (sameDay === -1) {
      unmatched.push(candidate);
      continue;
    }
    const [occurrence] = unused.splice(sameDay, 1) as [ActivityRecord];
    pairs.push({ desired: candidate, existing: occurrence });
  }

  // Mismo criterio que arriba: los dos arreglos están en orden cronológico, así
  // que emparejar por posición es emparejar por cercanía.
  const moved = Math.min(unmatched.length, unused.length);
  for (let index = 0; index < moved; index += 1) {
    const occurrence = unused.shift() as ActivityRecord;
    pairs.push({ desired: unmatched[index] as DesiredOccurrence, existing: occurrence });
  }

  return {
    pairs,
    insertions: unmatched.slice(moved),
    deletions: unused,
  };
}

/**
 * S7-S18: la edición de una serie, resuelta. Devuelve el plan; no escribe ni
 * lanza errores de contrato — un instante que no existe en la zona es un bug del
 * caller, porque el caso de uso ya respondió `400 INVALID_SCHEDULED_AT`.
 */
export function planSeriesEdit(input: SeriesEditInput): SeriesEditPlan {
  const anchor = input.current[0];
  if (anchor === undefined) {
    throw new Error('planSeriesEdit requiere al menos una ocurrencia de la serie');
  }
  // S18: la zona es el snapshot guardado en la ocurrencia, no la del perfil.
  const timezone = anchor.timezone;
  const today = localDay(input.now, timezone);
  const existing = input.current.filter((occurrence) => isEditable(occurrence, today));

  // S8: el ancla de la re-expansión. Con `localDateTime` manda el cuerpo; sin él
  // es la primera ocurrencia de la serie —lo que hace idempotente una edición
  // que no cambia fechas— o, al pasar a `ONCE`, la primera editable, porque «una
  // sola vez» hacia adelante es la de hoy, no la de hace un mes.
  const singleOccurrence = input.repeat.type === 'ONCE';
  const storedFirst = singleOccurrence ? existing[0] : anchor;
  const anchorInstant =
    input.localDateTime === undefined
      ? storedFirst?.scheduledAt
      : (resolveScheduledAt(input.localDateTime, timezone) ?? undefined);
  if (anchorInstant === undefined) {
    // Sin `localDateTime` y sin ocurrencia editable no hay ancla, y sin regla de
    // repetición tampoco hay nada que generar: la serie es toda historia.
    return { updates: [], insertions: [], deletions: [], skipped: 0, editableFirst: null, today };
  }
  const anchorWallClock =
    input.localDateTime ?? wallClockOf(anchorInstant, timezone);

  // S8: la misma expansión de HU-014, día por día y contra la zona.
  const expansion = expandOccurrences(
    { localDateTime: anchorWallClock, timezone, scheduledAt: anchorInstant },
    input.repeat,
  );

  // S7: lo anterior a hoy se descarta del plan —no se borra, no se actualiza—,
  // aunque la regla nueva tampoco lo generaría.
  const desired: DesiredOccurrence[] = expansion.occurrences
    .map((instant) => ({ instant, day: localDay(instant, timezone) }))
    .filter((candidate) => candidate.day >= today);

  const { pairs, insertions, deletions } = reconcile(desired, existing);

  // S17: una sola vez no lleva serie; de serie, todas comparten el id efectivo.
  const series: SeriesFields | null = singleOccurrence
    ? null
    : { seriesId: input.seriesId, repeat: input.repeat };

  const updates = pairs.map(({ desired: candidate, existing: occurrence }) => ({
    id: occurrence.id,
    scheduledAt: candidate.instant,
    ...(input.title === undefined ? {} : { title: input.title }),
    series,
  }));

  // S13: el primero de los instantes editables del resultado. No alcanza con
  // `updates[0]`: una ocurrencia sin día gemelo se inserta aunque su día sea
  // anterior al de una que sí se actualizó.
  const editableInstants = [
    ...updates.map((update) => update.scheduledAt),
    ...insertions.map((candidate) => candidate.instant),
  ];
  const editableFirst =
    editableInstants.length === 0
      ? null
      : editableInstants.reduce((earliest, instant) =>
          instant.getTime() < earliest.getTime() ? instant : earliest,
        );

  return {
    updates,
    insertions: insertions.map((candidate) => candidate.instant),
    deletions: deletions.map((occurrence) => occurrence.id),
    skipped: expansion.skipped,
    editableFirst,
    today,
  };
}
