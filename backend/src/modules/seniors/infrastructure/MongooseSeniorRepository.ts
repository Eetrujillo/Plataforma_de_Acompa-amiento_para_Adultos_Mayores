import { Types } from 'mongoose';

import { SeniorLinkModel } from '../../../shared/models/SeniorLink.ts';
import { UserModel } from '../../../shared/models/User.ts';
import { DEFAULT_TIMEZONE, isBloodType } from '../domain/seniorProfile.ts';
import type {
  BloodType,
  EmergencyContact,
  LinkStatus,
  SeniorProfileDocument,
  SeniorProfileRecord,
} from '../domain/seniorProfile.ts';
import {
  createOwnerLink,
  isActiveLink,
  isObjectIdHex,
  reactivationFields,
} from '../domain/seniorLink.ts';
import type { SeniorLinkRecord, SeniorLinkRole, SeniorLinkStatus } from '../domain/seniorLink.ts';
import type {
  CaregiverSummary,
  RevokeCaregiverLinkOutcome,
  SeniorRepositoryPort,
} from '../application/SeniorRepositoryPort.ts';

/** Documento leído de la colección `users` con la forma que el mapeo necesita. */
interface PersistedSenior {
  _id: { toString(): string };
  fullName: string;
  // Opcionales: `lean()` tipa como ausentes los campos con `default` en el schema.
  timezone?: string | null;
  linkStatus?: string | null;
  bloodType?: string | null;
  allergies?: readonly string[] | null;
  conditions?: readonly string[] | null;
  medications?: readonly string[] | null;
  emergencyContact?: { fullName: string; phone: string } | null;
  createdAt: Date;
}

interface PersistedLink {
  seniorId: { toString(): string };
  caregiverId: { toString(): string };
  role: string;
  status: string;
  invitedBy?: { toString(): string } | null;
  createdAt: Date;
}

const DUPLICATE_KEY = 11000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === DUPLICATE_KEY
  );
}

/**
 * Un perfil sin ficha médica válida sólo puede venir de una escritura hecha
 * por fuera de este adaptador (la fábrica la exige). Se falla ruidosamente en
 * vez de inventar un grupo sanguíneo: mentir acá es peor que responder 500.
 */
function requiredMedicalFields(doc: PersistedSenior): {
  bloodType: BloodType;
  emergencyContact: EmergencyContact;
} {
  const { bloodType, emergencyContact } = doc;
  if (!isBloodType(bloodType) || emergencyContact === null || emergencyContact === undefined) {
    throw new Error(`El perfil ${doc._id.toString()} no tiene ficha médica válida`);
  }
  return { bloodType, emergencyContact };
}

/** Mapeo del documento al registro del dominio (exportado para los pines del adaptador). */
export function mapSeniorProfile(doc: PersistedSenior): SeniorProfileRecord {
  const medical = requiredMedicalFields(doc);
  const linkStatus: LinkStatus = doc.linkStatus === 'LINKED' ? 'LINKED' : 'PENDING';
  return {
    id: doc._id.toString(),
    fullName: doc.fullName,
    timezone: doc.timezone ?? DEFAULT_TIMEZONE,
    linkStatus,
    createdAt: doc.createdAt,
    bloodType: medical.bloodType,
    allergies: doc.allergies ?? [],
    conditions: doc.conditions ?? [],
    medications: doc.medications ?? [],
    emergencyContact: medical.emergencyContact,
  };
}

/**
 * Lectura robusta: un documento `SENIOR` sin ficha válida (escrito a mano o
 * por una versión anterior del modelo) no puede tumbar la lista entera de los
 * demás. En lectura se omite; en el detalle eso equivale a inexistente, el
 * 404 que el contrato ya promete para todo lo que no se puede ver. La fábrica
 * sigue exigiendo la ficha, así que ninguna escritura del backend produce un
 * documento así.
 */
function tryMapSeniorProfile(doc: PersistedSenior): SeniorProfileRecord | null {
  try {
    return mapSeniorProfile(doc);
  } catch {
    return null;
  }
}

export function mapSeniorLink(doc: PersistedLink): SeniorLinkRecord {
  return {
    seniorId: doc.seniorId.toString(),
    caregiverId: doc.caregiverId.toString(),
    role: doc.role as SeniorLinkRole,
    status: doc.status as SeniorLinkStatus,
    invitedBy: doc.invitedBy === null || doc.invitedBy === undefined ? null : doc.invitedBy.toString(),
    createdAt: doc.createdAt,
  };
}

