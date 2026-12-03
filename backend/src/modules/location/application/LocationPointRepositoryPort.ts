/**
 * HU-027/T2 — puerto de persistencia del slice location (S2, S5/C7).
 *
 * Los puntos de seguimiento viven en su propia colección
 * (`locationpoints`); la escritura (S3) y la futura purga/revocación pasan
 * siempre por acá y por su adaptador. El puerto es la ÚNICA cosa que la
 * capa de aplicación conoce de la persistencia, así que el caso de uso no
 * conoce Mongoose.
 *
 * ESCRIBIR es agregar (S3): un punto de seguimiento es historia, nunca un
 * update — dos envíos guardan dos puntos. BORRAR es por fecha de CAPTURA
 * (S5/C8): lo que venció la retención sale, y lo que el corte no alcanza
 * queda.
 */
import type { LocationPointDocument, LocationPointRecord } from '../domain/locationPoint.ts';

export interface LocationPointRepositoryPort {
  /**
   * S3: guarda el punto que la fábrica produjo y le agrega el `id` de la
   * persistencia. Agregar en todo sentido: el resto del documento no se
   * toca, y un segundo envío es un documento nuevo (el rastreo nunca
   * actualiza).
   */
  create(point: LocationPointDocument): Promise<LocationPointRecord>;

  /**
   * S5/C8: borra los puntos capturados estrictamente ANTES del corte y
   * devuelve cuántos borró. El corte es por `capturedAt` (la fecha del
   * cliente) y sobre TODOS los perfiles — es la unidad de la purga de la
   * retención —; el corte por perfil lo compone el caso de uso que lo
   * invoca (HU-027/S4, T3). Jamás toca `sosalerts`: la ubicación de una
   * alerta no es un punto de seguimiento (C8), la pinea el adaptador contra
   * Mongo.
   */
  deletePointsCapturedBefore(cutoff: Date): Promise<number>;
}
