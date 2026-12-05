/**
 * HU-017/S2, S6, S7 — adaptador del puerto `SeniorActorPort`.
 *
 * Vive en el slice `seniors` porque la relación con el perfil es suya: la
 * etiqueta `role: 'OWNER'` y el vínculo `ACTIVE` están en `seniorlinks`, y el
 * camino canónico para abrirlos es el de HU-005. Así el slice `activities` nunca
 * consulta `seniorlinks` ni conoce `role` (S6) y hay UNA sola definición de «quién
 * es el cuidador de confianza de este perfil».
 *
 * Tres relaciones, y ninguna otra:
 * - una sesión `SENIOR` resuelve SÓLO su propio perfil (preguntar por otro es
 *   `null`, el mismo `404` que un perfil ajeno: nunca se confirma que exista);
 * - un familiar con vínculo `ACTIVE` y `role: 'OWNER'` es el de confianza (S6);
 * - cualquier otro familiar vinculado es `CAREGIVER`: permisos equivalentes en
 *   todo lo demás, sin el acto de decidir (S2).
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

export function createSeniorActorAdapter(
  seniorRepository: SeniorRepositoryPort,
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
      if (senior === null) return null;
      const role = await seniorRepository.findActiveCaregiverRole(seniorId, actor.id);
      const relation: SeniorActorRelation =
        role === 'OWNER' ? 'TRUSTED_CAREGIVER' : 'CAREGIVER';
      return { id: senior.id, timezone: senior.timezone, relation };
    },
  };
}
