/**
 * Puerto angosto del canal realtime (P22 · T1). Lo comparten los DOS
 * binarios: la conexión autenticada es UNA, y el mismo canal ya lleva
 * `sos:alert` (HU-026) y va a llevar `device:disconnected` (HU-028), así
 * que las dos secuencias se modelan acá, detrás del mismo puerto.
 *
 * La audiencia la calcula el SERVIDOR con los vínculos `ACTIVE` al publicar
 * (`backend/src/modules/sos/infrastructure/SosRealtime.ts`): el cliente no
 * se suscribe a ninguna sala porque NO EXISTE protocolo de suscripción —
 * la sala quedó fijada por la sesión en el handshake —, así que el puerto
 * no expone ninguna: sólo entrega lo que llega a ESTA sesión.
 *
 * D3 del contrato (`docs/sos-api.md`): el canal ACELERA, no reemplaza la
 * lectura — las pantallas siguen consultando por HTTP y muestran el estado
 * del canal para no mentir (S3).
 */

/** El evento de la alerta: el primero que este servidor emitió (HU-026). */
export const EVENTO_SOS = 'sos:alert';

/** El aviso de desconexión del dispositivo: MISMA sala y canal (HU-028). */
export const EVENTO_DISPOSITIVO = 'device:disconnected';

/**
 * El sobre de la alerta: los campos de `docs/sos-api.md`, con `location`
 * y los attendidos SOLO cuando existan — la clave es ausente, nunca `null`
 * (HU-027/S1). Es el MISMO mapeo (`toSosAlertResponse`) que serializa el
 * HTTP y el evento: un solo sobre para los dos transportes.
 */
export interface AlertaSos {
  id: string;
  seniorId: string;
  status: 'ACTIVE' | 'ATTENDED';
  activatedAt: string;
  reportedAt: string;
  location?: { lat: number; lng: number; accuracy?: number; capturedAt?: string };
  attendedBy?: string;
  attendedAt?: string;
}

/** El sobre del evento `sos:alert`: `{ kind, alert }` tal cual el servidor. */
export interface AvisoSos {
  kind: 'activated' | 'attended';
  alert: AlertaSos;
}

/** El sobre de `device:disconnected` (HU-028): el latido del teléfono calló. */
export interface AvisoDispositivo {
  seniorId: string;
  lastSeenAt: string;
}

/**
 * El estado del canal para la pantalla (S3): «conectado» es el canal vivo;
 * «reconectando» es el transporte reintentando — incluido el arranque,
 * antes del primer `connect` —; «sinCanal» es el handshake RECHAZADO, el
 * servidor contestó `UNAUTHORIZED` y no hay sala. En los tres la pantalla
 * sigue leyendo por HTTP.
 */
export type EstadoCanal = 'conectado' | 'reconectando' | 'sinCanal';

export interface PuertoRealtime {
  /** Cada entrega de `sos:alert`; la función devuelta deja de entregar. */
  suscribirAlSos(alRecibir: (aviso: AvisoSos) => void): () => void;
  /** Cada entrega de `device:disconnected`; misma forma de baja. */
  suscribirAlDispositivo(alRecibir: (aviso: AvisoDispositivo) => void): () => void;
  /** Cada cambio del estado del canal; misma forma de baja. */
  suscribirAlCanal(alCambiar: (estado: EstadoCanal) => void): () => void;
}
