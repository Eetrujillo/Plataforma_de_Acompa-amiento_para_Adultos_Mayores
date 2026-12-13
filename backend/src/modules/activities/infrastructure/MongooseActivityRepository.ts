import { ActivityModel } from '../../../shared/models/Activity.ts';
import type {
  ActivityDocument,
  ActivityRecord,
  ActivityRepeat,
  ActivityStatus,
} from '../domain/activity.ts';
import type {
  ActivityCompletionWrite,
  ActivityDecisionWrite,
  ActivityRepositoryPort,
  ActivityRetirement,
  SeriesEditWrite,
} from '../application/ActivityRepositoryPort.ts';

/** Documento leído de la colección `activities` con la forma que el mapeo necesita. */
interface PersistedActivity {
  _id: { toString(): string };
  seniorId: { toString(): string };
  title: string;
  scheduledAt: Date;
  timezone: string;
  status: string;
  createdBy: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
  /** HU-014/S17: ausente en los documentos de HU-013 y en los de una sola vez. */
  seriesId?: { toString(): string };
  /** HU-015/S18: la regla guardada, tal como la normalizó `normalizeRepeat`. */
  repeat?: { type: string; daysOfWeek?: number[]; endsAt?: string; maxOccurrences?: number };
  /** HU-016/S5: ausentes mientras la ocurrencia está en la rutina. */
  deletedAt?: Date;
  deletedBy?: { toString(): string };
  /** HU-017/S9: ausentes mientras la ocurrencia está `PENDING_APPROVAL`. */
  approvedBy?: { toString(): string };
  approvedAt?: Date;
  /** HU-019/S1: ausente mientras la ocurrencia no está confirmada. */
  completedAt?: Date;
}

/** La forma de un ObjectId como texto; lo que no la cumple no se consulta. */
const HEX_OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/**
 * Lo que se escribe en la colección: los campos del dominio, campo por campo y
 * con los dos opcionales de la serie AUSENTES cuando no los hay, para que una
 * actividad suelta no gane claves vacías en el documento.
 */
function toPersisted(activity: ActivityDocument) {
  return {
    seniorId: activity.seniorId,
    title: activity.title,
    scheduledAt: activity.scheduledAt,
    timezone: activity.timezone,
    status: activity.status,
    createdBy: activity.createdBy,
    createdAt: activity.createdAt,
    updatedAt: activity.updatedAt,
    ...(activity.seriesId === undefined ? {} : { seriesId: activity.seriesId }),
    ...(activity.repeat === undefined ? {} : { repeat: activity.repeat }),
  };
}

/**
 * HU-015: la regla guardada vuelve como la unión discriminada del dominio, que
 * es la forma en que la escribió `normalizeRepeat`. Lo que no es serie se lee
 * como `ONCE`, igual que un documento de HU-013 (S17): el `enum` del modelo es
 * la otra mitad de `ACTIVITY_REPEAT_TYPES`, así que no hay un cuarto caso.
 */
function mapRepeat(doc: PersistedActivity['repeat']): ActivityRepeat | undefined {
  if (doc === undefined) return undefined;
  const endsAt = doc.endsAt;
  const maxOccurrences = doc.maxOccurrences;
  // Los dos fines son opcionales y excluyentes; el spread condicional evita que
  // la regla mapeada gane claves con `undefined` (mismo criterio que `toPersisted`).
  const range = {
    ...(endsAt === undefined ? {} : { endsAt }),
    ...(maxOccurrences === undefined ? {} : { maxOccurrences }),
  };
  if (doc.type === 'WEEKLY') {
    return { type: 'WEEKLY', daysOfWeek: doc.daysOfWeek ?? [], ...range };
  }
  if (doc.type === 'DAILY') return { type: 'DAILY', ...range };
  return { type: 'ONCE' };
}

/**
 * HU-015/L5: el mapeo completa `seriesId` y `repeat` porque la edición los
 * necesita para leer la serie, y lo hace sin claves `undefined`. El JSON de la
 * API no cambia: `toActivityResponse` sigue eligiendo nueve campos (S13/S15).
 *
 * HU-016/S5: lo mismo con las dos marcas del retiro. Que lleguen al dominio es
 * lo que permite que `findById` devuelva una retirada (el `DELETE` reintentado
 * responde otro `204`) y que la edición la rechace (S9) sin consultar nada más.
 */