function toLinkDocument(link: SeniorLinkRecord): Record<string, unknown> {
  return {
    seniorId: link.seniorId,
    caregiverId: link.caregiverId,
    role: link.role,
    status: link.status,
    invitedBy: link.invitedBy,
    createdAt: link.createdAt,
  };
}

/** Adaptador Mongoose del slice seniors (colecciones `users` y `seniorlinks`). */
export function createMongooseSeniorRepository(): SeniorRepositoryPort {
  return {
    async createSeniorProfile(
      profile: SeniorProfileDocument,
      ownerCaregiverId: string,
      linkedAt: Date,
    ): Promise<SeniorProfileRecord> {
      const created = await UserModel.create({ ...profile });
      const ownerLink = createOwnerLink({
        seniorId: created._id.toString(),
        caregiverId: ownerCaregiverId,
        createdAt: linkedAt,
      });
      // D4: sin transacción. Si esta escritura falla, el perfil queda sin
      // vínculo: nadie lo puede listar, abrir ni reclamar, así que el fallo es
      // inerte (falla cerrado) y el alta se reintenta entera.
      await SeniorLinkModel.create(toLinkDocument(ownerLink));
      return mapSeniorProfile(created.toObject());
    },

    async listSeniorsForCaregiver(caregiverId: string): Promise<SeniorProfileRecord[]> {
      const links = await SeniorLinkModel.find({ caregiverId, status: 'ACTIVE' }, { seniorId: 1 })
        .lean();
      const seniorIds = links.map((link) => link.seniorId);
      if (seniorIds.length === 0) return [];
      const docs = await UserModel.find({ _id: { $in: seniorIds }, role: 'SENIOR' })
        .sort({ createdAt: -1, _id: -1 })
        .lean();
      return docs.flatMap((doc) => {
        const senior = tryMapSeniorProfile(doc);
        return senior === null ? [] : [senior];
      });
    },

    async findSeniorForCaregiver(
      seniorId: string,
      caregiverId: string,
    ): Promise<SeniorProfileRecord | null> {
      const link = await SeniorLinkModel.findOne(
        { seniorId, caregiverId, status: 'ACTIVE' },
        { _id: 1 },
      ).lean();
      if (link === null) return null;
      const doc = await UserModel.findOne({ _id: seniorId, role: 'SENIOR' }).lean();
      return doc === null ? null : tryMapSeniorProfile(doc);
    },

    async addCaregiverLink(link: SeniorLinkRecord): Promise<SeniorLinkRecord> {
      if (!isActiveLink(link)) {
        throw new Error('Solo se agregan vínculos activos');
      }
      // HU-012/S11: si el par ya existía y está `REVOKED`, la aceptación de una
      // invitación lo reactiva. Es UNA escritura condicionada a que siga
      // `REVOKED`: dos aceptaciones simultáneas no resucitan dos veces, el
      // documento no se recrea y `createdAt` (la fecha del alta original) queda
      // intacto. El índice único (seniorId, caregiverId) sigue viendo un solo
      // par, porque acá nunca se inserta.
      const reactivated = await SeniorLinkModel.findOneAndUpdate(
        { seniorId: link.seniorId, caregiverId: link.caregiverId, status: 'REVOKED' },
        { $set: reactivationFields(link.invitedBy) },
        { new: true },
      ).lean();
      if (reactivated !== null) return mapSeniorLink(reactivated);
      try {
        const stored = await SeniorLinkModel.findOneAndUpdate(
          { seniorId: link.seniorId, caregiverId: link.caregiverId },
          { $setOnInsert: toLinkDocument(link) },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        ).lean();
        if (stored === null) throw new Error('No se pudo registrar el vínculo');
        return mapSeniorLink(stored);
      } catch (error: unknown) {
        // Dos altas simultáneas del mismo familiar: la segunda pierde el
        // upsert contra el índice único y se resuelve leyendo el vínculo que
        // la primera dejó. Nunca se duplica ni se revoca (S3).
        if (!isDuplicateKeyError(error)) throw error;
        const existing = await SeniorLinkModel.findOne({
          seniorId: link.seniorId,
          caregiverId: link.caregiverId,
        }).lean();
        if (existing === null) throw error;
        return mapSeniorLink(existing);
      }
    },

    async listCaregiversOfSenior(seniorId: string): Promise<CaregiverSummary[]> {
      const links = await SeniorLinkModel.find(
        { seniorId, status: 'ACTIVE' },
        { caregiverId: 1, role: 1, createdAt: 1 },
      )
        .sort({ createdAt: 1, _id: 1 })
        .lean();
      if (links.length === 0) return [];
      const ids = links.map((link) => link.caregiverId);
      const users = await UserModel.find(
        { _id: { $in: ids }, role: 'CAREGIVER' },
        { fullName: 1 },
      ).lean();
      const nameById = new Map(users.map((user) => [user._id.toString(), user.fullName]));
      return links.flatMap((link) => {
        const id = link.caregiverId.toString();
        const fullName = nameById.get(id);
        if (fullName === undefined) return [];
        return [
          {
            id,
            fullName,
            role: link.role as SeniorLinkRole,
            linkedAt: link.createdAt,
          },
        ];
      });
    },

    async assignPrimaryCaregiver(
      seniorId: string,
      caregiverId: string,
    ): Promise<string | null> {
      // S11: un id mal formado no llega al driver, igual que en `loadAccessibleSenior`.
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return null;
      const target = await SeniorLinkModel.findOne(
        { seniorId, caregiverId, status: 'ACTIVE' },
        { _id: 1 },
      ).lean();
      if (target === null) return null;
      // S20/S21: una sola escritura para los dos efectos. Con un pipeline el rol
      // lo decide cada documento, así que no hay dos pasos que puedan quedar a
      // medias ni un instante sin principal. No toca `status`: es una etiqueta.
      await SeniorLinkModel.updateMany({ seniorId, status: 'ACTIVE' }, [
        {
          $set: {
            role: {
              $cond: [
                { $eq: ['$caregiverId', new Types.ObjectId(caregiverId)] },
                'OWNER',
                'FAMILY',
              ],
            },
          },
        },
      ]);
      return caregiverId;
    },

    async revokeCaregiverLink(
      seniorId: string,
      caregiverId: string,
    ): Promise<RevokeCaregiverLinkOutcome> {
      // S8: un id mal formado no llega al driver, igual que en
      // `assignPrimaryCaregiver`.
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return 'NOT_LINKED';
      // S7/S9: la ESCRITURA es la cerca, no una lectura previa. Este slice no
      // tiene transacciones y «leer los vínculos → decidir → escribir» pierde la
      // actualización: con dos revocaciones simultáneas sobre los dos `ACTIVE`
      // del mismo perfil, las dos leen dos activos, las dos pasan la regla del
      // último familiar y las dos escriben, dejando el perfil con CERO vínculos
      // activos —el huérfano permanente que S9 impide y que ninguna ruta puede
      // reparar—. Por eso la transición es un compare-and-set sobre el documento
      // y el saldo se comprueba después, con un deshacer compensatorio.
      // `wouldLeaveSeniorOrphan` (que sí usa el doble en memoria, monohilo) no
      // sirve acá: razona sobre un conjunto leído antes de escribir, y es
      // exactamente lo que otra petición mueve debajo.
      const revoked = await SeniorLinkModel.findOneAndUpdate(
        { seniorId, caregiverId, status: 'ACTIVE' },
        { $set: { status: 'REVOKED' } },
        { new: true },
      ).lean();
      if (revoked === null) {
        // S8: el par no matcheó. Una sola lectura distingue el vínculo
        // inexistente (404) del que ya está en su estado final (204); no se
        // vuelve a decidir nada sobre la transición.
        const existing = await SeniorLinkModel.exists({ seniorId, caregiverId });
        return existing === null ? 'NOT_LINKED' : 'ALREADY_REVOKED';
      }
      // S9, comprobado DESPUÉS de escribir, para que el conteo incluya lo que
      // otras peticiones concurrentes ya hayan dejado en la base.
      const activeCount = await SeniorLinkModel.countDocuments({ seniorId, status: 'ACTIVE' });
      if (activeCount > 0) return 'REVOKED';
      // S9: queda huérfano, así que se deshace ESTA escritura —filtrada por su
      // `_id` y por `REVOKED`, así que nunca resucita otro vínculo— y el perfil
      // recupera su vínculo activo. El efecto neto es cero aunque dos
      // revocaciones se entrelacen; si otra petición ya lo devolvió a `ACTIVE`,
      // el filtro no matchea y el deshacer no tiene nada que hacer.
      await SeniorLinkModel.updateOne(
        { _id: revoked._id, status: 'REVOKED' },
        { $set: { status: 'ACTIVE' } },
      );
      return 'LAST_CAREGIVER';
    },
  };
}
