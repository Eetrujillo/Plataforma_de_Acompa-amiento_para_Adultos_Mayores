/**
 * T1/S3 — dominio del token del QR personal del familiar (skill
 * `pairing-generator` §1-§2, aplicadas al vínculo cuidador↔familiar). Reglas
 * puras, sin E/S: generación, forma, hash, payload del QR y la constante del
 * TTL. El token es la credencial y viaja sólo dentro del QR: no se dicta, no
 * se tipea, no se muestra.
 */
import { createHash, randomBytes } from 'node:crypto';

/**
 * 24 horas por defecto (la misma vigencia del QR de vinculación). Esta
 * constante es EL default; los casos de uso reciben el TTL por dependencia y
 * nunca la duplican.
 */
export const NETWORK_QR_TTL_MINUTES = 1440;

/** 32 bytes de azar criptográfico en base64url sin relleno = 43 caracteres. */
export const NETWORK_QR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Token opaco de 256 bits. Se canjea desde la sesión del cuidador (S3). */
export function generateNetworkQrToken(): string {
  return randomBytes(32).toString('base64url');
}

/** La forma se rechaza ANTES de hashear (canje). */
export function isNetworkQrTokenWellFormed(token: unknown): boolean {
  return typeof token === 'string' && NETWORK_QR_TOKEN_PATTERN.test(token);
}

/**
 * A la base llega sólo `sha256(token)` en hex — quien lea la colección no
 * puede reconstruir un QR válido. Duplicado a propósito del `createHash` de
 * auth y de pairing: acoplar tres slices por un hash es peor que repetir
 * tres líneas.
 */
export function hashNetworkQrToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * El sobre exacto del QR — tipo y token, nada más. No es una URL y no lleva
 * datos del familiar. El `type` es PROPIO (`caregiver-network`): la app móvil
 * puede rechazar el QR del adulto mayor (`senior-pairing`) y viceversa antes
 * de usar el valor — el QR del familiar nunca es el del adulto mayor (L11).
 */
export function buildNetworkQrPayload(token: string): string {
  return JSON.stringify({ type: 'caregiver-network', token });
}

/**
 * Los cuatro estados que el canje distingue, con la misma forma de
 * `pairingToken.ts`: el `usedAt` («canjeado») manda sobre los otros dos — es
 * el 409 genérico; el `invalidatedAt` («reemplazado») y el vencimiento
 * comparten el 400 genérico. El vencimiento cierra en el instante exacto,
 * igual que el filtro `expiresAt > now` de la escritura condicional.
 */
export type NetworkQrTokenState = 'REDEEMABLE' | 'EXPIRED' | 'INVALIDATED' | 'USED';

/** Lo que la persistencia recuerda del token: la huella y sus hechos. */
export interface NetworkQrTokenStateInput {
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly invalidatedAt: Date | null;
}

export function evaluateNetworkQrTokenState(
  token: NetworkQrTokenStateInput,
  now: Date,
): NetworkQrTokenState {
  if (token.usedAt !== null) return 'USED';
  if (token.invalidatedAt !== null) return 'INVALIDATED';
  if (token.expiresAt.getTime() <= now.getTime()) return 'EXPIRED';
  return 'REDEEMABLE';
}
