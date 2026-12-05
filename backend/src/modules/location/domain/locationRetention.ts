/**
 * HU-027/T4 — la retención del seguimiento, en UN solo lugar (S5, C7, S3).
 *
 * Los 30 días son UNA sola definición del repo: la consume la PURGA (S5 —
 * el corte es `capturedAt < now - 30 días`) y la VENTANA del envío del
 * punto (S3 — un punto más viejo que la retención se rechaza en vez de
 * guardarse para que la purga lo borre enseguida). El número no se repite:
 * si el plazo cambia algún día, cambia acá y su única vez.
 *
 * El pin del TEXTO (que el consentimiento que ve el adulto mayor diga el
 * mismo plazo) es la S6 y vive en los documentos, no acá.
 */

/** C7: los puntos de seguimiento se purgan a los 30 días de su captura. */
export const LOCATION_RETENTION_DAYS = 30;

/** S3/S5: el mismo plazo en milisegundos, con UNA aritmética y una sola. */
export const LOCATION_RETENTION_MS = LOCATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;
