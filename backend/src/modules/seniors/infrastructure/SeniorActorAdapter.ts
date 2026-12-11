/**
 * HU-017/S2, S6, S7 + T2/S8 — adaptador del puerto `SeniorActorPort`.
 *
 * Vive en el slice `seniors` porque la relación con el perfil es suya: la
 * etiqueta `role: 'OWNER'` y el vínculo `ACTIVE` están en `seniorlinks`, y el
 * camino canónico para abrirlos es el de HU-005. Así el slice `activities`
 * nunca consulta `seniorlinks` ni conoce `role` (S6) y hay UNA sola definición
 * de «quién es el cuidador de confianza de este perfil».
 *
 * T2/S8 — la cuarta relación: el CUIDADOR ASIGNADO. La asignación
 * cuidador×adulto mayor vive en `caregiverassignments` (slice network, T2/S4)
 * y NO es un vínculo de `seniorlinks`: para resolverla, el adaptador pregunta
 * por el puerto angosto `CaregiverAssignmentLookupPort` que este slice
 * declara y el slice network implementa. El orden de la resolución es el de
 * la autoridad: primero el vínculo del FAMILIAR (la etiqueta OWNER manda en
 * decidir), después la asignación. Un cuidador que es las dos cosas queda
 * familiar — la relación más amplia — sin que nadie repita reglas.
 *
 * Cuatro relaciones, y ninguna otra:
 * - una sesión `SENIOR` resuelve SÓLO su propio perfil (preguntar por otro es
 *   `null`, el mismo `404` que un perfil ajeno: nunca se confirma que exista);
 * - un familiar con vínculo `ACTIVE` y `role: 'OWNER'` es el de confianza (S6);
 * - cualquier otro familiar vinculado es `CAREGIVER`: permisos equivalentes en
 *   todo lo demás, sin el acto de decidir (S2);
 * - un cuidador con asignación `ACTIVE` es `ASSIGNED_CAREGIVER` (T2/S8), con
 *   la confianza de SU asignación (S6) viajando en `trustedAssignment`.
 *
 * El puerto devuelve `null` en vez de propagar el `404`: el código de error es
 * del caso de uso que lo consume, no del slice dueño del dato.
 */
import type {
  SeniorActor,
  SeniorActorPort,
  SeniorActorRelation,
  SeniorActorRequest,
} from '../../activities/application/SeniorActorPort.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { SeniorRepositoryPort } from '../application/SeniorRepositoryPort.ts';
import type { CaregiverAssignmentLookupPort } from '../application/CaregiverAssignmentLookupPort.ts';

export function createSeniorActorAdapter(
  seniorRepository: SeniorRepositoryPort,
  // T2/S8: obligatorio — una composición sin él no puede resolver la cuarta
  // relación y el olvido tiene que romper el arranque, no el primer pedido.
  assignments: CaregiverAssignmentLookupPort,
): SeniorActorPort {
  return {
    async resolveSeniorActor(
      seniorId: string,
      actor: SeniorActorRequest,
    ): Promise<SeniorActor | null> {
      // La forma del id se juzga ANTES de tocar la base: llegar al driver con un
      // ObjectId inválido sería un `500`, y el contrato promete el `404` del slice.
      if (!isObjectIdHex(seniorId)) return null;

      if (actor.role === 'SENIOR') {
        // S7: el adulto mayor actúa sobre su perfil y sobre ninguno más. La
        // comparación no distingue mayúsculas porque el driver tampoco.
        if (actor.id.toLowerCase() !== seniorId.toLowerCase()) return null;
        const ownProfile = await seniorRepository.findSeniorProfileById(seniorId);
        if (ownProfile === null) return null;
        return { id: ownProfile.id, timezone: ownProfile.timezone, relation: 'SENIOR_SELF' };
      }

      if (actor.role !== 'CAREGIVER') return null;

      // S6/S11: primero el vínculo, con el camino canónico; después la etiqueta.
      const senior = await seniorRepository.findSeniorForCaregiver(seniorId, actor.id);
      if (senior !== null) {
        const role = await seniorRepository.findActiveCaregiverRole(seniorId, actor.id);
        const relation: SeniorActorRelation =
          role === 'OWNER' ? 'TRUSTED_CAREGIVER' : 'CAREGIVER';
        return { id: senior.id, timezone: senior.timezone, relation };
      }

      // T2/S8: sin vínculo de familiar, la asignación es la única otra
      // relación que abre el perfil. La zona del perfil hace falta para la
      // agenda (HU-013/HU-017): la lee por id, que es seguro acá porque la
      // asignación `ACTIVE` del par ya la autoriza.
      const assignment = await assignments.findActiveAssignment(seniorId, actor.id);
      if (assignment === null) return null;
      const profile = await seniorRepository.findSeniorProfileById(seniorId);
      if (profile === null) return null;
      return {
        id: profile.id,
        timezone: profile.timezone,
        relation: 'ASSIGNED_CAREGIVER',
        // T2/S6: la confianza es de la asignación; en las demás relaciones
        // queda `undefined` y nadie la consulta.
        trustedAssignment: assignment.trusted,
      };
    },
  };
}
