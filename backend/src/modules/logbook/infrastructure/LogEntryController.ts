/**
 * HU-021/T3 — controlador HTTP de la bitácora (S2, S3).
 *
 * Su único trabajo es traducir `req` a los parámetros del caso de uso —el `:id`
 * del path, `caregiverId` de la sesión y el cuerpo crudo— y la nota al sobre
 * `{ note }`. Las reglas (contenido, fecha, campo desconocido y propiedad)
 * viven en `application/`: acá no se duplica ninguna, así que otro transporte
 * no puede saltearse S4 ni S6.
 *
 * Respuesta de éxito: `201` con el sobre EXACTO del contrato —`note` con `id`,
 * `seniorId`, `date`, `content`, `createdBy` y `createdAt` en ISO-8601 UTC— y
 * sin `timezone`: el día local es el contrato, la zona es metadata interna que
 * HU-022 va a necesitar al leer, no algo que el panel pida. No hay
 * `Location`-ni `warnings`: la bitácora es una escritura pura, y la lectura
 * del día es HU-022, que no existe todavía (S7).
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { CreateLogEntry } from '../application/CreateLogEntry.ts';
import type { LogEntryRecord } from '../domain/logEntry.ts';

export interface LogbookUseCases {
  createLogEntry: CreateLogEntry;
}

/** La nota tal como sale del backend: los seis campos del contrato (S2). */
export interface LogEntryResponse {
  readonly id: string;
  readonly seniorId: string;
  readonly date: string;
  readonly content: string;
  readonly createdBy: string;
  readonly createdAt: string;
}

/** Los campos EXACTOS del recurso: ni uno más, ni uno menos (S2/S3). */
export function toLogEntryResponse(note: LogEntryRecord): LogEntryResponse {
  return {
    id: note.id,
    seniorId: note.seniorId,
    date: note.date,
    content: note.content,
    createdBy: note.createdBy,
    createdAt: note.createdAt.toISOString(),
  };
}

function seniorIdOf(req: Request): string {
  // El router declara ':id'; si viniera vacío es un id malformado y responde el
  // mismo 404 del slice (S5), no un 400 que delate la forma del pedido.
  return typeof req.params['id'] === 'string' ? req.params['id'] : '';
}

function sessionCaregiverId(req: Request): string {
  // S3: el autor sale de la sesión, nunca del cuerpo.
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.id;
}

/**
 * Controlador HTTP del slice logbook: hoy, sólo la creación (S7: no se inventa
 * edición ni retiro de notas — ninguna HU lo pide).
 */
export function createLogEntryController(useCases: LogbookUseCases) {
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente, como el resto del repo.
    async create(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.createLogEntry.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
          body: req.body,
        });
        // S2: el sobre es `{ note }` con los seis campos exactos.
        res.status(201).json({ note: toLogEntryResponse(result.note) });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}

export type LogbookController = ReturnType<typeof createLogEntryController>;
