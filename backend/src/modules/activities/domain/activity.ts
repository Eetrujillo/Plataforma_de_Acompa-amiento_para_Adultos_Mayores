/**
 * HU-013 — la actividad del adulto mayor: reglas puras del slice (S7-S9, S13-S14).
 * HU-014 — la repetición de una actividad (S5-S12, S15, S17): la regla de la
 * serie, normalizada una sola vez, y la expansión de sus ocurrencias.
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

/**
 * HU-014/S15: la segunda advertencia. Informa sobre el PEDIDO, igual que la
 * anterior: una ocurrencia sin hora de pared en la zona se omitió.
 */
export const OCCURRENCE_SKIPPED = 'OCCURRENCE_SKIPPED' as const;

export interface ActivityWarning {
  readonly code: typeof SCHEDULED_IN_PAST | typeof OCCURRENCE_SKIPPED;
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
  /** HU-014/S12: la serie a la que nace esta ocurrencia, si la hay. */
  readonly seriesId?: string;
  /** HU-014/S12: la regla ya normalizada por `normalizeRepeat`, si la hay. */
  readonly repeat?: ActivityRepeat;
}

/**
 * T2/S6 — la ÚNICA excepción al estado de nacimiento: la publicación directa
 * de un cuidador DE CONFIANZA. Es una decisión del SERVIDOR — la relación
 * `ASSIGNED_CAREGIVER` con `trustedAssignment` encendida, resuelta por el
 * puerto `SeniorActorPort` (S8) —, nunca un campo del cuerpo del pedido: un
 * `status` en el cuerpo sigue siendo `400 INVALID_BODY` (S15), igual que
 * antes. Sin la opción, la fábrica escribe `PENDING_APPROVAL`, siempre, como
 * en HU-013.
 */
