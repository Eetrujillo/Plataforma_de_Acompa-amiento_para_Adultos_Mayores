import type { RequestHandler, Router } from 'express';
import { AcceptCaregiverInvitation } from './application/AcceptCaregiverInvitation.ts';
import { AssignPrimaryCaregiver } from './application/AssignPrimaryCaregiver.ts';
import type { CaregiverInvitationRepositoryPort } from './application/CaregiverInvitationRepositoryPort.ts';
import type { ActivityApprovalResetPort } from './application/ActivityApprovalResetPort.ts';
import { CreateSeniorProfile } from './application/CreateSeniorProfile.ts';
import { GetSeniorMedicalRecord } from './application/GetSeniorMedicalRecord.ts';
import { GetSeniorProfile } from './application/GetSeniorProfile.ts';
import { InviteCaregiver } from './application/InviteCaregiver.ts';
import { ListCaregiverInvitations } from './application/ListCaregiverInvitations.ts';
import { ListSeniorCaregivers } from './application/ListSeniorCaregivers.ts';
import { ListSeniorProfiles } from './application/ListSeniorProfiles.ts';
import { RevokeCaregiverInvitation } from './application/RevokeCaregiverInvitation.ts';
import { RevokeCaregiverLink } from './application/RevokeCaregiverLink.ts';
import { UnlinkSeniorDevice } from './application/UnlinkSeniorDevice.ts';
import type { SeniorRepositoryPort } from './application/SeniorRepositoryPort.ts';
import {
  buildActivitiesUseCases,
  createActivityController,
} from '../activities/index.ts';
import type {
  AccessibleSeniorPort,
  ActivityRepositoryPort,
  SeniorActorPort,
} from '../activities/index.ts';
import {
  buildLogbookUseCases,
  createLogbookController,
} from '../logbook/index.ts';
import type {
  LogEntryRepositoryPort,
} from '../logbook/index.ts';
import type { PublicationNoticePort } from '../activities/index.ts';
import {
  buildSosUseCases,
  createSosController,
} from '../sos/index.ts';
import type {
  SosAlertRepositoryPort,
  SosNotifierPort,
} from '../sos/index.ts';
import {
  buildLocationUseCases,
  createLocationController,
} from '../location/index.ts';
import type {
  LocationConsentPort,
  LocationPointRepositoryPort,
} from '../location/index.ts';
import type { DeviceHeartbeatPort } from '../device/index.ts';
// T2/S4-S6: la asignación cuidador×adulto mayor es un sub-recurso del perfil,
// igual que la actividad, la nota y el SOS, así que este router la monta. La
// colección y los casos de uso viven en el slice network (la red del cuidador
// es suya): acá se componen con los puertos obligatorios de abajo.
import {
  buildAssignmentUseCases,
  createSeniorAssignmentController,
} from '../network/index.ts';
import type {
  CaregiverNetworkRepositoryPort,
  CaregiverAssignmentRepositoryPort,
  PendingActivityReassignmentPort,
} from '../network/index.ts';
import type { SeniorDevicePort } from '../pairing/application/SeniorDevicePort.ts';
import type { Clock } from '../auth/application/RegisterCaregiver.ts';
import type { LoginIpLimitPort } from '../auth/application/Login.ts';
import { LoginIpThrottle } from '../auth/application/LoginIpThrottle.ts';
import { ResendThrottle } from '../auth/application/ResendThrottle.ts';
import type { EmailSenderPort } from '../auth/application/EmailSenderPort.ts';
import { requireAnyRole, requireRole } from '../../shared/middlewares/requireRole.ts';
import { createSeniorRoutes } from './infrastructure/seniorRoutes.ts';
import { createInvitationRoutes } from './infrastructure/invitationRoutes.ts';
import type { SeniorsUseCases } from './infrastructure/SeniorController.ts';
import { createMongooseSeniorRepository } from './infrastructure/MongooseSeniorRepository.ts';
import { createMongooseCaregiverInvitationRepository } from './infrastructure/MongooseCaregiverInvitationRepository.ts';

