import type { RequestHandler, Router } from 'express';
import { GenerateNetworkQr } from './application/GenerateNetworkQr.ts';
import { RedeemNetworkQr } from './application/RedeemNetworkQr.ts';
import { ListCaregiversOfFamiliar } from './application/ListCaregiversOfFamiliar.ts';
import { ListFamiliarsOfCaregiver } from './application/ListFamiliarsOfCaregiver.ts';
import { UnlinkNetworkCaregiver } from './application/UnlinkNetworkCaregiver.ts';
import type { NetworkTokenRepositoryPort } from './application/NetworkTokenRepositoryPort.ts';
import type { CaregiverNetworkRepositoryPort } from './application/CaregiverNetworkRepositoryPort.ts';
import type { NetworkQrEncoderPort } from './application/NetworkQrEncoderPort.ts';
import { requireRole } from '../../shared/middlewares/requireRole.ts';
import { createNetworkRoutes } from './infrastructure/networkRoutes.ts';
import type { NetworkUseCases } from './infrastructure/NetworkController.ts';
import { createMongooseNetworkTokenRepository } from './infrastructure/MongooseNetworkTokenRepository.ts';
import { createMongooseCaregiverNetworkRepository } from './infrastructure/MongooseCaregiverNetworkRepository.ts';
import { createNetworkQrEncoder } from './infrastructure/QrGenerator.ts';
import { NETWORK_QR_TTL_MINUTES } from './domain/networkToken.ts';

export { createMongooseNetworkTokenRepository };
export { createMongooseCaregiverNetworkRepository };
export { createNetworkQrEncoder };
export { GenerateNetworkQr } from './application/GenerateNetworkQr.ts';
export type { NetworkQrResult } from './application/GenerateNetworkQr.ts';
export { RedeemNetworkQr } from './application/RedeemNetworkQr.ts';
export { UnlinkNetworkCaregiver } from './application/UnlinkNetworkCaregiver.ts';
export type { NetworkTokenRepositoryPort } from './application/NetworkTokenRepositoryPort.ts';
export type {
  CaregiverNetworkRepositoryPort,
  NetworkMemberSummary,
  NetworkLinkOutcome,
} from './application/CaregiverNetworkRepositoryPort.ts';
export type { NetworkQrEncoderPort } from './application/NetworkQrEncoderPort.ts';
export { NETWORK_QR_TTL_MINUTES } from './domain/networkToken.ts';

/**
 * Dependencias del slice network. Los puertos son OBLIGATORIOS: los
 * adaptadores se instancian en la composición raíz y el router no arma
 * ninguno por su cuenta, así que un olvido rompe el arranque, no el primer
 * pedido (la misma regla de los slices activities/logbook/sos/location).
 */
export interface NetworkDependencies {
  /** Colección propia de tokens del QR personal (mongoose o doble en tests). */
  networkTokenRepository: NetworkTokenRepositoryPort;
  /** Colección propia de vínculos cuidador↔familiar (mongoose o doble). */
  caregiverNetworkRepository: CaregiverNetworkRepositoryPort;
  /** Codificador del PNG data URL. */
  networkQrEncoder: NetworkQrEncoderPort;
  /** Reloj del servidor: fija el vencimiento del token y el instante del vínculo. */
  clock: () => Date;
  /**
   * `NETWORK_QR_TTL_MINUTES` en minutos. Opcional: si falta, manda la
   * constante del dominio (24 h) — el caso de uso nunca duplica ese número.
   */
  networkQrTtlMinutes?: number;
}

/**
 * Punto de montaje del slice network: compone los casos de uso y devuelve el
 * router. El guard de sesión llega armado (lo comparte con el resto de los
 * routers); el de rol es propio del slice: `requireRole('CAREGIVER')` aplica
 * en TODAS las rutas — el adulto mayor no tiene nada que hacer acá.
 */
export function buildNetworkRouter(
  deps: NetworkDependencies & { requireSession: RequestHandler },
): Router {
  const useCases: NetworkUseCases = {
    generateNetworkQr: new GenerateNetworkQr({
      networkTokenRepository: deps.networkTokenRepository,
      networkQrEncoder: deps.networkQrEncoder,
      clock: deps.clock,
      ttlMinutes: deps.networkQrTtlMinutes ?? NETWORK_QR_TTL_MINUTES,
    }),
    redeemNetworkQr: new RedeemNetworkQr({
      tokenRepository: deps.networkTokenRepository,
      networkRepository: deps.caregiverNetworkRepository,
      clock: deps.clock,
    }),
    listCaregiversOfFamiliar: new ListCaregiversOfFamiliar({
      networkRepository: deps.caregiverNetworkRepository,
    }),
    listFamiliarsOfCaregiver: new ListFamiliarsOfCaregiver({
      networkRepository: deps.caregiverNetworkRepository,
    }),
    unlinkNetworkCaregiver: new UnlinkNetworkCaregiver({
      networkRepository: deps.caregiverNetworkRepository,
      clock: deps.clock,
    }),
  };
  return createNetworkRoutes(useCases, deps.requireSession, requireRole('CAREGIVER'));
}
