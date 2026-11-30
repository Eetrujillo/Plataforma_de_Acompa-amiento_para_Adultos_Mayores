/**
 * HU-013 — los mensajes que el familiar ve en el panel de actividades.
 *
 * Viven fuera del caso de uso porque el controlador (T4) los usa al traducir el
 * fallo a `AppError`: si estuvieran dentro del caso de uso, la capa HTTP
 * dependería de él por una cadena de texto.
 */

/** S9: falta, no es texto, queda vacío tras normalizar o pasa los 60 caracteres. */
export const INVALID_TITLE_MESSAGE = 'El título debe tener entre 1 y 60 caracteres';

/** S7/S8: forma distinta de `YYYY-MM-DDTHH:mm`, fecha inexistente o hora que no existe en la zona. */
export const INVALID_SCHEDULED_AT_MESSAGE =
  'La fecha y hora agendadas no son válidas: usá el formato AAAA-MM-DDTHH:mm';

/** S15: un campo que esta HU no define se rechaza; el mensaje no nombra cuál. */
export const INVALID_BODY_MESSAGE = 'El cuerpo del pedido no tiene el formato esperado';

/** S10: la advertencia de la fecha pasada, la única de HU-013. */
export const SCHEDULED_IN_PAST_MESSAGE = 'La fecha y hora agendadas ya pasaron';
