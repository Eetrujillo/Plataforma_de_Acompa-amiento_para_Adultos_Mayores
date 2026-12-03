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
import type { SosAlertRecord } from '../domain/sosAlert.ts';

export interface SosUseCases {
  reportSos: ReportSos;
  /** S5: el `GET` del perfil; la alerta abierta, o `null` si no la hay. */
  getOpenSos: GetOpenSos;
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
  // S6: sólo cuando existan — esta HU nunca los escribe, y el JSON no inventa
  // campos que la base no tiene.
  if (alert.attendedBy !== undefined) {
    return { ...response, attendedBy: alert.attendedBy, attendedAt: alert.attendedAt?.toISOString() };
  }
  return response;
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
 * Controlador HTTP del slice sos: la activación (S2-S4) y la lectura de la
 * alerta abierta (S5). NO se inventa el «Atendida» (HU-026) ni las
 * coordenadas (HU-027, D3): ninguna HU de este round lo pide.
 */
export function createSosController(useCases: SosUseCases) {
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
  };
}

export type SosController = ReturnType<typeof createSosController>;
