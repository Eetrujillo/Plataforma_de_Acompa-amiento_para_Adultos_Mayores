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

import { CompleteActivity } from './application/CompleteActivity.ts';
import { CreateActivity } from './application/CreateActivity.ts';
import { DecideActivity } from './application/DecideActivity.ts';
import { ListOmissions } from './application/ListOmissions.ts';
import { ListRoutine } from './application/ListRoutine.ts';
import { RetireActivity } from './application/RetireActivity.ts';
import { UpdateActivity } from './application/UpdateActivity.ts';
import type { AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort } from './application/ActivityRepositoryPort.ts';
import type { SeniorActorPort } from './application/SeniorActorPort.ts';
import type { PublicationNoticePort } from './application/PublicationNoticePort.ts';

export type { AccessibleSenior, AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
export type { ActivityRepositoryPort } from './application/ActivityRepositoryPort.ts';
export type {
  CreateActivityCommand,
  CreateActivityResponse,
} from './application/CreateActivity.ts';
export type { DecideActivityCommand } from './application/DecideActivity.ts';
export type { CompleteActivityCommand } from './application/CompleteActivity.ts';
export type { ListRoutineCommand, ListRoutineResult } from './application/ListRoutine.ts';
export type { ListOmissionsCommand, ListOmissionsResult } from './application/ListOmissions.ts';
export type {
  SeniorActor,
  SeniorActorPort,
  SeniorActorRelation,
  SeniorActorRequest,
} from './application/SeniorActorPort.ts';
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
export type { ApprovalDecision } from './domain/approval.ts';
export { APPROVAL_DECISIONS } from './domain/approval.ts';
export type { CompletionDirection } from './domain/completion.ts';
export { COMPLETION_DIRECTIONS } from './domain/completion.ts';
export { CreateActivity } from './application/CreateActivity.ts';
export { CompleteActivity } from './application/CompleteActivity.ts';
export { DecideActivity } from './application/DecideActivity.ts';
export { ListOmissions } from './application/ListOmissions.ts';
export { ListRoutine } from './application/ListRoutine.ts';
export { RetireActivity } from './application/RetireActivity.ts';
export { UpdateActivity } from './application/UpdateActivity.ts';
export { OMISSION_GRACE_MINUTES, isOmitted, planOmissions } from './domain/omission.ts';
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
/**
 * HU-017/S15: el adaptador de la reapertura. Se exporta para que el composition
 * root lo instancie una sola vez y para que el arnés de los tests use el mismo
 * camino que producción.
 */
export { createActivityApprovalResetAdapter } from './infrastructure/ActivityApprovalResetAdapter.ts';
/**
 * T2/S5: el adaptador de la regla de transición al desasignar. Se exporta para
 * que el composition root lo instancie una sola vez y para que el arnés de los
 * tests use el mismo camino que producción.
 */
export { createActivityAuthorshipReassignmentAdapter } from './infrastructure/ActivityAuthorshipReassignmentAdapter.ts';
export type {
  PublicationNotice,
  PublicationNoticePort,
} from './application/PublicationNoticePort.ts';
export { PUBLICATION_NOTICE_KIND } from './application/PublicationNoticePort.ts';

export interface ActivitiesUseCasesDependencies {
  /** Colección `activities`; en tests el doble en memoria del arnés. */
  activities: ActivityRepositoryPort;
  /**
   * Autorización por vínculo. En producción lo implementa el slice `seniors`
   * (`createAccessibleSeniorAdapter`), nunca este slice: `seniorlinks` es suyo.
   */
  accessibleSeniors: AccessibleSeniorPort;
  /**
   * HU-017/S7: autoridad de la DECISIÓN, más angosta que el vínculo: decidir no
   * es mirar, y la etiqueta de confianza también vive en `seniorlinks` (S6). En
   * producción la implementa el slice `seniors`
   * (`createSeniorActorAdapter`). Obligatorio por el mismo motivo que
   * `accessibleSeniors`: sin él no hay forma de decidir y el olvido debe romper
   * el arranque, no aparecer como un `500` en el primer pedido.
   */
  seniorActors: SeniorActorPort;
  /**
   * T2/S6: el aviso informativo de la publicación directa. OPCIONAL a
   * propósito: el repo todavía no tiene canal realtime/push propio para la
   * creación de actividades, y una composición que lo omite crea actividades
   * igual — el puerto queda documentado y enchufable para cuando exista. En
   * los tests el arnés inyecta el que grava los avisos.
   */
  publicationNotices?: PublicationNoticePort;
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
  decideActivity: DecideActivity;
  listRoutine: ListRoutine;
  /** HU-020/S2: la lectura derivada de omisiones, espejo de la rutina. */
  listOmissions: ListOmissions;
  completeActivity: CompleteActivity;
} {
  // HU-014/S12: el `seriesId` lo genera el borde del módulo, que es el único
  // lugar del slice que conoce Mongoose; `application` no lo importa. La
  // creación y la edición comparten la MISMA función (HU-015/S17): un id nuevo
  // es un id nuevo, venga del alta o de pasar una sola vez a serie.
  const newSeriesId = (): string => new Types.ObjectId().toHexString();
  return {
    createActivity: new CreateActivity({
      activities: deps.activities,
      // T2/S8: la creación resuelve la RELACIÓN (familiar vinculado o cuidador
      // asignado), no sólo el vínculo: el cuidador asignado crea actividades
      // pendientes, o directas con la confianza de su asignación (S6).
      seniorActors: deps.seniorActors,
      publicationNotices: deps.publicationNotices,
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
    // HU-017: decidir UNA ocurrencia. La autoridad NO es la del vínculo: este
    // caso de uso pregunta por la relación, y el `403` del familiar sin la
    // etiqueta lo responde él, no el guard de la ruta (S2/S7).
    decideActivity: new DecideActivity({
      activities: deps.activities,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
    // HU-017/S14: la rutina. No escribe nada y no genera ids; el único reloj que
    // lee es el del «hoy» del perfil, y sólo cuando el pedido no trae `date`.
    listRoutine: new ListRoutine({
      activities: deps.activities,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
    // HU-020/S1/S7: las omisiones. Es el espejo de la rutina: la misma ventana
    // `dayWindow`, la misma lectura `listRoutine` y UNA sola lectura del reloj
    // por pedido. No escribe nada y no agrega canales: la fuente del aviso es
    // esta lectura (D1/D2/D3).
    listOmissions: new ListOmissions({
      activities: deps.activities,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
    // HU-019: confirmar y deshacer son el MISMO caso de uso. La autoridad no es
    // la del vínculo sino la de la decisión (S7), y el reloj es el mismo del
    // resto del slice: una sola lectura por pedido (S1).
    completeActivity: new CompleteActivity({
      activities: deps.activities,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
  };
}