export interface ActivityCreateOptions {
  readonly publishApproved?: boolean;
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
  /**
   * `PENDING_APPROVAL` siempre, salvo la publicación directa de T2/S6 — la
   * excepción del servidor, nunca un campo del cuerpo del pedido (S15).
   */
  readonly status: ActivityStatus;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /**
   * HU-014/S17: opcional y sin default. Una actividad de HU-013 no lo tiene y
   * se lee como `ONCE`: no hay migración ni backfill.
   */
  readonly seriesId?: string;
  /** HU-014/S12: la regla de la serie, ya normalizada; tampoco es obligatoria. */
  readonly repeat?: ActivityRepeat;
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
  /** HU-014/S12: las ocurrencias de una serie comparten este id. */
  readonly seriesId?: string;
  /** HU-014/S17: la regla guardada con cada ocurrencia, normalizada. */
  readonly repeat?: ActivityRepeat;
  /**
   * HU-016/S5: el instante del retiro suave. `undefined` es «está en la rutina»;
   * una ocurrencia retirada no se destruye, se marca, porque su documento es la
   * evidencia de S3.
   */
  readonly deletedAt?: Date;
  /** HU-016/S5: el familiar de la sesión que la retiró; nunca el cuerpo. */
  readonly deletedBy?: string;
  /**
   * HU-017/S9: la sesión que decidió —aprobar o rechazar— y el instante en que lo
   * hizo. Ausentes mientras la ocurrencia está `PENDING_APPROVAL`: no hay
   * decisión que registrar. Es la auditoría de S4 y la razón por la que una
   * decisión no se reescribe (S11).
   */
  readonly approvedBy?: string;
  readonly approvedAt?: Date;
  /**
   * HU-019/S1: la marca de cumplimiento, escrita por el SERVIDOR con el reloj
   * del caso de uso cuando el adulto mayor confirma la ocurrencia, y borrada
   * cuando deshace (S2). Ausente es «no confirmada», no `null`: es la misma
   * forma con la que el retiro (S5 de HU-016) y la decisión (S9 de HU-017)
   * marcan lo que todavía no pasó.
   */
  readonly completedAt?: Date;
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
 * normalizado; el estado sale `PENDING_APPROVAL` — la única excepción es la
 * publicación directa del cuidador de confianza (T2/S6), que es una decisión
 * del servidor y nunca un campo del cuerpo (S15) —; el reloj se lee una
 * sola vez y fija `createdAt` y `updatedAt` del alta.
 *
 * Las comprobaciones de acá son invariantes del caller: el caso de uso ya
 * respondió el 400 antes de llegar, así que un input inválido es un bug y no un
 * pedido del cliente (mismo criterio que `createSenior`).
 */
export function createActivity(
  input: ActivityCreateInput,
  options: ActivityCreateOptions = {},
): ActivityDocument {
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
  // del pedido no puede cambiar el estado de nacimiento (S13/S15). La única
  // excepción es la opción del SERVIDOR: la publicación directa del cuidador
  // de confianza (T2/S6), que llega resuelta por el puerto de autoridad.
  const activity: ActivityDocument = {
    seniorId: input.seniorId,
    title: normalizeTitle(input.title),
    scheduledAt: input.scheduledAt,
    timezone,
    status: options.publishApproved === true ? 'APPROVED' : 'PENDING_APPROVAL',
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
    // HU-014/S12: la serie pasa TAL CUAL. La fábrica no valida ni completa la
    // regla —eso ya lo hizo `normalizeRepeat`— y no toca el estado, que sigue
    // siendo el único de HU-013 (S5 de `activities-hexagonal`). Ausentes, no se
    // escriben: así el objeto de una actividad suelta no gana campos.
    ...(input.seriesId === undefined ? {} : { seriesId: input.seriesId }),
    ...(input.repeat === undefined ? {} : { repeat: input.repeat }),
  };
  return Object.freeze(activity);
}

/**
 * HU-014 — la repetición de una actividad (S5-S12, S15, S17).
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - la regla se valida y se normaliza UNA sola vez, al crear, y lo que se guarda
 *   es la forma normalizada: la misma que consume la expansión (`normalizeRepeat`);
 * - la hora de pared de `localDateTime` se conserva día por día y cada instante
 *   se resuelve CONTRA LA ZONA, nunca sumando 24 h al anterior;
 * - el hueco de un cambio de horario omite esa ocurrencia y se cuenta en
 *   `skipped`; no es un error de la serie y no consume el cupo.
 *
 * Sin Mongoose y sin Express: el caso de uso (T4) traduce `null` a
 * `400 INVALID_REPEAT` y el adaptador persiste la regla tal como sale de acá.
 */

/** S5: enumeración cerrada de la regla. No hay una cuarta forma. */
export const ACTIVITY_REPEAT_TYPES = ['ONCE', 'DAILY', 'WEEKLY'] as const;
export type ActivityRepeatType = (typeof ACTIVITY_REPEAT_TYPES)[number];

/**
 * S8: tope de ocurrencias por serie — un año de días. Es defensivo, no producto:
 * no lo pide ninguna HU y no se documenta como promesa al cliente.
 */
export const MAX_OCCURRENCES = 366;

/**
 * S15: tope duro de días CANDIDATOS que la expansión mira, pase lo que pase.
 * Diez años de días: con 366 ocurrencias de cupo y huecos de calendario de por
 * medio, ninguna regla válida se acerca, y una regla rara no cuelga el proceso.
 */
/** El techo de una serie, en días de calendario: lo valida `seriesExceedsLimit`. */
export const MAX_SERIES_DAYS = 3660;

const ISO_DATE_LENGTH = 10;
const ISO_DATE_FORMAT = 'yyyy-MM-dd';

/** S5/S9: una sola vez. No lleva días, ni fin, ni cupo: mandarlos es inválido. */
export interface OnceRepeat {
  readonly type: 'ONCE';
}

/**
 * S5/S7: todos los días. Exige exactamente uno de `endsAt` o `maxOccurrences` y
 * no acepta `daysOfWeek`: el tipo por días ES `daysOfWeek`.
 */
export interface DailyRepeat {
  readonly type: 'DAILY';
  /** S8: fecha local inclusiva `YYYY-MM-DD`, en el `timezone` del perfil. */
  readonly endsAt?: string;
  /** S8: cupo de ocurrencias GENERADAS, entero 1..366. */
  readonly maxOccurrences?: number;
}

/**
 * S5/S6: días sueltos de la semana. `daysOfWeek` es un conjunto normalizado —
 * ordenado y sin repetidos— y el orden recibido no se guarda: la expansión
 * ordena por instante, nunca por el arreglo del pedido.
 */
export interface WeeklyRepeat {
  readonly type: 'WEEKLY';
  /** S6: ISO-8601, `1` = lunes … `7` = domingo. */
  readonly daysOfWeek: readonly number[];
  /** S8: fecha local inclusiva `YYYY-MM-DD`, en el `timezone` del perfil. */
  readonly endsAt?: string;
  /** S8: cupo de ocurrencias GENERADAS, entero 1..366. */
  readonly maxOccurrences?: number;
}

/** S5: unión discriminada por `type`; es lo que se guarda y lo que se expande. */
export type ActivityRepeat = OnceRepeat | DailyRepeat | WeeklyRepeat;

/** S8: `YYYY-MM-DD` exacto y fecha que exista en el calendario, o `null`. */
function parseIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length !== ISO_DATE_LENGTH) return null;
  if (raw[4] !== '-' || raw[7] !== '-') return null;
  const yearText = raw.slice(0, 4);
  const monthText = raw.slice(5, 7);
  const dayText = raw.slice(8, 10);
  if (!/^\d{4}$/.test(yearText) || !/^\d{2}$/.test(monthText) || !/^\d{2}$/.test(dayText)) {
    return null;
  }
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);

  // Mismo round-trip por UTC que la hora de pared: `2026-02-30` se normaliza a
  // marzo y se delata. La base es bisiesta para que `02-29` no se rechace por la
  // base, y el año se fija después: el calendario se juzga en SU año.
  const probe = new Date(Date.UTC(2000, month - 1, day));
  probe.setUTCFullYear(year);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return raw;
}

