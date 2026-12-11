/**
 * T2/S8 — adaptador del puerto `CaregiverAssignmentLookupPort` que declara el
 * slice `seniors` (porque su adaptador de autoridad, `SeniorActorAdapter`, es
 * quien lo consume). La asignación vive en la colección
 * `caregiverassignments`, que es del slice network: `seniors` declara lo único
 * que necesita — la asignación `ACTIVE` de un par y los cuidadores activos de
 * un perfil — y este slice implementa sobre su propio repositorio. Es el mismo
 * reparto de `SeniorDevicePort` (pairing) y `ActivityApprovalResetPort`
 * (activities): el slice dueño del dato implementa el puerto del que lo pide.
 *
 * La forma del id se juzga antes de tocar la base: un ObjectId inválido sería
 * un `500` y el contrato promete el `404` uniforme del slice consumidor.
 */
import type { CaregiverAssignmentLookupPort } from '../../seniors/application/CaregiverAssignmentLookupPort.ts';
import { isObjectIdHex } from '../../seniors/domain/seniorLink.ts';
import type { CaregiverAssignmentRepositoryPort } from '../application/SeniorAssignmentRepositoryPort.ts';

export function createCaregiverAssignmentLookupAdapter(
  assignments: CaregiverAssignmentRepositoryPort,
): CaregiverAssignmentLookupPort {
  return {
    async findActiveAssignment(seniorId, caregiverId) {
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return null;
      const assignment = await assignments.findActiveAssignment(seniorId, caregiverId);
      return assignment === null ? null : { trusted: assignment.trusted };
    },

    async listActiveCaregiverIdsOfSenior(seniorId) {
      if (!isObjectIdHex(seniorId)) return [];
      return assignments.listActiveCaregiverIdsOfSenior(seniorId);
    },
  };
}
