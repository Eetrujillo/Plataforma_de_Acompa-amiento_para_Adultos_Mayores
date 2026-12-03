/**
 * HU-024/T1 — la alerta SOS por presión sostenida: reglas puras del slice
 * (S1, S3, S4).
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - la hora de activación la manda el CLIENTE (S3) porque es la única forma de
 *   que una alerta encolada sin red conserve su hora real (lo exige HU-029,
 *   «preserva la hora de activación original»): instancia ISO-8601 con zona
 *   (`Z` u offset), NO más de 60 segundos en el futuro y NO más de 24 horas en
 *   el pasado. `reportedAt` SIEMPRE es del servidor — la diferencia entre los
 *   dos es la que después deja ver cuánto tardó en llegar la alerta;
 * - una sola alerta abierta por perfil (S4): mover la hora es un plan puro que
 *   el caso de uso ejecuta — la nueva MUEVE la guaramente guardada sólo si es
 *   estrictamente más reciente; la más vieja (un reintento offline que aparece
 *   después) no la hace retroceder, y la igual no la reescribe;
 * - la fábrica no lee el reloj y no elige un `id`: los dos instantes llegan ya
 *   fijados por el reloj del caso de uso —UNA sola lectura por pedido— y el
 *   `id` lo pone la persistencia, como en la bitácora.
 *
 * Sin Mongoose y sin Express: el caso de uso (T3) traduce estos fallos a
 * errores HTTP y el adaptador (T2) los persiste.
 */

/**
 * S3: cuánto puede adelantar el reloj del teléfono al del servidor. Más que
 * eso, el instante ya no es un toque reciente confiable y se rechaza.
 */
export const SOS_ACTIVATED_AT_FUTURE_SKEW_SECONDS = 60;

/** S3: cuánto puede atrasar la alerta y seguir siendo una emergencia legible. */
export const SOS_ACTIVATED_AT_MAX_AGE_HOURS = 24;

// HU-026/S2: los dos estados de la alerta, en UN solo lugar. Nace ACTIVE (la
// emergencia esta viva) y el Atendida la deja ATTENDED con quien y cuando. No
// hay un tercer estado: una alerta no se cancela ni se edita, y una emergencia
// nueva es un documento NUEVO (S4).
export const SOS_STATUS_ACTIVE = 'ACTIVE';
export const SOS_STATUS_ATTENDED = 'ATTENDED';
export type SosAlertStatus = typeof SOS_STATUS_ACTIVE | typeof SOS_STATUS_ATTENDED;

/**
 * S1/S3: lo que la fábrica recibe, todo ya resuelto por el caso de uso — los
 * dos instantes del reloj leído UNA sola vez, y el perfil al que cuelga la
 * alerta.
 */
export interface SosAlertCreateInput {
  /** S1: el perfil al que pertenece la emergencia. */
  readonly seniorId: string;
  /** S3: el instante del toque (del cliente, o del reloj si no lo mandó). */
  readonly activatedAt: Date;
  /** S3: cuándo llegó el pedido AL SERVIDOR; jamás lo elige el cliente. */
  readonly reportedAt: Date;
  /**
   * HU-027/S1: las coordenadas del toque, OPCIONALES (C3 — GPS caído o
   * vencido ⇒ alerta sin ellas). Ya validadas por `parseGeoPoint` en el caso
   * de uso; la fábrica no re-valida ni las elige: las fija el pedido que la
   * CREa (D2). Sin ellas, el campo no existe.
   */
  readonly location?: GeoPoint;
}

/**
 * S1/S2/S6: lo que la fábrica entrega para persistir. El `id` no existe acá —
 * lo pone la persistencia— y los instantes son `Date`; el sobre de la API los
 * serializa a ISO-8601 el controlador.
 */
export interface SosAlertDocument {
  readonly seniorId: string;
  readonly status: 'ACTIVE';
  readonly activatedAt: Date;
  readonly reportedAt: Date;
  /** HU-027/S1: las coordenadas del toque, sólo si el cliente las mandó. */
  readonly location?: GeoPoint;
}

/** La alerta persistida: el id es de la base y los campos attendidos son de HU-026. */
export interface SosAlertRecord {
  readonly id: string;
  readonly seniorId: string;
  readonly status: string;
  readonly activatedAt: Date;
  readonly reportedAt: Date;
  /** S6: presentes SÓLO cuando existan; esta HU nunca los escribe. */
  readonly attendedBy?: string;
  readonly attendedAt?: Date;
  /**
   * HU-027/S1/D2: las coordenadas del PRIMER toque, sólo si existen. Sólo
   * el pedido que CREa la alerta las escribe: `touchActivatedAt` y `attend`
   * no las reescriben — la reactivación no reubica la emergencia.
   */
  readonly location?: GeoPoint;
}

