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

/** HU-017/S8: `decision` ausente o fuera de la enumeración cerrada. */
export const INVALID_DECISION_MESSAGE = 'La decisión debe ser APPROVED o REJECTED';

/**
 * HU-017/S2: un familiar vinculado que no es el cuidador de confianza. El
 * mensaje NO nombra a quién sí puede: a una sesión vinculada no se le cuenta
 * quién es el de confianza, igual que el `403` del guard no nombra el rol.
 */
export const NOT_TRUSTED_CAREGIVER_MESSAGE =
  'Sólo el cuidador de confianza puede decidir sobre una actividad';

/**
 * HU-017/S11: la ocurrencia ya está decidida con el otro signo. No se reescribe
 * porque `approvedBy`/`approvedAt` son la auditoría de S4; el camino de vuelta a
 * «por aprobar» es el cambio de cuidador de confianza (S15).
 */
export const ACTIVITY_ALREADY_DECIDED_MESSAGE = 'La actividad ya fue aprobada o rechazada';

/**
 * HU-017/S14: `?date` que no es un día de calendario `YYYY-MM-DD`. El mensaje
 * nombra el FORMATO y nada más: para el cliente el único campo del pedido es la
 * fecha, y decirle qué se validó por dentro no le sirve para corregirlo.
 */
export const INVALID_DATE_MESSAGE =
  'La fecha de la rutina no es válida: usá el formato AAAA-MM-DD';
