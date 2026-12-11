/**
 * T1/S3 — emisión del QR personal del familiar. El orden de la skill
 * `pairing-generator` §4 vive acá, no en el controlador ni en el adaptador:
 * generar el token → codificar el QR → invalidar los anteriores → persistir
 * el hash. Emitir y regenerar son el MISMO POST: cada emisión invalida los
 * tokens previos no usados de la cuenta y deja un solo QR vigente.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import {
  buildNetworkQrPayload,
  generateNetworkQrToken,
  hashNetworkQrToken,
} from '../domain/networkToken.ts';
import { NETWORK_QR_UNAVAILABLE_MESSAGE } from './networkMessages.ts';
import type { NetworkTokenRepositoryPort } from './NetworkTokenRepositoryPort.ts';
import type { NetworkQrEncoderPort } from './NetworkQrEncoderPort.ts';

/** Lo que la emisión entrega al controlador: NUNCA incluye el token. */
export interface NetworkQrResult {
  readonly familiarId: string;
  readonly expiresAt: Date;
  readonly qrCodeDataUrl: string;
}

/**
 * El familiarId sale de la sesión, nunca del cuerpo (skill pairing-generator
 * §6): el QR es de la CUENTA del familiar, no de un perfil ni de un id que el
 * cliente mande.
 */
export interface GenerateNetworkQrCommand {
  readonly familiarId: string;
}

export class GenerateNetworkQr {
  private readonly networkTokenRepository: NetworkTokenRepositoryPort;
  private readonly networkQrEncoder: NetworkQrEncoderPort;
  private readonly clock: () => Date;
  private readonly ttlMinutes: number;

  constructor(deps: {
    networkTokenRepository: NetworkTokenRepositoryPort;
    networkQrEncoder: NetworkQrEncoderPort;
    clock: () => Date;
    /** TTL del token en minutos; el default lo fija el montaje con la constante del dominio. */
    ttlMinutes: number;
  }) {
    this.networkTokenRepository = deps.networkTokenRepository;
    this.networkQrEncoder = deps.networkQrEncoder;
    this.clock = deps.clock;
    this.ttlMinutes = deps.ttlMinutes;
  }

  async execute(command: GenerateNetworkQrCommand): Promise<NetworkQrResult> {
    // 1. Se genera el token…
    const token = generateNetworkQrToken();
    // 2. …y se codifica el QR ANTES de tocar la base: el pedido se arma
    // completo, así que un 503 deja el QR anterior vigente y se puede
    // reintentar. El adaptador traduce cualquier fallo del codificador al 503.
    // Si el codificador igual resuelve una cadena vacía (o algo que no es
    // texto), tampoco hay imagen que mostrar: el mismo 503 sin tocar la base.
    const payload = buildNetworkQrPayload(token);
    const qrCodeDataUrl = await this.networkQrEncoder.toDataUrl(payload);
    if (typeof qrCodeDataUrl !== 'string' || qrCodeDataUrl === '') {
      throw new AppError(503, 'NETWORK_QR_UNAVAILABLE', NETWORK_QR_UNAVAILABLE_MESSAGE);
    }
    const now = this.clock();
    const expiresAt = new Date(now.getTime() + this.ttlMinutes * 60_000);
    // 3. Los anteriores no usados de la cuenta quedan reemplazados (un solo
    // QR vigente por familiar). `usedAt` (canjeado) e `invalidatedAt`
    // (reemplazado) son hechos distintos y no se reutiliza uno para el otro.
    await this.networkTokenRepository.invalidateUnusedForFamiliar(command.familiarId, now);
    // 4. Se persiste el HASH con el vencimiento. Si falla acá, los anteriores
    // ya quedaron inválidos: falla cerrado, sin QR vivo.
    await this.networkTokenRepository.create({
      familiarId: command.familiarId,
      tokenHash: hashNetworkQrToken(token),
      expiresAt,
    });
    return { familiarId: command.familiarId, expiresAt, qrCodeDataUrl };
  }
}
