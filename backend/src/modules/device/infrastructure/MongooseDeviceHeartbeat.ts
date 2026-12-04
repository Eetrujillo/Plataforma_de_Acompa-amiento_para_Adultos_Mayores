/**
 * HU-028/T1 — adaptador Mongoose del latido del dispositivo.
 *
 * El estado vive EN el documento `users` del perfil (subdocumento
 * `deviceHeartbeat`, S1/S2 — la MISMA decisión de `locationConsent`, HU-027):
 * no hay tabla nueva. Las tres operaciones del puerto son escrituras de update
 * directas sobre el documento del perfil.
 *
 * `recordDeviceActivity` es UNA escritura que mueve el latido Y limpia el aviso
 * pendiente (S3): la MISMA operación es la cancelación — un `$set` con los dos
 * campos no puede dejar un aviso viejo pisando un latido nuevo, y una carrera
 * con el marcaje del detector (D4) se resuelve sola: lo que entra después gana,
 * y el pedo de una marca posterior a un latido nuevo se despeja en el siguiente
 * ciclo porque el latido reciente lo saca de la lista (S2).
 *
 * El puerto NUNCA rechaza (contrato acá arriba): un problema de Mongo se
 * registra con el `warn` del logger inyectado y la actividad que originó el
 * latido sale igual — la marca del latido es secundaria, la actividad (punto,
 * SOS) ya queda guardada.
 */
import { UserModel } from '../../../shared/models/User.ts';
import type { AuthLogger } from '../../auth/index.ts';
import type {
  DeviceHeartbeatPort,
  SilentDevice,
} from '../application/DeviceHeartbeatPort.ts';

export function createMongooseDeviceHeartbeatAdapter(logger: AuthLogger): DeviceHeartbeatPort {
  return {
    async recordDeviceActivity(seniorId: string, at: Date): Promise<void> {
      try {
        // La escritura completa: latido nuevo + aviso limpio (S3).
        await UserModel.updateOne(
          { _id: seniorId, role: 'SENIOR' },
          {
            $set: {
              'deviceHeartbeat.lastSeenAt': at,
              'deviceHeartbeat.silenceNotifiedAt': null,
            },
          },
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`device heartbeat: la escritura del latido falló: ${message}`);
      }
    },

    async listSilentlyDisconnected(input: {
      now: Date;
      thresholdMs: number;
    }): Promise<SilentDevice[]> {
      try {
        // S2: el corte es INCLUSIVO — un silencio de EXACTAMENTE el umbral ya
        // avisa. Sólo perfiles SENIOR vinculados; `lastSeenAt` ausente no es
        // silencio; la marca `silenceNotifiedAt` presente (D4) o un
        // `deviceHeartbeat` entero ausente saca al perfil de la lista.
        const cutoff = new Date(input.now.getTime() - input.thresholdMs);
        const docs = await UserModel.find({
          role: 'SENIOR',
          linkStatus: 'LINKED',
          'deviceHeartbeat.lastSeenAt': { $ne: null, $lte: cutoff },
          $or: [
            { 'deviceHeartbeat.silenceNotifiedAt': null },
            { 'deviceHeartbeat.silenceNotifiedAt': { $exists: false } },
          ],
        })
          .select({ _id: 1, deviceHeartbeat: 1 })
          .lean<{ _id: { toString(): string }; deviceHeartbeat?: { lastSeenAt?: Date | null } }[]>();

        return docs.flatMap((doc) => {
          const lastSeenAt = doc.deviceHeartbeat?.lastSeenAt;
          if (lastSeenAt === null || lastSeenAt === undefined) return [];
          return [{ seniorId: doc._id.toString(), lastSeenAt: lastSeenAt as Date }];
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`device heartbeat: la lista del detector falló: ${message}`);
        return [];
      }
    },

    async markSilenceNotified(seniorId: string, at: Date): Promise<void> {
      try {
        // D4: la marca del aviso. Incondicional acá a propósito: si un latido
        // recibe la marca después de recuperarse, el latido VICTORIOSO ya dejo la
        // marca limpia — el `$set` de arriba la reescribe — y el detector
        // YA no lo lista hasta el siguiente silencio (S2).
        await UserModel.updateOne(
          { _id: seniorId, role: 'SENIOR' },
          { $set: { 'deviceHeartbeat.silenceNotifiedAt': at } },
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`device heartbeat: la marca del aviso falló: ${message}`);
      }
    },
  };
}
