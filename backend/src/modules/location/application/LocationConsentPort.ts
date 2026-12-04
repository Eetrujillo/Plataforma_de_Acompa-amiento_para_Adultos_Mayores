/**
 * HU-027/T3 — puerto ANGOSTO del consentimiento de ubicación del slice
 * location (S4), la copia PROPIA del slice (la misma decisión del resto de
 * las fronteras: `sos` y `logbook` no importan puertos de otro slice).
 *
 * El dato vive en el PERFIL del adulto mayor (S4: «el consentimiento de
 * ubicación es un dato del perfil»), lo escribe la colección `users`, y el
 * slice location lo consume por este puerto: el caso de uso no conoce
 * Mongoose ni la forma interna del documento, así que el almacenamiento
 * puede cambiar sin que el rastreo se entere.
 *
 * Y para el caso de uso es neutro: el adaptador decide DÓNDE está el dato, acá
 * - `findConsent` devuelve `null` cuando el perfil nunca otorgó el
 *   consentimiento (campo ausente, S4) — y también para un id mal formado,
 *   que el adaptador jamás deja llegar al driver (el 500 del driver no
 *   existe en este contrato);
 * - `grant` escribe la transición COMPLETA (grantedAt nuevo + revokedAt
 *   limpio): reotorgar después de una revocación no revive la nada;
 * - `revoke` fija `revokedAt` SIN perder `grantedAt`: el momento del
 *   consentimiento es historia (S4).
 */
export interface LocationConsent {
  /** El instante del consentimiento vigente; `null` es «nunca otorgado». */
  readonly grantedAt: Date | null;
  /** El instante de la revocación; `null` es «no revocado». */
  readonly revokedAt: Date | null;
}

export interface LocationConsentPort {
  /** El consentimiento guardado del perfil, o `null` si nunca se otorgó. */
  findConsent(seniorId: string): Promise<LocationConsent | null>;

  /**
   * S4: fija `grantedAt` en el instante del reloj del caso de uso y limpia
   * `revokedAt`. Vale tanto para el primer otorgamiento como para el
   * reotorgamiento tras una revocación (la idempotencia decide el caso de
   * uso leyendo antes de escribir, no este método).
   */
  grant(seniorId: string, grantedAt: Date): Promise<LocationConsent>;

  /**
   * S4: fija `revokedAt` en el instante del reloj del caso de uso y conserva
   * el `grantedAt` previo. Sólo lo llama el caso de uso sobre un
   * consentimiento VIGENTE (otorgado y no revocado): una revocación
   * repetida no escribe.
   */
  revoke(seniorId: string, revokedAt: Date): Promise<LocationConsent>;
}