/**
 * S6: `daysOfWeek` es un conjunto: no vacío, entero, único, en `1..7`. Un día
 * repetido no se deduplica en silencio, se rechaza —el pedido no es el mismo
 * conjunto—, y el resultado sale ordenado para que la regla guardada no dependa
 * del orden en que el panel mandó los días.
 */
function normalizeDaysOfWeek(raw: unknown): readonly number[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const days = new Set<number>();
  for (const value of raw) {
    if (typeof value !== 'number' || !Number.isInteger(value)) return null;
    if (value < 1 || value > 7) return null;
    if (days.has(value)) return null;
    days.add(value);
  }
  return Object.freeze([...days].sort((a, b) => a - b));
}

/** S8: entero entre 1 y 366, o `null`. */
function parseMaxOccurrences(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  if (raw < 1 || raw > MAX_OCCURRENCES) return null;
  return raw;
}

/**
 * S5-S9: única función que valida y normaliza la regla.
 *
 * - `undefined` —el campo ausente, que es el caso normal de HU-013— es `ONCE`.
 * - Devuelve `null` en vez de lanzar: el `400 INVALID_REPEAT` lo arma el caso de
 *   uso, que es quien conoce los códigos de error y su mensaje.
 * - Nunca completa lo que falta: `DAILY`/`WEEKLY` exigen exactamente uno de
 *   `endsAt` o `maxOccurrences` porque una serie abierta no tiene rutina que
 *   mostrar, y un campo que el tipo no usa no se ignora, se rechaza.
 * - El orden de `endsAt` contra la primera ocurrencia NO se juzga acá —no ve
 *   `localDateTime`—: eso es `isEndsAtBeforeFirstDay`.
 */
