/**
 * Dobles en memoria de los puertos del slice network (T1/S3/S9). Misma
 * disciplina de los demás fakes del arnés: el caso de uso no sabe si habla
 * con Mongo o con acá, y los tests observan el estado sembrado.
 */
import type {
  CaregiverNetworkRepositoryPort,
  LinkCaregiverInput,
  NetworkLinkOutcome,
  NetworkMemberSummary,
} from '../../src/modules/network/application/CaregiverNetworkRepositoryPort.ts';
import type {
  NetworkTokenRecord,
  NetworkTokenRepositoryPort,
  NetworkTokenWrite,
} from '../../src/modules/network/application/NetworkTokenRepositoryPort.ts';
import type { NetworkQrEncoderPort } from '../../src/modules/network/application/NetworkQrEncoderPort.ts';
import { AppError } from '../../src/shared/errors/AppError.ts';
import { NETWORK_QR_UNAVAILABLE_MESSAGE } from '../../src/modules/network/application/networkMessages.ts';

/**
 * Doble del almacén de tokens del QR personal del familiar. La semántica es
 * la del adaptador real: `claimUnused` es una escritura condicional de un
 * solo uso y `invalidateUnusedForFamiliar` sólo toca los no usados.
 */
export class InMemoryNetworkTokenRepository implements NetworkTokenRepositoryPort {
  readonly tokens = new Map<string, NetworkTokenRecord>();
  invalidateCalls: { familiarId: string; invalidatedAt: Date }[] = [];
  createCalls: NetworkTokenWrite[] = [];

  async invalidateUnusedForFamiliar(
    familiarId: string,
    invalidatedAt: Date,
  ): Promise<number> {
    this.invalidateCalls.push({ familiarId, invalidatedAt });
    let marked = 0;
    for (const [hash, token] of this.tokens) {
      if (token.familiarId !== familiarId) continue;
      if (token.usedAt !== null || token.invalidatedAt !== null) continue;
      this.tokens.set(hash, { ...token, invalidatedAt: new Date(invalidatedAt.getTime()) });
      marked += 1;
    }
    return marked;
  }

  async create(token: NetworkTokenWrite): Promise<NetworkTokenRecord> {
    this.createCalls.push(token);
    const record: NetworkTokenRecord = {
      id: `token-${this.tokens.size + 1}`,
      familiarId: token.familiarId,
      tokenHash: token.tokenHash,
      expiresAt: token.expiresAt,
      usedAt: null,
      invalidatedAt: null,
      createdAt: new Date(),
    };
    this.tokens.set(token.tokenHash, record);
    return record;
  }

  async findByTokenHash(tokenHash: string): Promise<NetworkTokenRecord | null> {
    return this.tokens.get(tokenHash) ?? null;
  }

  async claimUnused(tokenHash: string, now: Date): Promise<NetworkTokenRecord | null> {
    const token = this.tokens.get(tokenHash);
    if (token === undefined) return null;
    if (token.usedAt !== null || token.invalidatedAt !== null) return null;
    if (token.expiresAt.getTime() <= now.getTime()) return null;
    const claimed: NetworkTokenRecord = { ...token, usedAt: new Date(now.getTime()) };
    this.tokens.set(tokenHash, claimed);
    return claimed;
  }

  /** Helper de test: sembrar un token con hechos arbitrarios. */
  seed(token: {
    tokenHash: string;
    familiarId: string;
    expiresAt: Date;
    usedAt?: Date | null;
    invalidatedAt?: Date | null;
  }): void {
    this.tokens.set(token.tokenHash, {
      id: `seeded-${this.tokens.size + 1}`,
      familiarId: token.familiarId,
      tokenHash: token.tokenHash,
      expiresAt: token.expiresAt,
      usedAt: token.usedAt ?? null,
      invalidatedAt: token.invalidatedAt ?? null,
      createdAt: new Date(),
    });
  }
}

/** Sumario de un miembro: id + nombre resuelto + fecha del vínculo. */
interface FakeLink {
  familiarId: string;
  caregiverId: string;
  status: 'ACTIVE' | 'REMOVED';
  linkedAt: Date;
  removedAt: Date | null;
}

/**
 * Doble del repositorio de vínculos cuidador↔familiar. `resolveName` es la
 * unión con `users` que en producción hace el adaptador Mongoose: el fake no
 * conoce los nombres, así que los pide al arnés.
 */
export class InMemoryCaregiverNetworkRepository implements CaregiverNetworkRepositoryPort {
  readonly links: FakeLink[] = [];
  linkCalls: LinkCaregiverInput[] = [];
  unlinkCalls: { familiarId: string; caregiverId: string; removedAt: Date }[] = [];

  private readonly resolveName: (id: string) => string | undefined;

  constructor(resolveName: (id: string) => string | undefined) {
    this.resolveName = resolveName;
  }

