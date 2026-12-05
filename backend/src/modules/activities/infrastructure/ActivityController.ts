/**
 * HU-013/T4 — controlador HTTP de actividades (S6, S16).
 * HU-015/T4 — la edición de una serie (S4, S14, S15).
 * HU-016/T2 — el retiro suave (S5, S7, S8).
 * HU-017/T3 — la rutina del día (S3, S14).
 * HU-019/T3 — la marca de cumplimiento (S8, S9).
 * HU-020/T2 — la lectura de omisiones (S2, S6, S7).
 *
 * Su único trabajo es traducir `req` a los parámetros del caso de uso —los
 * ids del path, `caregiverId` de la sesión, el cuerpo crudo y la query— y el
 * resultado al sobre `{ activity, warnings }` de la creación, al `{ activity,
 * occurrences, warnings }` de la edición, al `{ date, activities }` de la
 * rutina, al `{ date, graceMinutes, omissions }` de las omisiones o al `204`
 * sin cuerpo del retiro. Las reglas (título, hora de pared, campo
 * desconocido, propiedad, fecha pasada, frontera del día, reconciliación,
 * frontera del retiro y forma de `date`) viven en `application/`: acá no se
 * duplica ninguna, así que otro transporte no puede saltearse S15 ni S5 ni S14.
 *
 * Respuesta de éxito: `201` en el alta, `200` en la edición y en la rutina, y
 * `204` sin cuerpo en el retiro (HU-016 S7: reintentar es otro `204`), con fechas
 * ISO-8601 en UTC y `warnings` SIEMPRE arreglo. No se emite `Location`: la
 * lectura del slice es la rutina de UN día local (S14), no el recurso que se
 * acaba de crear.
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { CreateActivity } from '../application/CreateActivity.ts';
import type { CompleteActivity } from '../application/CompleteActivity.ts';
import type { DecideActivity } from '../application/DecideActivity.ts';
import type { ListOmissions } from '../application/ListOmissions.ts';
import type { ListRoutine } from '../application/ListRoutine.ts';
import type { RetireActivity } from '../application/RetireActivity.ts';
import type { UpdateActivity } from '../application/UpdateActivity.ts';
import type { ActivityRecord, ActivityWarning } from '../domain/activity.ts';

export interface ActivitiesUseCases {
  createActivity: CreateActivity;
  /** HU-015/S4: la misma ruta del perfil, con una ocurrencia como sub-recurso. */
  updateActivity: UpdateActivity;
  /** HU-016/S4: el `DELETE` de la misma ruta; retira la serie, no el documento. */
  retireActivity: RetireActivity;
  /** HU-017/S8: el `PUT` del sub-recurso `/approval`; decide UNA ocurrencia. */
  decideActivity: DecideActivity;
  /**
   * HU-019/S8: el `PUT`/`DELETE` del sub-recurso `/completion`; confirma o
   * deshace UNA ocurrencia. Un solo caso de uso para las dos direcciones.
   */
  completeActivity: CompleteActivity;
  /** HU-017/S14: el `GET` del perfil; devuelve la rutina de UN día local. */
  listRoutine: ListRoutine;
  /**
   * HU-020/S2: el `GET` del perfil; devuelve las omisiones DERIVADAS de UN
   * día local. Es una segunda lectura, no un parámetro de la rutina: la
   * agenda del adulto mayor y la alerta del familiar son propósitos distintos.
   */
  listOmissions: ListOmissions;
}

/** La actividad tal como sale del backend: todo en ISO-8601 UTC (S16). */
export interface ActivityResponse {
  readonly id: string;
  readonly seniorId: string;
  readonly title: string;
  readonly scheduledAt: string;
  readonly timezone: string;
  readonly status: string;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /**
   * HU-017/S10: `approvedBy` y `approvedAt` aparecen SÓLO en una ocurrencia
   * decidida. Un documento por aprobar serializa exactamente los nueve campos de
   * HU-013, igual que `occurrences` sólo aparece cuando hay serie (HU-014/S13):
   * un campo que no existe no viaja como `null`.
   */
  readonly approvedBy?: string;
  readonly approvedAt?: string;
  /**
   * HU-019/S9: `completedAt` aparece SÓLO en una ocurrencia confirmada, con el
   * mismo criterio aditivo de S10: sin confirmar, el JSON sigue teniendo los
   * nueve campos de HU-013 y ningún sobre gana claves con `null`.
   */
  readonly completedAt?: string;
}

