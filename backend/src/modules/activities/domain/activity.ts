/**
 * HU-013 — la actividad del adulto mayor: reglas puras del slice (S7-S9, S13-S14).
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - el título se normaliza ANTES de contarse y se cuenta en puntos de código;
 * - la hora de pared la resuelve el servidor contra la zona del perfil, y el
 *   resultado son dos datos guardados juntos: el instante UTC y el snapshot de
 *   la zona con el que se resolvió;
 * - el estado de nacimiento es `PENDING_APPROVAL`, siempre, sin parámetro que
 *   permita pedir otro.
 *
 * Sin Mongoose y sin Express: el caso de uso (T4) traduce estos fallos a errores
 * HTTP y el adaptador los persiste.
 */
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

import { collapseSpaces } from '../../../shared/domain/text.ts';

/** S13: enumeración cerrada, con la convención del repo (`PENDING|LINKED`,
 * `ACTIVE|REVOKED`). HU-013 sólo escribe el primero; los otros dos existen
 * porque HU-017 los va a transitar sin cambiar el modelo.
 */
export const ACTIVITY_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

/**
 * S10: la única advertencia de HU-013. Una advertencia informa sobre el PEDIDO
 * (por eso vive en el sobre `{ activity, warnings }` y no en la actividad): la
 * fecha agendada es anterior al reloj del servidor.
 */
export const SCHEDULED_IN_PAST = 'SCHEDULED_IN_PAST' as const;

export interface ActivityWarning {
  readonly code: typeof SCHEDULED_IN_PAST;
  readonly message: string;
}

/** S9: de 1 a 60 caracteres contados en puntos de código, ya normalizado. */
export const MAX_TITLE_LENGTH = 60;

/** S7: la hora de pared tiene exactamente 16 caracteres (`YYYY-MM-DDTHH:mm`). */
export const WALL_CLOCK_LENGTH = 16;
const WALL_CLOCK_FORMAT = "yyyy-MM-dd'T'HH:mm";

/** Lo que la fábrica recibe: el instante y la zona ya resueltos por el caso de uso. */
export interface ActivityCreateInput {
  /** S14: el perfil al que cuelga la actividad, no el familiar que la crea. */
  readonly seniorId: string;
  readonly title: string;
  /** S7: instante UTC ya resuelto; la fábrica no reinterpreta la zona. */
  readonly scheduledAt: Date;
  /** S7: snapshot del `timezone` del perfil al crear, no se recalcula después. */
  readonly timezone: string;
  /** S14: de la sesión, nunca del cuerpo del pedido. */
  readonly createdBy: string;
  readonly clock: { now(): Date };
}

/**
 * S14: lo que la fábrica entrega para persistir. El `status` está tipado con el
 * único valor que HU-013 escribe: pedir otro no compila y el runtime tampoco lo
 * copia, porque la fábrica arma el objeto campo por campo.
 */
export interface ActivityDocument {
  readonly seniorId: string;
  readonly title: string;
  readonly scheduledAt: Date;
  readonly timezone: string;
  readonly status: 'PENDING_APPROVAL';
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** La actividad ya persistida: es lo que devuelve el adaptador. */
export interface ActivityRecord {
  readonly id: string;
  readonly seniorId: string;
  readonly title: string;
  readonly scheduledAt: Date;
  readonly timezone: string;
  /** Cualquiera de los tres: HU-017 los va a mover. */
  readonly status: ActivityStatus;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** S9: un emoji o un acento son UN carácter para quien escribe, no dos. */
export function countCodePoints(value: string): number {
  return Array.from(value).length;
}

/** S9: la misma regla del nombre del perfil (`collapseSpaces`), en un solo lugar. */
export function normalizeTitle(raw: string): string {
  return collapseSpaces(raw);
}

/**
 * S9: obligatorio, entre 1 y 60 puntos de código tras normalizar. Un valor que
 * falta o no es texto entra por acá y también es inválido: el código de error
 * para los tres casos es el mismo (`INVALID_TITLE`), como `INVALID_NAME`.
 */
export function isValidTitle(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const length = countCodePoints(normalizeTitle(raw));
  return length >= 1 && length <= MAX_TITLE_LENGTH;
}

interface WallClockParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hours: number;
  readonly minutes: number;
}

/** Los dos dígitos de una posición fija, o `null` si no son dígitos. */
function twoDigits(source: string, start: number): number | null {
  const slice = source.slice(start, start + 2);
  return /^\d{2}$/.test(slice) ? Number(slice) : null;
}

/**
 * S7: forma exacta `YYYY-MM-DDTHH:mm` (16 caracteres, sin `Z`, sin offset, sin
 * segundos, sin sólo fecha) y fecha que exista en el calendario. El calendario
 * se verifica con un round-trip por UTC: `2026-02-30` se normaliza a marzo y se
 * delata; también un mes 13 o una hora 24.
 */
function parseWallClock(raw: unknown): WallClockParts | null {
  if (typeof raw !== 'string' || raw.length !== WALL_CLOCK_LENGTH) return null;
  const yearText = raw.slice(0, 4);
  if (!/^\d{4}$/.test(yearText)) return null;
  if (raw[4] !== '-' || raw[7] !== '-' || raw[10] !== 'T' || raw[13] !== ':') return null;

  const month = twoDigits(raw, 5);
  const day = twoDigits(raw, 8);
  const hours = twoDigits(raw, 11);
  const minutes = twoDigits(raw, 14);
  if (month === null || day === null || hours === null || minutes === null) return null;
  const year = Number(yearText);

  // La base es un año bisiesto para que `02-29` no se rechace por la base, y el
  // año se fija después: el round-trip decide si la fecha existe en SU año.
  const probe = new Date(Date.UTC(2000, month - 1, day, hours, minutes));
  probe.setUTCFullYear(year);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    probe.getUTCHours() !== hours ||
    probe.getUTCMinutes() !== minutes
  ) {
    return null;
  }
  return { year, month, day, hours, minutes };
}

