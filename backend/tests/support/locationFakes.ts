/**
 * HU-027/T2 — doble en memoria del puerto de persistencia del slice location.
 *
 * Guarda lo que la fábrica `createLocationPoint` produjo y agrega el id,
 * igual que el adaptador Mongoose. Espeja las DOS operaciones del puerto
 * (`create`, `deletePointsCapturedBefore`) con contadores para los pines
 * HTTP: ESCRIBIR es agregar (S3) y BORRAR es por el corte de captura, con el
 * conteo de lo que el corte alcanzó (S5). Jamás toca lo que no es suyo: el
 * pin de C8 está sobre el adaptador real, que es quien puede tocar otra
 * colección.
 */
import { randomUUID } from 'node:crypto';

import type { LocationPointRepositoryPort } from '../../src/modules/location/application/LocationPointRepositoryPort.ts';
import type {
  LocationPointDocument,
  LocationPointRecord,
} from '../../src/modules/location/domain/locationPoint.ts';

/** Id con la forma de los ObjectId de Mongo (24 hex), como el adaptador real. */
function fakeObjectIdHex(): string {
  return randomUUID().replace(/-/g, '').slice(0, 24);
}

export class InMemoryLocationPointRepository implements LocationPointRepositoryPort {
  /** Los puntos persistidos, en el orden en que se crearon. */
  readonly points: LocationPointRecord[] = [];
  /** Llamadas a `create`; un 400/403/404 del caso de uso no suma ninguna. */
  createCalls = 0;
  /** Llamadas a `deletePointsCapturedBefore`. */
  deleteCalls = 0;

  async create(point: LocationPointDocument): Promise<LocationPointRecord> {
    this.createCalls += 1;
    const record: LocationPointRecord = { id: fakeObjectIdHex(), ...point };
    this.points.push(record);
    return record;
  }

  async deletePointsCapturedBefore(cutoff: Date): Promise<number> {
    this.deleteCalls += 1;
    const remaining = this.points.filter(
      // El corte es estricto: un punto capturado EXACTAMENTE en el corte no
      // borra — igual que el `$lt` del adaptador real.
      (point) => point.capturedAt.getTime() >= cutoff.getTime(),
    );
    const removed = this.points.length - remaining.length;
    // Reemplazo in-place: conservan el orden en que se crearon.
    this.points.length = 0;
    this.points.push(...remaining);
    return removed;
  }
}
