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
}

/**
 * S3 — la FORMA del instante, sin mirar ninguna ventana: texto ISO-8601 con
 * fecha y hora, y zona explícita (`Z` u offset ±HH:mm). Un texto sin zona, una
 * fecha sin hora, un valor que no es texto: todo es el mismo `INVALID_
 * ACTIVATED_AT` del caso de uso, porque para el cliente el problema es el
 * mismo campo.
 */
export function isActivationInstant(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(
    raw,
  );
  if (match === null) return false;
  // El parser de JS hace rodar los componentes que no existen (2026-02-30 pasa
  // a ser el 2 de marzo), así que el calendario se valida component por
  // componente: un instante que no existe NO es un instante.
  const [, year, month, day, hour, minute, second] = match;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12) return false;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d < 1 || d > daysInMonth) return false;
  const h = Number(hour);
  const min = Number(minute);
  const s = second === undefined ? 0 : Number(second);
  if (h > 23 || min > 59 || s > 59) return false;
  return !Number.isNaN(new Date(raw).getTime());
}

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
  // `id` ni reescribir el status que la fábrica fija.
  return Object.freeze({
    seniorId: input.seniorId,
    status: 'ACTIVE',
    activatedAt: input.activatedAt,
    reportedAt: input.reportedAt,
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
