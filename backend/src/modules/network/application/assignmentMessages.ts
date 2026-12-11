/**
 * T2/S4-S6 — los mensajes del slice de asignaciones. Viven fuera de los casos
 * de uso por la misma razón que `networkMessages.ts`: los comparten el
 * controlador y los dobles de los tests. Para el cliente del panel, en español.
 */

/** El cuerpo no es objeto, falta un campo o trae uno que la ruta no define. */
export const ASSIGNMENT_INVALID_BODY_MESSAGE =
  'El cuerpo del pedido no tiene el formato esperado';

/**
 * El par (perfil, cuidador) ya tiene una asignación `ACTIVE` (S4): no se
 * escribe nada y el estado es persistente, así que reintentarlo da el mismo
 * error. Espeja el `409 NETWORK_ALREADY_LINKED` de la red T1.
 */
export const ASSIGNMENT_ALREADY_ACTIVE_MESSAGE =
  'El cuidador ya está asignado a este perfil';

/**
 * El `404` uniforme de la desasignación y del interruptor (S5/S6): el par
 * nunca tuvo asignación, ya está desasignado, o el id está mal formado — la
 * respuesta nunca confirma que un id exista.
 */
export const ASSIGNMENT_NOT_FOUND_MESSAGE =
  'El cuidador no está asignado a este perfil';
