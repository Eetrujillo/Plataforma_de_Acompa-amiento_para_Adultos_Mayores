import type { RequestHandler, Router } from 'express';
import { GenerateNetworkQr } from './application/GenerateNetworkQr.ts';
import { RedeemNetworkQr } from './application/RedeemNetworkQr.ts';
import { ListCaregiversOfFamiliar } from './application/ListCaregiversOfFamiliar.ts';
import { ListFamiliarsOfCaregiver } from './application/ListFamiliarsOfCaregiver.ts';
import { UnlinkNetworkCaregiver } from './application/UnlinkNetworkCaregiver.ts';
import { AssignCaregiverToSenior } from './application/AssignCaregiverToSenior.ts';
import { UnassignCaregiverFromSenior } from './application/UnassignCaregiverFromSenior.ts';
import { SetAssignmentTrust } from './application/SetAssignmentTrust.ts';
import { ListAssignmentsOfSenior } from './application/ListAssignmentsOfSenior.ts';
import { ListAssignedSeniors } from './application/ListAssignedSeniors.ts';
import type { NetworkTokenRepositoryPort } from './application/NetworkTokenRepositoryPort.ts';
import type { CaregiverNetworkRepositoryPort } from './application/CaregiverNetworkRepositoryPort.ts';
import type { NetworkQrEncoderPort } from './application/NetworkQrEncoderPort.ts';
import type { CaregiverAssignmentRepositoryPort } from './application/SeniorAssignmentRepositoryPort.ts';
import type { PendingActivityReassignmentPort } from './application/PendingActivityReassignmentPort.ts';
import type { AccessibleSeniorPort } from './application/AccessibleSeniorPort.ts';
import { requireRole } from '../../shared/middlewares/requireRole.ts';
import { createNetworkRoutes } from './infrastructure/networkRoutes.ts';
import type { NetworkUseCases } from './infrastructure/NetworkController.ts';
import { createMongooseNetworkTokenRepository } from './infrastructure/MongooseNetworkTokenRepository.ts';
import { createMongooseCaregiverNetworkRepository } from './infrastructure/MongooseCaregiverNetworkRepository.ts';
import { createMongooseSeniorAssignmentRepository } from './infrastructure/MongooseSeniorAssignmentRepository.ts';
import { createCaregiverAssignmentLookupAdapter } from './infrastructure/CaregiverAssignmentLookupAdapter.ts';
import { createSeniorAssignmentController } from './infrastructure/SeniorAssignmentController.ts';
import { createNetworkQrEncoder } from './infrastructure/QrGenerator.ts';
import { NETWORK_QR_TTL_MINUTES } from './domain/networkToken.ts';

export { createMongooseNetworkTokenRepository };
export { createMongooseCaregiverNetworkRepository };
export { createMongooseSeniorAssignmentRepository };
export { createNetworkQrEncoder };
export { createCaregiverAssignmentLookupAdapter };
export { createSeniorAssignmentController };
export type {
  SeniorAssignmentController,
  SeniorAssignmentUseCases,
} from './infrastructure/SeniorAssignmentController.ts';
export { GenerateNetworkQr } from './application/GenerateNetworkQr.ts';
export type { NetworkQrResult } from './application/GenerateNetworkQr.ts';
export { RedeemNetworkQr } from './application/RedeemNetworkQr.ts';
export { UnlinkNetworkCaregiver } from './application/UnlinkNetworkCaregiver.ts';
export { AssignCaregiverToSenior } from './application/AssignCaregiverToSenior.ts';
export { UnassignCaregiverFromSenior } from './application/UnassignCaregiverFromSenior.ts';
export { SetAssignmentTrust } from './application/SetAssignmentTrust.ts';
export { ListAssignmentsOfSenior } from './application/ListAssignmentsOfSenior.ts';
export { ListAssignedSeniors } from './application/ListAssignedSeniors.ts';
export type { NetworkTokenRepositoryPort } from './application/NetworkTokenRepositoryPort.ts';
export type {
  CaregiverNetworkRepositoryPort,
  NetworkMemberSummary,
  NetworkLinkOutcome,
} from './application/CaregiverNetworkRepositoryPort.ts';
export type { NetworkQrEncoderPort } from './application/NetworkQrEncoderPort.ts';
export type {
  CaregiverAssignmentRepositoryPort,
  SeniorAssignmentOutcome,
  SeniorAssignmentTrustOutcome,
} from './application/SeniorAssignmentRepositoryPort.ts';
export type { PendingActivityReassignmentPort } from './application/PendingActivityReassignmentPort.ts';
export type { AccessibleSeniorPort, AccessibleSenior } from './application/AccessibleSeniorPort.ts';
export type {
  AssignedSeniorSummary,
  SeniorAssignmentActiveRecord,
  SeniorAssignmentInput,
  SeniorAssignmentMemberSummary,
  SeniorAssignmentStatus,
} from './domain/seniorAssignment.ts';
export type { CaregiverAssignmentLookupPort } from '../seniors/application/CaregiverAssignmentLookupPort.ts';
export { NETWORK_QR_TTL_MINUTES } from './domain/networkToken.ts';

/** Los casos de uso de las asignaciones que el router de seniors monta (T2/S4-S6). */
export interface SeniorAssignmentUseCasesBundle {
  assignCaregiverToSenior: AssignCaregiverToSenior;
  unassignCaregiverFromSenior: UnassignCaregiverFromSenior;
  setAssignmentTrust: SetAssignmentTrust;
  listAssignmentsOfSenior: ListAssignmentsOfSenior;
  listAssignedSeniors: ListAssignedSeniors;
}

