/**
 * HU-021/T2 — puerto de persistencia del slice logbook (S1).
 *
 * La bitácora es del slice; la escritura (S2) y las DOS lecturas de HU-022
 * pasan siempre por acá y por su adaptador (T2). El puerto es la ÚNICA cosa
 * que la capa de aplicación conoce de la persistencia (D6), así que los casos
 * de uso (T3) no conocen Mongoose.
 *
 * La escritura es alta pura (S2): `POST` agrega, y dos pedidos iguales son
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

  /**
   * HU-022/S1: las notas del perfil para el DÍA pedido, en orden de
   * `createdAt` ascendente — el orden en que el familiar escribió, que es el
   * de la línea de tiempo. Es la consulta exacta del índice
   * `{ seniorId, date, createdAt }`: perfil + día como TEXTO + sello.
   *
   * El día llega ya validado por el caso de uso (`isCalendarDay`): un día que
   * no existe en el calendario es una lista vacía, no un error.
   */
  listByDay(seniorId: string, date: string): Promise<readonly LogEntryRecord[]>;

}
