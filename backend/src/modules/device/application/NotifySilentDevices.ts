/**
 * HU-028/T2 — caso de uso del detector de silencio (S2, S4, D1, D3, D4, D5).
 *
 * ES una LECTURA con regla, no un daemon: no tiene estado propio y el
 * corte es SIEMPRE por los campos del documento del perfil — puerto
 * listado (S2), aviso (S4) y marca (D4) en ese orden, perfil por perfil.
 *
 *   1. LISTAR (S2): los perfiles vinculados cuyo `lastSeenAt` es
 *      anterior o IGUAL que `now - umbral` y que no tienen el aviso
 *      marcado. Umbral explícito (D5): el default viene del dominio
 *      (`DEVICE_SILENCE_ALERT_MINUTES`) y la config lo puede mover.
 *   2. AVISAR (S4/D1): por cada perfil, el evento realtime y el push por
 *      el puerto. Los dos puertos NUNCA rechazan: un transporte caído
 *      deja pasr el aviso del perfil siguiente.
 *   3. MARCAR (D4): una pasada por el mismo aviso — mientras dure la
 *      desconexión el perfil no vuelve a la lista; la escritura del
 *      latido que recupera limpia la marca (S3) y un silencio nuevo
 *      vuelve a avisar.
 *
 * El RESULTADO contado es la unidad observable del job (un job que no se
 * puede contar es humo): devuelve cuántos avisos salieron y a quiénes.
 * `thresholdMinutes` es un parámetro del execute — el DEFAULT es el del
 * dominio, no otro número a mano (D5).
 */
import {
  DEVICE_SILENCE_ALERT_MINUTES,
  silenceThresholdMs,
} from '../domain/deviceSilence.ts';
import type {
  DeviceHeartbeatPort,
  SilentDevice,
} from './DeviceHeartbeatPort.ts';
import type { DevicePushNotifierPort } from './DevicePushNotifierPort.ts';
import type { DeviceRealtimeNotifierPort } from './DeviceRealtimeNotifierPort.ts';

/** El aviso tal como sale del caso de uso (los instantes serializados). */
export interface SilentDeviceNotice extends SilentDevice {
  /** Cuántos minutos lleva callando, redondeados hacia abajo. */
  readonly silentForMinutes: number;
}

/** La unidad observable de la pasada: a quiénes avisó y con qué latido. */
export interface NotifySilentDevicesResult {
  readonly notified: number;
  readonly devices: readonly SilentDeviceNotice[];
}

export interface NotifySilentDevicesDeps {
  heartbeats: DeviceHeartbeatPort;
  push: DevicePushNotifierPort;
  /** S4: el evento realtime; en tests un doble que graba. El puerto nunca rechaza. */
  realtime: DeviceRealtimeNotifierPort;
  clock: { now(): Date };
}

export class NotifySilentDevices {
  private readonly heartbeats: DeviceHeartbeatPort;
  private readonly push: DevicePushNotifierPort;
  private readonly realtime: DeviceRealtimeNotifierPort;
  private readonly clock: { now(): Date };

  constructor(deps: NotifySilentDevicesDeps) {
    this.heartbeats = deps.heartbeats;
    this.push = deps.push;
    this.realtime = deps.realtime;
    this.clock = deps.clock;
  }

  async execute(options: { thresholdMinutes?: number } = {}): Promise<NotifySilentDevicesResult> {
    const thresholdMinutes = options.thresholdMinutes ?? DEVICE_SILENCE_ALERT_MINUTES;
    const now = this.clock.now();
    const thresholdMs = silenceThresholdMs(thresholdMinutes);

    // S2: UNA lectura del reloj sella toda la pasada — el corte es el
    // mismo para listar, para avisar y para marcar.
    const silent = await this.heartbeats.listSilentlyDisconnected({ now, thresholdMs });

    for (const device of silent) {
      const notice: SilentDeviceNotice = {
        ...device,
        silentForMinutes: Math.floor((now.getTime() - device.lastSeenAt.getTime()) / (60 * 1000)),
      };
      // S4/D1: primero el aviso, después la marca — un aviso entregado y
      // no marcado se repetiría; uno marcado y no entregado se perdería,
      // por eso el orden es aviso → marca y los puertos no rechazan.
      await this.realtime.publishDisconnection({
        seniorId: device.seniorId,
        lastSeenAt: device.lastSeenAt,
      });
      await this.push.notify(notice);
      // D4: la marca que evita la repetición mientras dure el silencio.
      await this.heartbeats.markSilenceNotified(device.seniorId, now);
    }
    return {
      notified: silent.length,
      devices: silent.map((device) => ({
        ...device,
        silentForMinutes: Math.floor((now.getTime() - device.lastSeenAt.getTime()) / (60 * 1000)),
      })),
    };
  }
}