export type { CaregiverSummary, SeniorRepositoryPort } from './application/SeniorRepositoryPort.ts';
export type {
  CaregiverInvitationRecord,
  CaregiverInvitationRepositoryPort,
  PendingInvitationSummary,
} from './application/CaregiverInvitationRepositoryPort.ts';
export type { SeniorMedicalRecord } from './domain/seniorProfile.ts';
export type { ActivityApprovalResetPort } from './application/ActivityApprovalResetPort.ts';
export { createMongooseSeniorRepository };
export { createMongooseCaregiverInvitationRepository };
export { createAccessibleSeniorAdapter } from './infrastructure/AccessibleSeniorAdapter.ts';
export { createSeniorActorAdapter } from './infrastructure/SeniorActorAdapter.ts';
export { createSeniorSosAudienceAdapter } from './infrastructure/SeniorSosAudienceAdapter.ts';
export { requireRole, requireAnyRole } from '../../shared/middlewares/requireRole.ts';

/** Dependencias del slice seniors, como el resto de los módulos (D6). */
export interface SeniorsDependencies {
  seniorRepository: SeniorRepositoryPort;
  /**
   * HU-012/T3: puerto del DISPOSITIVO. La escritura de `linkStatus` y del
   * `sessionVersion` del perfil es del slice `pairing` (es el único lugar que
   * toca `linkStatus`); este slice sólo autoriza y delega. En producción es la
   * MISMA instancia que `redeemSeniorWriter`. Es obligatorio: una composición
   * sin él no puede desvincular y nadie debe enterarse en runtime.
   */
  seniorDevicePort: SeniorDevicePort;
  /** Reloj del servidor: fija el instante del vínculo OWNER (el `createdAt` del perfil lo pone el motor). */
  clock: () => Date;

  // ─── HU-011: red de cuidadores por invitación ─────────────────────────────

  /** Colección propia de invitaciones (S2), adaptador mongoose o doble en tests. */
  invitationRepository: CaregiverInvitationRepositoryPort;
  /** Puerto de correo del módulo auth: la invitación usa su propio método (S25). */
  emailSender: EmailSenderPort;
  /** `APP_URL`: el enlace se arma de acá, nunca de los headers del pedido (S4). */
  appUrl: string;
  /** `INVITE_TOKEN_TTL_MINUTES` (4320 = 72 h), inyectado (S2). */
  inviteTokenTtlMinutes: number;
  /** `INVITE_THROTTLE_MAX` / `INVITE_THROTTLE_WINDOW_MINUTES`, por invitador (S24). */
  inviteThrottleMax: number;
  inviteThrottleWindowMinutes: number;
  /** `INVITE_IP_MAX_ATTEMPTS` / `INVITE_IP_WINDOW_MINUTES`, por IP (S24). */
  inviteIpMaxAttempts: number;
  inviteIpWindowMinutes: number;
  /**
   * Límite por invitador, instancia propia (S24). Opcional para que un test
   * inyecte el suyo; si falta, el montaje construye el in-memory de auth con la
   * config de arriba (mismo mecanismo que los límites de pairing y login).
   */
  inviteThrottle?: ResendThrottle;
  /** Límite por IP del pedido de invitación (S24), instancia propia. */
  inviteIpThrottle?: LoginIpLimitPort;

  // ─── HU-013: actividades del perfil ───────────────────────────────────────

  /**
   * HU-013: colección `activities` del slice activities. **Obligatorio**, por el
   * mismo motivo que `seniorDevicePort`: el adaptador se instancia en el
   * composition root (`server.ts`) y no acá. Una composición a la que se le
   * olvide pasarlo no puede crear actividades, y ese olvido tiene que romper el
   * arranque, no aparecer como un `500` en el primer pedido.
   */
  activityRepository: ActivityRepositoryPort;
  /**
   * HU-013: autorización por vínculo para crear una actividad. **Obligatorio**:
   * en producción es `createAccessibleSeniorAdapter(seniorRepository)`, el único
   * camino canónico de propiedad (HU-005); los tests inyectan el doble o el
   * adaptador real sobre el repositorio falso. `activities` nunca lee
   * `seniorlinks` por su cuenta.
   */
  accessibleSenior: AccessibleSeniorPort;
  /**
   * HU-017/S7: quien decide una actividad. **Obligatorio**, por el mismo motivo
   * que `accessibleSenior`: en producción es
   * `createSeniorActorAdapter(seniorRepository)` y `activities` nunca lee
   * `seniorlinks` por su cuenta. Es un puerto distinto del de arriba porque
   * vincular no es decidir: la etiqueta de confianza es un segundo acto.
   */
  seniorActor: SeniorActorPort;

