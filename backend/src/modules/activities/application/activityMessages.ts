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

/** S5-S9: la regla de repetición mal formada; el mensaje no nombra cuál de sus campos. */
export const INVALID_REPEAT_MESSAGE =
  'La repetición no es válida: revisá el tipo, los días de la semana y el fin de la serie';

/** S15: una advertencia de la serie: la ocurrencia imposible se omite y el resto se crea. */
export const OCCURRENCE_SKIPPED_MESSAGE =
  'Algunas fechas de la serie no existen en la zona horaria del perfil y se omitieron';

/**
 * HU-015/S14: `:activityId` inexistente, mal formado o de un perfil ajeno. Un
 * solo mensaje para los tres, igual que el 404 del perfil: el cliente no puede
 * distinguir «no existe» de «no es mía».
 */
export const ACTIVITY_NOT_FOUND_MESSAGE = 'La actividad no existe';

/** HU-015/S13: la serie ya es toda historia; no hay ocurrencia que actualizar. */
export const ACTIVITY_EDIT_CLOSED_MESSAGE =
  'La actividad no tiene ocurrencias de hoy en adelante que se puedan editar';
