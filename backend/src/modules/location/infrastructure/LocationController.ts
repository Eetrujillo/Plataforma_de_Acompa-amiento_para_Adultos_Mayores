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
import type { GrantLocationConsent } from '../application/GrantLocationConsent.ts';
import type { RevokeLocationConsent } from '../application/RevokeLocationConsent.ts';
import type { LocationConsent } from '../application/LocationConsentPort.ts';
import type { ListPoints } from '../application/ListPoints.ts';
import type { RecordLocation } from '../application/RecordLocation.ts';
import type { LocationPointRecord } from '../domain/locationPoint.ts';

export interface LocationUseCases {
  /** S3: recibir y guardar el punto de seguimiento. */
  recordLocation: RecordLocation;
  /** S4 (T3): otorgar el consentimiento de ubicación del perfil. */
  grantLocationConsent: GrantLocationConsent;
  /** S4 (T3): revocarlo — y borrar los puntos del perfil en el mismo acto. */
  revokeLocationConsent: RevokeLocationConsent;
  /** T4 (S1-S6): la lectura del día de la ubicación, `{ date, points }`. */
  listPoints: ListPoints;
}


/**
 * S4: el consentimiento tal como sale del backend — los dos instantes del
 * contrato, ISO-8601 o `null` (nunca `undefined`: los DOS campos siempre
 * están, aunque sean nulos, porque «revocado pero nunca otorgado» no es una
 * forma que la API invente).
 */
export interface LocationConsentResponse {
  readonly grantedAt: string | null;
  readonly revokedAt: string | null;
}

/** El mapeo de salida del consentimiento: instantes a ISO-8601, nulos intactos. */
export function toLocationConsentResponse(consent: LocationConsent): LocationConsentResponse {
  return {
    grantedAt: consent.grantedAt === null ? null : consent.grantedAt.toISOString(),
    revokedAt: consent.revokedAt === null ? null : consent.revokedAt.toISOString(),
  };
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

    /**
     * S4 (T3): el otorgamiento. El cuerpo llega crudo y el caso de uso juzga
     * que no traiga NINGÚN campo (cuerpo vacío del contrato); la respuesta
     * es `200` — el recurso se actualiza EN VIVO aunque naciera `null`.
     */
    async grantConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.grantLocationConsent.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
          body: req.body,
        });
        // S4: el sobre `{ locationConsent }` con los dos instantes.
        res
          .status(200)
          .json({ locationConsent: toLocationConsentResponse(result.locationConsent) });
      } catch (error: unknown) {
        next(error);
      }
    },

    /**
     * S4 (T3): la revocación. No lleva cuerpo y el caso de uso no lo mira:
     * ES un acto de la sesión sobre el perfil. `200` SIEMPRE — la
     * idempotencia responde lo mismo sin escribir (el DELETE del contrato
     * nunca es `204`, porque el recurso quedó con su pareja de instantes y
     * el cliente la lee del sobre).
     */
    async revokeConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.revokeLocationConsent.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
        });
        // S4: el sobre `{ locationConsent }`, con `grantedAt` conservado.
        res
          .status(200)
          .json({ locationConsent: toLocationConsentResponse(result.locationConsent) });
      } catch (error: unknown) {
        next(error);
      }
    },

    /**
     * T4 (S1-S6): la lectura del día de la ubicación. El `date` sale de la
     * query SIN normalizar: la forma la juzga el caso de uso, que es el
     * único que conoce el código del contrato. El sobre es `{ date, points }
     * —con el día que se devolvió, sea el pedido o el hoy del perfil— y cada
     * punto se serializa con el MISMO mapeo de la escritura (S2): `accuracy`
     * sale sólo cuando existe, y `recordedAt` viaja intacto — la lectura no
     * escribe nada (S4).
     */
    async list(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.listPoints.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
          query: { date: req.query['date'] },
        });
        // S1: el sobre es `{ date, points }` con los puntos del día, en el
        // orden de la línea de tiempo que puso el repositorio.
        res.status(200).json({
          date: result.date,
          points: result.points.map(toLocationPointResponse),
        });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}

export type LocationController = ReturnType<typeof createLocationController>;
