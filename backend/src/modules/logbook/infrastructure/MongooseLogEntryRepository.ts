import { LogEntryModel } from '../../../shared/models/LogEntry.ts';
import type { LogEntryDocument, LogEntryRecord } from '../domain/logEntry.ts';
import type { LogEntryRepositoryPort } from '../application/LogEntryRepositoryPort.ts';

/** Documento leído de la colección `logentries` con la forma que el mapeo necesita. */
interface PersistedLogEntry {
  _id: { toString(): string };
  seniorId: { toString(): string };
  date: string;
  timezone: string;
  content: string;
  createdBy: { toString(): string };
  createdAt: Date;
}

/** La forma de un ObjectId como texto; lo que no la cumple no se consulta. */
const HEX_OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/**
 * Lo que se escribe en la colección: los campos del dominio, campo por campo.
 * El `createdAt` va EXPLÍCITO —lo fijó el reloj del caso de uso, no el
 * `timestamps` del modelo, que no existe—, y no hay ningún campo opcional que
 * completar en este documento (S7: una nota no se edita ni se retira).
 */
function toPersisted(entry: LogEntryDocument) {
  return {
    seniorId: entry.seniorId,
    date: entry.date,
    timezone: entry.timezone,
    content: entry.content,
    createdBy: entry.createdBy,
    createdAt: entry.createdAt,
  };
}

/**
 * El mapeo de vuelta es field-à-field: el `id` vuelve como texto y los
 * ObjectId del perfil y del autor vuelven como texto, igual que en todos los
 * adaptadores del repo.
 */
function mapLogEntry(doc: PersistedLogEntry): LogEntryRecord {
  return {
    id: doc._id.toString(),
    seniorId: doc.seniorId.toString(),
    date: doc.date,
    timezone: doc.timezone,
    content: doc.content,
    createdBy: doc.createdBy.toString(),
    createdAt: doc.createdAt,
  };
}

/**
 * Adaptador Mongoose del slice logbook (colección `logentries`, S1).
 *
 * `createdAt` se escribe explícito porque lo fija el reloj del dominio, no el
 * `timestamps` del modelo —que el modelo no tiene, y eso está pineado en
 * `logEntryRepository.mongo.test.ts`—: así el alta es determinista en los pines
 * y un pedido no crea la nota y la sella con dos relojes.
 */
export function createMongooseLogEntryRepository(): LogEntryRepositoryPort {
  return {
    async create(entry: LogEntryDocument): Promise<LogEntryRecord> {
      const created = await LogEntryModel.create(toPersisted(entry));
      return mapLogEntry(created.toObject() as PersistedLogEntry);
    },
  };
}

/** Exportado para los futuros lectores de la colección (HU-022) y como util interna. */
export const LOG_ENTRY_ID_PATTERN = HEX_OBJECT_ID;
