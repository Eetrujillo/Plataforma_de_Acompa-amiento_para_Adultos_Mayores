/**
 * T2/S4-S6 — controlador HTTP del slice de asignaciones. Se monta DENTRO del
 * router de `/api/seniors` (la asignación es un sub-recurso del perfil, igual
 * que la actividad, la nota y el SOS) y su guard de rol es el de las rutas de
 * siempre (`requireRole('CAREGIVER')`): la asignación es del FAMILIAR — una
 * sesión `SENIOR` no asigna ni desasigna a nadie (S7).
 *
 * Su único trabajo es traducir `req` a los parámetros del caso de uso —los
 * ids del path, el id de la sesión y el cuerpo crudo— y el resultado al sobre
 * `{ assignment }` / `{ assignments }` / `204`. Las reglas (forma, propiedad,
 * red, 409, 404 uniforme) viven en `application/`.
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import type { AssignCaregiverToSenior } from '../application/AssignCaregiverToSenior.ts';
import type { ListAssignmentsOfSenior } from '../application/ListAssignmentsOfSenior.ts';
import type { SetAssignmentTrust } from '../application/SetAssignmentTrust.ts';
import type { UnassignCaregiverFromSenior } from '../application/UnassignCaregiverFromSenior.ts';
import type { SeniorAssignmentMemberSummary } from '../domain/seniorAssignment.ts';

export interface SeniorAssignmentUseCases {
  assignCaregiverToSenior: AssignCaregiverToSenior;
  unassignCaregiverFromSenior: UnassignCaregiverFromSenior;
  setAssignmentTrust: SetAssignmentTrust;
  listAssignmentsOfSenior: ListAssignmentsOfSenior;
}

/** El id de la sesión es la única fuente de identidad en todo el slice. */
function sessionId(req: Request): string {
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.id;
}

function seniorIdOf(req: Request): string {
  return typeof req.params['id'] === 'string' ? req.params['id'] : '';
}

function caregiverIdOf(req: Request): string {
  return typeof req.params['caregiverId'] === 'string' ? req.params['caregiverId'] : '';
}

/** Los sumarios salen con la fecha ISO; el resto del objeto no cambia. */
function assignmentResponse(assignment: SeniorAssignmentMemberSummary): Record<string, unknown> {
  return {
    seniorId: assignment.seniorId,
    caregiverId: assignment.caregiverId,
    fullName: assignment.fullName,
    trusted: assignment.trusted,
    assignedAt: assignment.assignedAt.toISOString(),
  };
}

/** El controlador de las asignaciones, para que el router de seniors lo declare. */
export type SeniorAssignmentController = ReturnType<typeof createSeniorAssignmentController>;

/** Controlador HTTP de las asignaciones de un perfil (T2/S4-S6). */
export function createSeniorAssignmentController(useCases: SeniorAssignmentUseCases) {
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente.
    async create(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.assignCaregiverToSenior.execute({
          seniorId: seniorIdOf(req),
          familiarId: sessionId(req),
          body: req.body,
        });
        res.status(201).json({ assignment: assignmentResponse(result.assignment) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async list(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.listAssignmentsOfSenior.execute({
          seniorId: seniorIdOf(req),
          familiarId: sessionId(req),
        });
        res
          .status(200)
          .json({ assignments: result.assignments.map(assignmentResponse) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async setTrust(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const assignment = await useCases.setAssignmentTrust.execute({
          seniorId: seniorIdOf(req),
          caregiverId: caregiverIdOf(req),
          familiarId: sessionId(req),
          body: req.body,
        });
        res.status(200).json({ assignment: assignmentResponse(assignment) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        // S5: `204` sin cuerpo. La idempotencia, el 404 uniforme y la regla de
        // transición los decide el caso de uso.
        await useCases.unassignCaregiverFromSenior.execute({
          seniorId: seniorIdOf(req),
          caregiverId: caregiverIdOf(req),
          familiarId: sessionId(req),
        });
        res.status(204).end();
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}