/**
 * T2/S4-S6 — compone los casos de uso de las asignaciones. Los invoca el
 * router de `/api/seniors` (la asignación es un sub-recurso del perfil) y el
 * router de `/api/network` (el Espacio Cuidador del cuidador), siempre con
 * las MISMAS instancias de los puertos: una sola definición de cada regla.
 */
export function buildAssignmentUseCases(deps: {
  /** Autorización del familiar: vínculo `ACTIVE` con el perfil (el camino canónico de HU-005). */
  accessibleSenior: AccessibleSeniorPort;
  /** La red T1: de ella salen los cuidadores que se pueden asignar (S4). */
  caregiverNetworkRepository: CaregiverNetworkRepositoryPort;
  /** La colección de asignaciones (mongoose o doble en tests). */
  seniorAssignments: CaregiverAssignmentRepositoryPort;
  /** T2/S5: la transición al desasignar, implementada por el slice activities. */
  assignmentActivities: PendingActivityReassignmentPort;
  /** Reloj del servidor: fija `assignedAt`/`removedAt` y los sellos de la transición. */
  clock: { now(): Date };
}): SeniorAssignmentUseCasesBundle {
  const listDeps = { assignments: deps.seniorAssignments };
  return {
    assignCaregiverToSenior: new AssignCaregiverToSenior({
      accessibleSenior: deps.accessibleSenior,
      networkRepository: deps.caregiverNetworkRepository,
      assignments: deps.seniorAssignments,
      clock: deps.clock,
    }),
    unassignCaregiverFromSenior: new UnassignCaregiverFromSenior({
      accessibleSenior: deps.accessibleSenior,
      assignments: deps.seniorAssignments,
      pendingActivities: deps.assignmentActivities,
      clock: deps.clock,
    }),
    setAssignmentTrust: new SetAssignmentTrust({
      accessibleSenior: deps.accessibleSenior,
      assignments: deps.seniorAssignments,
    }),
    listAssignmentsOfSenior: new ListAssignmentsOfSenior({
      accessibleSenior: deps.accessibleSenior,
      ...listDeps,
    }),
    listAssignedSeniors: new ListAssignedSeniors(listDeps),
  };
}

/**
 * Dependencias del slice network. Los puertos son OBLIGATORIOS: los
 * adaptadores se instancian en la composición raíz y el router no arma
 * ninguno por su cuenta, así que un olvido rompe el arranque, no el primer
 * pedido (la misma regla de los slices activities/logbook/sos/location).
 */
export interface NetworkDependencies {
  /** Colección propia de tokens del QR personal (mongoose o doble en tests). */
  networkTokenRepository: NetworkTokenRepositoryPort;
  /** Colección propia de vínculos cuidador↔familiar (mongoose o doble). */
  caregiverNetworkRepository: CaregiverNetworkRepositoryPort;
  /**
   * T2/S4: colección propia de asignaciones cuidador×adulto mayor (mongoose o
   * doble). La comparte el router de seniors, que monta el sub-recurso
   * `/api/seniors/:id/assignments` con los mismos casos de uso.
   */
  seniorAssignments: CaregiverAssignmentRepositoryPort;
  /**
   * T2/S5/S9: la transición al desasignar — las pendientes del cuidador
   * saliente quedan a nombre del familiar. La implementa el slice activities
   * sobre su repositorio; en producción es
   * `createActivityAuthorshipReassignmentAdapter(activityRepository)`.
   */
  assignmentActivities: PendingActivityReassignmentPort;
  /** Codificador del PNG data URL. */
  networkQrEncoder: NetworkQrEncoderPort;
  /** Reloj del servidor: fija el vencimiento del token y el instante del vínculo. */
  clock: () => Date;
  /**
   * `NETWORK_QR_TTL_MINUTES` en minutos. Opcional: si falta, manda la
   * constante del dominio (24 h) — el caso de uso nunca duplica ese número.
   */
  networkQrTtlMinutes?: number;
}

/**
 * Punto de montaje del slice network: compone los casos de uso y devuelve el
 * router. El guard de sesión llega armado (lo comparte con el resto de los
 * routers); el de rol es propio del slice: `requireRole('CAREGIVER')` aplica
 * en TODAS las rutas — el adulto mayor no tiene nada que hacer acá.
 */
export function buildNetworkRouter(
  deps: NetworkDependencies & { requireSession: RequestHandler },
): Router {
  const useCases: NetworkUseCases = {
    generateNetworkQr: new GenerateNetworkQr({
      networkTokenRepository: deps.networkTokenRepository,
      networkQrEncoder: deps.networkQrEncoder,
      clock: deps.clock,
      ttlMinutes: deps.networkQrTtlMinutes ?? NETWORK_QR_TTL_MINUTES,
    }),
    redeemNetworkQr: new RedeemNetworkQr({
      tokenRepository: deps.networkTokenRepository,
      networkRepository: deps.caregiverNetworkRepository,
      clock: deps.clock,
    }),
    listCaregiversOfFamiliar: new ListCaregiversOfFamiliar({
      networkRepository: deps.caregiverNetworkRepository,
    }),
    listFamiliarsOfCaregiver: new ListFamiliarsOfCaregiver({
      networkRepository: deps.caregiverNetworkRepository,
    }),
    listAssignedSeniors: new ListAssignedSeniors({
      assignments: deps.seniorAssignments,
    }),
    unlinkNetworkCaregiver: new UnlinkNetworkCaregiver({
      networkRepository: deps.caregiverNetworkRepository,
      assignments: deps.seniorAssignments,
      pendingActivities: deps.assignmentActivities,
      clock: deps.clock,
    }),
  };
  return createNetworkRoutes(useCases, deps.requireSession, requireRole('CAREGIVER'));
}
