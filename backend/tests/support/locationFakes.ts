/**
 * HU-027/T2 — doble en memoria del puerto de persistencia del slice location.
 *
 * Guarda lo que la fábrica `createLocationPoint` produjo y agrega el id,
 * igual que el adaptador Mongoose. Espeja las operaciones del puerto
 * (`create`, `deletePointsCapturedBefore` S5, `deletePointsOfSenior` S4 y la
 * lectura `listByDay` del T4) con contadores para los pines
 * HTTP: ESCRIBIR es agregar (S3) y BORRAR es por el corte de captura, con el
 * conteo de lo que el corte alcanzó (S5). Jamás toca lo que no es suyo: el
 * pin de C8 está sobre el adaptador real, que es quien puede tocar otra
 * colección.
 */
import { randomUUID } from 'node:crypto';

import type {
  LocationConsent,
  LocationConsentPort,
} from '../../src/modules/location/application/LocationConsentPort.ts';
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
  /** HU-027/S4: llamadas a `deletePointsOfSenior` (la revocación). */
  deleteSeniorCalls = 0;
  /** HU-027/T4: llamadas a `listByDay` (la lectura del día); un 400/404 no suma. */
  byDayCalls = 0;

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

  /**
   * HU-027/T4: la lectura del día. Filtra por perfil y por la ventana
   * SEMIABIERTA `[from, to)` de la captura, y ordena por `capturedAt`
   * ASCENDENTE — el mismo criterio que le exige el adaptador real al índice
   * `{ seniorId, capturedAt }` con su sort explícito.
   */
  async listByDay(
    seniorId: string,
    window: { readonly from: Date; readonly to: Date },
  ): Promise<readonly LocationPointRecord[]> {
    this.byDayCalls += 1;
    return this.points
      .filter(
        (point) =>
          point.seniorId === seniorId &&
          point.capturedAt.getTime() >= window.from.getTime() &&
          point.capturedAt.getTime() < window.to.getTime(),
      )
      .sort((left, right) => left.capturedAt.getTime() - right.capturedAt.getTime());
  }

  /**
   * HU-027/S4: borra TODOS los puntos del perfil, sin mirar la fecha — la
   * revocación del consentimiento elimina el dato porque su finalidad
   * desapareció, no porque venció la retención (S5). Devuelve el conteo
   * exacto y jamás toca los puntos de otro perfil.
   */
  async deletePointsOfSenior(seniorId: string): Promise<number> {
    this.deleteSeniorCalls += 1;
    const remaining = this.points.filter((point) => point.seniorId !== seniorId);
    const removed = this.points.length - remaining.length;
    this.points.length = 0;
    this.points.push(...remaining);
    return removed;
  }
}

/**
 * HU-027/T3 — doble en memoria del puerto de consentimiento de ubicación del
 * slice location. En producción vive en el documento `User` del perfil (S4);
 * el espejo es el Map por perfil con contadores para los pines HTTP: la
 * idempotencia la decide el CASO DE USO leyendo antes de escribir, así que
 * el doble escribe exactamente lo que el caso de uso le pide.
 */
export class InMemoryLocationConsentStore implements LocationConsentPort {
  /** Perfil → consentimiento tal como quedó guardado (null si nunca se otorgó). */
  readonly consents = new Map<string, LocationConsent>();
  /** Llamadas a `findConsent` (incluso las que devuelven `null`). */
  findCalls = 0;
  /** Llamadas a `grant`; una idempotencia real no suma ninguna. */
  grantCalls = 0;
  /** Llamadas a `revoke`; una idempotencia real no suma ninguna. */
  revokeCalls = 0;

  async findConsent(seniorId: string): Promise<LocationConsent | null> {
    this.findCalls += 1;
    return this.consents.get(seniorId) ?? null;
  }

  async grant(seniorId: string, grantedAt: Date): Promise<LocationConsent> {
    this.grantCalls += 1;
    // Otorgar es la transición COMPLETA: `grantedAt` nuevo y `revokedAt`
    // limpio — reotorgar después de una revocación no revive la nada.
    const granted: LocationConsent = { grantedAt, revokedAt: null };
    this.consents.set(seniorId, granted);
    return granted;
  }

  async revoke(seniorId: string, revokedAt: Date): Promise<LocationConsent> {
    this.revokeCalls += 1;
    // La revocación NO pierde el `grantedAt`: el momento del consentimiento
    // es historia (S4), aunque viva revocado.
    const previous = this.consents.get(seniorId);
    const revoked: LocationConsent = {
      grantedAt: previous?.grantedAt ?? null,
      revokedAt,
    };
    this.consents.set(seniorId, revoked);
    return revoked;
  }
}
