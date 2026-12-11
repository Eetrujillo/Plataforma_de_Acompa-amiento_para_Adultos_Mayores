import type { RequestHandler } from 'express';
import { Router } from 'express';
import type { ActivitiesController } from '../../activities/infrastructure/ActivityController.ts';
import type { LogbookController } from '../../logbook/index.ts';
import type { SosController } from '../../sos/index.ts';
import type { LocationController } from '../../location/index.ts';
import type { SeniorAssignmentController } from '../../network/infrastructure/SeniorAssignmentController.ts';
import { createSeniorController } from './SeniorController.ts';
import type { SeniorsUseCases } from './SeniorController.ts';

/**
 * Rutas del slice seniors (HU-005/HU-007). Toda ruta lleva los dos guards:
 * primero la sesión (`requireSession`), después el rol (`requireCaregiver`
 * = `requireRole('CAREGIVER')`) — S20: sin token 401, con otro rol 403.
 *
 * `requireActivityActor` es el guard de rol de las rutas de HU-017 que comparten
 * las dos apps: la decisión (`PUT …/approval`) y la rutina del día (`GET
 * …/activities`). Admite `CAREGIVER` y `SENIOR`, porque el adulto mayor decide y
 * ve su rutina con su propia sesión (S7/S14). Es el único lugar del router donde
 * el rol de sesión no es uno solo.
 */
