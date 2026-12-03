/**
 * HU-021 — composición del slice logbook.
 *
 * Igual que el resto de los módulos (D6): el punto de montaje recibe los
 * puertos y devuelve los casos de uso armados. La ruta NO se monta acá: la
 * nota es un sub-recurso del perfil, así que `POST /api/seniors/:id/logbook`
 * se declara en el router del slice `seniors` y no hay un segundo `app.use`
 * para el mismo path.
 */
import { CreateLogEntry } from './application/CreateLogEntry.ts';
import type { AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
import type { LogEntryRepositoryPort } from './application/LogEntryRepositoryPort.ts';

export type { AccessibleSenior, AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
export type { LogEntryRepositoryPort } from './application/LogEntryRepositoryPort.ts';
export type {
  CreateLogEntryCommand,
  CreateLogEntryResponse,
} from './application/CreateLogEntry.ts';
export type { LogEntryDocument, LogEntryRecord } from './domain/logEntry.ts';
export { CreateLogEntry } from './application/CreateLogEntry.ts';
export { MAX_LOG_CONTENT_LENGTH } from './domain/logEntry.ts';
export { createLogEntryController, toLogEntryResponse } from './infrastructure/LogEntryController.ts';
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
   * Autorización por vínculo. En producción lo implementa el slice `seniors`
   * (`createAccessibleSeniorAdapter`), NUNCA este slice: `seniorlinks` es suyo.
   * La MISMA instancia que usa el slice activities: una sola definición de
   * «puede escribir en este perfil».
   */
  accessibleSeniors: AccessibleSeniorPort;
  /**
   * Reloj del servidor, como en el resto del repo. El caso de uso lo lee UNA
   * vez por pedido: fija `createdAt` y resuelve el hoy del perfil con el mismo
   * instante (S3/S6).
   */
  clock: { now(): Date };
}

export function buildLogbookUseCases(deps: LogbookUseCasesDependencies): {
  createLogEntry: CreateLogEntry;
} {
  return {
    createLogEntry: new CreateLogEntry({
      logEntries: deps.logEntries,
      accessibleSeniors: deps.accessibleSeniors,
      clock: deps.clock,
    }),
  };
}
