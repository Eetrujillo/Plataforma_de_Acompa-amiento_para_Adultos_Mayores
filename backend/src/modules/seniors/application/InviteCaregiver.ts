/**
 * HU-011 / T4 — invitar a otro familiar al mismo adulto mayor (S1/S3/S4/S23/S24).
 *
 * El orden vive acá, no en el controlador ni en los adaptadores:
 *
 *   1. Correo: se normaliza y se valida la FORMA antes de tocar nada (S14). Un
 *      `INVALID_EMAIL` no consume cupo ni escribe, así tampoco revela cuentas.
 *   2. Propiedad del perfil (S13): sin vínculo `ACTIVE` → `404 SENIOR_NOT_FOUND`,
 *      nunca un `403` que confirmaría que el id existe. Va ANTES de los límites
 *      a propósito: un pedido que nunca se autorizó no puede gastar el cupo de
 *      una IP compartida (NAT/proxy) ni el del invitador (R1-002).
 *   3. Límites (S24): primero el de la IP (lectura previa) y después el del
 *      cuidador invitador; recién con los dos cupos se registra el intento, y
 *      un intento bloqueado no se cuenta (skill rate-limiting regla 6).
 *   4. Token de 32 bytes, hash y `expiresAt` desde el TTL inyectado (S2).
 *   5. `issueInvitation`, que revoca la pendiente del mismo par antes de crear
 *      (S23): nunca quedan dos tokens vivos para la misma persona.
 *   6. Enlace armado con `APP_URL` (S4) y envío del correo. El token en claro
 *      no existe en ningún otro lugar.
 *
 * La respuesta es `{ expiresAt }`, idéntica exista o no una cuenta con ese
 * correo (S3): el caso de uso no tiene ningún almacén de cuentas que consultar.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { isValidEmailFormat, normalizeEmail } from '../../../shared/domain/text.ts';
import type { Clock } from '../../auth/application/RegisterCaregiver.ts';
import type { LoginIpLimitPort } from '../../auth/application/Login.ts';
import type { ResendThrottle } from '../../auth/application/ResendThrottle.ts';
import type { EmailSenderPort } from '../../auth/application/EmailSenderPort.ts';
import {
  generateInvitationToken,
  hashInvitationToken,
} from '../domain/caregiverInvitation.ts';
import type { CaregiverInvitationRepositoryPort } from './CaregiverInvitationRepositoryPort.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';
import {
  INVALID_EMAIL_MESSAGE,
  INVITE_IP_LIMIT_MESSAGE,
  INVITE_LIMIT_MESSAGE,
} from './invitationMessages.ts';

/** Lo único que la emisión entrega al controlador: NUNCA el token (S4). */
export interface CaregiverInvitationIssued {
  readonly expiresAt: Date;
}

export interface InviteCaregiverCommand {
  readonly seniorId: string;
  /** Sale de la sesión, nunca del cuerpo (S13). */
  readonly caregiverId: string;
  /** El correo crudo del cuerpo: la normalización es del caso de uso. */
  readonly email: unknown;
  /** IP del pedido ya resuelta por el transporte, para el límite de S24. */
  readonly ipAddress?: string;
}

export interface InviteCaregiverDeps {
  seniorRepository: SeniorRepositoryPort;
  invitationRepository: CaregiverInvitationRepositoryPort;
  emailSender: EmailSenderPort;
  clock: Clock;
  /** `APP_URL` de configuración: el enlace jamás se arma con headers (S4). */
  appUrl: string;
  /** `INVITE_TOKEN_TTL_MINUTES` (4320 = 72 h), inyectado, no hardcodeado. */
  ttlMinutes: number;
  /** `INVITE_THROTTLE_MAX` / `INVITE_THROTTLE_WINDOW_MINUTES`, por invitador. */
  inviterThrottle: ResendThrottle;
  /** `INVITE_IP_MAX_ATTEMPTS` / `INVITE_IP_WINDOW_MINUTES`, por IP. */
  ipThrottle: LoginIpLimitPort;
}

