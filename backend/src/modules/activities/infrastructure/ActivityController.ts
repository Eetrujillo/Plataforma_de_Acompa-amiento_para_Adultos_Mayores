/**
 * HU-013/T4 — controlador HTTP de actividades (S6, S16).
 *
 * Su único trabajo es traducir `req` a los parámetros del caso de uso
 * —`seniorId` del path, `caregiverId` de la sesión y el cuerpo crudo— y el
 * resultado al sobre `{ activity, warnings }`. Las reglas (título, hora de
 * pared, campo desconocido, propiedad y fecha pasada) viven en
 * `application/CreateActivity.ts`: acá no se duplica ninguna, así que otro
 * transporte no puede saltearse S15.
 *
 * Respuesta de éxito: `201` con fechas ISO-8601 en UTC y `warnings` SIEMPRE
 * arreglo. No se emite `Location`: apuntaría a la ruta de lectura de HU-018,
 * que no existe (S6).
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { CreateActivity } from '../application/CreateActivity.ts';
import type { ActivityRecord, ActivityWarning } from '../domain/activity.ts';

export interface ActivitiesUseCases {
  createActivity: CreateActivity;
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

function sessionCaregiverId(req: Request): string {
  // S14: el autor sale de la sesión, nunca del cuerpo.
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.id;
}

/** Controlador HTTP del slice activities: la creación (HU-013) y su repetición (HU-014). */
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
  };
}

export type ActivitiesController = ReturnType<typeof createActivityController>;
