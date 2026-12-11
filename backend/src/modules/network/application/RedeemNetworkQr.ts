/**
 * T1/S3 — canje del QR personal del familiar por un cuidador distinto. El
 * orden vive acá, no en el controlador ni en los adaptadores:
 *
 *   1. Consentimiento (Ley 1581 §4): sin la bandera no hay canje.
 *   2. Forma del token: malformado → 400 genérico sin consultas.
 *   3. Lectura del token por hash → desconocido responde 404.
 *   4. Estados: usado → 409 genérico; vencido/invalidado → el mismo 400.
 *   5. El familiar no se une a su propia red → 409 propio, SIN quemar el QR.
 *   6. Par ya vinculado → 409 propio, SIN quemar el QR.
 *   7. RECLAMO atómico de un solo uso: el perdedor de la carrera recibe el
 *      409 genérico, desambiguado con una lectura posterior.
 *   8. Escritura del vínculo. Si falla después del reclamo, el token ya
 *      quedó quemado: falla cerrado, igual que el canje del adulto mayor.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import {
  evaluateNetworkQrTokenState,
  hashNetworkQrToken,
  isNetworkQrTokenWellFormed,
} from '../domain/networkToken.ts';
import {
  NETWORK_ALREADY_LINKED_MESSAGE,
  NETWORK_REDEEM_TERMS_NOT_ACCEPTED_MESSAGE,
  NETWORK_SELF_LINK_MESSAGE,
  NETWORK_TOKEN_ALREADY_USED_MESSAGE,
  NETWORK_TOKEN_INVALID_MESSAGE,
  NETWORK_TOKEN_NOT_FOUND_MESSAGE,
} from './networkMessages.ts';
import type { NetworkTokenRepositoryPort, NetworkTokenRecord } from './NetworkTokenRepositoryPort.ts';
import type {
  CaregiverNetworkRepositoryPort,
  NetworkMemberSummary,
} from './CaregiverNetworkRepositoryPort.ts';

export interface RedeemNetworkQrCommand {
  /** El token crudo del cuerpo: la forma la valida el caso de uso. */
  readonly token: unknown;
  /** El canje es de la sesión: un cuidador DISTINTO del familiar (S3). */
  readonly redeemerId: string;
  /** La bandera del cuidador. `true` estricto, como en el registro. */
  readonly acceptedTerms: boolean;
}

export interface RedeemNetworkQrResult {
  readonly familiar: NetworkMemberSummary;
}

export class RedeemNetworkQr {
  private readonly tokenRepository: NetworkTokenRepositoryPort;
  private readonly networkRepository: CaregiverNetworkRepositoryPort;
  private readonly clock: () => Date;

  constructor(deps: {
    tokenRepository: NetworkTokenRepositoryPort;
    networkRepository: CaregiverNetworkRepositoryPort;
    clock: () => Date;
  }) {
    this.tokenRepository = deps.tokenRepository;
    this.networkRepository = deps.networkRepository;
    this.clock = deps.clock;
  }

  async execute(command: RedeemNetworkQrCommand): Promise<RedeemNetworkQrResult> {
    // 1. Ley 1581 §4: sin la bandera no hay canje — rechazo inmediato, sin
    // base, sin escritura, y el QR no se quema.
    if (command.acceptedTerms !== true) {
      throw new AppError(400, 'TERMS_NOT_ACCEPTED', NETWORK_REDEEM_TERMS_NOT_ACCEPTED_MESSAGE);
    }

    // 2. La forma se rechaza antes de hashear y sin consultas.
    if (!isNetworkQrTokenWellFormed(command.token)) {
      throw new AppError(400, 'VALIDATION_ERROR', NETWORK_TOKEN_INVALID_MESSAGE);
    }
    const token = command.token as string;
    const tokenHash = hashNetworkQrToken(token);
    const now = this.clock();

    // 3. El desconocido sólo delata su propia falta.
    const record = await this.tokenRepository.findByTokenHash(tokenHash);
    if (record === null) {
      throw new AppError(404, 'NOT_FOUND', NETWORK_TOKEN_NOT_FOUND_MESSAGE);
    }

    // 4. El `usedAt` («canjeado») manda: 409 genérico. El vencido y el
    // reemplazado comparten el 400 genérico — el cliente no puede deducir
    // cuál de los dos fue.
    this.assertState(record, now);

    // 5. S3: el canje es para un cuidador DISTINTO. El familiar que escanea
    // su propio QR responde 409 propio y NO quema el credencial: el estado
    // es persistente, reintentarlo da el mismo error.
    if (record.familiarId === command.redeemerId) {
      throw new AppError(409, 'NETWORK_SELF_LINK', NETWORK_SELF_LINK_MESSAGE);
    }

    // 6. El par ya vinculado: 409 propio, tampoco quema el QR.
    const existing = await this.networkRepository.findActiveLink(
      record.familiarId,
      command.redeemerId,
    );
    if (existing !== null) {
      throw new AppError(409, 'NETWORK_ALREADY_LINKED', NETWORK_ALREADY_LINKED_MESSAGE);
    }

    // 7. Reclamo condicional de un solo uso. El perdedor de la carrera
    // desambigua con una lectura posterior (misma forma del canje del QR del
    // adulto mayor).
    const claimed = await this.tokenRepository.claimUnused(tokenHash, now);
    if (claimed === null) {
      const loser = await this.tokenRepository.findByTokenHash(tokenHash);
      if (loser === null) {
        throw new AppError(404, 'NOT_FOUND', NETWORK_TOKEN_NOT_FOUND_MESSAGE);
      }
      this.assertState(loser, now);
      // Reclamable pero perdido: otra escritura ganó el mismo instante.
      throw new AppError(409, 'CONFLICT', NETWORK_TOKEN_ALREADY_USED_MESSAGE);
    }

    // 8. Escritura del vínculo. Si falla acá, el token ya quedó quemado:
    // falla cerrado, y el error sube como 500. El `ALREADY_LINKED` de la
    // carrera es el mismo 409 propio de arriba.
    const outcome = await this.networkRepository.link({
      familiarId: record.familiarId,
      caregiverId: command.redeemerId,
      linkedAt: now,
    });
    if (outcome.outcome === 'ALREADY_LINKED') {
      throw new AppError(409, 'NETWORK_ALREADY_LINKED', NETWORK_ALREADY_LINKED_MESSAGE);
    }
    return { familiar: outcome.familiar };
  }

  /** El `usedAt` manda (409 genérico); vencido e invalidado comparten el 400. */
  private assertState(record: NetworkTokenRecord, now: Date): void {
    const state = evaluateNetworkQrTokenState(record, now);
    if (state === 'USED') {
      throw new AppError(409, 'CONFLICT', NETWORK_TOKEN_ALREADY_USED_MESSAGE);
    }
    if (state === 'EXPIRED' || state === 'INVALIDATED') {
      throw new AppError(400, 'VALIDATION_ERROR', NETWORK_TOKEN_INVALID_MESSAGE);
    }
  }
}
