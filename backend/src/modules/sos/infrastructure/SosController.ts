/**
 * HU-024/T3 — controlador HTTP del slice sos (S2, S5, S6).
 *
 * Su único trabajo es traducir `req` a los parámetros de los casos de uso —el
 * `:id` del path y el actor de la sesión— y el resultado al sobre `{ alert }`.
 * Las reglas (forma del cuerpo, ventana de la hora, autoridad y la regla de
 * una sola alerta abierta) viven en `application/`: acá no se duplica ninguna,
 * así que otro transporte no puede saltearse S2 ni S3.
 *
 * Respuestas: `201` cuando el pedido CREÓ la alerta y `200` cuando ya había
 * una abierta (S4), con el mismo sobre `{ alert }` en los dos; `GET` responde
 * `200` con `{ alert: … | null }` — `null` es «sin emergencia activa», un
 * estado normal (S5). La serialización es aditiva (S6): los cinco campos del
 * contrato, más `attendedBy` y `attendedAt` SÓLO cuando existan (esta HU nunca
 * los escribe).
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { GetOpenSos } from '../application/GetOpenSos.ts';
import type { ReportSos } from '../application/ReportSos.ts';
import type { AttendSos } from '../application/AttendSos.ts';
import type { SosAlertRecord } from '../domain/sosAlert.ts';
import type { SosEvent, SosNotifierPort } from '../application/SosNotifierPort.ts';

export interface SosUseCases {
  reportSos: ReportSos;
  /** S5: el `GET` del perfil; la alerta abierta, o `null` si no la hay. */
  getOpenSos: GetOpenSos;
  /** HU-026/S2: el «Atendida»; la alerta cerrada, o `null` si no había ninguna. */
  attendSos: AttendSos;
}

/**
 * S6: la alerta tal como sale del backend. Los cinco campos del contrato
 * siempre, y los attendidos (HU-026) sólo cuando existan — claves ausentes,
 * nunca `null`.
 */
export interface SosAlertResponse {
  readonly id: string;
  readonly seniorId: string;
  readonly status: string;
  readonly activatedAt: string;
  readonly reportedAt: string;
  readonly attendedBy?: string;
  readonly attendedAt?: string;
  /** HU-027/S1: las coordenadas del toque, en el MISMO campo del contrato. */
  readonly location?: {
    readonly lat: number;
    readonly lng: number;
    readonly accuracy?: number;
    readonly capturedAt: string;
  };
}

/** S6: el mapeo de salida es el MISMO para el `POST` y el `GET`. */
export function toSosAlertResponse(alert: SosAlertRecord): SosAlertResponse {
  const response: SosAlertResponse = {
    id: alert.id,
    seniorId: alert.seniorId,
    status: alert.status,
    activatedAt: alert.activatedAt.toISOString(),
    reportedAt: alert.reportedAt.toISOString(),
  };
  // HU-027/S1: serialización ADITIVA — `location` sale sólo cuando existe
  // (C3), campo por campo y con `capturedAt` ISO; el JSON no inventa la
  // clave ni la `accuracy` que la base no tiene.
  let mapped: SosAlertResponse = response;
  if (alert.location !== undefined) {
    const { lat, lng, accuracy, capturedAt } = alert.location;
    mapped = {
      ...response,
      location:
        accuracy === undefined
          ? { lat, lng, capturedAt: capturedAt.toISOString() }
          : { lat, lng, accuracy, capturedAt: capturedAt.toISOString() },
    };
  }
  // S6: sólo cuando existan — esta HU nunca los escribe, y el JSON no inventa
  // campos que la base no tiene.
  if (alert.attendedBy !== undefined) {
    return { ...mapped, attendedBy: alert.attendedBy, attendedAt: alert.attendedAt?.toISOString() };
  }
  return mapped;
}

function seniorIdOf(req: Request): string {
  // El router declara ':id'; si viniera vacío es un id malformado y responde el
  // mismo 404 del slice (S2), no un 400 que delate la forma del pedido.
  return typeof req.params['id'] === 'string' ? req.params['id'] : '';
}

