/**
 * HU-012 / T2 — desvincular a un familiar del perfil (S7-S10, S14).
 *
 * El vínculo del par `(seniorId, caregiverId)` pasa a `REVOKED`: revocar es
 * desactivar, nunca borrar (`profiles-hexagonal` §2), así que el documento queda
 * con su `role`, su `invitedBy` y su `createdAt`. No cambia el perfil, ni
 * `linkStatus`, ni el vínculo del dispositivo, ni ningún otro familiar.
 *
 * Quién puede: cualquier familiar con vínculo `ACTIVE` con el perfil, sin
 * distinción de `role` — el principal es una etiqueta, no un privilegio (S14).
 * Sin vínculo se responde el `404 SENIOR_NOT_FOUND` del slice, nunca un `403`.
 *
 * El último vínculo activo no se revoca (S9): un perfil sin vínculos no se puede
 * volver a administrar, porque ninguna ruta crea un vínculo desde cero. El
 * adaptador hace cumplir la regla con un compare-and-set más un deshacer, así
 * que el efecto neto del `409` es cero y el perfil no queda huérfano ni con dos
 * revocaciones simultáneas.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';
import {
  CAREGIVER_NOT_LINKED_MESSAGE,
  LAST_CAREGIVER_MESSAGE,
} from './invitationMessages.ts';

export interface RevokeCaregiverLinkCommand {
  readonly seniorId: string;
  /** Quien revoca, de la sesión: tiene que tener vínculo `ACTIVE` (S14). */
  readonly caregiverId: string;
  /** El familiar que se desvincula, del path del pedido. */
  readonly targetCaregiverId: string;
}

export class RevokeCaregiverLink {
  private readonly seniorRepository: SeniorRepositoryPort;

  constructor(deps: { seniorRepository: SeniorRepositoryPort }) {
    this.seniorRepository = deps.seniorRepository;
  }

  async execute(command: RevokeCaregiverLinkCommand): Promise<void> {
    // S14: primero la propiedad del perfil. Un `seniorId` mal formado ya lo
    // resuelve `loadAccessibleSenior` con el mismo 404 del slice.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );

    // S8: un id que no tiene forma de ObjectId no llega al driver (sería un 500
    // del cast) y el contrato promete `404 NOT_FOUND` para ese caso.
    if (!isObjectIdHex(command.targetCaregiverId)) {
      throw new AppError(404, 'NOT_FOUND', CAREGIVER_NOT_LINKED_MESSAGE);
    }

    const outcome = await this.seniorRepository.revokeCaregiverLink(
      senior.id,
      command.targetCaregiverId,
    );

    // S8: sin vínculo con ese perfil no hay nada que revocar.
    if (outcome === 'NOT_LINKED') {
      throw new AppError(404, 'NOT_FOUND', CAREGIVER_NOT_LINKED_MESSAGE);
    }
    // S9: el perfil no puede quedar sin ningún vínculo activo. El adaptador ya
    // deshizo su propia escritura, así que el efecto neto es cero y el 409 es la
    // respuesta entera.
    if (outcome === 'LAST_CAREGIVER') {
      throw new AppError(409, 'LAST_CAREGIVER', LAST_CAREGIVER_MESSAGE);
    }
    // `REVOKED` y `ALREADY_REVOKED` comparten la respuesta: 204 sin cuerpo y sin
    // efectos nuevos sobre lo que ya estaba revocado (S8).
  }
}