  // ─── HU-017: reapertura al cambiar el cuidador de confianza ────────────────

  /**
   * HU-017/S15: la escritura que reabre las decisiones del perfil cuando cambia
   * el cuidador de confianza. **Obligatorio**, como `accessibleSenior`: en
   * producción es `createActivityApprovalResetAdapter(activityRepository)` y lo
   * instancia el composition root. Es un puerto propio porque el vínculo vive
   * acá y las ocurrencias viven en `activities`: sin él, una reasignación dejaría
   * el vínculo nuevo con las actividades viejas decididas, y ese olvido tiene que
   * romper el arranque, no aparecer como un estado a medias.
   */
  activityApprovals: ActivityApprovalResetPort;

  // ─── HU-021: bitácora del perfil ──────────────────────────────────────────

  /**
   * HU-021: colección `logentries` del slice logbook. **Obligatorio**, por el
   * mismo motivo que `activityRepository`: el adaptador se instancia en el
   * composition root (`server.ts`) y no acá. Una composición a la que se le
   * olvide pasarlo no puede escribir notas, y ese olvido tiene que romper el
   * arranque, no aparecer como un `500` en el primer pedido.
   */
  logEntryRepository: LogEntryRepositoryPort;

  // ─── HU-024: alerta SOS del perfil ───────────────────────────────────────

  /**
   * HU-024: colección `sosalerts` del slice sos. **Obligatorio**, por el
   * mismo motivo que `activityRepository` y `logEntryRepository`: el adaptador
   * se instancia en el composition root (`server.ts`) y no acá. Una
   * composición a la que se le olvide pasarlo no puede recibir ni leer una
   * alerta, y ese olvido tiene que romper el arranque, no aparecer como un
   * `500` en el primer pedido.
   */
  sosAlertRepository: SosAlertRepositoryPort;
  /**
   * HU-026/T3: puerto del canal realtime (S5/S6). **Obligatorio**, por el
   * mismo motivo que los de arriba: en producción es `createSafeSosNotifier`
   * sobre el notifier del realtime y se instancia en el composition root
   * (`server.ts`). Una composición sin él no puede avisar al panel del
   * cuidador — y ese olvido tiene que romper el arranque, no silenciar la
   * primera emergencia.
   */
  sosNotifier: SosNotifierPort;

  // ─── HU-027: ubicación del perfil ─────────────────────────

  /**
   * HU-027/S2: colección `locationpoints` del slice location. **PUERTO
   * OBLIGATORIO**, por el mismo motivo que `sosAlertRepository`: el
   * adaptador se instancia en el composition root (`server.ts`) y no acá.
   * Una composición a la que se le olvide pasarlo no puede recibir un punto
   * de seguimiento, y ese olvido tiene que romper el arranque, no aparecer
   * como un `500` en el primer pedido.
   */
  locationPointRepository: LocationPointRepositoryPort;
  /**
   * HU-027/S4 (T3): el puerto del CONSENTIMIENTO de ubicación del perfil.
   * **Puerto OBLIGATORIO**, por el mismo motivo que `locationPointRepository`:
   * en producción es `createSeniorLocationConsentAdapter()` (maneja la
   * colección `users`, que es del slice seniors) y se instancia en el
   * composition root (`server.ts`). Una composición sin él no otorga ni
   * revoca consentimiento y no bloquea el punto sin consentimiento — el
   * olvido tiene que romper el arranque, no aparecer en el primer pedido.
   */
  locationConsents: LocationConsentPort;
  /**
   * HU-028/S1: el puerto del latido del dispositivo. **Puerto OBLIGATORIO**,
   * por el mismo motivo que los de arriba: en producción es
   * `createMongooseDeviceHeartbeatAdapter(logger)` (la colección `users`) y
   * se instancia en el composition root. El SOS y el punto completado
   * escriben el latido — una composición sin él no lo escribe nunca y el
   * detector silenciaría perfiles vivos.
   */
  deviceHeartbeats: DeviceHeartbeatPort;

