/**
 * HU-028/S4 — el adaptador console del puerto de push (D-pu).
 *
 * Es el canal que cumple D1 HOY, sin Firebase: imprime el aviso con el
 * prefijo `[push]` de la guía operativa (buscar `docker compose logs
 * backend | grep "[push]"`), paralelo al `[email]` del canal console del
 * correo. Cuando exista el proyecto Firebase, el adaptador FCM se
 * compone acá abajo SIN tocar el caso de uso ni el puerto.
 */
import type { AuthLogger } from '../../auth/index.ts';
import type {
  DevicePushNotifierPort,
  DisconnectionNotice,
} from '../application/DevicePushNotifierPort.ts';

export function createConsolePushNotifier(logger: AuthLogger): DevicePushNotifierPort {
  return {
    async notify(notice: DisconnectionNotice): Promise<void> {
      // El sobre es el mismo del contrato: qué dispositivo, desde cuándo y
      // cuánto lleva callando. Sin datos sensibles: el id del perfil no es un
      // token ni un email.
      logger.info(
        'push: device:disconnected ' +
          `seniorId=${notice.seniorId} lastSeenAt=${notice.lastSeenAt.toISOString()} ` +
          `silentForMinutes=${notice.silentForMinutes}`,
      );
    },
  };
}
''
