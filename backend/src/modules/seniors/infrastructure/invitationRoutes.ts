import type { RequestHandler } from 'express';
import { Router } from 'express';
import { createSeniorController } from './SeniorController.ts';
import type { SeniorsUseCases } from './SeniorController.ts';

/**
 * HU-011 — rutas de la invitación que NO cuelgan de un perfil.
 *
 * `POST /api/invitations/accept` exige sesión (`requireSession`) y rol
 * (`requireCaregiver` = `requireRole('CAREGIVER')`), y **ningún guard de
 * vínculo**: el invitado todavía no está vinculado al adulto mayor — pedirle el
 * `id` del perfil sería confiar en un dato que el servidor ya tiene dentro del
 * token (S17). La autorización real es el token más el correo de la sesión.
 */
export function createInvitationRoutes(
  useCases: SeniorsUseCases,
  requireSession: RequestHandler,
  requireCaregiver: RequestHandler,
): Router {
  const controller = createSeniorController(useCases);
  const router = Router();
  router.post('/accept', requireSession, requireCaregiver, controller.acceptInvitation);
  return router;
}
