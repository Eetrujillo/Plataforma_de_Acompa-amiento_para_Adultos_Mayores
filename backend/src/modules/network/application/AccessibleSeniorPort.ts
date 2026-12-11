/**
 * T2/S4 — puerto angosto de AUTORIZACIÓN del slice de asignaciones: quien
 * asigna tiene que ser un familiar con vínculo `ACTIVE` con el perfil
 * («el vínculo OWNER/AUTHOR de `seniorlinks` de hoy, es decir quien tiene el
 * vínculo `ACTIVE` del perfil»).
 *
 * Es la copia PROPIA del slice, estructuralmente idéntica a la de
 * `activities` y `logbook`, y la implementa el MISMO adaptador
 * `createAccessibleSeniorAdapter` del slice seniors sobre `loadAccessibleSenior`,
 * el camino canónico de HU-005. Así el slice network nunca consulta
 * `seniorlinks` por su cuenta y hay una sola definición de «puede abrir este
 * perfil». Un perfil ajeno, inexistente, mal formado o el id de un
 * `CAREGIVER` es el mismo `404 SENIOR_NOT_FOUND` uniforme, sin `details`.
 */
export interface AccessibleSenior {
  readonly id: string;
  readonly timezone: string;
}

export interface AccessibleSeniorPort {
  /** El perfil autorizado por vínculo `ACTIVE`, o `null` en cualquier otro caso. */
  findAccessibleSenior(seniorId: string, caregiverId: string): Promise<AccessibleSenior | null>;
}
