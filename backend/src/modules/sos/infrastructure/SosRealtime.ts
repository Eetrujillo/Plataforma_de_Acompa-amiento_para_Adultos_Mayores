/**
 * HU-026/T3 — el canal realtime sobre Socket.IO (S5).
 *
 * Socket.IO sobre el MISMO `http.Server` que Express. El handshake exige el
 * JWT de sesión con la MISMA regla del guard HTTP — firma Y `sv` contra el
 * usuario, vía `resolveSessionUser` — y el socket se une a la sala de SU
 * usuario (`user:<id>`). La audiencia NUNCA la elige el cliente: no hay
 * suscripción que falsificar, el servidor calcula de `seniorlinks` a qué
 * salas emite al publicar (C7).
 *
 * `serveClient: false`: el cliente del canal es la app del familiar (APK),
 * no un script servido por este servidor. Sin CORS: el repo no declara
 * ninguno para el HTTP, y el canal es otro transporte del mismo backend,
 * no un origen nuevo.
 */
import { Server } from 'socket.io';
import { resolveSessionUser } from '../../../shared/middlewares/authMiddleware.ts';
import type {
  SessionTokenVerifierPort,
  SessionUserReaderPort,
} from '../../../shared/middlewares/authMiddleware.ts';
import type { AuthLogger } from '../../auth/index.ts';
import type { SeniorSosAudiencePort } from '../application/SeniorSosAudiencePort.ts';
import type { SosAlertRepositoryPort } from '../application/SosAlertRepositoryPort.ts';
import type { SosEvent, SosNotifierPort } from '../application/SosNotifierPort.ts';
import type {
  DeviceDisconnectionEvent,
  DeviceRealtimeNotifierPort,
} from '../../device/application/DeviceRealtimeNotifierPort.ts';
import { toSosAlertResponse } from './SosController.ts';

/** S5: el nombre del evento de la alerta, el primero que este servidor emitió. */
export const SOS_EVENT = 'sos:alert';

/** HU-028/S4: el evento del aviso de desconexión, sobre la MISMA sala y canal. */
export const DEVICE_EVENT = 'device:disconnected';

/** S5: la sala de un usuario; el id va en minúsculas, como la comparación del driver. */
export function userRoom(id: string): string {
  return `user:${id.toLowerCase()}`;
}

export interface SosRealtime {
  /** El puerto que consume el controlador (S6); NO rechaza y NO rompe nada. */
  readonly notifier: SosNotifierPort;
  /**
   * HU-028/S4: el puerto del aviso de desconexión, sobre la MISMA
   * `io` y la MISMA audiencia calculada al publicar. NO rechaza: un canal
   * caído deja el `warn` y la pasada del detector sigue con el perfil
   * siguiente (el aviso ya quedó marcado, D4).
   */
  readonly deviceNotifier: DeviceRealtimeNotifierPort;
  attach(httpServer: import('node:http').Server): void;
  close(): Promise<void>;
}