/**
 * HU-027/S1: la FORMA del instante es la MISMA regla del validador de
 * coordenadas (`isActivationInstant` en `shared/domain/`), así que vive
 * ALLÍ y este módulo la re-exporta: UNA sola definición en el repo — la
 * hora del SOS y el `capturedAt` del punto cumplen el mismo criterio de
 * «instante ISO-8601 con zona».
 */
import { isActivationInstant } from '../../../shared/domain/geoPoint.ts';
import type { GeoPoint } from '../../../shared/domain/geoPoint.ts';
export { isActivationInstant };

/**
 * S3 — la ventana contra el reloj del pedido. Inclusiva en los dos bordes:
 * exactamente 60 segundos en el futuro y exactamente 24 horas en el pasado
 * entran; un milisegundo de más, en cualquiera de los dos lados, no.
 */
export function isWithinActivationWindow(instant: Date, now: Date): boolean {
  const futureSkewMs = SOS_ACTIVATED_AT_FUTURE_SKEW_SECONDS * 1000;
  const maxAgeMs = SOS_ACTIVATED_AT_MAX_AGE_HOURS * 60 * 60 * 1000;
  const elapsed = instant.getTime() - now.getTime();
  return elapsed <= futureSkewMs && elapsed >= -maxAgeMs;
}

/**
 * S3 — la validación COMPLETA: forma y ventana juntas, para que el dominio
 * tenga una sola definición de «una hora de activación plausible». El caso de
 * uso la divide en dos momentos con el mismo código (forma antes de la
 * autoridad; ventana después de la UNICA lectura del reloj), pero el criterio
 * es uno y vive acá.
 */
export function isValidActivatedAt(raw: unknown, now: Date): boolean {
  if (!isActivationInstant(raw)) return false;
  return isWithinActivationWindow(new Date(raw), now);
}

/**
 * S1/S2/S6: única fábrica de la alerta. Nació `ACTIVE` y esta HU no la mueve
 * de ahí; los dos instantes llegan ya fijados y no hay parámetro `clock` que
 * los pida de nuevo — un `clock` acá sería la segunda lectura que S3 prohíbe.
 *
 * Las comprobaciones de acá son invariantes del caller: el caso de uso ya
 * respondió el 404 o el 400 antes de llegar, así que un input inválido es un
 * bug y no un pedido del cliente (mismo criterio que `createLogEntry`).
 */
export function createSosAlert(input: SosAlertCreateInput): SosAlertDocument {
  if (!/^[0-9a-fA-F]{24}$/.test(input.seniorId)) {
    throw new Error('createSosAlert exige un seniorId en 24 hex');
  }
  if (!(input.activatedAt instanceof Date) || Number.isNaN(input.activatedAt.getTime())) {
    throw new Error('createSosAlert exige un activatedAt ya fijado por el reloj');
  }
  if (!(input.reportedAt instanceof Date) || Number.isNaN(input.reportedAt.getTime())) {
    throw new Error('createSosAlert exige un reportedAt ya fijado por el reloj');
  }
  // Campo por campo, nunca un spread del input: el caller no puede colar un
  // `id` ni reescribir el status que la fábrica fija. La ubicación (HU-027)
  // ya es un `GeoPoint` validado y congelado por `parseGeoPoint`: se pasa
  // TAL CUAL y sólo si existe (C3) — la coordenada exacta del primer toque
  // es dato, y la fija el pedido de la creación (D2).
  return Object.freeze({
    seniorId: input.seniorId,
    status: 'ACTIVE',
    activatedAt: input.activatedAt,
    reportedAt: input.reportedAt,
    ...(input.location === undefined ? {} : { location: input.location }),
  });
}

/**
 * S4 — el plan de la hora: el plan puro decide si hay que escribir antes de
 * tocar la persistencia (mismo criterio que `planDecision`). Mueve SÓLO si la
 * hora recibida es estrictamente más reciente que la guardada:
 * - `MOVE` — la re-activación es información y el panel tiene que ver la
 *   última: una sola escritura condicional sobre la alerta `ACTIVE`;
 * - `KEEP` — la más vieja no retrocede y la igual no reescribe: nada se
 *   escribe y la respuesta es la alerta que ya estaba.
 */
export type ActivatedAtPlan =
  | { readonly kind: 'KEEP' }
  | { readonly kind: 'MOVE'; readonly activatedAt: Date };

export function planActivatedAtMove(received: Date, saved: Date): ActivatedAtPlan {
  if (received.getTime() > saved.getTime()) return { kind: 'MOVE', activatedAt: received };
  return { kind: 'KEEP' };
}
