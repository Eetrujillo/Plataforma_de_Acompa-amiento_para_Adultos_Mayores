/**
 * T2/S4-S6 — puerto de la LECTURA de asignaciones que declara el slice
 * `seniors`. El adaptador de autoridad por RELACIÓN (`SeniorActorAdapter`,
 * HU-017/T2) tiene que resolver una cuarta relación — el CUIDADOR ASIGNADO —
 * y la asignación vive en la colección `caregiverassignments`, que es del
 * slice network. `seniors` declara lo único que necesita y el slice dueño del
 * dato implementa (el mismo reparto de `SeniorDevicePort` y
 * `ActivityApprovalResetPort`): nunca consulta la colección por su cuenta.
 *
 * El puerto devuelve `null` para «no hay asignación activa del par», igual
 * que los otros puertos de autoridad devuelven `null` para «no hay vínculo»:
 * el código de error (`404` uniforme o `403` de confianza) es del caso de uso
 * que lo consume.
 */
export interface CaregiverAssignmentLookupPort {
  /**
   * S8: la asignación `ACTIVE` del par (perfil, cuidador), o `null`. La
   * confianza viaja con ella (S6): es el dato que `CreateActivity` necesita
   * para publicar directo, y el resto de los casos de uso la ignoran.
   */
  findActiveAssignment(
    seniorId: string,
    caregiverId: string,
  ): Promise<{ readonly trusted: boolean } | null>;

  /**
   * S8: los ids de los cuidadores con asignación `ACTIVE` en el perfil. Es la
   * porción de la audiencia realtime del SOS (el canal entrega el evento a
   * quien puede ver la alerta, y un cuidador asignado puede).
   */
  listActiveCaregiverIdsOfSenior(seniorId: string): Promise<string[]>;
}
