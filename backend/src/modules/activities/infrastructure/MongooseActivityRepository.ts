import { ActivityModel } from '../../../shared/models/Activity.ts';
import type { ActivityDocument, ActivityRecord, ActivityStatus } from '../domain/activity.ts';
import type { ActivityRepositoryPort } from '../application/ActivityRepositoryPort.ts';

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
}

function mapActivity(doc: PersistedActivity): ActivityRecord {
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
      const created = await ActivityModel.create({
        seniorId: activity.seniorId,
        title: activity.title,
        scheduledAt: activity.scheduledAt,
        timezone: activity.timezone,
        status: activity.status,
        createdBy: activity.createdBy,
        createdAt: activity.createdAt,
        updatedAt: activity.updatedAt,
      });
      return mapActivity(created.toObject() as PersistedActivity);
    },
  };
}