export function createSeniorRoutes(
  useCases: SeniorsUseCases,
  requireSession: RequestHandler,
  requireCaregiver: RequestHandler,
  activityController: ActivitiesController,
  requireActivityActor: RequestHandler,
  logEntryController: LogbookController,
  sosController: SosController,
  // HU-027/S2: el controlador del punto de seguimiento, junto al del SOS.
  locationController: LocationController,
  // T2/S4-S6: el controlador de las asignaciones, montado por el slice
  // seniors (sub-recurso del perfil) con los casos de uso del slice network.
  assignmentController: SeniorAssignmentController,
): Router {
  const controller = createSeniorController(useCases);
  const router = Router();
  router.post('/', requireSession, requireCaregiver, controller.create);
  router.get('/', requireSession, requireCaregiver, controller.list);
  router.get('/:id', requireSession, requireCaregiver, controller.get);
  // D3: la ficha médica vive en una ruta propia; el detalle público queda
  // igual al objeto del alta y S11 (excluir médicos) se vuelve observable.
  // R3/S2: ya NO lleva `requireCaregiver` a propósito — el adulto mayor lee su
  // propia ficha con su sesión, sin credenciales, y también entra el familiar
  // vinculado. El guard compuesto (`requireActivityActor`) admite los DOS roles
  // y la autorización fina —dueño o vínculo ACTIVE, nunca un `403` que
  // confirme que el id existe— la resuelve el caso de uso con el `404` del
  // slice (S3), igual que en la rutina y la lectura de la bitácora.
  router.get('/:id/medical', requireSession, requireActivityActor, controller.medical);
  router.get('/:id/caregivers', requireSession, requireCaregiver, controller.caregivers);
  // HU-011: la red de cuidadores por invitación. Las cuatro cuelgan del perfil
  // porque exigen el vínculo de quien pide; aceptar vive aparte (S17).
  router.post('/:id/invitations', requireSession, requireCaregiver, controller.invite);
  router.get('/:id/invitations', requireSession, requireCaregiver, controller.listInvitations);
  router.delete(
    '/:id/invitations/:invitationId',
    requireSession,
    requireCaregiver,
    controller.revokeInvitation,
  );
  router.put(
    '/:id/primary-caregiver',
    requireSession,
    requireCaregiver,
    controller.assignPrimary,
  );
  // HU-012: desvincular a un familiar. `caregiverId` es el `id` del listado de
  // familiares; el guard de vínculo vive en el caso de uso y responde el mismo
  // 404 del slice (S7/S14).
  router.delete(
    '/:id/caregivers/:caregiverId',
    requireSession,
    requireCaregiver,
    controller.revokeCaregiver,
  );
  // T2/S4-S6: las asignaciones cuidador×adulto mayor, sub-recurso del perfil
  // con los MISMOS dos guards de la creación (`requireSession` +
  // `requireCaregiver`): asignar, desasignar y encender la confianza son del
  // FAMILIAR (S7) y la autoridad fina — el vínculo `ACTIVE` del perfil, la
  // red T1 de quien asigna, el `409` del par ya asignado y el `404` uniforme
  // — la resuelve el caso de uso, que nunca escribe por un `403`.
  router.post('/:id/assignments', requireSession, requireCaregiver, assignmentController.create);
  router.get('/:id/assignments', requireSession, requireCaregiver, assignmentController.list);
  router.put(
    '/:id/assignments/:caregiverId',
    requireSession,
    requireCaregiver,
    assignmentController.setTrust,
  );
  router.delete(
    '/:id/assignments/:caregiverId',
    requireSession,
    requireCaregiver,
    assignmentController.remove,
  );
  // HU-012/T3: desvincular el dispositivo del adulto mayor (S2/S6/S8/S12-S13).
  // Los mismos dos guards y el mismo 404 del slice; el efecto lo escribe el
  // slice pairing en una sola escritura condicional.
  router.delete('/:id/device', requireSession, requireCaregiver, controller.unlinkDevice);
  // HU-013: la actividad es un sub-recurso del PERFIL (`docs/activities-api.md`),
  // así que se declara acá y no con un `app.use` propio. Los mismos dos guards,
  // más el vínculo `ACTIVE` que exige el caso de uso (S6). El listado es de
  // HU-018: hoy no hay ruta de lectura y no se promete ninguna.
  router.post('/:id/activities', requireSession, requireCaregiver, activityController.create);
  // HU-017/S14: la rutina de UN día local. No lleva `requireCaregiver` a
  // propósito: el adulto mayor ve su rutina con su propia sesión, sin
  // credenciales, y cualquier familiar vinculado también —mirar no decide—. La
  // autorización fina la resuelve el caso de uso, que responde el 404 del slice.
  router.get(
    '/:id/activities',
    requireSession,
    requireActivityActor,
    activityController.routine,
  );
  // HU-020/S2/S6: las omisiones del día, el espejo de la rutina. Los MISMOS
  // guards (`requireSession` + `requireActivityActor`): el adulto mayor y
  // cualquier familiar vinculado leen — mirar no decide (S6) y la omisión es
  // información para toda la red de cuidadores —, y la autorización fina la
  // resuelve el caso de uso con el `404 SENIOR_NOT_FOUND` uniforme. Ruta
  // PROPIA y no un parámetro de `GET …/activities` (S2): la agenda del adulto
  // mayor y la alerta del familiar son dos lecturas con propósitos distintos.
  // Es lectura pura: no escribe nada y no abre socket ni push (D2/D3).
  router.get(
    '/:id/omissions',
    requireSession,
    requireActivityActor,
    activityController.omissions,
  );
  // HU-021/S2: la nota de la bitácora es un sub-recurso del PERFIL, igual que
  // la actividad: se declara acá y no con un `app.use` propio. Los mismos dos
  // guards de la creación (`requireSession` + `requireCaregiver`): una sesión
  // `SENIOR` no escribe la bitácora de nadie (S5), y la autorización fina —
  // el vínculo `ACTIVE`— la resuelve el caso de uso con el `404` del slice.
  router.post('/:id/logbook', requireSession, requireCaregiver, logEntryController.create);
  // HU-022/S1/S6: la lectura del día de la bitácora, y el avance de los tres
  // alcances al lado (S2/S6). NO llevan `requireCaregiver` a propósito — es la
  // corrección de la R2 de la sesión del front: el adulto mayor LEE la bitácora
  // de su perfil con su propia sesión, sin credenciales, y cualquier familiar
  // vinculado también (mirar no decide). Los guards son los mismos de la
  // rutina (`requireSession` + `requireActivityActor`) y la autorización fina —
  // la RELACIÓN con el perfil la resuelve el caso de uso con el puerto
  // `SeniorActorPort`, que responde el `404 SENIOR_NOT_FOUND` uniforme para
  // ajeno, inexistente, mal formado y para una sesión `SENIOR` que no es la
  // suya. La escritura conserva SU par de guards (el `requireCaregiver` de
  // arriba): una sesión `SENIOR` no escribe notas, pero sí las lee.
  router.get('/:id/logbook', requireSession, requireActivityActor, logEntryController.list);
  router.get('/:id/progress', requireSession, requireActivityActor, logEntryController.progress);
  // HU-024/S2: la activación del SOS es un sub-recurso del PERFIL, igual que
  // la actividad y la nota. NO lleva `requireCaregiver` a propósito: el adulto
  // mayor activa SU alarma con su propia sesión, sin credenciales (L3), así
  // que el guard admite los dos roles y la autorización fina — sólo
  // `SENIOR_SELF` activa; un familiar vinculado recibe `403 SOS_SENIOR_ONLY`
  // y un perfil ajeno el `404 SENIOR_NOT_FOUND` uniforme — la resuelve el
  // caso de uso, que nunca escribe por un 403.
  router.post('/:id/sos', requireSession, requireActivityActor, sosController.report);
  // HU-024/S5: la lectura de la alerta abierta, con los MISMOS guards que la
  // rutina y la bitácora: las TRES relaciones leen — el adulto mayor y toda la
  // red de cuidadores, porque atender una emergencia exige verla. Sin canal
  // realtime todavía (D2), el panel la descubre consultando; «sin emergencia»
  // es `200 { alert: null }`, no un error.
  router.get('/:id/sos', requireSession, requireActivityActor, sosController.get);
  // HU-026/S2: el «Atendida», con los MISMOS guards de la lectura. Las TRES
  // relaciones atienden —atender una emergencia exige verla, y la etiqueta
  // `OWNER` no cambia autorizaciones (L14)— y la autorización fina la resuelve
  // el caso de uso con el `404 SENIOR_NOT_FOUND` uniforme. `200 { alert: null }`
  // cuando no había ninguna abierta: es el mismo estado normal del `GET`.
  router.post('/:id/sos/attend', requireSession, requireActivityActor, sosController.attend);
  // HU-027/S3: el punto de seguimiento es un sub-recurso del PERFIL, igual
  // que el SOS: se declara acá y no con un `app.use` propio. El punto lo
  // manda el TELÉFONO DEL ADULTO MAYOR, así que el guard admite los dos
  // roles y la autoridad fina — sólo `SENIOR_SELF` escribe; un familiar
  // vinculado recibe `403 LOCATION_SENIOR_ONLY` y un perfil ajeno/mal
  // formado el `404 SENIOR_NOT_FOUND` uniforme — la resuelve el caso de
  // uso, que nunca escribe por un 403. El consentimiento (C6, S4/T3) es del
  // adulto y el dato es SUYO: por eso un cuidador vinculado tampoco manda
  // puntos.
  router.post('/:id/location', requireSession, requireActivityActor, locationController.record);
  // HU-027/T4 (S1-S6): la lectura del día de la ubicación, junto al envío
  // (sub-recurso del PERFIL, igual que el resto). NO lleva `requireCaregiver`
  // a propósito: las TRES relaciones leen — el adulto mayor ve su propia
  // ubicación con su sesión (nunca un guard de cuidador a secas) y toda la
  // red de cuidadores también, porque acompañar exige saber dónde está. La
  // autoridad fina la resuelve el caso de uso con el `404 SENIOR_NOT_FOUND`
  // uniforme para ajeno, inexistente, mal formado y la sesión `SENIOR` que
  // no es la suya; la `?date` inválida es el MISMO `400 INVALID_DATE` de la
  // rutina y de la bitácora, juzgado ANTES de la autoridad. Es lectura
  // pura: no escribe nada (S4) y no exige el consentimiento (S5).
  router.get('/:id/location', requireSession, requireActivityActor, locationController.list);
  // HU-027/S4 (T3): las rutas del consentimiento, juntas del punto y con los
  // MISMOS dos guards `requireSession` + `requireActivityActor`: la
  // autoridad fina — sólo `SENIOR_SELF` otorga y revoca, C4/C6 — la
  // resuelve el caso de uso (que no escribe por 403 ni inventa instantes).
  // `POST` es idempotente conservando el `grantedAt` original y `DELETE`
  // borra los puntos del perfil en el mismo acto, con `200` siempre.
  router.post(
    '/:id/location-consent',
    requireSession,
    requireActivityActor,
    locationController.grantConsent,
  );
  router.delete(
    '/:id/location-consent',
    requireSession,
    requireActivityActor,
    locationController.revokeConsent,
  );
  // HU-015: editar la serie de una actividad (`docs/activities-api.md`, «Editar
  // una actividad»). `:activityId` puede ser cualquier ocurrencia: la unidad que
  // se edita es la serie y el alcance lo decide el caso de uso (S4).
  router.patch(
    '/:id/activities/:activityId',
    requireSession,
    requireCaregiver,
    activityController.update,
  );
  // HU-016: retirar la actividad de la rutina sin destruir su historial
  // (`docs/activities-api.md`, «Eliminar una actividad»). Las mismas guardas y
  // el mismo `:activityId`: la unidad que se retira es la serie y responde `204`.
  router.delete(
    '/:id/activities/:activityId',
    requireSession,
    requireCaregiver,
    activityController.retire,
  );
  // HU-017: decidir UNA ocurrencia (S8). No lleva `requireCaregiver` a
  // propósito: el adulto mayor aprueba o rechaza sobre su propio perfil con su
  // sesión, sin credenciales (S7), así que el guard admite los dos roles y la
  // autorización fina —vínculo `ACTIVE` y etiqueta `OWNER`— la resuelve el caso
  // de uso, que responde 404 o 403 con el cuerpo del contrato.
  router.put(
    '/:id/activities/:activityId/approval',
    requireSession,
    requireActivityActor,
    activityController.decide,
  );
  // HU-019/S8: la marca de cumplimiento, sobre el mismo sub-recurso que la
  // decisión y con los MISMOS guards: confirma el adulto mayor sobre su perfil o
  // el cuidador de confianza (S7), y la autorización fina la resuelve el caso de
  // uso —`403` para el familiar vinculado sin la etiqueta, `404` para el resto—.
  // `PUT` escribe la marca y `DELETE` la borra; las dos son idempotentes (S5) y
  // las dos responden `200 { activity }`, porque el recurso no sale de la API.
  router.put(
    '/:id/activities/:activityId/completion',
    requireSession,
    requireActivityActor,
    activityController.confirm,
  );
  router.delete(
    '/:id/activities/:activityId/completion',
    requireSession,
    requireActivityActor,
    activityController.undo,
  );
  return router;
}
