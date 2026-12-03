/**
 * HU-021/T2 — puerto de persistencia del slice logbook (S1).
 *
 * La bitácora es del slice; la escritura —y la futura lectura del día de
 * HU-022, que usa la misma colección— pasa siempre por acá y por el script
 * del adaptador (T2). El puerto es la ÚNICA cosa que la capa de aplicación
 * conoce de la persistencia (D6), así que el caso de uso (T3) no
 * conoce Mongoose.
 *
 * Hoy la escritura es alta pura (S2): `POST` agrega, y dos pedidos iguales son
 * dos notas distintas. No hay actualizar, retirar ni borrar (S7): si aparece,
 * será su propia HU con la regla de retiro suave de `soft-delete`.
 */
import type { LogEntryDocument, LogEntryRecord } from '../domain/logEntry.ts';

export interface LogEntryRepositoryPort {
  /**
   * S1/S2: guarda el documento que la fábrica produjo y le agrega el `id` de la
   * persistencia. El resto del documento no se toca: lo que la fábrica decidió
   * es lo que queda guardado.
   */
  create(entry: LogEntryDocument): Promise<LogEntryRecord>;
}
