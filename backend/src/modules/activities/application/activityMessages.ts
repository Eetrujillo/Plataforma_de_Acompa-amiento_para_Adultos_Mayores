/**
 * HU-013 — los mensajes que el familiar ve en el panel de actividades.
 *
 * Viven fuera del caso de uso porque el controlador (T4) los usa al traducir el
 * fallo a `AppError`: si estuvieran dentro del caso de uso, la capa HTTP
 * dependería de él por una cadena de texto.
 */
import { AppError } from '../../../shared/errors/AppError.ts';

/** S9: falta, no es texto, queda vacío tras normalizar o pasa los 60 caracteres. */
export const INVALID_TITLE_MESSAGE = 'El título debe tener entre 1 y 60 caracteres';

/** S7/S8: forma distinta de `YYYY-MM-DDTHH:mm`, fecha inexistente o hora que no existe en la zona. */
export const INVALID_SCHEDULED_AT_MESSAGE =
  'La fecha y hora agendadas no son válidas: usá el formato AAAA-MM-DDTHH:mm';

/** S15: un campo que esta HU no define se rechaza; el mensaje no nombra cuál. */
export const INVALID_BODY_MESSAGE = 'El cuerpo del pedido no tiene el formato esperado';

/**
 * HU-029/S9: el `completedAt` del cuerpo del `PUT` de completion — ausente,
 * que no es texto, con forma fuera del ISO-8601 con zona, o fuera de la
 * ventana (más de 60 s en el futuro, más de 24 h en el pasado). UN solo
 * código para los cuatro, como `INVALID_ACTIVATED_AT` del SOS: para el
 * cliente el problema es el mismo campo.
 */
export const INVALID_COMPLETED_AT_MESSAGE =
  'La hora de confirmación no es válida: instante ISO-8601 con zona, no más de 24 horas en el pasado';

/**
 * T2/S8: la rama defensiva de la creación para una relación `SENIOR_SELF`.
 * Por HTTP es inalcanzable — el guard de la ruta exige la sesión `CAREGIVER`
 * —, así que el texto no está en el contrato: la regla es que el adulto mayor
 * no crea actividades para nadie (S7) y la respuesta no se hereda.
 */
export const FORBIDDEN_MESSAGE = 'La ruta no está disponible para el rol de la sesión';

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
 * HU-019/S6: la marca cambió de signo DOS veces entre la lectura y la escritura
 * de este pedido. No es ninguno de los cuatro desenlaces del contrato (la
 * relectura ve otra vez algo que escribir), así que no se adivina: se responde un
 * `409` honesto y el cliente repite el pedido, que es idempotente.
 */
export const ACTIVITY_COMPLETION_CONFLICT_MESSAGE =
  'La marca de cumplimiento cambió mientras se guardaba: repetí el pedido';

/**
 * HU-017/S11: la ocurrencia ya está decidida con el otro signo. No se reescribe
 * porque `approvedBy`/`approvedAt` son la auditoría de S4; el camino de vuelta a
 * «por aprobar» es el cambio de cuidador de confianza (S15).
 */
export const ACTIVITY_ALREADY_DECIDED_MESSAGE = 'La actividad ya fue aprobada o rechazada';

/**
 * HU-019/S3: sólo una ocurrencia `APPROVED` se confirma o se deshace. «Por
 * aprobar» no es un estado que el cliente pueda tocar —la rutina no lo sirve
 * (HU-017/S14)—, y confirmar lo rechazado contradiría la auditoría de la
 * decisión.
 */
export const ACTIVITY_NOT_APPROVED_MESSAGE =
  'La actividad todavía no está aprobada: sólo lo aprobado se puede confirmar';

/**
 * HU-019/S4: la frontera es el día local del perfil y sólo el de hoy. Un día
 * anterior es el historial que el retiro suave protege (HU-016/S3), así que ni
 * la marca ni su vuelta lo reescriben. Mismo código que el cierre de la
 * `DELETE`: el cliente no tiene que aprender un segundo error para el pasado.
 */
export const ACTIVITY_DAY_CLOSED_MESSAGE =
  'La actividad no es del día de hoy: el historial no se modifica';

/**
 * HU-017/S14: `?date` que no es un día de calendario `YYYY-MM-DD`. El mensaje
 * nombra el FORMATO y nada más: para el cliente el único campo del pedido es la
 * fecha, y decirle qué se validó por dentro no le sirve para corregirlo.
 */
export const INVALID_DATE_MESSAGE =
  'La fecha de la rutina no es válida: usá el formato AAAA-MM-DD';

/**
 * HU-017/S14 y HU-020/S7 — el `400` de la query `date`, en UN constructor.
 *
 * Las dos lecturas por día —la rutina del adulto mayor y las omisiones del
 * familiar— comparten la forma de la fecha, el código y el `details.field`;
 * con una copia por caso de uso, el día que cambie uno de los dos el cliente
 * recibe dos errores distintos para el mismo pedido mal formado.
 */
export function invalidDateError(): AppError {
  return new AppError(400, 'INVALID_DATE', INVALID_DATE_MESSAGE, { field: 'date' });
}

/**
 * HU-019/S7: un familiar vinculado que no es el de confianza quiere confirmar o
 * deshacer. El mensaje es PROPIO y no el de la decisión (HU-017): el 403 no
 * nombra a quién sí puede, pero sí tiene que decir qué acción se rechazó, porque
 * el cliente muestra el error al lado del control que el adulto mayor tocó.
 */
export const NOT_TRUSTED_CAREGIVER_COMPLETION_MESSAGE =
  'Sólo el cuidador de confianza puede confirmar o deshacer una actividad';
