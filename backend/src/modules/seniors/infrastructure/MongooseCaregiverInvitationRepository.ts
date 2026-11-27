import { CaregiverInvitationModel } from '../../../shared/models/CaregiverInvitation.ts';
import type {
  CaregiverInvitationRecord,
  CaregiverInvitationRepositoryPort,
  PendingInvitationSummary,
} from '../application/CaregiverInvitationRepositoryPort.ts';

/** Documento leído de `caregiverinvitations` con la forma que el mapeo necesita. */
interface PersistedInvitation {
  _id: { toString(): string };
  seniorId: { toString(): string };
  invitedBy: { toString(): string };
  email: string;
  expiresAt: Date;
  // Opcionales: `lean()` tipa como ausentes los campos con `default` en el schema.
  usedAt?: Date | null;
  revokedAt?: Date | null;
  createdAt: Date;
}

function mapInvitation(doc: PersistedInvitation): CaregiverInvitationRecord {  return {
    id: doc._id.toString(),
    seniorId: doc.seniorId.toString(),
    invitedBy: doc.invitedBy.toString(),
    email: doc.email,
    expiresAt: doc.expiresAt,
    usedAt: doc.usedAt ?? null,
    revokedAt: doc.revokedAt ?? null,
    createdAt: doc.createdAt,
  };
}

const DUPLICATE_KEY = 11000;
/** Nombre por defecto del índice parcial de S23 (`{ seniorId: 1, email: 1 }`). */
const PAIR_INDEX = 'seniorId_1_email_1';

/**
 * Sólo el choque del índice del par es la carrera que se resuelve reintentando.
 * Un `tokenHash` repetido NO se reintenta: el segundo barrido del par podría
 * revocar una invitación viva que otro pedido acaba de crear y, como el hash
 * sigue chocando, el par quedaría con cero tokens vivos (regresión R3-REG-001
 * que encontró el validador dirigido). Ante la duda no se reintenta.
 */
function isPairIndexDuplicate(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ((error as { code?: unknown }).code !== DUPLICATE_KEY) return false;
  const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern;
  if (keyPattern !== undefined) {
    return 'seniorId' in keyPattern && 'email' in keyPattern && !('tokenHash' in keyPattern);
  }
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && message.includes(PAIR_INDEX) && !message.includes('tokenHash');
}

/** Adaptador Mongoose del slice seniors (colección `caregiverinvitations`). */
export function createMongooseCaregiverInvitationRepository(): CaregiverInvitationRepositoryPort {
  return {
    async issueInvitation(input): Promise<CaregiverInvitationRecord> {
      // S23/R3-001: el barrido previo sólo alcanza a las filas YA escritas. Dos
      // emisiones simultáneas del mismo par pueden no ver ninguna pendiente y
      // crear dos tokens vivos, así que la garantía la da el índice parcial
      // único del modelo: la segunda choca contra el duplicado y se reintenta
      // una sola vez, y ese reintento ya revoca a la que ganó.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await CaregiverInvitationModel.updateMany(
          { seniorId: input.seniorId, email: input.email, usedAt: null, revokedAt: null },
          { $set: { revokedAt: input.now } },
        );
        try {
          const created = await CaregiverInvitationModel.create({
            seniorId: input.seniorId,
            invitedBy: input.invitedBy,
            email: input.email,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
            usedAt: null,
            revokedAt: null,
          });
          return mapInvitation(created.toObject());
        } catch (error: unknown) {
          if (attempt === 0 && isPairIndexDuplicate(error)) continue;
          throw error;
        }
      }
      // Inalcanzable: el segundo intento o devuelve o lanza.
      throw new Error('No se pudo emitir la invitación');
    },

    async claimInvitation(tokenHash, now): Promise<CaregiverInvitationRecord | null> {
      // S22: el filtro es la condición. El vencimiento cierra en el instante
      // exacto, igual que la regla pura del dominio (`expiresAt <= now` vence).
      const claimed = await CaregiverInvitationModel.findOneAndUpdate(
        { tokenHash, usedAt: null, revokedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
        { new: true },
      ).lean();
      return claimed === null ? null : mapInvitation(claimed);
    },

    async findByTokenHash(tokenHash): Promise<CaregiverInvitationRecord | null> {
      const doc = await CaregiverInvitationModel.findOne({ tokenHash }).lean();
      return doc === null ? null : mapInvitation(doc);
    },

    async revokeInvitation(seniorId, invitationId, now): Promise<CaregiverInvitationRecord | null> {
      const revoked = await CaregiverInvitationModel.findOneAndUpdate(
        {
          _id: invitationId,
          seniorId,
          usedAt: null,
          revokedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { revokedAt: now } },
        { new: true },
      ).lean();
      return revoked === null ? null : mapInvitation(revoked);
    },

    async listPendingInvitations(seniorId, now): Promise<PendingInvitationSummary[]> {
      const docs = await CaregiverInvitationModel.find(
        { seniorId, usedAt: null, revokedAt: null, expiresAt: { $gt: now } },
        { email: 1, invitedBy: 1, createdAt: 1, expiresAt: 1 },
      )
        .sort({ createdAt: -1, _id: -1 })
        .lean();
      return docs.map((doc) => ({
        id: doc._id.toString(),
        email: doc.email,
        invitedBy: doc.invitedBy.toString(),
        createdAt: doc.createdAt,
        expiresAt: doc.expiresAt,
      }));
    },
  };
}
