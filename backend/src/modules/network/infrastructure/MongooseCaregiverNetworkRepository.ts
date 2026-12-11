import { CaregiverNetworkLinkModel } from '../../../shared/models/CaregiverNetworkLink.ts';
import { UserModel } from '../../../shared/models/User.ts';
import { isObjectIdHex } from '../../seniors/domain/seniorLink.ts';
import type {
  CaregiverNetworkRepositoryPort,
  LinkCaregiverInput,
  NetworkLinkOutcome,
  NetworkMemberSummary,
} from '../application/CaregiverNetworkRepositoryPort.ts';

interface PersistedLink {
  _id: { toString(): string };
  familiarId: { toString(): string };
  caregiverId: { toString(): string };
  status: 'ACTIVE' | 'REMOVED';
  linkedAt: Date;
}

/** Mismo orden que `listCaregiversOfSenior` del slice seniors: `{ createdAt: 1, _id: 1 }`. */
const LINKED_AT_SORT = { linkedAt: 1, _id: 1 } as const;

async function fullNameOf(id: string): Promise<string | undefined> {
  if (!isObjectIdHex(id)) return undefined;
  const user = await UserModel.findOne({ _id: id, role: 'CAREGIVER' }, { fullName: 1 })
    .lean<{ fullName?: string }>();
  return user?.fullName;
}

/**
 * Adaptador Mongoose del slice network (colección `caregiverlinks`). El
 * índice único PARCIAL —sólo sobre los vínculos `ACTIVE`— es quien hace que
 * el alta condicional no acepte un segundo vínculo activo del mismo par y
 * que un par desvinculado pueda volverse a vincular con un documento nuevo.
 */
export function createMongooseCaregiverNetworkRepository(): CaregiverNetworkRepositoryPort {
  return {
    async findActiveLink(
      familiarId: string,
      caregiverId: string,
    ): Promise<{ familiarId: string; caregiverId: string; linkedAt: Date } | null> {
      if (!isObjectIdHex(familiarId) || !isObjectIdHex(caregiverId)) return null;
      const doc = await CaregiverNetworkLinkModel.findOne({
        familiarId,
        caregiverId,
        status: 'ACTIVE',
      }).lean<PersistedLink>();
      if (doc === null) return null;
      return {
        familiarId: doc.familiarId.toString(),
        caregiverId: doc.caregiverId.toString(),
        linkedAt: doc.linkedAt,
      };
    },

    async link(input: LinkCaregiverInput): Promise<NetworkLinkOutcome> {
      if (!isObjectIdHex(input.familiarId) || !isObjectIdHex(input.caregiverId)) {
        throw new Error('link: el vínculo exige ids con forma de ObjectId');
      }
      const existing = await this.findActiveLink(input.familiarId, input.caregiverId);
      if (existing !== null) {
        const fullName = (await fullNameOf(input.familiarId)) ?? '';
        return {
          outcome: 'ALREADY_LINKED',
          familiar: {
            id: input.familiarId,
            fullName,
            linkedAt: existing.linkedAt,
          },
        };
      }
      // Alta condicional: el índice único parcial rechaza el duplicado si
      // otro pedido ganó la carrera entre la lectura y la escritura.
      try {
        await CaregiverNetworkLinkModel.create({
          familiarId: input.familiarId,
          caregiverId: input.caregiverId,
          status: 'ACTIVE',
          linkedAt: input.linkedAt,
          removedAt: null,
        });
      } catch (error: unknown) {
        if ((error as { code?: number }).code !== 11000) throw error;
        const fullName = (await fullNameOf(input.familiarId)) ?? '';
        return {
          outcome: 'ALREADY_LINKED',
          familiar: {
            id: input.familiarId,
            fullName,
            linkedAt: input.linkedAt,
          },
        };
      }
      const fullName = (await fullNameOf(input.familiarId)) ?? '';
      return {
        outcome: 'CREATED',
        familiar: {
          id: input.familiarId,
          fullName,
          linkedAt: new Date(input.linkedAt.getTime()),
        },
      };
    },

    async unlink(
      familiarId: string,
      caregiverId: string,
      removedAt: Date,
    ): Promise<'REMOVED' | 'ALREADY_REMOVED' | 'NOT_LINKED'> {
      // Un id mal formado no llega al driver (sería un 500, no el 404).
      if (!isObjectIdHex(familiarId) || !isObjectIdHex(caregiverId)) return 'NOT_LINKED';
      const result = await CaregiverNetworkLinkModel.updateOne(
        { familiarId, caregiverId, status: 'ACTIVE' },
        { $set: { status: 'REMOVED', removedAt } },
      );
      if ((result.modifiedCount ?? 0) > 0) return 'REMOVED';
      // Ya desvinculado es idempotencia (HU-012/S8); el par que nunca tuvo
      // documento es el 404 uniforme.
      const anyStatus = await CaregiverNetworkLinkModel.countDocuments({
        familiarId,
        caregiverId,
      });
      return anyStatus > 0 ? 'ALREADY_REMOVED' : 'NOT_LINKED';
    },

    async listCaregiversOfFamiliar(familiarId: string): Promise<NetworkMemberSummary[]> {
      if (!isObjectIdHex(familiarId)) return [];
      const links = (await CaregiverNetworkLinkModel.find(
        { familiarId, status: 'ACTIVE' },
        { caregiverId: 1, linkedAt: 1 },
      )
        .sort(LINKED_AT_SORT)
        .lean()) as unknown as PersistedLink[];
      if (links.length === 0) return [];
      const ids = links.map((link) => link.caregiverId);
      const users = (await UserModel.find(
        { _id: { $in: ids }, role: 'CAREGIVER' },
        { fullName: 1 },
      ).lean()) as unknown as { _id: { toString(): string }; fullName: string }[];
      const nameById = new Map(users.map((user) => [user._id.toString(), user.fullName]));
      return links.flatMap((link) => {
        const id = link.caregiverId.toString();
        const fullName = nameById.get(id);
        if (fullName === undefined) return [];
        return [{ id, fullName, linkedAt: link.linkedAt }];
      });
    },

    async listFamiliarsOfCaregiver(caregiverId: string): Promise<NetworkMemberSummary[]> {
      if (!isObjectIdHex(caregiverId)) return [];
      const links = (await CaregiverNetworkLinkModel.find(
        { caregiverId, status: 'ACTIVE' },
        { familiarId: 1, linkedAt: 1 },
      )
        .sort(LINKED_AT_SORT)
        .lean()) as unknown as PersistedLink[];
      if (links.length === 0) return [];
      const ids = links.map((link) => link.familiarId);
      const users = (await UserModel.find(
        { _id: { $in: ids }, role: 'CAREGIVER' },
        { fullName: 1 },
      ).lean()) as unknown as { _id: { toString(): string }; fullName: string }[];
      const nameById = new Map(users.map((user) => [user._id.toString(), user.fullName]));
      return links.flatMap((link) => {
        const id = link.familiarId.toString();
        const fullName = nameById.get(id);
        if (fullName === undefined) return [];
        return [{ id, fullName, linkedAt: link.linkedAt }];
      });
    },
  };
}
