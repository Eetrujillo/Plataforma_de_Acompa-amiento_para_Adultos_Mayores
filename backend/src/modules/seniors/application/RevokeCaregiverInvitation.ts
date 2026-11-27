/**
 * HU-011 / T4 — revocar una invitación pendiente (S8/S16).
 *
 * Requiere vínculo `ACTIVE` con el perfil (si no, el `404 SENIOR_NOT_FOUND` del
 * slice, nunca un `403`) y después fija `revokedAt` con una escritura
 * condicional. Una invitación inexistente, ya usada, ya revocada o vencida
 * responde `404 NOT_FOUND`: no hay nada pendiente que revocar y distinguir
 * «nunca existió» de «ya se usó» sería información sobre otra persona.
 *
 * Revocar no toca el vínculo de nadie: dar de baja a un familiar es HU-012.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import type { Clock } from '../../auth/application/RegisterCaregiver.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { CaregiverInvitationRepositoryPort } from './CaregiverInvitationRepositoryPort.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';
import { INVITATION_NOT_FOUND_MESSAGE } from './invitationMessages.ts';

export interface RevokeCaregiverInvitationCommand {
  readonly seniorId: string;
  /** Sale de la sesión: revoca un familiar vinculado, no cualquiera (S8). */
  readonly caregiverId: string;
  readonly invitationId: string;
}

export interface RevokeCaregiverInvitationDeps {
  seniorRepository: SeniorRepositoryPort;
  invitationRepository: CaregiverInvitationRepositoryPort;
  clock: Clock;
}

export class RevokeCaregiverInvitation {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly invitationRepository: CaregiverInvitationRepositoryPort;
  private readonly clock: Clock;

  constructor(deps: RevokeCaregiverInvitationDeps) {
    this.seniorRepository = deps.seniorRepository;
    this.invitationRepository = deps.invitationRepository;
    this.clock = deps.clock;
  }

  async execute(command: RevokeCaregiverInvitationCommand): Promise<void> {
    // S13/S16: primero la propiedad del perfil. Un id malformado del perfil ya
    // lo resuelve `loadAccessibleSenior` con el mismo 404.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );

    // Un `invitationId` que no tiene forma de ObjectId no llega al driver:
    // sería un 500 del cast, y el contrato promete `404 NOT_FOUND` para
    // cualquier cosa que no esté pendiente.
    if (!isObjectIdHex(command.invitationId)) {
      throw new AppError(404, 'NOT_FOUND', INVITATION_NOT_FOUND_MESSAGE);
    }

    const revoked = await this.invitationRepository.revokeInvitation(
      senior.id,
      command.invitationId,
      this.clock.now(),
    );
    if (revoked === null) {
      throw new AppError(404, 'NOT_FOUND', INVITATION_NOT_FOUND_MESSAGE);
    }
  }
}
