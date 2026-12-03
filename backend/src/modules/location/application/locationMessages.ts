/**
 * HU-027 — los mensajes que el cliente ve en la ruta del punto de seguimiento.
 *
 * DECISIÓN DE FRONTERA (la misma de `sosMessages.ts` y `logbookMessages.ts`):
 * este slice NO importa mensajes de otro slice. Los códigos
 * (`LOCATION_SENIOR_ONLY`, `INVALID_BODY`) SÍ coinciden con el contrato de
 * `docs/error-handling.md`, que es el lugar único donde viven, pero el texto
 * habla del punto de seguimiento: son rutas y pantallas distintas, y el texto
 * del error se muestra al lado de un control distinto.
 *
 * El `400 INVALID_LOCATION` (código, mensaje y `details.field`) vive en el
 * validador compartido `shared/domain/geoPoint.ts`: es LA MISMA regla para
 * la alerta SOS y para el punto (S1), y no se duplica acá.
 *
 * Viven fuera del caso de uso porque el controlador no depende de él por una
 * cadena de texto, igual que en el resto de los slices.
 */
import { AppError } from '../../../shared/errors/AppError.ts';

/**
 * S3: un familiar vinculado —aunque sea el de confianza— no puede escribir
 * la ubicación de nadie: el punto lo manda el teléfono del adulto mayor.
 * El mensaje no nombra quién sí puede.
 */
export const LOCATION_SENIOR_ONLY_MESSAGE =
  'El punto de seguimiento se envía sólo desde el teléfono del adulto mayor';

/**
 * S3: el `403` del punto, en UN constructor — un caregiver vinculado ya sabe
 * que el perfil existe (por eso el 403 y no el 404) y nada se escribió.
 */
export function locationSeniorOnlyError(): AppError {
  return new AppError(403, 'LOCATION_SENIOR_ONLY', LOCATION_SENIOR_ONLY_MESSAGE);
}

/** S3: un campo que esta HU no define se rechaza; el mensaje no nombra cuál. */
export const INVALID_BODY_MESSAGE = 'El cuerpo del pedido no tiene el formato esperado';

/**
 * S3: el `400` del cuerpo, con `details.field` cuando hay campo que marcar.
 * Un cuerpo que no es objeto no tiene campo que marcar, así que va sin
 * `details` (el mismo criterio del SOS y del alta de perfiles).
 */
export function invalidBodyError(field?: string): AppError {
  return new AppError(
    400,
    'INVALID_BODY',
    INVALID_BODY_MESSAGE,
    field === undefined ? undefined : { field },
  );
}
