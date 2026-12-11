import { Types } from 'mongoose';

import { CaregiverAssignmentModel } from './CaregiverAssignmentModel.ts';
import { UserModel } from '../../../shared/models/User.ts';
import { isObjectIdHex } from '../../seniors/domain/seniorLink.ts';
import type {
  AssignedSeniorSummary,
  SeniorAssignmentActiveRecord,
  SeniorAssignmentInput,
  SeniorAssignmentMemberSummary,
  SeniorAssignmentStatus,
} from '../domain/seniorAssignment.ts';
import type {
  CaregiverAssignmentRepositoryPort,
  SeniorAssignmentOutcome,
  SeniorAssignmentTrustOutcome,
} from '../application/SeniorAssignmentRepositoryPort.ts';

/** Igual que la red T1: la lista del perfil va del vínculo más antiguo al más nuevo. */
const ASSIGNED_AT_SORT = { assignedAt: 1, _id: 1 } as const;

interface PersistedAssignment {
  _id: { toString(): string };
  seniorId: { toString(): string };
  caregiverId: { toString(): string };
  assignedBy: { toString(): string };
  trusted: boolean;
  status: SeniorAssignmentStatus;
  assignedAt: Date;
}

async function fullNameOf(id: string, role: 'CAREGIVER' | 'SENIOR'): Promise<string | undefined> {
  if (!isObjectIdHex(id)) return undefined;
  const user = await UserModel.findOne({ _id: id, role }, { fullName: 1 }).lean<{
    fullName?: string;
  }>();
  return user?.fullName;
}

function toActiveRecord(doc: PersistedAssignment): SeniorAssignmentActiveRecord {
  return {
    seniorId: doc.seniorId.toString(),
    caregiverId: doc.caregiverId.toString(),
    assignedBy: doc.assignedBy.toString(),
    trusted: doc.trusted,
    assignedAt: doc.assignedAt,
  };
}

/**
 * Adaptador Mongoose del slice de asignaciones (colección
 * `caregiverassignments`). El índice único PARCIAL sobre las `ACTIVE` es quien
 * sostiene el alta condicional de S4 y la reasignación después de una
 * desasignación (S5); el `11000` de la carrera se traduce a la misma respuesta
 * que la lectura previa, como en la red T1.
 */