function sessionActor(req: Request): { id: string; role: string } {
  // S2: el actor sale de la sesión, nunca del cuerpo.
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return { id: user.id, role: user.role };
}

/**
 * Controlador HTTP del slice sos: la activación (S2-S4), la lectura de la
 * alerta abierta (S5) y el «Atendida» (HU-026/S2). La ubicación opcional
 * (HU-027/S1) NO se valida NI se serializa acá: la forma la juzga el
 * validador compartido en la capa de aplicación, y la salida sale del mismo
 * mapeo de arriba — acá no se duplica ninguna regla.
 *
 * HU-026/S5-S6: después de una escritura exitosa publica el evento del canal
 * realtime — `{ kind, alert }` con el MISMO mapeo de serialización de arriba y
 * a través del MISMO puerto que producción —, esperado ANTES de responder para
 * que «el evento llega en el momento de la escritura, no por sondeo» (C1).
 * El caso de uso no conoce sockets (S6): la entrega es del transporte.
 */
export function createSosController(useCases: SosUseCases, notifier: SosNotifierPort) {
  // S6: la entrega del canal NO rompe la respuesta — la alerta ya está
  // persistida y el panel la sigue viendo por `GET`. El `warn` del canal lo
  // pone el envoltorio seguro (`createSafeSosNotifier`) que compone
  // `server.ts`; con un puerto que cumple su contrato (nunca rechaza) este
  // cinturón jamás entra.
  const publishAfter = async (event: SosEvent): Promise<void> => {
    try {
      await notifier.publish(event);
    } catch {
      // S6: la entrega caída no alcanza al errorHandler; el `201`/`200` sale igual.
    }
  };
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente, como el resto del repo.
    async report(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.reportSos.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
          body: req.body,
        });
        // HU-026/S5: la alerta ya está persistida; el panel se entera por el
        // canal, con el mismo sobre que devolverá la respuesta de abajo (S6).
        await publishAfter({ kind: 'activated', alert: result.alert });
        // S2/S4: el sobre es `{ alert }` en los dos desenlaces; el status
        // distingue lo que el pedido acabó de crear (`201`) del reenvío que
        // encontró la alerta ya abierta (`200`).
        res
          .status(result.created ? 201 : 200)
          .json({ alert: toSosAlertResponse(result.alert) });
      } catch (error: unknown) {
        next(error);
      }
    },

    // S5: la lectura de la alerta abierta. El sobre es `{ alert }` con la
    // alerta o con `null` — «sin emergencia activa» es un estado normal, no un
    // error. Serializada con el MISMO mapeo del `POST` (S6).
    async get(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.getOpenSos.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
        });
        res
          .status(200)
          .json({ alert: result.alert === null ? null : toSosAlertResponse(result.alert) });
      } catch (error: unknown) {
        next(error);
      }
    },

    // HU-026/S2: el «Atendida». `200` con la alerta ya cerrada —con `attendedBy`
    // y `attendedAt`— o con `null` cuando no había ninguna abierta: es el mismo
    // estado normal que el `GET` de HU-024 representa con `null`, no un error y
    // no un `409`. El cuerpo tiene que venir vacío.
    async attend(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const actor = sessionActor(req);
        const result = await useCases.attendSos.execute({
          seniorId: seniorIdOf(req),
          actorId: actor.id,
          actorRole: actor.role,
          body: req.body,
        });
        // HU-026/S5: sólo si hubo alerta atendida viaja el evento; el `null` de
        // «no había nada que atender» no es una escritura y no notifica nada.
        if (result.alert !== null) {
          await publishAfter({ kind: 'attended', alert: result.alert });
        }
        res
          .status(200)
          .json({ alert: result.alert === null ? null : toSosAlertResponse(result.alert) });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}

export type SosController = ReturnType<typeof createSosController>;
