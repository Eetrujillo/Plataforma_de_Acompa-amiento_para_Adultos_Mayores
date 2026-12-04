/**
 * HU-024 — composición del slice sos.
 *
 * Igual que el resto de los módulos (D6): el punto de montaje recibe los
 * puertos y devuelve los casos de uso armados. La ruta NO se monta acá: la
 * alerta es un sub-recurso del perfil, así que `POST /api/seniors/:id/sos` y
 * `GET /api/seniors/:id/sos` se declaran en el router del slice `seniors` y no
 * hay un segundo `app.use` para el mismo path.
 */
import { GetOpenSos } from './application/GetOpenSos.ts';
import { AttendSos } from './application/AttendSos.ts';
import { ReportSos } from './application/ReportSos.ts';
import type { SeniorActorPort } from './application/SeniorActorPort.ts';
import type { SosAlertRepositoryPort } from './application/SosAlertRepositoryPort.ts';
import type { DeviceHeartbeatPort } from '../device/application/DeviceHeartbeatPort.ts';

export type { SosAlertRepositoryPort } from './application/SosAlertRepositoryPort.ts';
export type { SeniorActorPort, SeniorActor } from './application/SeniorActorPort.ts';
export type {
  GetOpenSosCommand,
  GetOpenSosResult,
} from './application/GetOpenSos.ts';
export type {
  AttendSosCommand,
  AttendSosResult,
} from './application/AttendSos.ts';
export type {
  ReportSosCommand,
  ReportSosResult,
} from './application/ReportSos.ts';
export type { SosAlertDocument, SosAlertRecord } from './domain/sosAlert.ts';
export type { SosEvent, SosEventKind, SosNotifierPort } from './application/SosNotifierPort.ts';
export type { SeniorSosAudiencePort } from './application/SeniorSosAudiencePort.ts';
export {
  SOS_EVENT,
  DEVICE_EVENT,
  createSosRealtime,
  userRoom,
} from './infrastructure/SosRealtime.ts';
export type { SosRealtime } from './infrastructure/SosRealtime.ts';
export { createSafeSosNotifier } from './infrastructure/SafeSosNotifier.ts';
export {
  SOS_ACTIVATED_AT_FUTURE_SKEW_SECONDS,
  SOS_ACTIVATED_AT_MAX_AGE_HOURS,
  SOS_STATUS_ACTIVE,
  SOS_STATUS_ATTENDED,
  createSosAlert,
  isActivationInstant,
  isWithinActivationWindow,
  isValidActivatedAt,
  planActivatedAtMove,
} from './domain/sosAlert.ts';
export {
  INVALID_ACTIVATED_AT_MESSAGE,
  INVALID_BODY_MESSAGE,
  SOS_SENIOR_ONLY_MESSAGE,
} from './application/sosMessages.ts';
export { createSosController, toSosAlertResponse } from './infrastructure/SosController.ts';
export type { SosAlertResponse, SosController, SosUseCases } from './infrastructure/SosController.ts';
export { createMongooseSosAlertRepository } from './infrastructure/MongooseSosAlertRepository.ts';
export { invalidActivatedAtError, invalidBodyError } from './application/sosMessages.ts';

export interface SosUseCasesDependencies {
  /** Colección `sosalerts`; en tests el doble en memoria del arnés. */
  sosAlerts: SosAlertRepositoryPort;
  /**
   * S2: autoridad por RELACIÓN — la ESCRITURA sólo la permite `SENIOR_SELF`
   * y la LECTURA (S5) las abre todas. En producción lo implementa el MISMO
   * adaptador `createSeniorActorAdapter` que usan activities y logbook, y el
   * slice seniors nunca es operado por este: es un puerto de sólo lectura.
   */
  seniorActors: SeniorActorPort;
  /**
   * HU-028/S1: el latido del dispositivo — OBLIGATORIO en la composición
   * del slice (el SOS que sale bien lo escribe). En producción es
   * `createMongooseDeviceHeartbeatAdapter(logger)` del slice device.
   */
  deviceHeartbeat: DeviceHeartbeatPort;
  /**
   * Reloj del servidor, como en el resto del repo. El caso de uso de la
   * escritura lo lee UNA vez por pedido: sella `reportedAt` y da el
   * `activatedAt` por defecto con el mismo instante (S3).
   */
  clock: { now(): Date };
}

export function buildSosUseCases(deps: SosUseCasesDependencies): {
  reportSos: ReportSos;
  getOpenSos: GetOpenSos;
  attendSos: AttendSos;
} {
  return {
    reportSos: new ReportSos({
      sosAlerts: deps.sosAlerts,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
      deviceHeartbeat: deps.deviceHeartbeat,
    }),
    getOpenSos: new GetOpenSos({
      sosAlerts: deps.sosAlerts,
      seniorActors: deps.seniorActors,
    }),
    // HU-026/S2: el «Atendida» reusa los MISMOS tres puertos: la autoridad por
    // relación y el reloj del servidor, sin una pieza nueva que mantener.
    attendSos: new AttendSos({
      sosAlerts: deps.sosAlerts,
      seniorActors: deps.seniorActors,
      clock: deps.clock,
    }),
  };
}

// Los símbolos que la composición de `modules/seniors` consume por nombre.
export { AttendSos, GetOpenSos, ReportSos };
