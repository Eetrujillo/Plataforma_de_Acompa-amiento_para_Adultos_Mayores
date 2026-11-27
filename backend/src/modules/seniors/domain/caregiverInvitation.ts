/**
 * HU-011 — dominio de la invitación de otro familiar (skill `pairing-generator`,
 * L11 del backlog): la invitación es una credencial propia, independiente del QR
 * del adulto mayor. Reglas puras, sin E/S: generación, forma, hash, vigencia y
 * el veredicto único de la aceptación.
 */
import { createHash, randomBytes } from 'node:crypto';

import { normalizeEmail } from '../../../shared/domain/text.ts';

/**
 * S2: 72 horas por defecto, configurable con `INVITE_TOKEN_TTL_MINUTES`. Esta
 * constante es EL default; la config es su única otra fuente, y los casos de uso
 * reciben el TTL por dependencia, igual que el QR de HU-008. Es más larga que la
 * del QR a propósito: el invitado suele no estar esperando el correo.
 */
export const INVITATION_TOKEN_TTL_MINUTES = 4320;

/** S2: la misma forma que el token del QR — 32 bytes en base64url sin relleno. */
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** S2: token opaco de 256 bits. Viaja sólo dentro del enlace del correo. */
export function generateInvitationToken(): string {
  return randomBytes(32).toString('base64url');
}

/** S18: la forma se rechaza ANTES de hashear; es pública, así que nombrarla no revela nada. */
export function isInvitationTokenWellFormed(token: unknown): boolean {
  return typeof token === 'string' && INVITATION_TOKEN_PATTERN.test(token);
}

/**
 * S2: a la base llega sólo `sha256(token)` en hex. Duplicado a propósito del
 * hash del QR (D3 de HU-008): acoplar dos slices por un hash es peor que repetir
 * tres líneas.
 */
export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Lo que la persistencia recuerda de la invitación: sus hechos, nunca el token. */
export interface InvitationStateInput {
  readonly email: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly revokedAt: Date | null;
}

/** S6: un solo veredicto para usada, vencida, revocada y ajena. */
export type InvitationUsability = 'USABLE' | 'NOT_USABLE';

/**
 * S15: pendiente es no usada, no revocada y vigente. Es lo que lista el panel y
 * lo único que se puede revocar. El vencimiento cierra en el instante exacto,
 * igual que el filtro `expiresAt > now` del reclamo atómico.
 */
export function isPendingInvitation(invitation: InvitationStateInput, now: Date): boolean {
  return (
    invitation.usedAt === null &&
    invitation.revokedAt === null &&
    invitation.expiresAt.getTime() > now.getTime()
  );
}

/**
 * S5/S6/S18: usable exige pendiente **y** que la sesión sea la persona invitada;
 * el correo se compara normalizado de los dos lados. La colapsación de los cinco
 * motivos es estructural, no una convención del controlador: si el dominio
 * distinguiera el motivo, alguien podría filtrarlo sin que ningún test lo note.
 */
export function evaluateInvitationUsability(
  invitation: InvitationStateInput,
  sessionEmail: string,
  now: Date,
): InvitationUsability {
  if (!isPendingInvitation(invitation, now)) return 'NOT_USABLE';
  if (normalizeEmail(invitation.email) !== normalizeEmail(sessionEmail)) return 'NOT_USABLE';
  return 'USABLE';
}
