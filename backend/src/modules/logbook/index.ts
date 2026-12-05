/**
 * HU-021, HU-022 — composición del slice logbook.
 *
 * Igual que el resto de los módulos (D6): el punto de montaje recibe los
 * puertos y devuelve los casos de uso armados. La ruta NO se monta acá: la
 * nota es un sub-recurso del perfil, así que `POST /api/seniors/:id/logbook`
 * (y las dos lecturas de HU-022) se declaran en el router del slice `seniors`
 * y no hay un segundo `app.use` para el mismo path.
 */
import { CreateLogEntry } from './application/CreateLogEntry.ts';
import { GetProgress } from './application/GetProgress.ts';
import { ListNotes } from './application/ListNotes.ts';
import type { AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
import type { LogEntryRepositoryPort } from './application/LogEntryRepositoryPort.ts';
import type { RoutineReaderPort } from './application/RoutineReaderPort.ts';
import type { SeniorActorPort } from './application/SeniorActorPort.ts';

export type { AccessibleSenior, AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
export type { LogEntryRepositoryPort } from './application/LogEntryRepositoryPort.ts';
export type { RoutineReaderPort } from './application/RoutineReaderPort.ts';
export type { SeniorActorPort, SeniorActor } from './application/SeniorActorPort.ts';
export type {
  CreateLogEntryCommand,
  CreateLogEntryResponse,
} from './application/CreateLogEntry.ts';
export type {
  GetProgressCommand,
  GetProgressResult,
} from './application/GetProgress.ts';
export type {
  ListNotesCommand,
  ListNotesResult,
} from './application/ListNotes.ts';
export type { LogEntryDocument, LogEntryRecord } from './domain/logEntry.ts';
export type {
  ProgressPeriod,
  ProgressRange,
  ProgressSummary,
} from './domain/progress.ts';
export { CreateLogEntry } from './application/CreateLogEntry.ts';
export { GetProgress } from './application/GetProgress.ts';
export { ListNotes } from './application/ListNotes.ts';
export {
  PROGRESS_PERIODS,
  isProgressPeriod,
  resolvePeriod,
  summarizeProgress,
} from './domain/progress.ts';
export { MAX_LOG_CONTENT_LENGTH } from './domain/logEntry.ts';
export { createLogbookController, toLogEntryResponse } from './infrastructure/LogEntryController.ts';
export type {
  LogbookController,
  LogbookUseCases,
  LogEntryResponse,
} from './infrastructure/LogEntryController.ts';
export { createMongooseLogEntryRepository } from './infrastructure/MongooseLogEntryRepository.ts';

export interface LogbookUseCasesDependencies {
  /** Colección `logentries`; en tests el doble en memoria del arnés. */
  logEntries: LogEntryRepositoryPort;
  /**
   * Autorización de la ESCRITURA por vínculo. En producción lo implementa el
   * slice `seniors` (`createAccessibleSeniorAdapter`), NUNCA este slice:
   * `seniorlinks` es suyo. La MISMA instancia que usa el slice activities: una
   * sola definición de «puede escribir en este perfil».
   */
  accessibleSeniors: AccessibleSeniorPort;
  /**
   * HU-022/S6: autorización de las LECTURAS por RELACIÓN —la sesión `SENIOR`
   * sobre su propio perfil también lee—. En producción lo implementa el MISMO
   * adaptador `createSeniorActorAdapter` que usa activities para la rutina, y
   * el slice seniors nunca es operado por este: es un puerto de sólo lectura.
   */
  seniorActors: SeniorActorPort;
  /**
   * HU-022/S3: la AGENDA del perfil, la misma de la rutina de HU-017 — su
   * adaptador Mongoose decide lo que «aparece en la rutina»: `APPROVED` y no
   * retiradas. El avance no repite esa definición: la reusa.
   */
  routines: RoutineReaderPort;
  /**
   * Reloj del servidor, como en el resto del repo. Cada caso de uso lo lee UNA
   * vez por pedido: fija `createdAt` y resuelve el hoy del perfil con el mismo
   * instante (S3/S6 de HU-021), y en las lecturas de HU-022 resuelve el hoy y
   * vence las ocurrencias con el MISMO instante.
   */
  clock: { now(): Date };
}

export function buildLogbookUseCases(deps: LogbookUseCasesDependencies): {
  createLogEntry: CreateLogEntry;
  listNotes: ListNotes;
  getProgress: GetProgress;
} {
  return {
    createLogEntry: new CreateLogEntry({
      logEntries: deps.logEntries,
      accessibleSeniors: deps.accessibleSeniors,
      clock: deps.clock,
    }),
    listNotes: new ListNotes({
      logEntries: deps.logEntries,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
    getProgress: new GetProgress({
      routines: deps.routines,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
  };
}
