/**
 * HU-027/T2 — la fábrica pura del punto de seguimiento (S2, S3).
 *
 * El punto es historia del perfil: lat/lng/accuracy del GPS del teléfono,
 * `capturedAt` del CLIENTE (la hora de la medición, que la purga de S5 usa)
 * y `recordedAt` del SERVIDOR (la llegada, siempre del reloj del caso de
 * uso). La diferencia entre los dos instantes es la que deja ver cuánto
 * tardó en llegar el punto — la misma pareja que en la alerta SOS.
 *
 * Sin Mongoose y sin Express: el caso de uso traduce estos fallos a errores
 * HTTP y el adaptador (abajo) persiste. La fábrica no lee el reloj ni elige
 * un `id` — el `recordedAt` llega ya fijado por la UNICA lectura del
 * pedido y el `id` lo pone la persistencia, igual que en la alerta SOS.
 */
import type { GeoPoint } from '../../../shared/domain/geoPoint.ts';

/**
 * S2: lo que la fábrica recibe, todo ya resuelto por el caso de uso — el
 * perfil, el punto validado por `parseGeoPoint` (la fábrica NO revalida la
 * forma: ese juicio es del validador compartido, en UN solo lugar) y el
 * instante del servidor.
 */
export interface LocationPointCreateInput {
  /** S2: el perfil al que pertenece el punto. */
  readonly seniorId: string;
  /** S1/S3: el punto GPS ya validado con `parseGeoPoint`. */
  readonly point: GeoPoint;
  /** S3: la llegada al servidor, del reloj leído UNA vez por pedido. */
  readonly recordedAt: Date;
}

/**
 * S2: lo que la fábrica entrega para persistir. El `id` no existe acá — lo
 * pone la persistencia— y los instantes son `Date`; el sobre de la API los
 * serializa a ISO-8601 el controlador.
 */
export interface LocationPointDocument {
  readonly seniorId: string;
  readonly lat: number;
  readonly lng: number;
  readonly accuracy?: number;
  readonly capturedAt: Date;
  readonly recordedAt: Date;
}

/** El punto persistido: el `id` es de la base. */
export interface LocationPointRecord {
  readonly id: string;
  readonly seniorId: string;
  readonly lat: number;
  readonly lng: number;
  readonly accuracy?: number;
  readonly capturedAt: Date;
  readonly recordedAt: Date;
}

/**
 * S2/S3: única fábrica del punto. Campo por campo, nunca un spread del
 * input: el caller no puede colar un `id` ni un `recordedAt` que no sea el
 * que el reloj fijó.
 *
 * Las comprobaciones de acá son invariantes del caller: el caso de uso ya
 * validó la forma con `parseGeoPoint` y respondió el 400 antes de llegar,
 * así que un input inválido es un bug y no un pedido del cliente (mismo
 * criterio que `createSosAlert`).
 */
export function createLocationPoint(input: LocationPointCreateInput): LocationPointDocument {
  if (!/^[0-9a-fA-F]{24}$/.test(input.seniorId)) {
    throw new Error('createLocationPoint exige un seniorId en 24 hex');
  }
  if (!(input.point.capturedAt instanceof Date) || Number.isNaN(input.point.capturedAt.getTime())) {
    throw new Error('createLocationPoint exige un capturedAt ya validado');
  }
  if (!(input.recordedAt instanceof Date) || Number.isNaN(input.recordedAt.getTime())) {
    throw new Error('createLocationPoint exige un recordedAt ya fijado por el reloj');
  }
  const base = {
    seniorId: input.seniorId,
    lat: input.point.lat,
    lng: input.point.lng,
    capturedAt: input.point.capturedAt,
    recordedAt: input.recordedAt,
  };
  if (input.point.accuracy === undefined) return Object.freeze(base);
  return Object.freeze({ ...base, accuracy: input.point.accuracy });
}