  // ─── T2: las asignaciones cuidador×adulto mayor ─────────────────────────

  /**
   * T2/S4: la red T1 del familiar — de ella salen los cuidadores que se
   * pueden asignar a un perfil. En producción es la MISMA instancia que el
   * router `/api/network` recibe, y es obligatoria por el mismo motivo que
   * los demás puertos de arriba.
   */
  caregiverNetworkRepository: CaregiverNetworkRepositoryPort;
  /**
   * T2/S4: la colección `caregiverassignments` (slice network). La comparte
   * el router `/api/network` para el Espacio Cuidador y para la desvinculación
   * de S9. Puerto OBLIGATORIO: un olvido rompe el arranque.
   */
  seniorAssignments: CaregiverAssignmentRepositoryPort;
  /**
   * T2/S5/S9: la regla de transición al desasignar — las pendientes del
   * cuidador saliente quedan a nombre del familiar. En producción es
   * `createActivityAuthorshipReassignmentAdapter(activityRepository)`, la
   * MISMA instancia que el router `/api/network` recibe. Puerto OBLIGATORIO.
   */
  assignmentActivities: PendingActivityReassignmentPort;
  /**
   * T2/S6: el aviso informativo de la publicación directa. Opcional: el repo
   * todavía no tiene canal realtime/push propio para la creación de
   * actividades y el puerto queda enchufable para cuando exista.
   */
  activityNotices?: PublicationNoticePort;
}

/**
 * Compone los casos de uso una sola vez por app: los comparten el router de
 * `/api/seniors` y el de `/api/invitations` (la aceptación vive fuera del
 * perfil, S17). Los dos throttles son inyectables para los tests, pero el
 * default es el in-memory de auth con la config del slice — nunca un límite
 * global compartido con el login.
 */
function composeSeniorsUseCases(deps: SeniorsDependencies): SeniorsUseCases {
  const clock: Clock = { now: deps.clock };
  const invitationDeps = {
    seniorRepository: deps.seniorRepository,
    invitationRepository: deps.invitationRepository,
    clock,
  };
  return {
    createSeniorProfile: new CreateSeniorProfile({
      seniorRepository: deps.seniorRepository,
      clock,
    }),
    listSeniorProfiles: new ListSeniorProfiles({ seniorRepository: deps.seniorRepository }),
    getSeniorProfile: new GetSeniorProfile({ seniorRepository: deps.seniorRepository }),
    getSeniorMedicalRecord: new GetSeniorMedicalRecord({
      seniorRepository: deps.seniorRepository,
      // R3/F2: la autorización fina es del caso de uso y tiene UNA regla por
      // rama de rol (`SENIOR` → propio id; `CAREGIVER` → vínculo `ACTIVE`).
      // No consume el puerto `SeniorActorPort` de la rutina y la decisión:
      // verificar el vínculo dos veces era guardar la misma regla en dos
      // lugares, y el review R3 la refutó por mutación (borrar cualquiera de
      // las dos comprobaciones no rompía ninguna prueba).
    }),
    listSeniorCaregivers: new ListSeniorCaregivers({ seniorRepository: deps.seniorRepository }),
    // S24: los límites de la invitación son propios del slice; comparten el
    // reloj del servidor para que la ventana avance con el `clock` inyectado.
    inviteCaregiver: new InviteCaregiver({
      ...invitationDeps,
      emailSender: deps.emailSender,
      appUrl: deps.appUrl,
      ttlMinutes: deps.inviteTokenTtlMinutes,
      inviterThrottle:
        deps.inviteThrottle ??
        new ResendThrottle(clock, {
          max: deps.inviteThrottleMax,
          windowMs: deps.inviteThrottleWindowMinutes * 60_000,
        }),
      ipThrottle:
        deps.inviteIpThrottle ??
        new LoginIpThrottle(clock, {
          max: deps.inviteIpMaxAttempts,
          windowMs: deps.inviteIpWindowMinutes * 60_000,
        }),
    }),
    listCaregiverInvitations: new ListCaregiverInvitations(invitationDeps),
    revokeCaregiverInvitation: new RevokeCaregiverInvitation(invitationDeps),
    assignPrimaryCaregiver: new AssignPrimaryCaregiver({
      seniorRepository: deps.seniorRepository,
      // HU-017/S15: la etiqueta cambia y la decisión se reabre, en ese orden.
      activityApprovals: deps.activityApprovals,
      clock,
    }),
    acceptCaregiverInvitation: new AcceptCaregiverInvitation(invitationDeps),
    // HU-012: desvincular a un familiar; el guard de vínculo es del caso de uso.
    revokeCaregiverLink: new RevokeCaregiverLink({
      seniorRepository: deps.seniorRepository,
    }),
    // HU-012/T3: desvincular el dispositivo. La autorización es de este slice y
    // la escritura es del puerto del slice pairing (S2/S12/S13).
    unlinkSeniorDevice: new UnlinkSeniorDevice({
      seniorRepository: deps.seniorRepository,
      seniorDevice: deps.seniorDevicePort,
    }),
  };
}