function mapActivity(doc: PersistedActivity): ActivityRecord {
  const repeat = mapRepeat(doc.repeat);
  return {
    id: doc._id.toString(),
    seniorId: doc.seniorId.toString(),
    title: doc.title,
    scheduledAt: doc.scheduledAt,
    timezone: doc.timezone,
    // El `enum` del modelo es la otra mitad de `ACTIVITY_STATUSES`: ningún
    // documento escrito por el backend puede traer otro valor.
    status: doc.status as ActivityStatus,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    ...(doc.seriesId === undefined ? {} : { seriesId: doc.seriesId.toString() }),
    ...(repeat === undefined ? {} : { repeat }),
    ...(doc.deletedAt === undefined ? {} : { deletedAt: doc.deletedAt }),
    ...(doc.deletedBy === undefined ? {} : { deletedBy: doc.deletedBy.toString() }),
    // HU-017/S10: el registro de la decisión viaja al dominio, y de ahí al JSON,
    // SÓLO cuando existe: una ocurrencia por aprobar no gana claves con `null`.
    ...(doc.approvedBy === undefined ? {} : { approvedBy: doc.approvedBy.toString() }),
    ...(doc.approvedAt === undefined ? {} : { approvedAt: doc.approvedAt }),
    // HU-019/S9: la marca de cumplimiento viaja al dominio —y de ahí al JSON—
    // SÓLO cuando existe, igual que el registro de la decisión.
    ...(doc.completedAt === undefined ? {} : { completedAt: doc.completedAt }),
  };
}

/**
 * Adaptador Mongoose del slice activities (colección `activities`, S14).
 *
 * `createdAt` y `updatedAt` se escriben explícitos porque los fija el reloj del
 * dominio, no el `timestamps` del modelo: así el alta es determinista en los
 * pines y un pedido no puede crear la actividad y sellarla con dos relojes.
 */
