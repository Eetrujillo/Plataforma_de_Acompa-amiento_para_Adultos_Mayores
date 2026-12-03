/**
 * HU-027/T2 — controlador HTTP del slice location (S3).
 *
 * Su único trabajo es traducir `req` a los parámetros del caso de uso —el
 * `:id` del path y el actor de la sesión— y el resultado al sobre `{ location
 * }`. Las reglas (forma del cuerpo, ventana del punto, autoridad) viven en
 * `application/`: acá no se duplica ninguna, así que otro transporte no puede
 * saltearse S3.
 *
 * Respuestas: `201 { location }` con los seis campos del contrato
 * (`recordedAt` del reloj del servidor leído UNA vez, `capturedAt` del
 * cliente). El mapeo de salida mapea `accuracy` sólo cuando existe: el JSON
 * no inventa claves que la base no tiene.
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { RecordLocation } from '../application/RecordLocation.ts';
import type { LocationPointRecord } from '../domain/locationPoint.ts';

export interface LocationUseCases {
  /** S3: el único caso de uso del slice: recibir y guardar el punto. */
  recordLocation: RecordLocation;
}

/**
 * S3: el punto tal como sale del backend — los seis campos del contrato.
 * `accuracy` es opcional y sale sólo cuando el punto la trae.
 */
export interface LocationPointResponse {
  readonly id: string;
  readonly seniorId: string;
  readonly lat: number;
  readonly lng: number;
  readonly accuracy?: number;
  readonly capturedAt: string;
  readonly recordedAt: string;
}

/** El mapeo de salida del punto: `capturedAt` y `recordedAt` a ISO-8601. */
export function toLocationPointResponse(point: LocationPointRecord): LocationPointResponse {
  const mapped: LocationPointResponse = {
    id: point.id,
    seniorId: point.seniorId,
    lat: point.lat,
    lng: point.lng,
    capturedAt: point.capturedAt.toISOString(),
    recordedAt: point.recordedAt.toISOString(),
  };
  if (point.accuracy === undefined) return mapped;
  return { ...mapped, accuracy: point.accuracy };
}

function seniorIdOf(req: Request): string {
  // El router declara ':id'; si viniera vacío es un id malformado y responde
  // el mismo 404 del slice (S3), no un 400 que delate la forma del pedido.
  return typeof req.params['id'] === 'string' ? req.params['id'] : '';
}

function sessionActor(req: Request): { id: string; role: string } {
  // S3: el actor sale de la sesión, nunca del cuerpo.
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return { id: user.id, role: user.role };
}

/**
 * Controlador HTTP del slice location: el envío del punto (S3).
 *
 * Express 4 no propaga los rechazos de handlers async: se capturan y se
 * delegan al errorHandler explícitamente, como el resto del repo.
 */
export function createLocationController(useCases: LocationUseCases) {
  return {
    async record(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.recordLocation.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
          body: req.body,
        });
        // S3: el punto se guardó; el sobre `{ location }` con los seis campos.
        res.status(201).json({ location: toLocationPointResponse(result.location) });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}

export type LocationController = ReturnType<typeof createLocationController>;