export function toActivityResponse(activity: ActivityRecord): ActivityResponse {
  return {
    id: activity.id,
    seniorId: activity.seniorId,
    title: activity.title,
    scheduledAt: activity.scheduledAt.toISOString(),
    timezone: activity.timezone,
    status: activity.status,
    createdBy: activity.createdBy,
    createdAt: activity.createdAt.toISOString(),
    updatedAt: activity.updatedAt.toISOString(),
    // HU-017/S10: el registro de la decisión, sólo cuando existe (S4).
    ...(activity.approvedBy === undefined ? {} : { approvedBy: activity.approvedBy }),
    ...(activity.approvedAt === undefined ? {} : { approvedAt: activity.approvedAt.toISOString() }),
    // HU-019/S9: la marca del cumplimiento, sólo cuando existe. Deshacer la borra
    // del documento, así que la ocurrencia vuelve a serializar nueve campos.
    ...(activity.completedAt === undefined
      ? {}
      : { completedAt: activity.completedAt.toISOString() }),
  };
}

function toWarningResponse(warning: ActivityWarning): { code: string; message: string } {
  return { code: warning.code, message: warning.message };
}

function seniorIdOf(req: Request): string {
  // El router declara ':id'; si viniera vacío es un id malformado y responde el
  // mismo 404 del slice (S11), no un 400 que delate la forma del pedido.
  return typeof req.params['id'] === 'string' ? req.params['id'] : '';
}

/** HU-015/S14: mismo criterio que `seniorIdOf`, sobre la ocurrencia del path. */
function activityIdOf(req: Request): string {
  return typeof req.params['activityId'] === 'string' ? req.params['activityId'] : '';
}

/**
 * HU-017/S7: el rol del actor, también de la sesión. El guard de la ruta ya dejó
 * pasar `CAREGIVER` y `SENIOR`; acá no se vuelve a decidir el rol, se informa al
 * caso de uso para que el puerto resuelva la relación con el perfil.
 */
function sessionRole(req: Request): string {
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.role;
}

function sessionCaregiverId(req: Request): string {
  // S14: el autor sale de la sesión, nunca del cuerpo.
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.id;
}

/**
 * Controlador HTTP del slice activities: la creación (HU-013), su repetición
 * (HU-014), la edición de la serie (HU-015) y el retiro suave (HU-016).
 */
