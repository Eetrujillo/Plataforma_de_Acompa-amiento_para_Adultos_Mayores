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

    async findSeniorProfileById(seniorId: string): Promise<SeniorProfileRecord | null> {
      // S7: un id mal formado no llega al driver, igual que en
      // `assignPrimaryCaregiver`; el cast del driver fallaría con un 500 y el
      // contrato promete el mismo 404 del slice.
      if (!isObjectIdHex(seniorId)) return null;
      const doc = await UserModel.findOne({ _id: seniorId, role: 'SENIOR' }).lean();
      return doc === null ? null : tryMapSeniorProfile(doc);
    },

    async findActiveCaregiverRole(
      seniorId: string,
      caregiverId: string,
    ): Promise<SeniorLinkRole | null> {
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return null;
      // S6: la etiqueta vive en `seniorlinks` y sólo cuenta el vínculo `ACTIVE`
      // del par. Un rol que no es `OWNER` se devuelve como `FAMILY`: la lectura
      // degrada hacia el lado que no autoriza, así que un documento raro nunca
      // habilita el acto de decidir.
      const link = await SeniorLinkModel.findOne(
        { seniorId, caregiverId, status: 'ACTIVE' },
        { role: 1 },
      ).lean();
      if (link === null) return null;
      return link.role === 'OWNER' ? 'OWNER' : 'FAMILY';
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
      // HU-012: primero se lee quién es el principal anterior (el `OWNER` activo
      // más antiguo y distinto del objetivo, mismo orden `{ createdAt, _id }` que
      // calcula cualquier otra petición) y después se promueve al objetivo, en UNA
      // escritura condicionada a su vínculo `ACTIVE`. Leer antes de promover es lo
      // que hace segura la carrera: la víctima pertenece al conjunto de principales
      // que existía **antes** de la promoción, así que dos peticiones simultáneas a
      // objetivos distintos no pueden degradarse la una a la otra.
      const previous = await SeniorLinkModel.findOne(
        { seniorId, status: 'ACTIVE', role: 'OWNER', caregiverId: { $ne: caregiverId } },
        { _id: 1 },
      )
        .sort({ createdAt: 1, _id: 1 })
        .lean();
      const promoted = await SeniorLinkModel.updateOne(
        { seniorId, caregiverId, status: 'ACTIVE' },
        { $set: { role: 'OWNER' } },
      );
      // Si el objetivo se revocó en el medio, la promoción no matchea, se responde
      // `null` (el 404 de siempre) y no se escribe nada más: el perfil conserva su
      // principal.
      if (promoted.matchedCount === 0) return null;
      // S20/S21: es una etiqueta, no un privilegio. La degradación no toca
      // `status` ni revoca a nadie.
      //
      // Propiedad que sostiene la regla del `OWNER` (S9) y que la carrera no puede
      // romper: el objetivo se promueve primero y jamás lo degrada su propia
      // petición; la degradación es UN solo documento, elegido por una regla que
      // toda petición concurrente calcula igual (el principal anterior más
      // antiguo), y sólo ocurre si esta petición promovió de verdad. De ahí que dos
      // reasignaciones simultáneas a objetivos distintos converjan en vez de
      // limpiarse: como mínimo el objetivo cuya promoción sí cambió el vínculo
      // sobrevive, porque la víctima que elige no es un principal nacido en la
      // misma carrera. Una interrupción entre las dos escrituras deja un principal
      // de más: es un estado seguro —los dos autorizan y los dos quedan protegidos
      // de la revocación—, no empeora con las peticiones siguientes y nunca deja el
      // perfil sin principal.
      if (previous === null || promoted.modifiedCount === 0) return caregiverId;
      // Condicionada a que siga siendo el `OWNER` activo: si otra petición ya la
      // degradó, este `updateOne` no escribe y la etiqueta no se duplica.
      await SeniorLinkModel.updateOne(
        { _id: previous._id, status: 'ACTIVE', role: 'OWNER' },
        { $set: { role: 'FAMILY' } },
      );
      return caregiverId;
    },

    async revokeCaregiverLink(
      seniorId: string,
      caregiverId: string,
    ): Promise<RevokeCaregiverLinkOutcome> {
      // S8: un id mal formado no llega al driver, igual que en
      // `assignPrimaryCaregiver`.
      if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return 'NOT_LINKED';
      // S9, regla del OWNER: el principal no se revoca nunca. La transición es
      // UNA escritura condicionada al par `ACTIVE` y `FAMILY`: sin conteo, sin
      // deshacer y sin ventana entre decidir y escribir. El perfil conserva su
      // `OWNER` `ACTIVE` por construcción —el alta lo escribe,
      // `assignPrimaryCaregiver` nunca lo deja sin principal y la reactivación
      // sólo vuelve como `FAMILY`—, así que ninguna carrera puede dejarlo
      // huérfano.
      const revoked = await SeniorLinkModel.findOneAndUpdate(
        { seniorId, caregiverId, status: 'ACTIVE', role: 'FAMILY' },
        { $set: { status: 'REVOKED' } },
      ).lean();
      if (revoked !== null) return 'REVOKED';
      // S8/S9: sin match, UNA lectura del par clasifica la respuesta. El único
      // `ACTIVE` que no matchea es el `OWNER` (o un rol que otra petición acaba
      // de mover debajo), y en los dos casos la respuesta es la misma: primero
      // se transfiere la etiqueta.
      const existing = await SeniorLinkModel.findOne(
        { seniorId, caregiverId },
        { _id: 0, status: 1 },
      ).lean();
      if (existing === null) return 'NOT_LINKED';
      return existing.status === 'REVOKED' ? 'ALREADY_REVOKED' : 'CURRENT_OWNER';
    },
  };
}
