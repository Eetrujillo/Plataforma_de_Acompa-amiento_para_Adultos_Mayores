/**
 * HU-028 — composición del slice device.
 *
 * El slice NO monta rutas: el latido lo escriben los slices que reciben la
 * actividad del teléfono (`sos` y `location`, por inyección del puerto) y el
 * detector se dispara desde el composition root. Lo único de acá es la
 * composición de los puertos y la re-exportación del contrato para el resto
 * de los módulos.
 */
import { NotifySilentDevices } from './application/NotifySilentDevices.ts';
import type { DeviceHeartbeatPort } from './application/DeviceHeartbeatPort.ts';
import type { DevicePushNotifierPort } from './application/DevicePushNotifierPort.ts';
import type { DeviceRealtimeNotifierPort } from './application/DeviceRealtimeNotifierPort.ts';

export {
  DEVICE_SILENCE_ALERT_MINUTES,
  silenceThresholdMs,
} from './domain/deviceSilence.ts';
export type {
  DeviceHeartbeatPort,
  SilentDevice,
} from './application/DeviceHeartbeatPort.ts';
export type {
  DevicePushNotifierPort,
  DisconnectionNotice,
} from './application/DevicePushNotifierPort.ts';
export type {
  DeviceDisconnectionEvent,
  DeviceRealtimeNotifierPort,
} from './application/DeviceRealtimeNotifierPort.ts';
export type { NotifySilentDevicesResult } from './application/NotifySilentDevices.ts';
export { createMongooseDeviceHeartbeatAdapter } from './infrastructure/MongooseDeviceHeartbeat.ts';
export { createConsolePushNotifier } from './infrastructure/ConsolePushNotifier.ts';

/** Lo que el composition root compone y el job del detector consume. */
export interface DeviceUseCases {
  notifySilentDevices: NotifySilentDevices;
}

export interface DeviceUseCasesDependencies {
  /** El latido del perfil, en producción el adaptador Mongoose de `users`. */
  heartbeats: DeviceHeartbeatPort;
  /** S4: el push, en producción el canal console (D-pu). */
  push: DevicePushNotifierPort;
  /** S4: el evento realtime, en producción el adaptador del canal de HU-026. */
  realtime: DeviceRealtimeNotifierPort;
  clock: { now(): Date };
}

export function buildDeviceUseCases(deps: DeviceUseCasesDependencies): DeviceUseCases {
  return {
    notifySilentDevices: new NotifySilentDevices({
      heartbeats: deps.heartbeats,
      push: deps.push,
      realtime: deps.realtime,
      clock: deps.clock,
    }),
  };
}
