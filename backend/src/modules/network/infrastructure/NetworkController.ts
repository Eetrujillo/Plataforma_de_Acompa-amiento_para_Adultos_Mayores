import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import { GenerateNetworkQr } from '../application/GenerateNetworkQr.ts';
import type { NetworkQrResult } from '../application/GenerateNetworkQr.ts';
import { RedeemNetworkQr } from '../application/RedeemNetworkQr.ts';
import type { RedeemNetworkQrCommand } from '../application/RedeemNetworkQr.ts';
import { ListCaregiversOfFamiliar } from '../application/ListCaregiversOfFamiliar.ts';
import { ListFamiliarsOfCaregiver } from '../application/ListFamiliarsOfCaregiver.ts';
import { UnlinkNetworkCaregiver } from '../application/UnlinkNetworkCaregiver.ts';
import { ListAssignedSeniors } from '../application/ListAssignedSeniors.ts';

export interface NetworkUseCases {
  generateNetworkQr: GenerateNetworkQr;
  redeemNetworkQr: RedeemNetworkQr;
  listCaregiversOfFamiliar: ListCaregiversOfFamiliar;
  listFamiliarsOfCaregiver: ListFamiliarsOfCaregiver;
  /** T2/S4: el Espacio Cuidador — los perfiles asignados al cuidador de la sesión. */
  listAssignedSeniors: ListAssignedSeniors;
  unlinkNetworkCaregiver: UnlinkNetworkCaregiver;
}

/** El id de la sesión es la única fuente de identidad en todo el slice. */
function sessionId(req: Request): string {
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.id;
}

function emitResponse(res: Response, result: NetworkQrResult): void {
  // El QR es una credencial — no se cachea en ningún intermediario.
  res.set('Cache-Control', 'no-store');
  // El token NO viaja en la respuesta: la única copia en claro está dentro
  // de la imagen del QR.
  res.status(201).json({
    familiarId: result.familiarId,
    expiresAt: result.expiresAt.toISOString(),
    qrCodeDataUrl: result.qrCodeDataUrl,
  });
}

/**
 * Arma el comando del canje. Sólo se leen `token` y `acceptedTerms`: el
 * cuidador es el de la sesión — cualquier `caregiverId` en el cuerpo se
 * ignora — y la evidencia no se inventa del lado del cliente.
 */
function buildRedeemCommand(req: Request): RedeemNetworkQrCommand {
  const raw = req.body;
  const body =
    raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    // El token crudo (incluso no-texto) llega al caso de uso: la forma la
    // valida el dominio (400 genérico).
    token: body['token'],
    acceptedTerms: body['acceptedTerms'] === true,
    redeemerId: sessionId(req),
  };
}

/** Los sumarios salen con la fecha ISO; el resto del objeto no cambia. */
function memberResponse(member: {
  id: string;
  fullName: string;
  linkedAt: Date;
}): Record<string, unknown> {
  return {
    id: member.id,
    fullName: member.fullName,
    linkedAt: member.linkedAt.toISOString(),
  };
}

/** Controlador HTTP del slice network (T1/S3/S9). */
export function createNetworkController(useCases: NetworkUseCases) {
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente.
    async emit(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        // El cuerpo no define NINGÚN campo: el familiar es el de la sesión.
        const result = await useCases.generateNetworkQr.execute({
          familiarId: sessionId(req),
        });
        emitResponse(res, result);
      } catch (error: unknown) {
        next(error);
      }
    },

    async redeem(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.redeemNetworkQr.execute(buildRedeemCommand(req));
        res.status(201).json({ familiar: memberResponse(result.familiar) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async listCaregivers(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const caregivers = await useCases.listCaregiversOfFamiliar.execute({
          familiarId: sessionId(req),
        });
        res.status(200).json({ caregivers: caregivers.map(memberResponse) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async listFamiliars(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const familiars = await useCases.listFamiliarsOfCaregiver.execute({
          caregiverId: sessionId(req),
        });
        res.status(200).json({ familiars: familiars.map(memberResponse) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async listMine(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.listAssignedSeniors.execute({
          caregiverId: sessionId(req),
        });
        res.status(200).json({
          assignments: result.assignments.map((assignment) => ({
            seniorId: assignment.seniorId,
            fullName: assignment.fullName,
            trusted: assignment.trusted,
            assignedAt: assignment.assignedAt.toISOString(),
          })),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    async unlink(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        // S9: `204` sin cuerpo. La idempotencia y el 404 uniforme los decide
        // el caso de uso.
        await useCases.unlinkNetworkCaregiver.execute({
          familiarId: sessionId(req),
          caregiverId: req.params['caregiverId'] ?? '',
        });
        res.status(204).end();
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}
