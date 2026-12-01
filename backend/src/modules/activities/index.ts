/**
 * HU-013 — composición del slice activities.
 *
 * Igual que el resto de los módulos (D6): el punto de montaje recibe los
 * puertos y devuelve los casos de uso armados. La ruta NO se monta acá: la
 * actividad es un sub-recurso del perfil, así que `POST
 * /api/seniors/:id/activities` se declara en el router del slice `seniors` y no
 * hay un segundo `app.use` para el mismo path.
 */
import { Types } from 'mongoose';

import { CreateActivity } from './application/CreateActivity.ts';
import { RetireActivity } from './application/RetireActivity.ts';
import { UpdateActivity } from './application/UpdateActivity.ts';
import type { AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort } from './application/ActivityRepositoryPort.ts';

export type { AccessibleSenior, AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
export type { ActivityRepositoryPort } from './application/ActivityRepositoryPort.ts';
export type {
  CreateActivityCommand,
  CreateActivityResponse,
} from './application/CreateActivity.ts';
export type {
  RetireActivityCommand,
} from './application/RetireActivity.ts';
export type {
  UpdateActivityCommand,
  UpdateActivityResponse,
} from './application/UpdateActivity.ts';
export type {
  ActivityRecord,
  ActivityStatus,
  ActivityWarning,
} from './domain/activity.ts';
export { ACTIVITY_STATUSES, SCHEDULED_IN_PAST } from './domain/activity.ts';
export { CreateActivity } from './application/CreateActivity.ts';
export { RetireActivity } from './application/RetireActivity.ts';
export { UpdateActivity } from './application/UpdateActivity.ts';
export {
  createActivityController,
  toActivityResponse,
} from './infrastructure/ActivityController.ts';
export type {
  ActivitiesController,
  ActivitiesUseCases,
  ActivityResponse,
} from './infrastructure/ActivityController.ts';
export { createMongooseActivityRepository } from './infrastructure/MongooseActivityRepository.ts';

export interface ActivitiesUseCasesDependencies {
  /** Colección `activities`; en tests el doble en memoria del arnés. */
  activities: ActivityRepositoryPort;
  /**
   * Autorización por vínculo. En producción lo implementa el slice `seniors`
   * (`createAccessibleSeniorAdapter`), nunca este slice: `seniorlinks` es suyo.
   */
  accessibleSeniors: AccessibleSeniorPort;
  /**
   * Reloj del servidor, como en el resto del repo. El caso de uso lo lee UNA
   * vez por pedido: fija `createdAt`/`updatedAt` y decide la advertencia de
   * fecha pasada con el mismo instante (S10).
   */
  clock: { now(): Date };
}

export function buildActivitiesUseCases(deps: ActivitiesUseCasesDependencies): {
  createActivity: CreateActivity;
  updateActivity: UpdateActivity;
  retireActivity: RetireActivity;
} {
  // HU-014/S12: el `seriesId` lo genera el borde del módulo, que es el único
  // lugar del slice que conoce Mongoose; `application` no lo importa. La
  // creación y la edición comparten la MISMA función (HU-015/S17): un id nuevo
  // es un id nuevo, venga del alta o de pasar una sola vez a serie.
  const newSeriesId = (): string => new Types.ObjectId().toHexString();
  return {
    createActivity: new CreateActivity({
      activities: deps.activities,
      accessibleSeniors: deps.accessibleSeniors,
      clock: deps.clock,
      newSeriesId,
    }),
    updateActivity: new UpdateActivity({
      activities: deps.activities,
      accessibleSeniors: deps.accessibleSeniors,
      clock: deps.clock,
      newSeriesId,
    }),
    // HU-016: el retiro no necesita generar ids: sólo marca lo que ya existe.
    retireActivity: new RetireActivity({
      activities: deps.activities,
      accessibleSeniors: deps.accessibleSeniors,
      clock: deps.clock,
    }),
  };
}