export function createMongooseSeniorAssignmentRepository(): CaregiverAssignmentRepositoryPort {
  return {
    async assign(input: SeniorAssignmentInput): Promise<SeniorAssignmentOutcome> {
      if (
        !isObjectIdHex(input.seniorId) ||
        !isObjectIdHex(input.caregiverId) ||
        !isObjectIdHex(input.assignedBy)
      ) {
        throw new Error('assign: la asignación exige ids con forma de ObjectId');
      }
      const existing = await this.findActiveAssignment(input.seniorId, input.caregiverId);
      if (existing !== null) {
        const fullName = (await fullNameOf(input.caregiverId, 'CAREGIVER')) ?? '';
        return {
          outcome: 'ALREADY_ASSIGNED',
          assignment: {
            seniorId: existing.seniorId,
            caregiverId: existing.caregiverId,
            fullName,
            trusted: existing.trusted,
            assignedAt: existing.assignedAt,
          },
        };
      }
      // Alta condicional: el índice único parcial rechaza el duplicado si otro
      // pedido ganó la carrera entre la lectura y la escritura.
      try {
        await CaregiverAssignmentModel.create({
          seniorId: input.seniorId,
          caregiverId: input.caregiverId,
          assignedBy: input.assignedBy,
          trusted: false,
          status: 'ACTIVE',
          assignedAt: input.assignedAt,
          removedAt: null,
        });
      } catch (error: unknown) {
        if ((error as { code?: number }).code !== 11000) throw error;
        const fullName = (await fullNameOf(input.caregiverId, 'CAREGIVER')) ?? '';
        return {
          outcome: 'ALREADY_ASSIGNED',
          assignment: {
            seniorId: input.seniorId,
            caregiverId: input.caregiverId,
            fullName,
            trusted: false,
            assignedAt: input.assignedAt,
          },
        };
      }
      const fullName = (await fullNameOf(input.caregiverId, 'CAREGIVER')) ?? '';
      return {
        outcome: 'CREATED',
        assignment: {
          seniorId: input.seniorId,
          caregiverId: input.caregiverId,
          fullName,
          trusted: false,
          assignedAt: new Date(input.assignedAt.getTime()),
        },
      };
    },

    async findActiveAssignment(
      seniorId: string,
      caregiverId: string,
    ): Promise<SeniorAssignmentActiveRecord | null> {
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return null;
      const doc = await CaregiverAssignmentModel.findOne({
        seniorId,
        caregiverId,
        status: 'ACTIVE',
      }).lean<PersistedAssignment>();
      return doc === null ? null : toActiveRecord(doc);
    },

    async unassign(
      seniorId: string,
      caregiverId: string,
      removedAt: Date,
    ): Promise<'REMOVED' | 'ALREADY_REMOVED' | 'NOT_ASSIGNED'> {
      // Un id mal formado no llega al driver (sería un 500, no el 404).
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return 'NOT_ASSIGNED';
      const result = await CaregiverAssignmentModel.updateOne(
        { seniorId, caregiverId, status: 'ACTIVE' },
        { $set: { status: 'REMOVED', removedAt } },
      );
      if ((result.modifiedCount ?? 0) > 0) return 'REMOVED';
      // Ya desasignado es idempotencia; el par que nunca tuvo documento es el
      // 404 uniforme (la misma estructura de la desvinculación T1/S9).
      const anyStatus = await CaregiverAssignmentModel.countDocuments({ seniorId, caregiverId });
      return anyStatus > 0 ? 'ALREADY_REMOVED' : 'NOT_ASSIGNED';
    },

    async setTrust(
      seniorId: string,
      caregiverId: string,
      trusted: boolean,
    ): Promise<SeniorAssignmentTrustOutcome | 'NOT_ASSIGNED'> {
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return 'NOT_ASSIGNED';
      // UNA escritura condicional: el filtro exige la asignación `ACTIVE` con el
      // valor CONTRARIO al pedido, así que repetir el mismo valor no matchea y
      // no escribe nada (S6). El resumen siempre sale re-leído: la `assignedAt`
      // que viaja es la de la asignación, nunca un instante inventado.
      const result = await CaregiverAssignmentModel.updateOne(
        { seniorId, caregiverId, status: 'ACTIVE', trusted: { $ne: trusted } },
        { $set: { trusted } },
      );
      if ((result.modifiedCount ?? 0) > 0) {
        const summary = await this.getAssignmentSummary(seniorId, caregiverId);
        return summary === null
          ? 'NOT_ASSIGNED'
          : { outcome: 'UPDATED', assignment: summary };
      }
      const active = await this.findActiveAssignment(seniorId, caregiverId);
      if (active === null) return 'NOT_ASSIGNED';
      const summary = await this.getAssignmentSummary(seniorId, caregiverId);
      return summary === null
        ? 'NOT_ASSIGNED'
        : { outcome: 'UNCHANGED', assignment: summary };
    },

    async getAssignmentSummary(
      seniorId: string,
      caregiverId: string,
    ): Promise<SeniorAssignmentMemberSummary | null> {
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return null;
      const doc = await CaregiverAssignmentModel.findOne({
        seniorId,
        caregiverId,
        status: 'ACTIVE',
      }).lean<PersistedAssignment>();
      if (doc === null) return null;
      const fullName = (await fullNameOf(caregiverId, 'CAREGIVER')) ?? '';
      return {
        seniorId: doc.seniorId.toString(),
        caregiverId: doc.caregiverId.toString(),
        fullName,
        trusted: doc.trusted,
        assignedAt: doc.assignedAt,
      };
    },

    async listAssignmentsOfSenior(seniorId: string): Promise<SeniorAssignmentMemberSummary[]> {
      if (!isObjectIdHex(seniorId)) return [];
      const docs = (await CaregiverAssignmentModel.find(
        { seniorId, status: 'ACTIVE' },
        { caregiverId: 1, trusted: 1, assignedAt: 1, seniorId: 1 },
      )
        .sort(ASSIGNED_AT_SORT)
        .lean()) as unknown as PersistedAssignment[];
      if (docs.length === 0) return [];
      const ids = docs.map((doc) => doc.caregiverId.toString());
      const users = (await UserModel.find(
        { _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, role: 'CAREGIVER' },
        { fullName: 1 },
      ).lean()) as unknown as { _id: { toString(): string }; fullName: string }[];
      const nameById = new Map(users.map((user) => [user._id.toString(), user.fullName]));
      return docs.flatMap((doc) => {
        const caregiverId = doc.caregiverId.toString();
        const fullName = nameById.get(caregiverId);
        if (fullName === undefined) return [];
        return [
          {
            seniorId: doc.seniorId.toString(),
            caregiverId,
            fullName,
            trusted: doc.trusted,
            assignedAt: doc.assignedAt,
          },
        ];
      });
    },

    async listAssignedSeniorsOfCaregiver(caregiverId: string): Promise<AssignedSeniorSummary[]> {
      if (!isObjectIdHex(caregiverId)) return [];
      const docs = (await CaregiverAssignmentModel.find(
        { caregiverId, status: 'ACTIVE' },
        { seniorId: 1, trusted: 1, assignedAt: 1 },
      )
        .sort(ASSIGNED_AT_SORT)
        .lean()) as unknown as PersistedAssignment[];
      if (docs.length === 0) return [];
      const ids = docs.map((doc) => doc.seniorId.toString());
      const seniors = (await UserModel.find(
        { _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, role: 'SENIOR' },
        { fullName: 1 },
      ).lean()) as unknown as { _id: { toString(): string }; fullName: string }[];
      const nameById = new Map(seniors.map((senior) => [senior._id.toString(), senior.fullName]));
      return docs.flatMap((doc) => {
        const seniorId = doc.seniorId.toString();
        const fullName = nameById.get(seniorId);
        if (fullName === undefined) return [];
        return [
          {
            seniorId,
            fullName,
            trusted: doc.trusted,
            assignedAt: doc.assignedAt,
          },
        ];
      });
    },

    async listActiveCaregiverIdsOfSenior(seniorId: string): Promise<string[]> {
      if (!isObjectIdHex(seniorId)) return [];
      const docs = (await CaregiverAssignmentModel.find(
        { seniorId, status: 'ACTIVE' },
        { caregiverId: 1 },
      )
        .sort(ASSIGNED_AT_SORT)
        .lean()) as unknown as PersistedAssignment[];
      return docs.map((doc) => doc.caregiverId.toString());
    },

    async dropForFamiliar(
      familiarId: string,
      caregiverId: string,
      removedAt: Date,
    ): Promise<readonly { seniorId: string }[]> {
      if (!isObjectIdHex(familiarId) || !isObjectIdHex(caregiverId)) return [];
      // S9 + R4-RETRY-GAP: el corte de acceso cae las asignaciones ACTIVAS,
      // pero la lista que vuelve es la de TODAS las asignaciones del par —
      // incluidas las ya REMOVED que una interrupción anterior dejó con la
      // transición sin correr. Así el reintento del 204 vuelve a correr la
      // regla de transición S5 en cada perfil y se auto-repara, igual que el
      // desasignado por perfil (que re-corre sobre ALREADY_REMOVED).
      const delPar = (await CaregiverAssignmentModel.find(
        { assignedBy: familiarId, caregiverId, status: { $in: ['ACTIVE', 'REMOVED'] } },
        { seniorId: 1 },
      )
        .sort(ASSIGNED_AT_SORT)
        .lean()) as unknown as PersistedAssignment[];
      if (delPar.length === 0) return [];
      await CaregiverAssignmentModel.updateMany(
        {
          assignedBy: familiarId,
          caregiverId,
          status: 'ACTIVE',
        },
        { $set: { status: 'REMOVED', removedAt } },
      );
      // Un perfil puede tener asignación activa y removida a la vez (baja y
      // alta históricas): la transición por perfil es idempotente, pero la
      // lista no repite perfiles.
      const perfiles = new Set(delPar.map((doc) => doc.seniorId.toString()));
      return [...perfiles].map((seniorId) => ({ seniorId }));
    },
  };
}
