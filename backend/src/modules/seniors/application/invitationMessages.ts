/**
 * HU-011 — los mensajes que viajan al cliente en el flujo de invitación de otro
 * familiar. HU-012 suma acá los de la desvinculación de un familiar: es el mismo
 * panel del cuidador y el mismo slice.
 *
 * Viven fuera de los casos de uso por el mismo motivo que `pairingMessages.ts`:
 * los comparten los cuatro casos de uso, el controlador y los dobles de los
 * tests, y la infraestructura no debe depender de la aplicación por una cadena
 * de texto.
 */

/**
 * `400 INVALID_EMAIL` (docs/error-handling.md). El texto es **el mismo** que
 * auth usa en registro, reenvío y recuperación: dos copias distintas dejarían
 * al invitador con un mensaje que el registro no reconoce. El `details.field`
 * también es el de auth.
 */
export const INVALID_EMAIL_MESSAGE = 'El correo no es válido';

/** `400 VALIDATION_ERROR`: la forma del token es pública, decirlo no revela nada (S18). */
export const INVALID_INVITATION_TOKEN_MESSAGE = 'El token de la invitación no es válido';

/**
 * `409 INVITATION_NOT_USABLE`: usado, vencido, revocado, desconocido y sesión
 * ajena comparten status, código y **este** texto (S6/S18), sin `details`.
 */
export const INVITATION_NOT_USABLE_MESSAGE = 'La invitación no es válida o ya fue usada';

/** `404 NOT_FOUND` al revocar: no hay nada pendiente (S16). */
export const INVITATION_NOT_FOUND_MESSAGE = 'No encontramos esa invitación';

/** `404 NOT_FOUND` al asignar principal: ese id no tiene vínculo activo (S20). */
export const CAREGIVER_NOT_LINKED_MESSAGE = 'Ese familiar no está vinculado a este perfil';

/** `429 TOO_MANY_REQUESTS` por cuidador invitador (S24). */
export const INVITE_LIMIT_MESSAGE =
  'Enviaste demasiadas invitaciones. Esperá unos minutos antes de enviar otra.';

/**
 * `409 CURRENT_OWNER` (HU-012/S9): el `OWNER` del perfil no se revoca —es lo
 * que mantiene el perfil administrable—, así que se transfiere la etiqueta
 * primero.
 */
export const CURRENT_OWNER_MESSAGE =
  'No podés desvincular al cuidador principal: transferí la etiqueta primero con PUT /api/seniors/:id/primary-caregiver';

/** `429 TOO_MANY_REQUESTS` por IP (S24). */
export const INVITE_IP_LIMIT_MESSAGE =
  'Pediste demasiadas invitaciones desde esta conexión. Esperá unos minutos antes de reintentar.';
