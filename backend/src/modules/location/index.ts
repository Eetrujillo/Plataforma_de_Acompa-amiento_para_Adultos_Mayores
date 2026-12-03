/**
 * HU-027 — composición del slice location.
 *
 * Igual que el resto de los módulos (D6): el punto de montaje recibe los
 * puertos y devuelve el caso de uso armado. La ruta NO se monta acá: el
 * punto es un sub-recurso del perfil, así que `POST /api/seniors/:id/location`
 * se declara en el router del slice `seniors` (junto al SOS) y no hay un
 * segundo `app.use` para el mismo path.
 */
import { RecordLocation } from './application/RecordLocation.ts';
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

export type { LocationPointRepositoryPort };
export type {
  RecordLocationCommand,
  RecordLocationResult,
  SeniorActorPort,
  SeniorActor,
  SeniorActorRelation,
};
export type { LocationPointDocument, LocationPointRecord } from './domain/locationPoint.ts';
export { LOCATION_SENIOR_ONLY_MESSAGE } from './application/locationMessages.ts';
export { createLocationController, toLocationPointResponse } from './infrastructure/LocationController.ts';
export type {
  LocationController,
  LocationPointResponse,
  LocationUseCases,
} from './infrastructure/LocationController.ts';
export { createMongooseLocationPointRepository } from './infrastructure/MongooseLocationPointRepository.ts';

export interface LocationUseCasesDependencies {
  /** Colección `locationpoints`; en tests el doble en memoria del arnés. */
  locationPoints: LocationPointRepositoryPort;
  /**
   * S3: autoridad por RELACIÓN — la ESCRITURA del punto sólo la permite
   * `SENIOR_SELF`. En producción lo implementa el MISMO adaptador
   * `createSeniorActorAdapter` que usan sos, activities y logbook.
   */
  seniorActors: SeniorActorPort;
  /** Reloj del servidor: UNA lectura por pedido sella `recordedAt`. */
  clock: { now(): Date };
}

export function buildLocationUseCases(deps: LocationUseCasesDependencies): {
  recordLocation: RecordLocation;
} {
  return {
    recordLocation: new RecordLocation({
      locationPoints: deps.locationPoints,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
  };
}

// Los símbolos que la composición de `modules/seniors` consume por nombre.
export { RecordLocation };
