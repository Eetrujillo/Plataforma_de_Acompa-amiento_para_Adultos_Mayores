/**
 * T2/S5 — el adaptador que ejecuta la REGLA DE TRANSICIÓN al desasignar: el
 * puerto que declara el slice `network`, implementado sobre la colección que
 * este slice posee.
 *
 * Es la misma estructura de `ActivityApprovalResetAdapter` (HU-017/S15): el
 * slice que dispara el cambio — `network`, con la desasignación de T2/S5 y la
 * desvinculación de la red de T2/S9 — declara lo único que necesita, y el
 * slice dueño de las ocurrencias implementa con UNA escritura condicional
 * sobre `createdBy`. No tiene Mongoose propio: la única puerta a la colección
 * es `ActivityRepositoryPort`.
 *
 * La composición lo instancia en el composition root (`server.ts`) y en el
 * arnés de los tests: una sola definición de la transición para producción y
 * para los pines.
 */
import type { PendingActivityReassignmentPort } from '../../network/application/PendingActivityReassignmentPort.ts';
import type { ActivityRepositoryPort } from '../application/ActivityRepositoryPort.ts';

export function createActivityAuthorshipReassignmentAdapter(
  activities: ActivityRepositoryPort,
): PendingActivityReassignmentPort {
  return {
    async reassignPendingAuthor(
      seniorId: string,
      fromCaregiverId: string,
      toFamiliarId: string,
      now: Date,
    ): Promise<number> {
      return activities.reassignPendingAuthorship({
        seniorId,
        fromCaregiverId,
        toFamiliarId,
        now,
      });
    },
  };
}
