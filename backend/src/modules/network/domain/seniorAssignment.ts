/**
 * T2/S4-S6 — el dominio de la asignación cuidador×adulto mayor.
 *
 * La asignación es la RELACIÓN que la especificación del rol Cuidador agrega
 * a la que ya había: un familiar (vínculo `ACTIVE` del perfil) toma un
 * cuidador de SU red T1 y lo habilita para ESE perfil concreto (S4). Estar en
 * la lista de cuidadores vinculados no da acceso a nada; la asignación sí,
 * y es explícita y por adulto mayor.
 *
 * Reglas puras, sin Mongoose ni Express, como el resto del slice:
 * - la enumeración de estado es cerrada (`ACTIVE | REMOVED`) y quitar es
 *   desactivar, nunca borrar — el mismo criterio de `seniorlinks` y de la
 *   red T1 (S9/HU-012): el documento queda con su historia;
 * - la confianza es una propiedad booleana de la asignación, por
 *   (cuidador × adulto mayor), no una etiqueta global del cuidador (S6);
 * - la transición al desasignar (S5) NO vive acá: la orquesta el caso de uso
 *   con el puerto del slice `activities` (`PendingActivityReassignmentPort`),
 *   porque las ocurrencias viven en otra colección y otro slice.
 */

/** T2/S4: enumeración cerrada, con la convención del repo (`PENDING|LINKED`, `ACTIVE|REVOKED`). */
export const ASSIGNMENT_STATUSES = ['ACTIVE', 'REMOVED'] as const;
export type SeniorAssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

/** Lo que un caso de uso manda a escribir al asignar. El `trusted` nace apagado. */
export interface SeniorAssignmentInput {
  readonly seniorId: string;
  readonly caregiverId: string;
  /** El familiar de la sesión que asigna: sale de la sesión, nunca del cuerpo. */
  readonly assignedBy: string;
  readonly assignedAt: Date;
}

/** La asignación ya activa, tal como la devuelven las lecturas del puerto. */
export interface SeniorAssignmentActiveRecord {
  readonly seniorId: string;
  readonly caregiverId: string;
  readonly assignedBy: string;
  readonly trusted: boolean;
  readonly assignedAt: Date;
}

/** Un miembro del perfil asignado, con el nombre del cuidador para el panel. */
export interface SeniorAssignmentMemberSummary {
  readonly seniorId: string;
  readonly caregiverId: string;
  readonly fullName: string;
  readonly trusted: boolean;
  readonly assignedAt: Date;
}

/** Un perfil del Espacio Cuidador, con el nombre del adulto mayor para el panel. */
export interface AssignedSeniorSummary {
  readonly seniorId: string;
  readonly fullName: string;
  readonly trusted: boolean;
  readonly assignedAt: Date;
}
