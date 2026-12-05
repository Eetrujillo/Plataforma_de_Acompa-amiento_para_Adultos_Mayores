/**
 * HU-027/S1 — el validador ÚNICO de coordenadas, puro y compartido (S1, S2, S3).
 *
 * La coordenada de la alerta SOS (S1), la del punto de seguimiento (S3) y las
 * reglas de forma de las dos son LA MISMA: acá vive el único lugar que decide
 * si un `location` del cuerpo es una medición GPS plausible. Un solo código
 * (`400 INVALID_LOCATION`, `details.field: "location"`) para forma rota y
 * ventana rota, con el MISMO `details.field` en la alerta y en el tracking.
 *
 * Sin Express y sin Mongoose: el caso de uso traduce `{ ok: false }` al error
 * HTTP y el adaptador persiste lo que la fábrica del slice armó con el punto.
 */

import { AppError } from '../errors/AppError.ts';

/**
 * S1/S3: cuánto puede adelantar el reloj del teléfono al del servidor. Es la
 * misma tolerancia que la de `activatedAt` (60 s): una medición más adelantada
 * ya no es un punto reciente confiable y se rechaza.
 *
 * Se define acá y no importando la constante del slice sos para que el
 * validador compartido NO dependa de un slice: una sola regla (60 s) y una
 * sola definición por documento.
 */
export const GEO_POINT_FUTURE_SKEW_MS = 60_000;

/** Los cuatro (o tres) campos que el contrato define dentro de un `location`. */
const GEO_POINT_FIELDS: readonly string[] = ['lat', 'lng', 'accuracy', 'capturedAt'];

/**
 * S1/S3: el punto ya validado, tal como el caso de uso lo entrega a la fábrica
 * del slice. Los números son finitos y `capturedAt` es un `Date` de un
 * instante ISO-8601 con zona; `accuracy` sale sólo si el cliente la mandó.
 */
export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
  readonly accuracy?: number;
  readonly capturedAt: Date;
}

/** Resultado del validador: el punto, o la razón silenciosa del rechazo. */
export type GeoPointParseResult =
  | { readonly ok: true; readonly point: GeoPoint }
  | { readonly ok: false };

/**
 * S1/S3 — la FORMA del instante, sin mirar ninguna ventana: texto ISO-8601 con
 * fecha y hora, y zona explícita (`Z` u offset ±HH:mm). Es la MISMA regla de
 * forma que la `activatedAt` del SOS, de modo que vive acá (shared/domain) y
 * el dominio del sos la importa y re-exporta: UNA sola definición en el repo.
 *
 * Un texto sin zona, una fecha sin hora, un valor que no es texto: todo es
 * rechazo, porque para el cliente el problema es el mismo campo.
 */
export function isActivationInstant(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(
    raw,
  );
  if (match === null) return false;
  // El parser de JS hace rodar los componentes que no existen (2026-02-30 pasa
  // a ser el 2 de marzo), así que el calendario se valida componente por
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
 * S1/S3 — la validación COMPLETA de una medición GPS: forma y ventana juntas,
 * en UN solo lugar. La ventana se juzga contra el `now` del pedido: no más de
 * 60 s en el futuro (GEO_POINT_FUTURE_SKEW_MS) y no más de `maxAgeMs` en el
 * pasado, cuyo valor elijo el caso de uso (24 h para la alerta, la retención
 * de 30 días para el punto). Inclusive en los dos bordes: un milisegundo de
 * más, en cualquiera de los dos lados, no entra — la misma disciplina de
 * `isWithinActivationWindow`.
 *
 * S1: un campo que el contrato no define DENTRO del objeto también rechaza —
 * la forma desconocida no se ignora, porque haría creer que el punto quedó
 * con lo que mandó. `location` ausente no se juzga acá: es el caller quien
 * decide si el campo es opcional (la alerta) u obligatorio (el punto).
 */
export function parseGeoPoint(raw: unknown, now: Date, maxAgeMs: number): GeoPointParseResult {
  // S1: no es un objeto (o es un arreglo) — la forma entera rota.
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false };
  const record = raw as Record<string, unknown>;
  for (const field of Object.keys(record)) {
    if (GEO_POINT_FIELDS.includes(field)) continue;
    // S1: un campo que el contrato no define ⇒ rechazo, no se ignora.
    return { ok: false };
  }
  const { lat, lng, accuracy, capturedAt } = record;
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90
  ) {
    return { ok: false };
  }
  if (
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return { ok: false };
  }
  if (
    accuracy !== undefined &&
    (typeof accuracy !== 'number' ||
      !Number.isFinite(accuracy) ||
      accuracy < 0 ||
      accuracy > 10_000)
  ) {
    // S1: `accuracy` opcional, pero si viene tiene que ser un metro plausible.
    return { ok: false };
  }
  if (!isActivationInstant(capturedAt)) {
    // S1: la forma del instante es la misma regla del `activatedAt`.
    return { ok: false };
  }
  const captured = new Date(capturedAt);
  const elapsed = captured.getTime() - now.getTime();
  if (elapsed > GEO_POINT_FUTURE_SKEW_MS || elapsed < -maxAgeMs) {
    // S1/S3: la ventana, contra el reloj del pedido leído UNA sola vez.
    return { ok: false };
  }
  // Congelado: el punto cruza slices y capas sin que nadie lo mute en vuelo.
  const point: GeoPoint =
    accuracy === undefined
      ? Object.freeze({ lat, lng, capturedAt: captured })
      : Object.freeze({ lat, lng, accuracy, capturedAt: captured });
  return { ok: true, point };
}

/**
 * S1: el mensaje del único `400` de la ubicación. La forma rota y la ventana
 * rota responden lo mismo, porque para el cliente el problema es el mismo
 * campo.
 */
export const INVALID_LOCATION_MESSAGE =
  'La ubicación no es válida: mandá lat dentro de [-90, 90], lng dentro de ' +
  '[-180, 180], una accuracy opcional de 0 a 10000 metros y capturedAt en ' +
  'fecha y hora ISO-8601 con zona, no más de 60 segundos en el futuro ni ' +
  'dentro de la ventana de retención';

/**
 * S1: el `400` de la ubicación, en UN constructor — el mismo código y el
 * mismo `details.field` para la alerta SOS y para el punto de seguimiento.
 */
export function invalidLocationError(): AppError {
  return new AppError(400, 'INVALID_LOCATION', INVALID_LOCATION_MESSAGE, {
    field: 'location',
  });
}
