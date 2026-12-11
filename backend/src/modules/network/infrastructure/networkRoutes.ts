import type { RequestHandler } from 'express';
import { Router } from 'express';
import { createNetworkController } from './NetworkController.ts';
import type { NetworkUseCases } from './NetworkController.ts';

/**
 * Rutas del slice network (T1/S3/S9). Toda ruta lleva los dos guards:
 * primero la sesión (`requireSession`), después el rol (`requireRole
 * ('CAREGIVER')`) — sin token 401, con una sesión `SENIOR` 403. El adulto
 * mayor no tiene nada que hacer en la red de cuidadores.
 */
export function createNetworkRoutes(
  useCases: NetworkUseCases,
  requireSession: RequestHandler,
  requireCaregiver: RequestHandler,
): Router {
  const controller = createNetworkController(useCases);
  const router = Router();
  // S3: emitir y regenerar son el MISMO POST — cada emisión invalida los QR
  // previos no usados de la cuenta y deja un solo QR vigente.
  router.post('/qr', requireSession, requireCaregiver, controller.emit);
  // S3: el canje es de una sesión autenticada (el cuidador ya tiene cuenta,
  // a diferencia del canje del adulto mayor) y la identidad sale de ella.
  router.post('/redeem', requireSession, requireCaregiver, controller.redeem);
  // S3: las dos listas — la del familiar y la del cuidador. Cada una lee
  // sólo la lista de la sesión.
  router.get('/caregivers', requireSession, requireCaregiver, controller.listCaregivers);
  router.get('/familiars', requireSession, requireCaregiver, controller.listFamiliars);
  // T2/S4: el Espacio Cuidador — los perfiles que OTRO familiar le asignó al
  // cuidador de la sesión. Sin asignación no hay acceso a nada (S8): esta
  // lista es la única puerta, y una red sin asignaciones la devuelve vacía.
  router.get('/assignments', requireSession, requireCaregiver, controller.listMine);
  // S9: desvincular es del familiar de la sesión.
  router.delete(
    '/caregivers/:caregiverId',
    requireSession,
    requireCaregiver,
    controller.unlink,
  );
  return router;
}
