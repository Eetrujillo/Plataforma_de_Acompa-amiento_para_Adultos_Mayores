/**
 * HU-011 / T4 — aceptar la invitación de otro familiar (S5/S6/S7/S9/S12/S22).
 *
 * El orden de esta lista es un requisito de seguridad, no estilo:
 *
 *   (a) Forma del token (S18): 43 caracteres base64url o `400 VALIDATION_ERROR`,
 *       sin consultar la base — la forma es pública y no revela nada.
 *   (b) Lectura por hash + veredicto del dominio. Token desconocido, usado,
 *       vencido, revocado o sesión de otra persona responden EL MISMO
 *       `409 INVITATION_NOT_USABLE`, con el mismo mensaje y sin `details`.
 *   (c) RECIÉN AHORA el reclamo atómico. Reclamar antes de (b) dejaría que una
 *       sesión ajena queme la invitación de otra persona sin poder usarla. Si
 *       el reclamo devuelve `null` (otro pedido ganó la carrera), el mismo 409.
 *   (d) Escritura del vínculo con la SESIÓN, nunca con la del invitador (S5/S9).
 *       Es aditiva (S7) e idempotente: no revoca, no reactiva y no toca a nadie
 *       más. Si falla después del reclamo, la invitación ya quedó usada y el
 *       error sube como 500: falla cerrada (S22), se recupera invitando de nuevo.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import type { Clock } from '../../auth/application/RegisterCaregiver.ts';
import {
  evaluateInvitationUsability,
  hashInvitationToken,
  isInvitationTokenWellFormed,
} from '../domain/caregiverInvitation.ts';
import { createFamilyLink } from '../domain/seniorLink.ts';
import type { SeniorLinkRecord } from '../domain/seniorLink.ts';
import { toPublicSenior } from '../domain/seniorProfile.ts';
import type { PublicSenior } from '../domain/seniorProfile.ts';
import type { CaregiverInvitationRepositoryPort } from './CaregiverInvitationRepositoryPort.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import {
  INVALID_INVITATION_TOKEN_MESSAGE,
  INVITATION_NOT_USABLE_MESSAGE,
} from './invitationMessages.ts';

export interface AcceptCaregiverInvitationCommand {
  /** El token crudo del cuerpo: su forma la valida el caso de uso (S18). */
  readonly token: unknown;
  /** El familiar que acepta es el de la sesión, jamás el invitador (S5/S9). */
  readonly sessionCaregiverId: string;
  /** Correo de la sesión: tiene que ser el correo normalizado de la invitación. */
  readonly sessionEmail: string;
}

/** Lo que el controlador responde (`201`): la proyección pública y el vínculo (S19). */
export interface AcceptCaregiverInvitationResult {
  readonly senior: PublicSenior;
  readonly link: SeniorLinkRecord;
}

export interface AcceptCaregiverInvitationDeps {
  seniorRepository: SeniorRepositoryPort;
  invitationRepository: CaregiverInvitationRepositoryPort;
  clock: Clock;
}

/** El único 409 del flujo: mismo status, código y mensaje, sin `details` (S6). */
function notUsableError(): AppError {
  return new AppError(409, 'INVITATION_NOT_USABLE', INVITATION_NOT_USABLE_MESSAGE);
}

export class AcceptCaregiverInvitation {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly invitationRepository: CaregiverInvitationRepositoryPort;
  private readonly clock: Clock;

  constructor(deps: AcceptCaregiverInvitationDeps) {
    this.seniorRepository = deps.seniorRepository;
    this.invitationRepository = deps.invitationRepository;
    this.clock = deps.clock;
  }

  async execute(
    command: AcceptCaregiverInvitationCommand,
  ): Promise<AcceptCaregiverInvitationResult> {
    // (a) S18: la forma se rechaza antes de hashear y sin consultas.
    if (typeof command.token !== 'string' || !isInvitationTokenWellFormed(command.token)) {
      throw new AppError(400, 'VALIDATION_ERROR', INVALID_INVITATION_TOKEN_MESSAGE);
    }
    const token: string = command.token;
    const tokenHash = hashInvitationToken(token);
    const now = this.clock.now();

    // (b) S5/S6: se decide ANTES de reclamar, para que una sesión ajena no
    // queme una invitación que no puede usar.
    const invitation = await this.invitationRepository.findByTokenHash(tokenHash);
    if (invitation === null) throw notUsableError();
    if (evaluateInvitationUsability(invitation, command.sessionEmail, now) !== 'USABLE') {
      throw notUsableError();
    }

    // (c) S22: reclamo de un solo uso. El perdedor de la carrera recibe el
    // mismo 409; nadie distingue «ya se usó» de «nunca existió».
    const claimed = await this.invitationRepository.claimInvitation(tokenHash, now);
    if (claimed === null) throw notUsableError();

    // (d) S7/S12: vínculo aditivo con quién invitó y cuándo se aceptó. La
    // escritura es idempotente y no toca los vínculos existentes; un `REVOKED`
    // previo se devuelve tal cual, sin reactivarse (eso es HU-012).
    const link = await this.seniorRepository.addCaregiverLink(
      createFamilyLink({
        seniorId: claimed.seniorId,
        caregiverId: command.sessionCaregiverId,
        invitedBy: claimed.invitedBy,
        createdAt: now,
      }),
    );

    // S19: el perfil sale por la proyección pública (nunca la ficha médica).
    // La lectura se autoriza con el vínculo recién escrito; en el caso
    // documentado de un vínculo `REVOKED` previo (S22) ese vínculo no autoriza
    // —reactivarlo es de HU-012—, así que se lee con el del invitador, que es
    // quien tenía el perfil cuando emitió la invitación. Ninguna de las dos
    // lecturas muestra el perfil a alguien sin un vínculo activo con él.
    let senior = await this.seniorRepository.findSeniorForCaregiver(
      claimed.seniorId,
      command.sessionCaregiverId,
    );
    if (senior === null) {
      senior = await this.seniorRepository.findSeniorForCaregiver(
        claimed.seniorId,
        claimed.invitedBy,
      );
    }
    if (senior === null) {
      throw new Error(
        `[invitation] el perfil ${claimed.seniorId} no quedó accesible después de escribir el vínculo; la invitación quedó usada`,
      );
    }

    return { senior: toPublicSenior(senior), link };
  }
}