export function createActivityController(useCases: ActivitiesUseCases) {
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente, como el resto del repo.
    async create(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.createActivity.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
          body: req.body,
        });
        // S16: el sobre es propio del slice; la advertencia habla del pedido,
        // no del recurso, y `warnings` nunca falta ni es `null`.
        // HU-014/S13: `occurrences` aparece SÓLO cuando hay serie, y cada
        // ocurrencia se serializa con los mismos nueve campos que una actividad
        // suelta. El sobre de una sola vez queda byte a byte igual al de HU-013.
        res.status(201).json({
          activity: toActivityResponse(result.activity),
          ...(result.occurrences === undefined
            ? {}
            : { occurrences: result.occurrences.map(toActivityResponse) }),
          warnings: result.warnings.map(toWarningResponse),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-015/S4/S15: `:activityId` puede ser cualquier ocurrencia de la serie; el
    // alcance lo decide el caso de uso, no el controller. El sobre es el de la
    // serie —`occurrences` incluye a `activity`— y `warnings` nunca falta.
    async update(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.updateActivity.execute({
          seniorId: seniorIdOf(req),
          activityId: activityIdOf(req),
          caregiverId: sessionCaregiverId(req),
          body: req.body,
        });
        res.status(200).json({
          activity: toActivityResponse(result.activity),
          occurrences: result.occurrences.map(toActivityResponse),
          warnings: result.warnings.map(toWarningResponse),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-017/S14: la rutina del día. El `date` sale de la query SIN normalizar:
    // la forma la juzga el caso de uso, que es el único que conoce el código de
    // error del contrato. El sobre es `{ date, activities }` —con el día que se
    // devolvió, sea el pedido o el hoy del perfil— y cada ocurrencia se serializa
    // con el MISMO mapeo del resto del slice (S10).
    async routine(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.listRoutine.execute({
          seniorId: seniorIdOf(req),
          actorId: sessionCaregiverId(req),
          actorRole: sessionRole(req),
          query: { date: req.query['date'] },
        });
        res.status(200).json({
          date: result.date,
          activities: result.activities.map(toActivityResponse),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-020/S2: las omisiones del día, el espejo de la rutina. El `date` sale
    // de la query SIN normalizar: la forma la juzga el caso de uso, que es el
    // único que conoce el código del contrato. El sobre es `{ date,
    // graceMinutes, omissions }` — `graceMinutes` es la constante del dominio,
    // la regla del servidor que el cliente muestra en vez de repetir el 30 —
    // y cada omisión se serializa con el MISMO mapeo del resto del slice:
    // ninguna clave de estado nueva, porque la clasificación es derivada y no
    // se guarda (S1).
    async omissions(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.listOmissions.execute({
          seniorId: seniorIdOf(req),
          actorId: sessionCaregiverId(req),
          actorRole: sessionRole(req),
          query: { date: req.query['date'] },
        });
        res.status(200).json({
          date: result.date,
          graceMinutes: result.graceMinutes,
          omissions: result.omissions.map(toActivityResponse),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-017/S8: la decisión sobre UNA ocurrencia. `PUT` porque es idempotente:
    // repetir la misma decisión responde el mismo `200` sin escribir nada (S11).
    // El sobre es el de la creación sin `occurrences` ni `warnings`: la decisión
    // no informa sobre el pedido, informa sobre la ocurrencia.
    async decide(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const activity = await useCases.decideActivity.execute({
          seniorId: seniorIdOf(req),
          activityId: activityIdOf(req),
          actorId: sessionCaregiverId(req),
          actorRole: sessionRole(req),
          body: req.body,
        });
        res.status(200).json({ activity: toActivityResponse(activity) });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-016/S4/S7: el mismo sub-recurso que la edición. `:activityId` puede ser
    // cualquier ocurrencia y el alcance lo decide el caso de uso. La respuesta es
    // `204` sin cuerpo: el estado ya es el que el panel pidió y no hay recurso
    // que devolver, porque para la API la actividad dejó de existir (S9).
    async retire(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        await useCases.retireActivity.execute({
          seniorId: seniorIdOf(req),
          activityId: activityIdOf(req),
          caregiverId: sessionCaregiverId(req),
        });
        res.status(204).end();
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-019/S8: la marca de cumplimiento. `PUT` la escribe y `DELETE` la borra,
    // sobre el MISMO sub-recurso y con el mismo caso de uso: las dos son
    // idempotentes (S5), así que un reintento de red no puede convertirse en un
    // error visible. El sobre es `{ activity }` en las DOS —a diferencia del
    // `204` del retiro— porque acá el recurso sigue en la API y el cliente
    // necesita la verdad del servidor después de deshacer.
    async confirm(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const activity = await useCases.completeActivity.execute({
          seniorId: seniorIdOf(req),
          activityId: activityIdOf(req),
          actorId: sessionCaregiverId(req),
          actorRole: sessionRole(req),
          body: req.body,
          direction: 'CONFIRM',
        });
        res.status(200).json({ activity: toActivityResponse(activity) });
      } catch (error: unknown) {
        next(error);
      }
    },

    // S2: deshacer es una ESCRITURA del servidor —borra la marca—, no una ventana
    // del servidor: la de 10 segundos es política del cliente y el servidor
    // acepta la vuelta en cualquier momento del día local de la ocurrencia (S4).
    async undo(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const activity = await useCases.completeActivity.execute({
          seniorId: seniorIdOf(req),
          activityId: activityIdOf(req),
          actorId: sessionCaregiverId(req),
          actorRole: sessionRole(req),
          // `DELETE` no define cuerpo: la marca la pone o la quita el servidor.
          body: undefined,
          direction: 'UNDO',
        });
        res.status(200).json({ activity: toActivityResponse(activity) });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}

export type ActivitiesController = ReturnType<typeof createActivityController>;
