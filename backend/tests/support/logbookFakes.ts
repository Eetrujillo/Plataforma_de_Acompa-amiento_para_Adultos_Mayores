/**
 * HU-021/T3, HU-022/T2 — doble en memoria del puerto de persistencia del slice
 * logbook.
 *
 * Guarda lo que la fábrica `createLogEntry` produjo (fecha como texto,
 * snapshot de zona, contenido ya normalizado y createdAt del reloj) y agrega
 * el id, igual que el adaptador Mongoose. El documento guardado es la forma
 * exacta que el controlador serializa. Y espeja también las DOS lecturas de
 * HU-022 (`listByDay`), con contadores para los pines HTTP.
 */
import { randomUUID } from 'node:crypto';

import type { LogEntryRepositoryPort } from '../../src/modules/logbook/application/LogEntryRepositoryPort.ts';
import type { LogEntryDocument, LogEntryRecord } from '../../src/modules/logbook/domain/logEntry.ts';

/** Id con la forma de los ObjectId de Mongo (24 hex), como el adaptador real. */
function fakeObjectIdHex(): string {
  return randomUUID().replace(/-/g, '').slice(0, 24);
}

/** Doble del repositorio de notas: acumula lo que el caso de uso creó. */
export class InMemoryLogEntryRepository implements LogEntryRepositoryPort {
  /** Las notas persistidas, en el orden en que se crearon. */
  readonly entries: LogEntryRecord[] = [];
  /** Llamadas a `create`; un 400/404 del caso de uso no suma ninguna. */
  createCalls = 0;
  /** HU-022/S1: lecturas por día; un 400 de forma no llega hasta acá. */
  byDayCalls = 0;
  /** HU-022 (T2): lecturas de rango; tampoco un 400 de forma. */

  async create(entry: LogEntryDocument): Promise<LogEntryRecord> {
    this.createCalls += 1;
    const record: LogEntryRecord = { id: fakeObjectIdHex(), ...entry };
    this.entries.push(record);
    return record;
  }

  /**
   * HU-022/S1: espeja la consulta del adaptador real —perfil + día como texto—
   * y su orden por `createdAt` ascendente. El criterio es el del índice
   * `{ seniorId, date, createdAt }`; el filtro REAL contra Mongo se pinea en
   * `logEntryReads.mongo.test.ts`.
   */
  async listByDay(seniorId: string, date: string): Promise<readonly LogEntryRecord[]> {
    this.byDayCalls += 1;
    return this.entries
      .filter((entry) => entry.seniorId === seniorId && entry.date === date)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  }

  /** Helper de test: estado observable del registro por su id. */
  byId(id: string): LogEntryRecord | undefined {
    return this.entries.find((entry) => entry.id === id);
  }
}