export function createMongooseActivityRepository(): ActivityRepositoryPort {
  return {
    async create(activity: ActivityDocument): Promise<ActivityRecord> {
      const created = await ActivityModel.create(toPersisted(activity));
      return mapActivity(created.toObject() as PersistedActivity);
    },

    // HU-014/T4: la serie se escribe de una sola vez y `insertMany` conserva el
    // orden de entrada, que es el cronológico de `expandOccurrences`. El mapeo
    // de vuelta es el mismo del alta suelta: el JSON de una ocurrencia no gana
    // `seriesId` ni `repeat` (S13).
    async createMany(activities: readonly ActivityDocument[]): Promise<readonly ActivityRecord[]> {
      const created = await ActivityModel.insertMany(
        activities.map((activity) => toPersisted(activity)),
      );
      return created.map((doc) => mapActivity(doc.toObject() as PersistedActivity));
    },

    // HU-015/S14: la forma del id se valida ANTES de consultar. Un `CastError`
    // de Mongoose sería un 500 que delata la forma del id, y el contrato pide un
    // solo 404 para inexistente, mal formada y de otro perfil.
    async findById(seniorId: string, activityId: string): Promise<ActivityRecord | null> {
      if (!HEX_OBJECT_ID.test(activityId)) return null;
      const doc = await ActivityModel.findOne({ _id: activityId, seniorId });
      return doc === null ? null : mapActivity(doc.toObject() as PersistedActivity);
    },

    // HU-016/S10: la lectura de la serie trae TODAS sus ocurrencias, retiradas
    // incluidas. Es a propósito: el plan de la edición tiene que ver que la serie
    // fue retirada para negarse (S9/S10), y la rutina (HU-018) es la que filtra.
    async listSeries(seniorId: string, seriesId: string): Promise<readonly ActivityRecord[]> {
      // Misma validación de forma que `findById`: lo que no es un ObjectId no
      // tiene serie, y no se consulta para no ganar un 500 por un id mal formado.
      if (!HEX_OBJECT_ID.test(seriesId)) return [];
      const docs = await ActivityModel.find({ seniorId, seriesId }).sort({ scheduledAt: 1 });
      return docs.map((doc) => mapActivity(doc.toObject() as PersistedActivity));
    },

    // HU-017/S14 — la rutina del día es UNA consulta, y su filtro es la
    // definición guardada de «aparece en la rutina»: aprobada, no retirada y
    // dentro del intervalo semiabierto del día local. `$lte`/`$gt` invertidos
    // contarían dos veces la ocurrencia del borde; `$gte`/`$lt` la cuenta una
    // sola vez, que es lo que hace correctos los días de 23 y 25 horas.
    async listRoutine(
      seniorId: string,
      window: { readonly from: Date; readonly to: Date },
    ): Promise<readonly ActivityRecord[]> {
      // Misma validación de forma que `findById`: lo que no es un ObjectId no
      // tiene rutina, y no se consulta para no ganar un 500 por un id mal formado.
      if (!HEX_OBJECT_ID.test(seniorId)) return [];
      const docs = await ActivityModel.find({
        seniorId,
        status: 'APPROVED',
        // En Mongo este filtro también matchea los documentos sin el campo: una
        // ocurrencia en la rutina no lleva `deletedAt`, ni con `null`.
        deletedAt: { $exists: false },
        scheduledAt: { $gte: window.from, $lt: window.to },
      })
        // S14: el orden es la hora de la rutina, no el de inserción. Lo sirve el
        // índice `{ seniorId, status, scheduledAt }` del modelo.
        .sort({ scheduledAt: 1 });
      return docs.map((doc) => mapActivity(doc.toObject() as PersistedActivity));
    },

    // HU-016/S5-S7: el retiro es UNA escritura condicional. El filtro
    // `deletedAt: { $exists: false }` es la garantía de S7 —una ocurrencia ya
    // retirada no se reescribe, así que reintentar el `DELETE` no mueve la fecha
    // ni el autor del retiro— y deja la operación idempotente sin leer antes. Sin
    // ids no se toca la colección: una serie toda pasada es un `204` sin efectos.
    async retire(ids: readonly string[], retirement: ActivityRetirement): Promise<void> {
      if (ids.length === 0) return;
      await ActivityModel.updateMany(
        { _id: { $in: [...ids] }, deletedAt: { $exists: false } },
        {
          $set: {
            deletedAt: retirement.deletedAt,
            deletedBy: retirement.deletedBy,
            // Mismo criterio que la edición: el sello lo fija el reloj inyectado.
            updatedAt: retirement.deletedAt,
          },
        },
        // `timestamps: false` porque el reloj es el del caso de uso y no Mongoose:
        // un pedido no sella con dos relojes distintos. Y `status` no se toca
        // (S5): las transiciones son de HU-017.
        { timestamps: false },
      );
    },

    // HU-015/S9-S11 — la edición ejecuta el plan del dominio tal como viene: el
    // UPDATE va EN SU documento (mismo `_id`), después lo que falta y después lo
    // que sobra, para que una ocurrencia que sobrevive no se reemplace nunca.
    // `timestamps: false` es obligatorio: el sello lo fija el reloj inyectado del
    // caso de uso y no Mongoose —el mismo criterio del alta—, así un pedido no
    // sella con dos relojes distintos.
    async applySeriesEdit(write: SeriesEditWrite): Promise<readonly ActivityRecord[]> {
      for (const update of write.updates) {
        await ActivityModel.updateOne(
          { _id: update.id },
          {
            $set: {
              scheduledAt: update.scheduledAt,
              updatedAt: write.updatedAt,
              // S5: un título ausente en el cuerpo no se toca.
              ...(update.title === undefined ? {} : { title: update.title }),
              // S17: `null` significa «esta ocurrencia deja de ser serie» y va
              // por `$unset`, no por `$set` con valores vacíos.
              ...(update.series === null
                ? {}
                : { seriesId: update.series.seriesId, repeat: update.series.repeat }),
            },
            ...(update.series === null ? { $unset: { seriesId: '', repeat: '' } } : {}),
          },
          { timestamps: false },
        );
      }

      // S12: las ocurrencias nuevas las armó la fábrica de HU-013, así que nacen
      // `PENDING_APPROVAL` y con el sello del mismo reloj. Se devuelven porque el
      // caso de uso arma el sobre con ellas cuando el plan no actualizó ninguna.
      const inserted =
        write.insertions.length === 0
          ? []
          : await ActivityModel.insertMany(write.insertions.map((activity) => toPersisted(activity)));

      if (write.deletions.length > 0) {
        await ActivityModel.deleteMany({
          _id: { $in: write.deletions },
          // S11: el filtro de `completedAt` es el guardián de la evidencia de
          // cumplimiento —una ocurrencia ya cumplida no se borra aunque su día
          // deje de pertenecer a la serie—. Hoy no descarta nada porque el campo
          // lo va a escribir HU-019; Mongoose 8 mantiene rutas desconocidas en el
          // filtro (`strictQuery` es `false`), así que el guardián existe de
          // verdad y hay un pin que lo prueba.
          completedAt: { $exists: false },
        });
      }

      return inserted.map((doc) => mapActivity(doc.toObject() as PersistedActivity));
    },

    // HU-017/S15: el puerto devuelve lo DECIDIDO y no retirado del perfil, en
    // orden cronológico. Qué se reabre lo decide el dominio, no esta consulta:
    // filtrar por fecha acá repetiría en Mongo una regla que ya está escrita una
    // sola vez, y tendría que elegir una zona para toda la serie.
    async listDecided(seniorId: string): Promise<readonly ActivityRecord[]> {
      // Misma validación de forma que `findById`: lo que no es un ObjectId no
      // tiene ocurrencias y no se consulta (sería un 500 por el cast).
      if (!HEX_OBJECT_ID.test(seniorId)) return [];
      const docs = await ActivityModel.find({
        seniorId,
        status: { $in: ['APPROVED', 'REJECTED'] },
        // En Mongo este filtro también matchea los documentos sin el campo: una
        // ocurrencia en la rutina no lleva `deletedAt`, ni con `null`.
        deletedAt: { $exists: false },
      }).sort({ scheduledAt: 1 });
      return docs.map((doc) => mapActivity(doc.toObject() as PersistedActivity));
    },

    // HU-017/S15 — la reapertura es UNA escritura condicionada a la lista de ids
    // que armó el plan del dominio. `$unset` y no `$set` con `null`: el campo
    // deja de existir, igual que en una ocurrencia que nunca se decidió, así que
    // el JSON vuelve a tener nueve campos y ningún sobre gana claves vacías.
    // No borra nada (S5): los documentos quedan, con su `deletedAt` si lo tenían.
    // T2/S5 — la reasignación de autoría es UNA escritura condicional: sólo
    // matchean las pendientes del cuidador saliente que siguen en la rutina.
    // `timestamps: false` porque el sello es del reloj del caso de uso; los
    // `approvedBy`/`approvedAt` no se tocan (una pendiente no los tiene).
    async reassignPendingAuthorship(write: {
      readonly seniorId: string;
      readonly fromCaregiverId: string;
      readonly toFamiliarId: string;
      readonly now: Date;
    }): Promise<number> {
      if (
        !HEX_OBJECT_ID.test(write.seniorId) ||
        !HEX_OBJECT_ID.test(write.fromCaregiverId) ||
        !HEX_OBJECT_ID.test(write.toFamiliarId)
      ) {
        return 0;
      }
      const result = await ActivityModel.updateMany(
        {
          seniorId: write.seniorId,
          createdBy: write.fromCaregiverId,
          status: 'PENDING_APPROVAL',
          deletedAt: { $exists: false },
        },
        {
          $set: { createdBy: write.toFamiliarId, updatedAt: write.now },
        },
        { timestamps: false },
      );
      return result.modifiedCount ?? 0;
    },

    async resetApproval(ids: readonly string[], write: { readonly updatedAt: Date }): Promise<void> {
      // Sin ids no se toca la colección: el reintento de la reasignación —o una
      // serie entera en el pasado— no escribe una sola fila.
      if (ids.length === 0) return;
      await ActivityModel.updateMany(
        { _id: { $in: [...ids] } },
        {
          $set: { status: 'PENDING_APPROVAL', updatedAt: write.updatedAt },
          $unset: { approvedBy: '', approvedAt: '' },
        },
        // `timestamps: false` porque el reloj es el del caso de uso, no Mongoose:
        // un pedido no sella con dos relojes distintos.
        { timestamps: false },
      );
    },

    // HU-017/S11 — la decisión es UNA escritura condicional. El filtro exige que
    // la ocurrencia siga `PENDING_APPROVAL` y no esté retirada: dos sesiones
    // simultáneas no se pisan el registro de S4, porque la segunda no matchea y
    // recibe `null` (el `409` del caso de uso). `status` es el único guardián del
    // estado; `approvedBy`/`approvedAt` son su auditoría.
    async decide(write: ActivityDecisionWrite): Promise<ActivityRecord | null> {
      // Misma validación de forma que `findById`: lo que no es un ObjectId no
      // llega al driver (sería un `500` por el cast) y no hay nada que decidir.
      if (!HEX_OBJECT_ID.test(write.activityId)) return null;
      const doc = await ActivityModel.findOneAndUpdate(
        {
          _id: write.activityId,
          seniorId: write.seniorId,
          status: 'PENDING_APPROVAL',
          deletedAt: { $exists: false },
        },
        {
          $set: {
            status: write.status,
            approvedBy: write.approvedBy,
            approvedAt: write.approvedAt,
            // Mismo criterio que el retiro: el sello lo fija el reloj inyectado.
            updatedAt: write.approvedAt,
          },
        },
        // `timestamps: false` porque el reloj es el del caso de uso, no Mongoose.
        { new: true, timestamps: false },
      );
      return doc === null ? null : mapActivity(doc.toObject() as PersistedActivity);
    },

    // HU-019/S1-S6 — la marca de cumplimiento es UNA escritura condicional, con
    // el mismo criterio de `decide`: el filtro exige `APPROVED` y no retirada
    // —aunque el plan del dominio ya lo haya decidido, el adaptador no escribe
    // sobre un estado que no eligió— y agrega la condición de la dirección:
    // confirmar no pisa una marca existente (S5: el primer toque es la
    // evidencia) y deshacer no escribe sobre lo que no está marcado (S6: el
    // reintento del `DELETE` es un no-op, no una escritura vacía).
    //
    // `$unset` y no `$set: null` al deshacer: la clave deja de existir, igual que
    // en una ocurrencia que nunca se confirmó, así el JSON vuelve a tener los
    // nueve campos de HU-013 sin claves vacías.
    async writeCompletion(write: ActivityCompletionWrite): Promise<ActivityRecord | null> {
      // Misma validación de forma que `findById`: lo que no es un ObjectId no
      // llega al driver (sería un `500` por el cast) y no hay nada que marcar.
      if (!HEX_OBJECT_ID.test(write.activityId)) return null;
      const confirm = write.direction === 'CONFIRM';
      const doc = await ActivityModel.findOneAndUpdate(
        {
          _id: write.activityId,
          seniorId: write.seniorId,
          status: 'APPROVED',
          deletedAt: { $exists: false },
          completedAt: confirm ? { $exists: false } : { $exists: true },
        },
        {
          $set: {
            // S9: con instante del toque, la marca es ESE instante; sin él, el
            // reloj del caso de uso, como siempre. `updatedAt` sigue sellando
            // el reloj del servidor (cuándo llegó la evidencia).
            ...(confirm ? { completedAt: write.completedAt ?? write.now } : {}),
            // Mismo criterio que el retiro y la decisión: el sello lo fija el
            // reloj inyectado, no Mongoose.
            updatedAt: write.now,
          },
          ...(confirm ? {} : { $unset: { completedAt: '' } }),
        },
        // `timestamps: false` porque el reloj es el del caso de uso.
        { new: true, timestamps: false },
      );
      return doc === null ? null : mapActivity(doc.toObject() as PersistedActivity);
    },
  };
}
