/**
 * HU-021/T3 — controlador HTTP de la bitácora (S2, S3).
 * HU-022/T3 — las dos lecturas (S1, S2, S6).
 *
 * Su único trabajo es traducir `req` a los parámetros de los casos de uso —el
 * `:id` del path, el actor de la sesión, el cuerpo crudo y la query— y el
 * resultado al sobre `{ note }` del alta, al `{ date, notes }` de la lectura
 * del día o al `{ period, from, to, summary }` del avance. Las reglas
 * (contenido, fecha, campo desconocido, propiedad y forma de la query) viven
 * en `application/`: acá no se duplica ninguna, así que otro transporte no
 * puede saltearse S4 ni S6.
 *
 * Respuestas: `201` en el alta con el sobre EXACTO del contrato —`note` con
 * `id`, `seniorId`, `date`, `content`, `createdBy` y `createdAt` en ISO-8601
 * UTC, sin `timezone`— y `200` en las dos lecturas con los sobres de sus
 * contratos, cada nota serializada con el MISMO mapeo del alta (S1). No hay
 * `Location` ni `warnings`: la bitácora es una escritura pura, y las dos
 * lecturas nada escriben.
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { CreateLogEntry } from '../application/CreateLogEntry.ts';
import type { GetProgress } from '../application/GetProgress.ts';
import type { ListNotes } from '../application/ListNotes.ts';
import type { LogEntryRecord } from '../domain/logEntry.ts';

export interface LogbookUseCases {
  createLogEntry: CreateLogEntry;
  /** HU-022/S1: el `GET` del perfil; las notas de UN día local, en orden. */
  listNotes: ListNotes;
  /** HU-022/S2: el `GET` del perfil; el avance de day|week|month en UNA ruta. */
  getProgress: GetProgress;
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

function sessionActorId(req: Request): string {
  // S3: el autor sale de la sesión, nunca del cuerpo.
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.id;
}

/**
 * HU-022/S6: el rol del actor, también de la sesión — el guard de la ruta de
 * lectura ya dejó pasar `CAREGIVER` y `SENIOR`; acá no se vuelve a decidir el
 * rol, se informa al caso de uso para que el puerto resuelva la RELACIÓN con
 * el perfil.
 */
function sessionRole(req: Request): string {
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.role;
}

/**
 * Controlador HTTP del slice logbook: la creación (HU-021) y las dos lecturas
 * de HU-022. NO se inventa edición ni retiro de notas (S8 de HU-022 y S8 de
 * HU-021 siguen vigentes: ninguna HU lo pide).
 */
export function createLogbookController(useCases: LogbookUseCases) {
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente, como el resto del repo.
    async create(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.createLogEntry.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionActorId(req),
          body: req.body,
        });
        // S2: el sobre es `{ note }` con los seis campos exactos.
        res.status(201).json({ note: toLogEntryResponse(result.note) });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-022/S1: las notas del día. El `date` sale de la query SIN normalizar:
    // la forma la juzga el caso de uso, que es el único que conoce el código
    // del contrato. El sobre es `{ date, notes }` —con el día que se devolvió,
    // sea el pedido o el hoy del perfil— y cada nota se serializa con el MISMO
    // mapeo del alta (S1).
    async list(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.listNotes.execute({
          seniorId: seniorIdOf(req),
          actorId: sessionActorId(req),
          actorRole: sessionRole(req),
          query: { date: req.query['date'] },
        });
        res.status(200).json({
          date: result.date,
          notes: result.notes.map(toLogEntryResponse),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-022/S2: el avance, una sola ruta para day|week|month. El `date` y el
    // `period` salen de la query SIN normalizar: la enumeración cerrada y la
    // forma del día las juzga el caso de uso, y el sobre incluye los rangos
    // `from`/`to` que EL SERVIDOR calculó (S5), que el cliente no repite.
    async progress(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.getProgress.execute({
          seniorId: seniorIdOf(req),
          actorId: sessionActorId(req),
          actorRole: sessionRole(req),
          query: { period: req.query['period'], date: req.query['date'] },
        });
        res.status(200).json({
          period: result.period,
          from: result.from,
          to: result.to,
          summary: result.summary,
        });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}

export type LogbookController = ReturnType<typeof createLogbookController>;
