/**
 * HU-013/T4 — adaptador del puerto `AccessibleSeniorPort` (S6, S11, S12).
 *
 * Vive en el slice `seniors` porque la propiedad del perfil es suya: se apoya
 * en `loadAccessibleSenior`, el camino canónico de HU-005, que valida la forma
 * del id antes de tocar la base y exige un vínculo `ACTIVE`. Así el slice
 * `activities` nunca consulta `seniorlinks` ni conoce `linkStatus` (S12) y hay
 * UNA sola definición de «puedo abrir este perfil».
 *
 * El puerto devuelve `null` en vez de propagar el `404`: el código de error es
 * del caso de uso que lo consume, no del slice dueño del dato.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import type {
  AccessibleSenior,
  AccessibleSeniorPort,
} from '../../activities/application/AccessibleSeniorPort.ts';
import { loadAccessibleSenior } from '../application/loadAccessibleSenior.ts';
import type { SeniorRepositoryPort } from '../application/SeniorRepositoryPort.ts';

export function createAccessibleSeniorAdapter(
  seniorRepository: SeniorRepositoryPort,
): AccessibleSeniorPort {
  return {
    async findAccessibleSenior(
      seniorId: string,
      caregiverId: string,
    ): Promise<AccessibleSenior | null> {
      try {
        const senior = await loadAccessibleSenior(seniorRepository, seniorId, caregiverId);
        return { id: senior.id, timezone: senior.timezone };
      } catch (error: unknown) {
        // El 404 del slice es «no hay perfil para este familiar»: el puerto lo
        // expresa como ausencia. Cualquier otro error (base caída) se propaga.
        if (error instanceof AppError && error.code === 'SENIOR_NOT_FOUND') return null;
        throw error;
      }
    },
  };
}
