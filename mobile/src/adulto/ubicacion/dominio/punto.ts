/**
 * P23 · el punto de seguimiento del contrato `docs/location-api.md` (S4): el
 * cuerpo de `POST /api/seniors/:id/location` ES el punto — exactamente
 * `{ lat, lng, accuracy?, capturedAt }` y nada más. Un campo de más (`id`,
 * `seniorId`, `reportedAt`) sería un `400 INVALID_BODY`, así que el tipo no
 * abre la puerta a ninguno.
 */
export interface PuntoUbicacion {
  /** Latitud del teléfono, en [-90, 90]. */
  lat: number;
  /** Longitud del teléfono, en [-180, 180]. */
  lng: number;
  /**
   * Precisión en metros, 0..10000 — SÓLO cuando la medición la trae: el
   * cuerpo se arma campo por campo y la clave no existe con `undefined` (S4).
   */
  accuracy?: number;
  /**
   * El instante REAL de la captura, en ISO-8601 con zona: el reloj de la
   * medición, nunca el del envío ni del servidor.
   */
  capturedAt: string;
}
