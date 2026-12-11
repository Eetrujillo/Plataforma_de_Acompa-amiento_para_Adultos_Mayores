/**
 * T1/S3 — los mensajes del slice network. Viven fuera de los casos de uso
 * porque también los usan el adaptador del codificador (traduce el fallo a
 * 503) y los dobles de los tests. Como en pairing, los del canje que la app
 * móvil consume están en inglés; los del panel, en español.
 */

/** S13: no hay imagen, no hay credencial. */
export const NETWORK_QR_UNAVAILABLE_MESSAGE =
  'No pudimos generar el código QR, intenta de nuevo en un momento';

/** Vencido e invalidado comparten el mismo texto genérico. */
export const NETWORK_TOKEN_INVALID_MESSAGE = 'network token is invalid or expired';

/** Bien formado pero desconocido. */
export const NETWORK_TOKEN_NOT_FOUND_MESSAGE = 'network token not found';

/** Ya canjeado (el de la carrera perdida usa el mismo). */
export const NETWORK_TOKEN_ALREADY_USED_MESSAGE = 'network token already used';

/**
 * El consentimiento del cuidador es obligatorio (S3): el mismo código
 * (`TERMS_NOT_ACCEPTED`) y el mismo campo (`acceptedTerms`) que el registro
 * del familiar y el canje del QR del adulto mayor (Ley 1581 §4).
 */
export const NETWORK_REDEEM_TERMS_NOT_ACCEPTED_MESSAGE =
  'Debés aceptar la política de tratamiento de datos para unirte a la red de cuidadores';

/**
 * El familiar no se une a su propia red: el canje es para UN cuidador
 * distinto (S3). No quema el QR.
 */
export const NETWORK_SELF_LINK_MESSAGE = 'No podés unirte a tu propia red de cuidadores';

/**
 * El par ya tiene un vínculo activo: mismo status y código para el cliente,
 * sin distinguir nada más. No quema el QR.
 */
export const NETWORK_ALREADY_LINKED_MESSAGE = 'Ya estás vinculado a este familiar';

/**
 * El 404 uniforme de la desvinculación (S9): el par nunca tuvo vínculo
 * activo, el id está mal formado, o la lista no es de quien pide. La
 * respuesta nunca confirma que un id existe.
 */
export const NETWORK_LINK_NOT_FOUND_MESSAGE = 'El cuidador no está en tu red';
