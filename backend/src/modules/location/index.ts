/**
 * HU-027 — composición del slice location.
 *
 * Igual que el resto de los módulos (D6): el punto de montaje recibe los
 * puertos y devuelve el caso de uso armado. La ruta NO se monta acá: el
 * punto es un sub-recurso del perfil, así que `POST /api/seniors/:id/location`
 * se declara en el router del slice `seniors` (junto al SOS) y no hay un
 * segundo `app.use` para el mismo path.
 */
import { GrantLocationConsent } from './application/GrantLocationConsent.ts';
import type {
  GrantLocationConsentCommand,
  GrantLocationConsentResult,
} from './application/GrantLocationConsent.ts';
import { RevokeLocationConsent } from './application/RevokeLocationConsent.ts';
import type {
  RevokeLocationConsentCommand,
  RevokeLocationConsentResult,
} from './application/RevokeLocationConsent.ts';
import { ListPoints } from './application/ListPoints.ts';
import type {
  ListPointsCommand,
  ListPointsResult,
} from './application/ListPoints.ts';
import { PurgeLocationPoints } from './application/PurgeLocationPoints.ts';
import type { PurgeLocationPointsResult } from './application/PurgeLocationPoints.ts';
import { RecordLocation } from './application/RecordLocation.ts';
import type { LocationConsentPort } from './application/LocationConsentPort.ts';
import type { LocationPointRepositoryPort } from './application/LocationPointRepositoryPort.ts';
import type {
  RecordLocationCommand,
  RecordLocationResult,
} from './application/RecordLocation.ts';
import type {
  SeniorActor,
  SeniorActorPort,
  SeniorActorRelation,
} from './application/SeniorActorPort.ts';
import type { DeviceHeartbeatPort } from '../device/application/DeviceHeartbeatPort.ts';

export type { LocationConsentPort, LocationConsent } from './application/LocationConsentPort.ts';
export type { LocationPointRepositoryPort };
export type {
  RecordLocationCommand,
  RecordLocationResult,
  SeniorActorPort,
  SeniorActor,
  SeniorActorRelation,
};
export type { ListPointsCommand, ListPointsResult };
export type {
  GrantLocationConsentCommand,
  GrantLocationConsentResult,
  RevokeLocationConsentCommand,
  RevokeLocationConsentResult,
  PurgeLocationPointsResult,
};
export type { LocationPointDocument, LocationPointRecord } from './domain/locationPoint.ts';
export { LOCATION_SENIOR_ONLY_MESSAGE, LOCATION_CONSENT_REQUIRED_MESSAGE } from './application/locationMessages.ts';
export { LOCATION_RETENTION_DAYS, LOCATION_RETENTION_MS } from './domain/locationRetention.ts';
export { createLocationController, toLocationPointResponse } from './infrastructure/LocationController.ts';
export type {
  LocationController,
  LocationPointResponse,
  LocationUseCases,
} from './infrastructure/LocationController.ts';
export { createMongooseLocationPointRepository } from './infrastructure/MongooseLocationPointRepository.ts';
export { createSeniorLocationConsentAdapter } from './infrastructure/SeniorLocationConsentAdapter.ts';

export interface LocationUseCasesDependencies {
  /** Colección `locationpoints`; en tests el doble en memoria del arnés. */
  locationPoints: LocationPointRepositoryPort;
  /**
   * HU-027/S4 (T3): el consentimiento de ubicación del perfil. **Puerto
   * OBLIGATORIO**, como `locationPoints`: en producción es
   * `createSeniorLocationConsentAdapter()` (colección `users`) y se
   * instancia en el composition root. Una composición sin él no puede
   * otorgar ni revocar consentimiento, ni bloquear el punto sin consentimiento.
   */
  consents: LocationConsentPort;
  /**
   * S3: autoridad por RELACIÓN — la ESCRITURA del punto sólo la permite
   * `SENIOR_SELF`. En producción lo implementa el MISMO adaptador
   * `createSeniorActorAdapter` que usan sos, activities y logbook.
   */
  seniorActors: SeniorActorPort;
  /** Reloj del servidor: UNA lectura por pedido sella `recordedAt`. */
  clock: { now(): Date };
  /**
   * HU-028/S1: el latido del dispositivo — OBLIGATORIO en la composición
   * del slice (el punto del teléfono lo escribe). En producción es
   * `createMongooseDeviceHeartbeatAdapter(logger)` del slice device.
   */
  deviceHeartbeat: DeviceHeartbeatPort;
}

export function buildLocationUseCases(deps: LocationUseCasesDependencies): {
  recordLocation: RecordLocation;
  grantLocationConsent: GrantLocationConsent;
  revokeLocationConsent: RevokeLocationConsent;
  listPoints: ListPoints;
} {
  // S3/S4: los TRES casos de uso de ESCRITURA comparten la MISMA autoridad
  // (`seniorActors`) y el MISMO reloj; el punto y la revocación comparten el
  // mismo repositorio de puntos (ésta borra, aquél escribe).
  return {
    recordLocation: new RecordLocation({
      locationPoints: deps.locationPoints,
      consents: deps.consents,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
      deviceHeartbeat: deps.deviceHeartbeat,
    }),
    grantLocationConsent: new GrantLocationConsent({
      consents: deps.consents,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
    revokeLocationConsent: new RevokeLocationConsent({
      consents: deps.consents,
      locationPoints: deps.locationPoints,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
    // HU-027/T4 (S1-S6): la lectura del día. La MISMA autoridad por
    // RELACIÓN y el MISMO repositorio de puntos — y NADA más: la lectura no
    // consulta el consentimiento (S5, el consentimiento gobierna la
    // captura), no escribe (S4) y comparte el reloj para el hoy del perfil.
    listPoints: new ListPoints({
      locationPoints: deps.locationPoints,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
  };
}

// El caso de uso de la purga (S5/D1) NO va en el router: no hay ruta HTTP de
// la purga — la dispara el script `backend/scripts/purge-location-points.mjs`
// con un cron externo. Va exportado por encima para su composición futura.
export { PurgeLocationPoints, RecordLocation };

/**
 * Fábrica de la purga, la MISMA pieza que el script replica sobre el driver:
 * el caso de uso queda armable por cualquier host interno (tests incluidos)
 * con reloj inyectado (D1: el proceso no schedulea, pero el código sí queda
 * en el slice).
 */
export function buildPurgeLocationUseCases(deps: {
  locationPoints: LocationPointRepositoryPort;
  clock: { now(): Date };
}): { purgeLocationPoints: PurgeLocationPoints } {
  return { purgeLocationPoints: new PurgeLocationPoints(deps) };
}
