import { NetworkTokenModel } from '../../../shared/models/NetworkToken.ts';
import type {
  NetworkTokenRecord,
  NetworkTokenRepositoryPort,
  NetworkTokenWrite,
} from '../application/NetworkTokenRepositoryPort.ts';

interface PersistedToken {
  _id: { toString(): string };
  familiarId: { toString(): string };
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  invalidatedAt: Date | null;
  createdAt: Date;
}

function mapToken(doc: PersistedToken): NetworkTokenRecord {
  return {
    id: doc._id.toString(),
    familiarId: doc.familiarId.toString(),
    tokenHash: doc.tokenHash,
    expiresAt: doc.expiresAt,
    usedAt: doc.usedAt ?? null,
    invalidatedAt: doc.invalidatedAt ?? null,
    createdAt: doc.createdAt,
  };
}

/**
 * Adaptador Mongoose del slice network (colección `network_tokens`). La
 * invalidación es una sola escritura condicional — `usedAt: null` e
 * `invalidatedAt: null` al mismo tiempo —, de modo que "canjeado" y
 * "reemplazado" nunca se mezclan y los ya reemplazados quedan con su historia.
 */
export function createMongooseNetworkTokenRepository(): NetworkTokenRepositoryPort {
  return {
    async invalidateUnusedForFamiliar(
      familiarId: string,
      invalidatedAt: Date,
    ): Promise<number> {
      const result = await NetworkTokenModel.updateMany(
        { familiarId, usedAt: null, invalidatedAt: null },
        { $set: { invalidatedAt } },
      );
      return result.modifiedCount ?? 0;
    },

    async create(token: NetworkTokenWrite): Promise<NetworkTokenRecord> {
      // A la base sólo viaja el sha256 — nunca el token en claro.
      const created = await NetworkTokenModel.create({
        familiarId: token.familiarId,
        tokenHash: token.tokenHash,
        expiresAt: token.expiresAt,
        usedAt: null,
        invalidatedAt: null,
      });
      return mapToken(created.toObject() as PersistedToken);
    },

    async findByTokenHash(tokenHash: string): Promise<NetworkTokenRecord | null> {
      const doc = await NetworkTokenModel.findOne({ tokenHash }).lean<PersistedToken>();
      return doc === null ? null : mapToken(doc);
    },

    /**
     * Una sola escritura condicional — `usedAt: null`, `invalidatedAt: null`
     * y vigente en el mismo filtro; el ganador fija su `usedAt` con la hora
     * recibida y el perdedor recibe `null` sin escribir nada.
     */
    async claimUnused(tokenHash: string, now: Date): Promise<NetworkTokenRecord | null> {
      const doc = await NetworkTokenModel.findOneAndUpdate(
        { tokenHash, usedAt: null, invalidatedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
        { new: true },
      ).lean<PersistedToken>();
      return doc === null ? null : mapToken(doc);
    },
  };
}
