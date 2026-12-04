/**
 * HU-027/T4 — caso de uso: la purga a 30 días de los puntos de seguimiento
 * (S5, C7, D1).
 *
 * ES un caso de uso, no un demonio dentro del proceso (D1: sin scheduler,
 * sin `setInterval`, sin índice TTL): un job EXPLÍCITO con reloj inyectado
 * que el script `backend/scripts/purge-location-points.mjs` dispara — y un
 * cron externo llama. Idempotente por construcción: dos pasadas con el
 * mismo reloj borran lo mismo, y la segunda responde `0`.
 *
 * El corte es por `capturedAt` — la fecha del CLIENTE, la que escribe la
 * ventana del envío (S3) — y ESTRICTO: un punto capturado EXACTAMENTE
 * `now - 30 días` sobrevive, porque es el mismo borde que hace válido al
 * punto en `RecordLocation` (lo que la ventana acepta, la purga no lo borra
 * en su primera pasada). El número viene del dominio, en UNA sola
 * definición (`locationRetention`): el plazo de la purga y el de la ventana
 * son el mismo plazo por tierra.
 *
 * C8: la ubicación de una alerta SOS NO es un punto de seguimiento. Vive en
 * `sosalerts` y se borra CON la alerta; este caso de uso sólo ve la
 * colección `locationpoints` a través del puerto, así que no tiene forma de
 * tocarla — y el pin del adaptador contra Mongo lo exige (S5).
 */
import type { LocationPointRepositoryPort } from './LocationPointRepositoryPort.ts';
import { LOCATION_RETENTION_MS } from '../domain/locationRetention.ts';

export interface PurgeLocationPointsResult {
  /** La cantidad exacta de puntos borrados en esta pasada. */
  readonly deleted: number;
}

export class PurgeLocationPoints {
  private readonly locationPoints: LocationPointRepositoryPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    locationPoints: LocationPointRepositoryPort;
    clock: { now(): Date };
  }) {
    this.locationPoints = deps.locationPoints;
    this.clock = deps.clock;
  }

  async execute(): Promise<PurgeLocationPointsResult> {
    // S5: UNA lectura del reloj define la pasada entera — el corte es el
    // mismo para decidir y para borrar, y una carrera con un envío NO puede
    // borrar un punto que la otra pasada ya contó (el corte avanza con el
    // tiempo, y el punto nuevo es siempre más reciente que él).
    const now = this.clock.now();
    const cutoff = new Date(now.getTime() - LOCATION_RETENTION_MS);

    // S5/C8: el puerto borra por `capturedAt` estricto sobre TODOS los
    // perfiles y devuelve el conteo exacto — la unidad observable de la
    // purga (un job que no se puede contar no es un job, es humo).
    const deleted = await this.locationPoints.deletePointsCapturedBefore(cutoff);
    return { deleted };
  }
}
