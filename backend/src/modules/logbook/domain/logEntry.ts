/**
 * HU-021/T1 — la nota de bitácora: reglas puras del slice (S2, S4, S6).
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - el contenido se normaliza ANTES de contarse y se cuenta en puntos de
 *   código, igual que el título de una actividad (HU-013/S3): la misma regla,
 *   con otro límite y otro código de error;
 * - la nota es del perfil (S1) y su fecha es un DÍA LOCAL guardado como texto
 *   `YYYY-MM-DD` (S6): la forma y la existencia en el calendario las juzga el
 *   caso de uso, no la fábrica;
 * - el `id`, `createdAt` y `createdBy` no los elige la fábrica: el `createdAt`
 *   llega ya fijado por el reloj del caso de uso —UNA sola lectura por pedido
 *   (S3)—, el `createdBy` llega de la sesión, y el `id` lo pone la
 *   persistencia (S1).
 *
 * Sin Mongoose y sin Express: el caso de uso (T3) traduce estos fallos a
 * errores HTTP y el adaptador (T2) los persiste.
 */
import { collapseSpaces } from '../../../shared/domain/text.ts';

/**
 * S4: de 1 a 1000 caracteres contados en puntos de código, ya normalizado. El
 * límite es del criterio C4 («1000 caracteres, validado en el servidor») y vale
 * para cualquier transporte: vive en el dominio, no en el controlador ni en el
 * modelo.
 */
export const MAX_LOG_CONTENT_LENGTH = 1000;

/** Lo que la fábrica recibe, todo ya resuelto por el caso de uso. */
export interface LogEntryCreateInput {
  /** S1: el perfil al que cuelga la nota, no el familiar que la escribió. */
  readonly seniorId: string;
  /** S6: el día local al que se asocia, exactamente `YYYY-MM-DD`. */
  readonly date: string;
  /** S6: snapshot del `timezone` del perfil al crear, no se recalcula después. */
  readonly timezone: string;
  /** S4: el contenido crudo; la fábrica lo normaliza antes de guardarlo. */
  readonly content: string;
  /** S3: de la sesión, nunca del cuerpo del pedido. */
  readonly createdBy: string;
  /** S3: el instante del reloj del caso de uso, leído UNA sola vez. */
  readonly createdAt: Date;
}

/**
 * S1/S2/S6: lo que la fábrica entrega para persistir. El `id` no existe acá —
 * lo pone la persistencia— y `createdAt` es `Date` del instante; el sobre de la
 * API lo serializa a ISO-8601 el controlador.
 */
export interface LogEntryDocument {
  readonly seniorId: string;
  readonly date: string;
  readonly timezone: string;
  readonly content: string;
  readonly createdBy: string;
  readonly createdAt: Date;
}

/** La nota ya persistida: es lo que devuelve el adaptador, con el `id` de la base. */
export interface LogEntryRecord {
  readonly id: string;
  readonly seniorId: string;
  readonly date: string;
  readonly timezone: string;
  readonly content: string;
  readonly createdBy: string;
  readonly createdAt: Date;
}

/** S4: un emoji o un acento son UN carácter para quien escribe, no dos. */
export function countLogCodePoints(value: string): number {
  return Array.from(value).length;
}

/** S4: la misma regla del nombre del perfil y del título, en un solo lugar. */
export function normalizeLogContent(raw: string): string {
  return collapseSpaces(raw);
}

/**
 * S4: obligatorio, entre 1 y 1000 puntos de código tras normalizar. Un valor que
 * falta o no es texto entra por acá y también es inválido: el `INVALID_NOTE` es
 * UNO SOLO para los tres casos —vacío, sólo espacios, pasado el límite, o el
 * campo ausente— porque para el cliente el problema es el mismo campo.
 */
export function isValidLogContent(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const length = countLogCodePoints(normalizeLogContent(raw));
  return length >= 1 && length <= MAX_LOG_CONTENT_LENGTH;
}

/**
 * S2/S3/S6: única fábrica de la nota. El contenido entra crudo y sale
 * normalizado; el `createdAt` llega ya fijado por el reloj del caso de uso y no
 * hay parámetro que lo pida de nuevo: un `clock` acá sería la segunda lectura
 * que S3 prohíbe.
 *
 * Las comprobaciones de acá son invariantes del caller: el caso de uso ya
 * respondió el 400 antes de llegar, así que un input inválido es un bug y no un
 * pedido del cliente (mismo criterio que `createActivity`).
 */
export function createLogEntry(input: LogEntryCreateInput): LogEntryDocument {
  if (!isValidLogContent(input.content)) {
    throw new Error(
      `createLogEntry requiere un contenido de 1 a ${MAX_LOG_CONTENT_LENGTH} caracteres tras normalizar`,
    );
  }
  const timezone = input.timezone.trim();
  if (timezone === '') {
    throw new Error('createLogEntry requiere el snapshot de la zona IANA del perfil');
  }
  const date = input.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('createLogEntry requiere la fecha local como texto YYYY-MM-DD');
  }
  if (!(input.createdAt instanceof Date) || Number.isNaN(input.createdAt.getTime())) {
    throw new Error('createLogEntry requiere un createdAt ya fijado por el reloj');
  }

  // Campo por campo, nunca un spread del input: el caller no puede colar un
  // `id` ni reescribir el createdAt que la sesión y el reloj fijaron.
  return Object.freeze({
    seniorId: input.seniorId,
    date,
    timezone,
    content: normalizeLogContent(input.content),
    createdBy: input.createdBy,
    createdAt: input.createdAt,
  });
}
