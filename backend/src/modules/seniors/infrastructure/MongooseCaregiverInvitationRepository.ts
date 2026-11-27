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

function mapInvitation(doc: PersistedInvitation): CaregiverInvitationRecord {
  return {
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

/** Adaptador Mongoose del slice seniors (colección `caregiverinvitations`). */
export function createMongooseCaregiverInvitationRepository(): CaregiverInvitationRepositoryPort {
  return {
    async issueInvitation(input): Promise<CaregiverInvitationRecord> {
      // S23: primero se revoca la pendiente del mismo par, después se crea. Si
      // el orden se invierte, la nueva cae dentro del propio barrido.
      await CaregiverInvitationModel.updateMany(
        { seniorId: input.seniorId, email: input.email, usedAt: null, revokedAt: null },
        { $set: { revokedAt: input.now } },
      );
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