export function normalizeRepeat(raw: unknown): ActivityRepeat | null {
  if (raw === undefined) return Object.freeze({ type: 'ONCE' });
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const source = raw as Record<string, unknown>;
  const type = source['type'];
  if (typeof type !== 'string' || !ACTIVITY_REPEAT_TYPES.includes(type as ActivityRepeatType)) {
    return null;
  }

  // Un campo que la regla no define se rechaza, no se ignora: silenciar
  // `repeat.until` haría que el panel creyera que el fin quedó guardado.
  const REPEAT_FIELDS: readonly string[] = ['type', 'daysOfWeek', 'endsAt', 'maxOccurrences'];
  for (const field of Object.keys(source)) {
    if (!REPEAT_FIELDS.includes(field)) return null;
  }

  const rawDays = source['daysOfWeek'];
  const rawEndsAt = source['endsAt'];
  const rawMax = source['maxOccurrences'];
  const hasEndsAt = rawEndsAt !== undefined;
  const hasMax = rawMax !== undefined;

  // S9: `ONCE` no lleva ninguno de los tres. Presente con `undefined` es
  // ausente, así que sólo cuenta el campo con valor.
  if (type === 'ONCE') {
    if (rawDays !== undefined || hasEndsAt || hasMax) return null;
    return Object.freeze({ type: 'ONCE' });
  }

  // S7: exactamente uno de los dos fines.
  if (hasEndsAt === hasMax) return null;

  let endsAt: string | undefined;
  if (hasEndsAt) {
    const parsed = parseIsoDate(rawEndsAt);
    if (parsed === null) return null;
    endsAt = parsed;
  }

  let maxOccurrences: number | undefined;
  if (hasMax) {
    const parsed = parseMaxOccurrences(rawMax);
    if (parsed === null) return null;
    maxOccurrences = parsed;
  }

  if (type === 'WEEKLY') {
    const daysOfWeek = normalizeDaysOfWeek(rawDays);
    if (daysOfWeek === null) return null;
    const weekly: WeeklyRepeat = {
      type: 'WEEKLY',
      daysOfWeek,
      ...(endsAt === undefined ? {} : { endsAt }),
      ...(maxOccurrences === undefined ? {} : { maxOccurrences }),
    };
    return Object.freeze(weekly);
  }

  // S6: `DAILY` es «todos los días»; un `daysOfWeek` que no usa es inválido.
  if (rawDays !== undefined) return null;
  const daily: DailyRepeat = {
    type: 'DAILY',
    ...(endsAt === undefined ? {} : { endsAt }),
    ...(maxOccurrences === undefined ? {} : { maxOccurrences }),
  };
  return Object.freeze(daily);
}

/**
 * S8: la única parte de la regla que necesita la primera ocurrencia. `endsAt` es
 * una fecha LOCAL en el `timezone` del perfil, así que un `2026-01-01T00:30` en
 * Tokio es del día 1 aunque su instante UTC sea del 31 de diciembre.
 *
 * Compara dos `YYYY-MM-DD` como texto: el orden lexicográfico de la forma ISO es
 * el orden cronológico. `false` cuando no hay `endsAt` o cuando la hora de pared
 * no es válida —juzgarla es del caso de uso, no de esta comparación—.
 */
export function isEndsAtBeforeFirstDay(
  repeat: ActivityRepeat,
  localDateTime: string,
  timezone: string,
): boolean {
  const endsAt = repeat.type === 'ONCE' ? undefined : repeat.endsAt;
  if (endsAt === undefined) return false;
  const firstDay = firstLocalDate(localDateTime, timezone);
  if (firstDay === null) return false;
  return endsAt < firstDay;
}

/** S8: la fecha local de la primera ocurrencia, leída en la zona del perfil. */
function firstLocalDate(localDateTime: string, timezone: string): string | null {
  if (!isValidWallClockDateTime(localDateTime)) return null;
  const instant = resolveScheduledAt(localDateTime, timezone);
  // Una hora de pared que no existe (hueco de DST) no tiene instante, pero su
  // día existe: la fecha de la primera ocurrencia es la del texto, igual.
  if (instant === null) return localDateTime.slice(0, ISO_DATE_LENGTH);
  try {
    return formatInTimeZone(instant, timezone.trim(), ISO_DATE_FORMAT);
  } catch {
    return localDateTime.slice(0, ISO_DATE_LENGTH);
  }
}