export function createSosRealtime(deps: {
  tokenVerifier: SessionTokenVerifierPort;
  sessionUserReader: SessionUserReaderPort;
  audience: SeniorSosAudiencePort;
  /** HU-026/R3-001: la lectura que decide si una activación todavía está abierta. */
  sosAlerts: SosAlertRepositoryPort;
  logger: AuthLogger;
}): SosRealtime {
  let io: Server | null = null;

  // S6: la entrega del evento es de ESTE transporte, no del caso de uso; el
  // cuerpo entero va en try/catch porque el puerto NUNCA rechaza — una alerta
  // ya persistida no se puede convertir en un `500` porque el canal se cayó.
  const notifier: SosNotifierPort = {
    async publish(event: SosEvent): Promise<void> {
      if (io === null) return; // Antes del attach no hay salas ni sockets: es un no-op, no un error.
      try {
        // S5: la audiencia se calcula AHORA, al publicar, de los vínculos
        // `ACTIVE` — desvincular a un familiar lo saca del siguiente evento.
        const audience = await deps.audience.listAudience(event.alert.seniorId);
        // S6: el sobre viaja con la MISMA forma del HTTP (un solo mapeo).
        const payload = { kind: event.kind, alert: toSosAlertResponse(event.alert) };
        // HU-026/R3-001 — el orden lo decide la ÚLTIMA lectura del camino:
        // `ReportSos` devuelve el registro que escribió y la entrega ocurre
        // después de varios `await`, así que un «Atendida» puede cerrar esa
        // misma alerta en el medio y publicar su cierre ANTES de que este
        // `activated` salga. Regla: una activación se publica sólo si esa
        // alerta SIGUE siendo la abierta del perfil, y se comprueba DESPUÉS de
        // la audiencia y sin ningún `await` hasta el `emit`: en Node el hilo
        // es uno solo, así que entre esta comprobación y la emisión síncrona
        // de abajo no puede colarse otro pedido. El validador dirigido del
        // round rechazó la versión anterior —la comprobación iba ANTES de la
        // lectura de la audiencia— porque esa ventana seguía abierta.
        if (event.kind === 'activated') {
          const open = await deps.sosAlerts.findOpen(event.alert.seniorId);
          if (open === null || open.id !== event.alert.id) return;
        }
        for (const userId of audience) {
          io.to(userRoom(userId)).emit(SOS_EVENT, payload);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        deps.logger.warn(`sos realtime: la entrega del evento falló: ${message}`);
      }
    },
  };

  return {
    notifier,
    // HU-028/S4 — el aviso de desconexión por el CANAL autenticado: la
    // audiencia se calcula AHORA, al publicar, de los vínculos `ACTIVE` — la
    // MISMA regla del evento SOS (C7) — y el sobre es el del contrato
    // (`{ seniorId, lastSeenAt }` con el instante serializado a ISO-8601).
    // El propio adulto mayor está en la audiencia del cálculo de la sala
    // (`userRoom`), pero este evento NO es suyo: el teléfono que calla no es
    // el destinatario, así que se emite SOLAMENTE a las salas de los
    // familiares (`caregivers`), nunca a la del `seniorId`.
    deviceNotifier: {
      async publishDisconnection(event: DeviceDisconnectionEvent): Promise<void> {
        if (io === null) return; // Antes del attach es un no-op, no un error.
        try {
          const audience = await deps.audience.listAudience(event.seniorId);
          const payload = { seniorId: event.seniorId, lastSeenAt: event.lastSeenAt.toISOString() };
          for (const userId of audience) {
            if (userId === event.seniorId) continue; // el teléfono que calla no escucha su propio aviso
            io.to(userRoom(userId)).emit(DEVICE_EVENT, payload);
          }
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          deps.logger.warn(`device realtime: la entrega del evento falló: ${message}`);
        }
      },
    },
    attach(httpServer: import('node:http').Server): void {
      // Sin CORS: el repo no declara ninguno para el HTTP — el canal es el
      // mismo backend con otro transporte, no un origen nuevo.
      io = new Server(httpServer, { serveClient: false });
      // S5: el handshake exige sesión válida — la MISMA regla del guard HTTP
      // (falta, firma ajena, token vencido o `sv` viejo). Cualquier fallo NO
      // acepta el socket: no hay sala a la que colarse sin sesión.
      io.use((socket, next) => {
        void (async (): Promise<void> => {
          try {
            const header = socket.handshake.headers['authorization'];
            const bearer =
              typeof header === 'string' && header.startsWith('Bearer ')
                ? header.slice(7).trim()
                : null;
            const offered = socket.handshake.auth['token'];
            // S5: el token del handshake (`auth.token`) o, con el mismo
            // esquema del HTTP, el header `Authorization: Bearer <t>`.
            const token = typeof offered === 'string' ? offered : bearer;
            const user = await resolveSessionUser(
              { verifier: deps.tokenVerifier, reader: deps.sessionUserReader },
              token,
            );
            socket.data['userId'] = user.id;
            next();
          } catch (error: unknown) {
            // R4-002 de la revisión del round: el rechazo es UNO para el cliente
            // —la misma regla de un solo error de credenciales inválidas—, pero el
            // servidor no puede confundir «token viejo» con «el backend de
            // sesión se cayó»: el motivo real queda en el log, sin el token.
            const message = error instanceof Error ? error.message : String(error);
            deps.logger.warn(`sos realtime: handshake rechazado: ${message}`);
            next(new Error('UNAUTHORIZED'));
          }
        })();
      });
      // S5: el socket se une a la sala de SU usuario, resuelta en el handshake.
      io.on('connection', (socket) => {
        const userId: unknown = socket.data['userId'];
        if (typeof userId === 'string') socket.join(userRoom(userId));
      });
    },
    async close(): Promise<void> {
      await io?.close();
    },
  };
}
