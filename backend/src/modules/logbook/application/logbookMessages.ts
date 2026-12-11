/**
 * HU-021 — los mensajes que el panel ve en el centro de la bitácora.
 *
 * DECISIÓN DE FRONTERA: este slice NO importa `activityMessages.ts` del slice
 * activities, aunque la forma de la fecha y el límite tengan la misma regla.
 * Dos razones:
 * - el mensaje de `INVALID_DATE` de la rutina habla "de la rutina"; el de la
 *   bitácora tiene que hablar de la nota: son rutas y pantallas distintas, y
 *   el texto del error se muestra al lado de un control distinto;
 * - un import de application entre slices acopla los dos por una cadena de
 *   texto: el día que la rutina cambie su mensaje, la bitácora cambiaría el
 *   suyo sin que ninguna HU lo pida. Los códigos (`INVALID_DATE`,
 *   `INVALID_BODY`) y el `details.field` SÍ coinciden con el contrato de
 *   `docs/error-handling.md`, que es el lugar único donde viven.
 *
 * Viven fuera del caso de uso porque el controlador (T3) no depende de él por
 * una cadena de texto, igual que en el slice activities.
 */
import { AppError } from '../../../shared/errors/AppError.ts';

/** S4: falta, no es texto, queda vacío tras normalizar o pasa los 1000 caracteres. */
export const INVALID_NOTE_MESSAGE = 'La nota debe tener entre 1 y 1000 caracteres';

/** S2/S3: un campo que esta HU no define se rechaza; el mensaje no nombra cuál. */
export const INVALID_BODY_MESSAGE = 'El cuerpo del pedido no tiene el formato esperado';

/**
 * T2/S8: la rama defensiva de la escritura para una relación `SENIOR_SELF`.
 * Por HTTP es inalcanzable — el guard de la ruta exige la sesión `CAREGIVER`
 * —, así que el texto no está en el contrato: la regla es que el adulto mayor
 * no escribe la bitácora de nadie y la respuesta no se hereda.
 */
export const FORBIDDEN_MESSAGE = 'La ruta no está disponible para el rol de la sesión';

/**
 * S6: `date` que no es un día de calendario `YYYY-MM-DD`. El mensaje nombra el
 * FORMATO y nada más, e inventa la rueda a propósito: es el texto de la
 * rutina adaptado a la nota, no un import del slice activities (ver arriba).
 */
export const INVALID_DATE_MESSAGE =
  'La fecha de la nota no es válida: usá el formato AAAA-MM-DD';

/** S6: el `400` de la fecha, en UN constructor, con el mismo criterio de la rutina. */
export function invalidDateError(): AppError {
  return new AppError(400, 'INVALID_DATE', INVALID_DATE_MESSAGE, { field: 'date' });
}

/**
 * S2: `period` que no es `day`, `week` ni `month`. El mensaje nombra la
 * enumeración y nada más — el código es nuevo de HU-022 y vive en
 * `docs/error-handling.md`—, y se juzga en UN constructor por la misma razón
 * que `invalidDateError`: la misma query no puede fallar de dos formas.
 */
export const INVALID_PERIOD_MESSAGE = 'El período del avance no es válido: usá day, week o month';

/** S2: el `400` del período, con `details.field: "period"` como el contrato. */
export function invalidPeriodError(): AppError {
  return new AppError(400, 'INVALID_PERIOD', INVALID_PERIOD_MESSAGE, { field: 'period' });
}
