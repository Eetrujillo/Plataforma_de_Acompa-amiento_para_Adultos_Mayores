/**
 * HU-011 / T5 — las invitaciones pendientes de un perfil (S15).
 *
 * Existe para que la revocación sea observable (S16): sin el `id` de la
 * invitación pendiente no hay forma de revocarla. La autorización es la misma
 * del slice — `loadAccessibleSenior`, con su `404 SENIOR_NOT_FOUND` para ajeno,
 * inexistente o malformado, nunca un `403`.
 *
 * El filtro de "pendiente" (`usedAt: null`, `revokedAt: null` y vigente) no se
 * reimplementa acá: lo aplica el puerto en su consulta, con la misma condición
 * del reclamo atómico (S22) y del dominio (`isPendingInvitation`).
 */
import type { Clock } from '../../auth/application/RegisterCaregiver.ts';
import type {
  CaregiverInvitationRepositoryPort,
  PendingInvitationSummary,
} from './CaregiverInvitationRepositoryPort.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';

export interface ListCaregiverInvitationsCommand {
  readonly seniorId: string;
  /** Sale de la sesión: ve las pendientes un familiar vinculado, no cualquiera (S15). */
  readonly caregiverId: string;
}

export interface ListCaregiverInvitationsResult {
  /** Sólo las pendientes, de la más reciente a la más antigua; vacía es `[]`. */
  readonly invitations: readonly PendingInvitationSummary[];
}

export interface ListCaregiverInvitationsDeps {
  seniorRepository: SeniorRepositoryPort;
  invitationRepository: CaregiverInvitationRepositoryPort;
  clock: Clock;
}

export class ListCaregiverInvitations {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly invitationRepository: CaregiverInvitationRepositoryPort;
  private readonly clock: Clock;

  constructor(deps: ListCaregiverInvitationsDeps) {
    this.seniorRepository = deps.seniorRepository;
    this.invitationRepository = deps.invitationRepository;
    this.clock = deps.clock;
  }

  async execute(
    command: ListCaregiverInvitationsCommand,
  ): Promise<ListCaregiverInvitationsResult> {
    // S15: primero la propiedad del perfil, con el 404 canónico del slice.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );
    // "Vigente" es relativo al reloj inyectado, igual que el reclamo: una
    // invitación que venció justo ahora ya no se puede revocar ni usar.
    const invitations = await this.invitationRepository.listPendingInvitations(
      senior.id,
      this.clock.now(),
    );
    return { invitations };
  }
}
