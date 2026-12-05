/**
 * HU-017/S15 — el adaptador que ejecuta la reapertura: el puerto que declara el
 * slice `seniors`, implementado sobre la colección que este slice posee.
 *
 * Lee con `listDecided`, planea con `planApprovalReset` y escribe con
 * `resetApproval`. No tiene Mongoose propio: la única puerta a la colección es
 * `ActivityRepositoryPort`, y esa es la razón de que el slice `seniors` pueda
 * disparar el cambio de vínculo sin conocer la forma de una ocurrencia.
 *
 * La composición lo instancia en el composition root (`server.ts`) y en el arnés
 * de los tests: una sola definición de «qué se reabre» para producción y para los
 * pines.
 */
import type { ActivityApprovalResetPort } from '../../seniors/application/ActivityApprovalResetPort.ts';
import type { ActivityRepositoryPort } from '../application/ActivityRepositoryPort.ts';
import { planApprovalReset } from '../domain/approvalReset.ts';

export function createActivityApprovalResetAdapter(
  activities: ActivityRepositoryPort,
): ActivityApprovalResetPort {
  return {
    async resetApprovalsToPending(command: {
      readonly seniorId: string;
      readonly now: Date;
    }): Promise<number> {
      const decided = await activities.listDecided(command.seniorId);
      const ids = planApprovalReset(decided, command.now);
      // El puerto ya declara que un arreglo vacío no toca la colección: el
      // reintento de la reasignación no necesita ramas propias.
      await activities.resetApproval(ids, { updatedAt: command.now });
      return ids.length;
    },
  };
}