/** S7: forma y calendario, sin resolver la zona todavía. */
export function isValidWallClockDateTime(raw: unknown): boolean {
  return parseWallClock(raw) !== null;
}

/**
 * S7/S8: hora de pared + zona IANA del perfil → instante UTC.
 *
 * - Una hora que **no existe** en la zona (el hueco del cambio de horario) se
 *   rechaza: `fromZonedTime` la devuelve convertida en otra hora de pared y el
 *   round-trip la delata.
 * - Una hora **ambigua** (la que se repite al atrasar el reloj) se resuelve en
 *   su **primera** ocurrencia y no es error; `fromZonedTime` ya elige esa.
 *
 * Devuelve `null` en vez de lanzar: el 400 `INVALID_SCHEDULED_AT` lo arma el
 * caso de uso, que es quien conoce los códigos de error.
 */
export function resolveScheduledAt(localDateTime: string, timezone: string): Date | null {
  if (parseWallClock(localDateTime) === null) return null;
  // `America/Bogota` es el default del perfil, no una constante del slice: acá
  // no hay ningún `-5 * 60`, la zona la decide el perfil.
  const zone = timezone.trim();
  if (zone === '') return null;
  try {
    const instant = fromZonedTime(localDateTime, zone);
    if (Number.isNaN(instant.getTime())) return null;
    if (formatInTimeZone(instant, zone, WALL_CLOCK_FORMAT) !== localDateTime) return null;
    return instant;
  } catch {
    // Una zona que el runtime no conoce no puede resolver ninguna hora de pared.
    return null;
  }
}

/**
 * S13/S14: única fábrica de la actividad. El título entra crudo y sale
 * normalizado; el estado sale siempre `PENDING_APPROVAL`; el reloj se lee una
 * sola vez y fija `createdAt` y `updatedAt` del alta.
 *
 * Las comprobaciones de acá son invariantes del caller: el caso de uso ya
 * respondió el 400 antes de llegar, así que un input inválido es un bug y no un
 * pedido del cliente (mismo criterio que `createSenior`).
 */
export function createActivity(input: ActivityCreateInput): ActivityDocument {
  if (!isValidTitle(input.title)) {
    throw new Error('createActivity requiere un título de 1 a 60 caracteres tras normalizar');
  }
  if (!(input.scheduledAt instanceof Date) || Number.isNaN(input.scheduledAt.getTime())) {
    throw new Error('createActivity requiere un scheduledAt ya resuelto a un instante válido');
  }
  const timezone = input.timezone.trim();
  if (timezone === '') {
    throw new Error('createActivity requiere el snapshot de la zona IANA del perfil');
  }
  const now = input.clock.now();

  // Campo por campo, nunca un spread del input: un `status` colado en el cuerpo
  // del pedido no puede cambiar el estado de nacimiento (S13/S15).
  const activity: ActivityDocument = {
    seniorId: input.seniorId,
    title: normalizeTitle(input.title),
    scheduledAt: input.scheduledAt,
    timezone,
    status: 'PENDING_APPROVAL',
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
  };
  return Object.freeze(activity);
}