/** El día ISO-8601 (`1` = lunes … `7` = domingo) de una fecha `YYYY-MM-DD`. */
function isoWeekday(isoDate: string): number {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/**
 * S10: suma días de CALENDARIO a una fecha `YYYY-MM-DD`. Es aritmética de
 * calendario puro sobre UTC —que no tiene cambio de horario—, no de instantes: la
 * hora de pared la resuelve después `resolveScheduledAt` contra la zona.
 */
function shiftIsoDay(isoDate: string, days: number): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, ISO_DATE_LENGTH);
}

/** S12: lo que la expansión necesita de la primera ocurrencia. */
export interface OccurrenceSeed {
  /** La hora de pared del pedido, `YYYY-MM-DDTHH:mm`: la que se conserva. */
  readonly localDateTime: string;
  /** El snapshot del `timezone` del perfil: la zona de toda la serie. */
  readonly timezone: string;
  /** El instante ya resuelto por el caso de uso para esa hora de pared. */
  readonly scheduledAt: Date;
}

/** S8: días de calendario entre dos fechas `YYYY-MM-DD`, con el primero y el último. */
function daysBetween(fromIso: string, toIso: string): number {
  const parse = (iso: string): number => {
    const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((parse(toIso) - parse(fromIso)) / 86_400_000) + 1;
}

/** S8/R1-001: el tope de la serie es una regla validada, no un corte silencioso. */
export function seriesExceedsLimit(localDateTime: string, repeat: ActivityRepeat): boolean {
  if (repeat.type === 'ONCE' || repeat.endsAt === undefined) return false;
  const firstDay = localDateTime.slice(0, ISO_DATE_LENGTH);
  return daysBetween(firstDay, repeat.endsAt) > MAX_SERIES_DAYS;
}

/** S15: lo que sale de expandir, en orden; en `WEEKLY` el primero puede no ser el día del pedido. */
export interface OccurrenceExpansion {
  readonly occurrences: readonly Date[];
  readonly skipped: number;
}

/**
 * S10/S11/S15: la regla normalizada → los instantes UTC de la serie. El día del
 * pedido usa el instante recibido, verbatim; en `WEEKLY` el que no está elegido
 * no genera y la serie arranca en el primero que sí (R3-001). Cada día conserva
 * la hora de pared contra el snapshot de zona, un hueco omite y suma a `skipped`,
 * y `endsAt` es inclusivo.
 */
export function expandOccurrences(
  first: OccurrenceSeed,
  repeat: ActivityRepeat,
): OccurrenceExpansion {
  // S5/S11: una sola vez no expande nada — ni siquiera vuelve a resolver la zona.
  if (repeat.type === 'ONCE') {
    return { occurrences: Object.freeze([first.scheduledAt]), skipped: 0 };
  }

  const firstDay = first.localDateTime.slice(0, ISO_DATE_LENGTH);
  const timeOfDay = first.localDateTime.slice(11, WALL_CLOCK_LENGTH);
  const endsAt = repeat.endsAt;
  const limit = repeat.maxOccurrences;

  const occurrences: Date[] = [];
  let skipped = 0;

  for (let offset = 0; offset < MAX_SERIES_DAYS; offset += 1) {
    if (limit !== undefined && occurrences.length >= limit) break;
    const day = shiftIsoDay(firstDay, offset);
    // S8: fin inclusivo, leído como fecha local: el día de `endsAt` sí se genera.
    if (endsAt !== undefined && day > endsAt) break;
    // S11/R3-001: en WEEKLY el día tiene que ser uno de los elegidos.
    if (repeat.type === 'WEEKLY' && !repeat.daysOfWeek.includes(isoWeekday(day))) continue;

    // S10/S15: el día del pedido se toma verbatim (ya lo validó el caso de uso);
    // los demás, día por día contra la zona. `null` es «este día no tiene ese
    // instante» —el hueco de un cambio de horario—, no un error.
    const instant =
      offset === 0
        ? first.scheduledAt
        : resolveScheduledAt(`${day}T${timeOfDay}`, first.timezone);
    if (instant === null) {
      skipped += 1;
      continue;
    }
    occurrences.push(instant);
  }

  return { occurrences: Object.freeze(occurrences), skipped };
}
