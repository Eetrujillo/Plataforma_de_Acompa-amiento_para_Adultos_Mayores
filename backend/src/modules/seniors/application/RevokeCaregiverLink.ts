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
 * El `OWNER` del perfil no se revoca (S9): es lo único que garantiza que el
 * perfil siempre tenga quien lo administre, porque ninguna ruta crea un vínculo
 * desde cero. Para desvincular al principal hay que transferir la etiqueta
 * primero con `PUT /api/seniors/:id/primary-caregiver`; entonces el vínculo es
 * `FAMILY` y se revoca como cualquier otro. La regla la sostiene el adaptador
 * en una sola escritura condicionada a que el par sea `ACTIVE` y `FAMILY`, así
 * que no hay conteo, ni deshacer, ni ventana de carrera.
 *
 * HU-017/S16 — desvincular al cuidador de confianza pasa por transferir la
 * etiqueta primero: el `OWNER` responde `409 CURRENT_OWNER` y no se toca, así que
 * el único camino real es `PUT /api/seniors/:id/primary-caregiver` —que reabre
 * las decisiones de hoy en adelante (S15)— y después el `DELETE` del vínculo ya
 * degradado, que no tiene nada nuevo que reabrir. Esta HU NO agrega un disparador
 * de reapertura acá: sería una escritura que no cambia nada o, peor, una que
 * reabriera las actividades del perfil cuando se desvincula a un familiar
 * cualquiera.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';
import {
  CAREGIVER_NOT_LINKED_MESSAGE,
  CURRENT_OWNER_MESSAGE,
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
    // S9: el principal no se revoca. El adaptador no escribió nada: la
    // etiqueta se transfiere primero y recién entonces se desvincula.
    if (outcome === 'CURRENT_OWNER') {
      throw new AppError(409, 'CURRENT_OWNER', CURRENT_OWNER_MESSAGE);
    }
    // `REVOKED` y `ALREADY_REVOKED` comparten la respuesta: 204 sin cuerpo y sin
    // efectos nuevos sobre lo que ya estaba revocado (S8).
  }
}
