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
 *       El reclamo lee SU hora: reusar la del veredicto dejaría que una
 *       invitación que vence durante la lectura se reclame con la hora vieja
 *       (advisory R4-004).
 *   (d) Escritura del vínculo con la SESIÓN, nunca con la del invitador (S5/S9).
 *       No revoca y no toca a nadie más. Es idempotente y, desde HU-012/S11,
 *       también es el ÚNICO lugar donde un vínculo `REVOKED` de ese mismo par
 *       vuelve a `ACTIVE`: la solicitud es explícita y la firma el invitado con
 *       su propia sesión. Si falla después del reclamo, la invitación ya quedó
 *       usada y el error sube como 500: falla cerrada (S22), se recupera
 *       invitando de nuevo.
 *   (e) Lectura del perfil SÓLO con el vínculo de la sesión que acepta. Si el
 *       vínculo que devuelve (d) no es `ACTIVE` —una escritura que no dejó el
 *       vínculo activo, sea por el motivo que sea— o la lectura propia no
 *       devuelve nada, la respuesta es el MISMO 409, con la invitación ya
 *       consumida: falla cerrada y nunca se lee un perfil con la autorización
 *       de otro cuidador (R1-001/R4-003).
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import type { Clock } from '../../auth/application/RegisterCaregiver.ts';
import {
  evaluateInvitationUsability,
  hashInvitationToken,
  isInvitationTokenWellFormed,
} from '../domain/caregiverInvitation.ts';
import { createFamilyLink, isActiveLink } from '../domain/seniorLink.ts';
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

    // (b) S5/S6: se decide ANTES de reclamar, para que una sesión ajena no
    // queme una invitación que no puede usar. El veredicto lee el reloj en el
    // momento en que decide; nadie guarda una hora para más tarde (R4-004).
    const invitation = await this.invitationRepository.findByTokenHash(tokenHash);
    if (invitation === null) throw notUsableError();
    if (
      evaluateInvitationUsability(invitation, command.sessionEmail, this.clock.now()) !==
      'USABLE'
    ) {
      throw notUsableError();
    }

    // (c) S22: reclamo de un solo uso. El perdedor de la carrera recibe el
    // mismo 409; nadie distingue «ya se usó» de «nunca existió». La hora se lee
    // ACÁ, después de la lectura asíncrona: la que vio el veredicto puede haber
    // quedado vieja si la invitación venció mientras se esperaba (R4-004).
    const claimedAt = this.clock.now();
    const claimed = await this.invitationRepository.claimInvitation(tokenHash, claimedAt);
    if (claimed === null) throw notUsableError();

    // (d) S7/S12: vínculo con quién invitó y cuándo se aceptó. La escritura es
    // idempotente y no toca los vínculos existentes; desde HU-012/S11, un
    // `REVOKED` de ESTE par se reactiva acá (status, rol y invitador nuevos,
    // `createdAt` original) y es el único acto que lo hace.
    const link = await this.seniorRepository.addCaregiverLink(
      createFamilyLink({
        seniorId: claimed.seniorId,
        caregiverId: command.sessionCaregiverId,
        invitedBy: claimed.invitedBy,
        createdAt: claimedAt,
      }),
    );

    // (e) R1-001: un vínculo que no quedó `ACTIVE` no autoriza nada. Responder
    // 201 acá mostraría el perfil a quien no tiene acceso y dejaría el vínculo
    // en `REVOKED` con la invitación quemada: éxito enmascarado.
    if (!isActiveLink(link)) throw notUsableError();

    // S19: el perfil sale por la proyección pública (nunca la ficha médica) y
    // se lee SÓLO con la autorización de la sesión que acepta. Si esa lectura
    // no devuelve nada, la respuesta es el mismo 409 —nunca un 500, nunca la
    // lectura con el vínculo de otro cuidador— y la invitación queda consumida:
    // es la falla cerrada documentada (R4-003).
    const senior = await this.seniorRepository.findSeniorForCaregiver(
      claimed.seniorId,
      command.sessionCaregiverId,
    );
    if (senior === null) throw notUsableError();

    return { senior: toPublicSenior(senior), link };
  }
}
