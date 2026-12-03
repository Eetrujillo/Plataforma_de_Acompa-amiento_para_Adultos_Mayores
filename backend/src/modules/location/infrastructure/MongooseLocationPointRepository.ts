import { LocationPointModel } from '../../../shared/models/LocationPoint.ts';
import type { LocationPointDocument, LocationPointRecord } from '../domain/locationPoint.ts';
import type { LocationPointRepositoryPort } from '../application/LocationPointRepositoryPort.ts';

/** Documento leído de la colección `locationpoints` con la forma que el mapeo necesita. */
interface PersistedLocationPoint {
  _id: { toString(): string };
  seniorId: { toString(): string };
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt: Date;
  recordedAt: Date;
}

/**
 * Lo que se escribe en la colección: los campos del dominio, campo por
 * campo. Los dos instantes van EXPLÍCITOS —los fijaron el cliente y el
 * reloj del caso de uso, no el `timestamps` del modelo, que no existe—, y
 * `accuracy` entra sólo si el punto la trae: el mapeo no inventa
 * precisiones.
 */
function toPersisted(point: LocationPointDocument): Record<string, unknown> {
  const base: Record<string, unknown> = {
    seniorId: point.seniorId,
    lat: point.lat,
    lng: point.lng,
    capturedAt: point.capturedAt,
    recordedAt: point.recordedAt,
  };
  if (point.accuracy === undefined) return base;
  return { ...base, accuracy: point.accuracy };
}

/**
 * El mapeo de vuelta es field-à-field: el `id` y el ObjectId del perfil
 * vuelven como texto, igual que en todos los adaptadores del repo.
 * `accuracy` sale sólo cuando el documento la tiene (S2: el JSON no inventa
 * claves que la base no tiene).
 */
function mapLocationPoint(doc: PersistedLocationPoint): LocationPointRecord {
  const mapped: LocationPointRecord = {
    id: doc._id.toString(),
    seniorId: doc.seniorId.toString(),
    lat: doc.lat,
    lng: doc.lng,
    capturedAt: doc.capturedAt,
    recordedAt: doc.recordedAt,
  };
  if (doc.accuracy === undefined) return mapped;
  return { ...mapped, accuracy: doc.accuracy };
}

/**
 * Adaptador Mongoose del slice location (colección `locationpoints`, S2).
 *
 * ESCRIBIR (`create`) es agregar: la escritura es un `insertOne`, el resto
 * del documento no se toca y la actualización no existe — el rastreo es
 * historia (S3). BORRAR (`deletePointsCapturedBefore`) es el corte de la
 * retención: por `capturedAt`, estricto (`$lt`), y con el conteo exacto que
 * la purga (S5) y la revocación (S4, T3) reportan.
 *
 * C8: este adaptador toca EXACTAMENTE la colección `locationpoints` —
 * jamás `sosalerts`: la ubicación de una alerta no es un punto de
 * seguimiento, vive con ella y se borra con ella.
 */
export function createMongooseLocationPointRepository(): LocationPointRepositoryPort {
  return {
    // S3: un punto nuevo por envío. Sin carrera posible (nada es único),
    // así que el puerto no devuelve `null`: la inserción es la historia.
    async create(point: LocationPointDocument): Promise<LocationPointRecord> {
      const created = await LocationPointModel.create(toPersisted(point));
      return mapLocationPoint(created.toObject() as PersistedLocationPoint);
    },

    // S5/C8: los puntos capturados EXACTAMENTE en el corte no borran
    // (`$lt` estricto) — el corte avanza con el tiempo y cada punto sale
    // cuando su captura lo alcanza. El conteo es el exacto del motor.
    async deletePointsCapturedBefore(cutoff: Date): Promise<number> {
      const result = await LocationPointModel.deleteMany({
        capturedAt: { $lt: cutoff },
      });
      return result.deletedCount ?? 0;
    },
  };
}