/**
 * Punto de montaje del módulo seniors: compone los casos de uso y devuelve el
 * router. El guard de sesión llega armado (lo comparte con el resto de los
 * routers); el de rol es propio del slice (D5): `requireRole('CAREGIVER')`
 * aplica en todas las rutas (S20) salvo la de la decisión, que desde HU-017/S7
 * también admite la sesión del adulto mayor sobre su propio perfil.
 */
export function buildSeniorsRouter(
  deps: SeniorsDependencies & { requireSession: RequestHandler },
): Router {
  // HU-013: el caso de uso de actividades entra por acá, no por un router
  // propio: `POST /api/seniors/:id/activities` es sub-recurso del perfil y se
  // declara en `seniorRoutes.ts` con los mismos dos guards.
  const activityUseCases = buildActivitiesUseCases({
    activities: deps.activityRepository,
    accessibleSeniors: deps.accessibleSenior,
    seniorActors: deps.seniorActor,
    // T2/S6: el aviso informativo de la publicación directa (opcional).
    publicationNotices: deps.activityNotices,
    clock: { now: deps.clock },
  });
  // T2/S4-S6: las asignaciones se componen con la MISMA instancia
  // `accessibleSenior` de arriba (una sola definición de «puede abrir este
  // perfil») y los puertos de la red que el composition root instanció.
  const assignmentUseCases = buildAssignmentUseCases({
    accessibleSenior: deps.accessibleSenior,
    caregiverNetworkRepository: deps.caregiverNetworkRepository,
    seniorAssignments: deps.seniorAssignments,
    assignmentActivities: deps.assignmentActivities,
    clock: { now: deps.clock },
  });
  // HU-021: escribir una nota de bitácora (S1-S7 de HU-021). El puerto de
  // autorización es la MISMA instancia `accessibleSenior` de arriba: una sola
  // definición de «puede escribir en este perfil» (HU-005).
  // HU-022: las dos LECTURAS usan los dos puertos de RELACIÓN/AGENDA que la
  // rutina de HU-017 ya resuelve — `seniorActor` y `activityRepository` son la
  // MISMA instancia de arriba: una sola definición de «puede leer» y de «aparece
  // en la rutina». Nada nuevo obligatorio: son las dependencias del slice.
  const logbookUseCases = buildLogbookUseCases({
    logEntries: deps.logEntryRepository,
    // HU-022/S6: la lectura por RELACIÓN con el MISMO adaptador de seniors que
    // la decisión de HU-17: una sola definición de las tres relaciones.
    seniorActors: deps.seniorActor,
    // HU-022/S3: la agenda de la rutina, la MISMA instancia del repositorio de
    // activities; el avance reusa su definición de «aparece en la rutina».
    routines: deps.activityRepository,
    clock: { now: deps.clock },
  });
  // HU-024: activar y leer la alerta SOS (S2-S5). El puerto de autoridad es
  // la MISMA instancia `seniorActor` de arriba: una sola definición de las
  // tres relaciones (la escritura exige `SENIOR_SELF`; la lectura las abre
  // todas), y nada nuevo obligatorio además del repositorio de la colección.
  const sosUseCases = buildSosUseCases({
    sosAlerts: deps.sosAlertRepository,
    seniorActors: deps.seniorActor,
    clock: { now: deps.clock },
    // HU-028/S1: el SOS es latido del dispositivo; el puerto llega armado
    // del composition root (obligatorio en SeniorsDependencies).
    deviceHeartbeat: deps.deviceHeartbeats,
  });
  // HU-027/S3: recibir el punto de seguimiento (S2/S3). El puerto de
  // autoridad es la MISMA instancia `seniorActor` de arriba: una sola
  // definición de las tres relaciones (la escritura del punto exige
  // `SENIOR_SELF`), igual que para el SOS, y nada nuevo obligatorio además
  // del repositorio de la colección.
  const locationUseCases = buildLocationUseCases({
    locationPoints: deps.locationPointRepository,
    // HU-027/S4: el consentimiento es la MISMA regla de autoridad (sólo
    // `SENIOR_SELF`): los TRES casos de uso del slice location comparten la
    // instancia `seniorActor` de arriba y este puerto de consentimiento.
    consents: deps.locationConsents,
    seniorActors: deps.seniorActor,
    clock: { now: deps.clock },
    // HU-028/S1: el punto del teléfono es latido del dispositivo.
    deviceHeartbeat: deps.deviceHeartbeats,
  });
  return createSeniorRoutes(
    composeSeniorsUseCases(deps),
    deps.requireSession,
    requireRole('CAREGIVER'),
    createActivityController(activityUseCases),
    // HU-017/S7: la ruta de la decisión la comparten las dos apps —el adulto
    // mayor decide sobre su perfil con su propia sesión—, así que su guard
    // admite los dos roles. La autorización fina (vínculo y etiqueta) es del
    // caso de uso, que responde 404 o 403 con el cuerpo del contrato.
    requireAnyRole(['CAREGIVER', 'SENIOR']),
    // HU-021: la creación de notas, con los mismos dos guards del alta; las
    // dos lecturas de HU-022 van en el mismo controlador con el guard de
    // lectura (`requireActivityActor`), que es el que también abre la rutina.
    createLogbookController(logbookUseCases),
    // HU-024: las dos rutas del SOS, con el guard de los dos roles
    // (`requireActivityActor`): la autorización fina — sólo `SENIOR_SELF`
    // activa; las tres relaciones leen — la resuelve el caso de uso con el
    // `404` o el `403 SOS_SENIOR_ONLY` del contrato. HU-026/S5-S6: el
    // notificador del canal llega armado (obligatorio arriba): la entrega se
    // hace por el MISMO puerto y el MISMO mapeo en producción y en tests.
    createSosController(sosUseCases, deps.sosNotifier),
    // HU-027/S3: la ruta del punto, con los MISMOS dos guards del SOS
    // (`requireActivityActor`): la autoridad fina — sólo `SENIOR_SELF`
    // escribe, un vinculado recibe `403 LOCATION_SENIOR_ONLY` y un ajeno el
    // `404 SENIOR_NOT_FOUND` — la resuelve el caso de uso, que nunca escribe
    // por un 403.
    createLocationController(locationUseCases),
    // T2/S4-S6: las cuatro rutas del sub-recurso `/assignments`, con el guard
    // de las rutas de siempre (`requireSession` + `requireCaregiver`): la
    // asignación es del FAMILIAR y la autoridad fina — el vínculo del perfil,
    // la red T1 de quien asigna y el `404`/`409` del contrato — la resuelve el
    // caso de uso del slice network.
    createSeniorAssignmentController(assignmentUseCases),
  );
}

/**
 * HU-011/S17: router de `POST /api/invitations/accept`, montado por fuera de
 * `/api/seniors` porque el invitado todavía no conoce —ni tiene por qué— el id
 * del perfil. Lleva sesión y rol, nunca un guard de vínculo.
 */
export function buildInvitationRouter(
  deps: SeniorsDependencies & { requireSession: RequestHandler },
): Router {
  return createInvitationRoutes(
    composeSeniorsUseCases(deps),
    deps.requireSession,
    requireRole('CAREGIVER'),
  );
}