/** `${APP_URL}/accept-invitation?token=<token en claro>`, sin consultar headers (S4). */
export function buildInvitationLink(appUrl: string, rawToken: string): string {
  return `${appUrl.replace(/\/+$/, '')}/accept-invitation?token=${encodeURIComponent(rawToken)}`;
}

export class InviteCaregiver {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly invitationRepository: CaregiverInvitationRepositoryPort;
  private readonly emailSender: EmailSenderPort;
  private readonly clock: Clock;
  private readonly appUrl: string;
  private readonly ttlMinutes: number;
  private readonly inviterThrottle: ResendThrottle;
  private readonly ipThrottle: LoginIpLimitPort;

  constructor(deps: InviteCaregiverDeps) {
    this.seniorRepository = deps.seniorRepository;
    this.invitationRepository = deps.invitationRepository;
    this.emailSender = deps.emailSender;
    this.clock = deps.clock;
    this.appUrl = deps.appUrl;
    this.ttlMinutes = deps.ttlMinutes;
    this.inviterThrottle = deps.inviterThrottle;
    this.ipThrottle = deps.ipThrottle;
  }

  async execute(command: InviteCaregiverCommand): Promise<CaregiverInvitationIssued> {
    // 1. Forma del correo ANTES de cualquier efecto (S14): ni cupo ni escritura.
    const raw = typeof command.email === 'string' ? command.email : '';
    const email = normalizeEmail(raw);
    if (!isValidEmailFormat(email)) {
      throw new AppError(400, 'INVALID_EMAIL', INVALID_EMAIL_MESSAGE, { field: 'email' });
    }

    // 2. El perfil existe y es de este familiar (S13): si no, el 404 del slice.
    // Se resuelve ANTES de los límites (R1-002): un pedido sin autorización no
    // consume el cupo compartido de la IP ni el del invitador.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );

    // 3. Límites. El de la IP es una lectura previa (no registra nada) y el del
    // invitador consume el cupo; el intento rechazado no cuenta (regla 6).
    const ip = command.ipAddress ?? '';
    const ipDecision = this.ipThrottle.check(ip);
    if (!ipDecision.allowed) {
      throw new AppError(429, 'TOO_MANY_REQUESTS', INVITE_IP_LIMIT_MESSAGE, {
        retryAfterSeconds: ipDecision.retryAfterSeconds,
      });
    }
    const inviterDecision = this.inviterThrottle.consume(command.caregiverId);
    if (!inviterDecision.allowed) {
      throw new AppError(429, 'TOO_MANY_REQUESTS', INVITE_LIMIT_MESSAGE, {
        retryAfterSeconds: inviterDecision.retryAfterSeconds,
      });
    }
    // El pedido pasó los dos límites: recién ahora el intento ocupa la ventana
    // de la IP (la misma semántica que el registro de un fallo del canje).
    this.ipThrottle.recordFailure(ip);

    // 4. Token opaco y vencimiento desde la config (S2).
    const now = this.clock.now();
    const token = generateInvitationToken();
    const expiresAt = new Date(now.getTime() + this.ttlMinutes * 60_000);

    // 5. Emitir revoca la pendiente del mismo par (S23) y deja el hash (S2).
    await this.invitationRepository.issueInvitation({
      seniorId: senior.id,
      invitedBy: command.caregiverId,
      email,
      tokenHash: hashInvitationToken(token),
      expiresAt,
      now,
    });

    // 6. El enlace y el token viajan sólo en el correo (S4/S25). Si el envío
    // falla, la invitación ya quedó creada: el error sube como 500 y se
    // reintenta invitando de nuevo, que revoca la anterior.
    const delivery = await this.emailSender.sendCaregiverInvitationEmail({
      to: email,
      seniorFullName: senior.fullName,
      link: buildInvitationLink(this.appUrl, token),
      expiresInMinutes: this.ttlMinutes,
    });
    if (!delivery.delivered) {
      throw new Error(
        `[invitation] el correo de invitación no pudo enviarse por el canal ${delivery.channel}; la invitación quedó creada y puede emitirse de nuevo`,
      );
    }

    return { expiresAt };
  }
}
