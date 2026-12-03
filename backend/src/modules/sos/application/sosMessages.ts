/**
 * HU-024 — los mensajes que el cliente ve en la ruta del SOS.
 *
 * DECISIÓN DE FRONTERA (la misma de `logbookMessages.ts`): este slice NO
 * importa mensajes de otro slice. Los códigos (`SOS_SENIOR_ONLY`,
 * `INVALID_ACTIVATED_AT`, `INVALID_BODY`) y los `details.field` SÍ coinciden
 * con el contrato de `docs/error-handling.md`, que es el lugar único donde
 * viven, pero el texto habla de la alerta SOS: son rutas y pantallas
 * distintas, y el texto del error se muestra al lado de un control distinto.
 *
 * Viven fuera del caso de uso porque el controlador (T3) no depende de él por
 * una cadena de texto, igual que en el resto de los slices.
 */
import { AppError } from '../../../shared/errors/AppError.ts';

/**
 * S2: un familiar vinculado —aunque sea el de confianza— no puede disparar
 * una alarma en un teléfono ajeno. El mensaje no nombra quién sí puede.
 */
export const SOS_SENIOR_ONLY_MESSAGE =
  'El SOS se activa sólo desde el teléfono del adulto mayor';

/**
 * S3: la hora de activación del cliente no es un instante plausible: no trae
 * forma ISO-8601 con zona, o cae fuera de la ventana (más de 60 s en el futuro
 * o más de 24 h en el pasado).
 */
export const INVALID_ACTIVATED_AT_MESSAGE =
  'La hora de activación no es válida: mandá una fecha y hora ISO-8601 con zona, ' +
  'no más de 60 segundos en el futuro ni más de 24 horas en el pasado';

/** S2: un campo que esta HU no define se rechaza; el mensaje no nombra cuál. */
export const INVALID_BODY_MESSAGE = 'El cuerpo del pedido no tiene el formato esperado';

/**
 * S3: el `400` de la hora de activación, en UN constructor — el mismo código
 * para la forma rota y para la ventana rota, porque para el cliente el
 * problema es el mismo campo.
 */
export function invalidActivatedAtError(): AppError {
  return new AppError(400, 'INVALID_ACTIVATED_AT', INVALID_ACTIVATED_AT_MESSAGE, {
    field: 'activatedAt',
  });
}

/**
 * S2: el `400` del cuerpo, con `details.field` cuando hay campo que marcar.
 * Un cuerpo que no es objeto no tiene campo que marcar, así que va sin
 * `details` (el mismo criterio del alta de perfiles y de la creación de
 * actividades).
 */
export function invalidBodyError(field?: string): AppError {
  return new AppError(
    400,
    'INVALID_BODY',
    INVALID_BODY_MESSAGE,
    field === undefined ? undefined : { field },
  );
}

/**
 * S4: dos primeras pulsaciones simultáneas se resuelven con el índice único: la
 * que pierde relee y responde la que ganó. Este código es el residuo imposible
 * —la que ganó desapareció entre el rechazo de la inserción y la relectura,
 * porque HU-026 la atendió—, y se responde `409` en vez de reintentar sin fin.
 */
export const SOS_CONFLICT_MESSAGE =
  'Otra activación del SOS ganó la carrera: volvé a intentar';
