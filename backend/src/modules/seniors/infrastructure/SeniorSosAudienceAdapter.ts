/**
 * HU-026/T3 — adaptador de la audiencia del canal SOS (S5).
 *
 * La audiencia la resuelve el slice seniors con su propio repositorio — una
 * sola definición de «quién está vinculado» (C7): `listCaregiversOfSenior`
 * ya filtra vínculos `ACTIVE` y usuarios CAREGIVER, así que la audiencia es la
 * unión de la cuenta del propio adulto mayor y de sus familiares vinculados.
 * Un id mal formado no consulta la base: la misma frontera de los 404 del
 * slice (un ObjectId inválido nunca llega al driver).
 */
import type { SeniorRepositoryPort } from '../application/SeniorRepositoryPort.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { SeniorSosAudiencePort } from '../../sos/application/SeniorSosAudiencePort.ts';

export function createSeniorSosAudienceAdapter(
  seniorRepository: SeniorRepositoryPort,
): SeniorSosAudiencePort {
  return {
    async listAudience(seniorId: string): Promise<string[]> {
      // S5: sin 24 hex no hay perfil y no hay driver — la audiencia es vacía,
      // igual que la lectura del perfil es `404` sin consultar la base.
      if (!isObjectIdHex(seniorId)) return [];
      const caregivers = await seniorRepository.listCaregiversOfSenior(seniorId);
      return [seniorId, ...caregivers.map((caregiver) => caregiver.id)];
    },
  };
}
