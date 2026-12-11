/**
 * T2/S5 — puerto de la REGLA DE TRANSICIÓN al desasignar.
 *
 * «Al retirar a un cuidador, las actividades que ya estaban aprobadas se
 * mantienen activas… mientras que las propuestas pendientes de aprobación del
 * cuidador saliente pasan a revisión del familiar.» Es una regla del
 * SERVIDOR: la orquesta el caso de uso que desasigna (o el que desvincula de
 * la red T1, S9), y la escribe el slice dueño de las ocurrencias —
 * `activities` — porque `createdBy` y `status` son suyos.
 *
 * Es el mismo reparto del puerto `ActivityApprovalResetPort` (HU-017): el
 * slice que dispara el cambio declara lo único que necesita; el slice dueño
 * del dato implementa con una escritura condicional. El `activities` nunca
 * lee `caregiverassignments` ni este slice toca `activities` por su cuenta.
 *
 * La escritura es IDEMPOTENTE: repetirla sobre lo ya movido no matchea nada
 * y devuelve cero — así el reintento de una desvinculación interrumpida se
 * auto-repara sin escribir de más.
 */
export interface PendingActivityReassignmentPort {
  /**
   * S5: las ocurrencias `PENDING_APPROVAL`, no retiradas y creadas por
   * `fromCaregiverId` en el perfil pasan a nombre de `toFamiliarId` — la
   * reasignación de autoría/pendencia del lado servidor. Las `APPROVED` y las
   * `REJECTED` no se tocan: la decisión es de la ocurrencia y el historial no
   * se reescribe. Devuelve cuántas ocurrencias escribió.
   */
  reassignPendingAuthor(
    seniorId: string,
    fromCaregiverId: string,
    toFamiliarId: string,
    now: Date,
  ): Promise<number>;
}