  async findActiveLink(
    familiarId: string,
    caregiverId: string,
  ): Promise<{ familiarId: string; caregiverId: string; linkedAt: Date } | null> {
    const link = this.links.find(
      (candidate) =>
        candidate.familiarId === familiarId &&
        candidate.caregiverId === caregiverId &&
        candidate.status === 'ACTIVE',
    );
    return link === undefined
      ? null
      : { familiarId: link.familiarId, caregiverId: link.caregiverId, linkedAt: link.linkedAt };
  }

  async link(input: LinkCaregiverInput): Promise<NetworkLinkOutcome> {
    this.linkCalls.push(input);
    const existing = await this.findActiveLink(input.familiarId, input.caregiverId);
    if (existing !== null) {
      return {
        outcome: 'ALREADY_LINKED' as const,
        familiar: {
          id: input.familiarId,
          fullName: this.resolveName(input.familiarId) ?? '',
          linkedAt: new Date(existing.linkedAt.getTime()),
        },
      };
    }
    const linkedAt = new Date(input.linkedAt.getTime());
    this.links.push({
      familiarId: input.familiarId,
      caregiverId: input.caregiverId,
      status: 'ACTIVE',
      linkedAt,
      removedAt: null,
    });
    return {
      outcome: 'CREATED' as const,
      familiar: {
        id: input.familiarId,
        fullName: this.resolveName(input.familiarId) ?? '',
        linkedAt,
      },
    };
  }

  async unlink(
    familiarId: string,
    caregiverId: string,
    removedAt: Date,
  ): Promise<'REMOVED' | 'ALREADY_REMOVED' | 'NOT_LINKED'> {
    this.unlinkCalls.push({ familiarId, caregiverId, removedAt });
    const link = this.links.find(
      (candidate) =>
        candidate.familiarId === familiarId &&
        candidate.caregiverId === caregiverId &&
        candidate.status === 'ACTIVE',
    );
    if (link !== undefined) {
      link.status = 'REMOVED';
      link.removedAt = new Date(removedAt.getTime());
      return 'REMOVED';
    }
    // Ya desvinculado: idempotencia, sin efectos nuevos (HU-012/S8).
    const removed = this.links.find(
      (candidate) =>
        candidate.familiarId === familiarId && candidate.caregiverId === caregiverId,
    );
    return removed === undefined ? 'NOT_LINKED' : 'ALREADY_REMOVED';
  }

  async listCaregiversOfFamiliar(familiarId: string): Promise<NetworkMemberSummary[]> {
    return this.summariesFor(
      this.links.filter((link) => link.familiarId === familiarId && link.status === 'ACTIVE'),
      (link) => link.caregiverId,
    );
  }

  async listFamiliarsOfCaregiver(caregiverId: string): Promise<NetworkMemberSummary[]> {
    return this.summariesFor(
      this.links.filter((link) => link.caregiverId === caregiverId && link.status === 'ACTIVE'),
      (link) => link.familiarId,
    );
  }

  /** Mismo orden que el adaptador real: `{ linkedAt: 1, _id: 1 }`. */
  private summariesFor(
    links: FakeLink[],
    memberId: (link: FakeLink) => string,
  ): NetworkMemberSummary[] {
    const ordered = links
      .slice()
      .sort((a, b) => a.linkedAt.getTime() - b.linkedAt.getTime());
    return ordered.flatMap((link) => {
      const fullName = this.resolveName(memberId(link));
      if (fullName === undefined) return [];
      return [
        {
          id: memberId(link),
          fullName,
          linkedAt: new Date(link.linkedAt.getTime()),
        },
      ];
    });
  }

  /** Helper de test: sembrar un vínculo activo directo (listas y desvincular). */
  seedLink(input: { familiarId: string; caregiverId: string; linkedAt: Date }): void {
    this.links.push({
      familiarId: input.familiarId,
      caregiverId: input.caregiverId,
      status: 'ACTIVE',
      linkedAt: new Date(input.linkedAt.getTime()),
      removedAt: null,
    });
  }
}

/**
 * Codificador del QR que graba el payload: el token en claro sólo existe
 * dentro del sobre que la emisión le pasó, así que el test lo recupera de
 * acá (la imagen devuelta es una data URL mínima, no un PNG real).
 */
export class CapturingNetworkQrEncoder implements NetworkQrEncoderPort {
  readonly payloads: string[] = [];
  failNext = false;

  async toDataUrl(payload: string): Promise<string> {
    if (this.failNext) {
      // El adaptador real traduce el fallo del codificador al 503 (D9): el
      // doble emula ese contrato, no una excepción cruda que sería un 500.
      throw new AppError(503, 'NETWORK_QR_UNAVAILABLE', NETWORK_QR_UNAVAILABLE_MESSAGE);
    }
    this.payloads.push(payload);
    return `data:image/png;base64,${Buffer.from(payload).toString('base64')}`;
  }
}
