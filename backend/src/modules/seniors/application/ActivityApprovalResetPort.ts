/**
 * HU-017/S15 — el puerto por el que el slice `seniors` reabre las decisiones del
 * perfil cuando cambia su cuidador de confianza.
 *
 * Por qué el reparto es éste y no el contrario: lo declara el slice que dispara
 * el cambio de vínculo (`seniors`, dueño de `seniorlinks` y del caso de uso de la
 * reasignación) y lo implementa el slice dueño de la colección (`activities`),
 * igual que `AccessibleSeniorPort` y `SeniorDevicePort`. Así `seniors` no
 * importa `MongooseActivityRepository` ni conoce la forma de una ocurrencia, y
 * `activities` no necesita saber qué es un vínculo `OWNER`.
 *
 * Por qué es una ESCRITURA y no un recálculo al leer (S15): recalcular al leer
 * duplicaría la regla de confianza en cada lector, haría que la rutina de ayer
 * dependa de la designación de hoy —el historial cambiaría de forma sin que nadie
 * lo viviera— y dejaría el estado guardado mintiendo sobre lo que el adulto mayor
 * aprobó. La reapertura se escribe una vez, en el momento en que la designación
 * cambia, y de ahí en adelante el estado guardado es la verdad.
 */
export interface ActivityApprovalResetPort {
  /**
   * S15: deja `PENDING_APPROVAL` —sin `approvedBy` ni `approvedAt`— toda
   * ocurrencia NO retirada del perfil cuyo día local sea hoy o posterior, y
   * devuelve cuántas reabrió. Lo de días anteriores no se toca.
   *
   * El `now` lo lee el caso de uso de su reloj, una sola vez y sólo en el camino
   * exitoso de la reasignación: es el mismo instante que sella `updatedAt`.
   */
  resetApprovalsToPending(command: { readonly seniorId: string; readonly now: Date }): Promise<number>;
}
