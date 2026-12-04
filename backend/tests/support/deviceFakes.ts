/**
 * HU-028/T1 — doble en memoria del puerto del latido del dispositivo.
 *
 * Espeja el contrato del puerto con contadores para los pines HTTP: ack de
 * `recordDeviceActivity` — la marca del latido (`lastSeenAt`) Y大到 el
 * borrado del aviso pendiente (`silenceNotifiedAt`) son UNA escritura —,
 * `markSilenceNotified` de D4 y la lista del detector de S2 (usted es la
 * MISMA regla que el adaptador de Mongo: sólo perfiles vinculados, corte
 * INCLUSIVO del umbral y `silenceNotifiedAt` pendiente fuera).
 */
import type {
  DeviceHeartbeatPort,
  SilentDevice,
} from '../../src/modules/device/application/DeviceHeartbeatPort.ts';

/** El estado del latido tal como vive en el documento del perfil. */
export interface HeartbeatState {
  lastSeenAt: Date | null;
  silenceNotifiedAt: Date | null;
}

export class InMemoryDeviceHeartbeats implements DeviceHeartbeatPort {
  /** Perfil → estado del latido (los perfiles tocados viven acá). */
  readonly states = new Map<string, HeartbeatState>();
  /** Los perfiles que el doble considera `linkStatus: LINKED`: los siembra el test. */
  readonly linked = new Set<string>();
  /** Llamadas a `recordDeviceActivity`; un 400/403/404 del caso de uso no suma ninguna. */
  recordCalls = 0;
  /** Llamadas a `markSilenceNotified`. */
  markCalls = 0;
  /** Llamadas a `listSilentlyDisconnected`. */
  listCalls = 0;

  /** Siembra el estado del latido de un perfil, como quedaría tras una lectura. */
  seed(seniorId: string, lastSeenAt: Date | null, silenceNotifiedAt: Date | null): void {
    this.states.set(seniorId, { lastSeenAt, silenceNotifiedAt });
  }

  async recordDeviceActivity(seniorId: string, at: Date): Promise<void> {
    this.recordCalls += 1;
    // La escritura completa del adaptador real: latido nuevo y aviso limpio
    // (la MISMA escritura es lo que deja la cancelación de S3 sin un segundo
    // update).
    this.states.set(seniorId, { lastSeenAt: at, silenceNotifiedAt: null });
  }

  async markSilenceNotified(seniorId: string, at: Date): Promise<void> {
    this.markCalls += 1;
    const current = this.states.get(seniorId) ?? { lastSeenAt: null, silenceNotifiedAt: null };
    this.states.set(seniorId, { ...current, silenceNotifiedAt: at });
  }

  async listSilentlyDisconnected(input: {
    now: Date;
    thresholdMs: number;
  }): Promise<SilentDevice[]> {
    this.listCalls += 1;
    const cutoff = input.now.getTime() - input.thresholdMs;
    const devices: SilentDevice[] = [];
    for (const [seniorId, state] of this.states) {
      // Sólo vinculados (llegada del filtro de Mongo), corte INCLUSIVO y
      // exactamente un caso pendiente: la marca `null`. Un `lastSeenAt`
      // ausente no es un silencio: nadie prometió reportar.
      if (!this.linked.has(seniorId)) continue;
      if (state.lastSeenAt === null) continue;
      if (state.lastSeenAt.getTime() > cutoff) continue;
      if (state.silenceNotifiedAt !== null) continue;
      devices.push({ seniorId, lastSeenAt: state.lastSeenAt });
    }
    return devices;
  }
}
