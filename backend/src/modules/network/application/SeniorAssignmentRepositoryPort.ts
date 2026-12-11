/**
 * T2/S4-S6 — puerto de la colección de asignaciones cuidador×adulto mayor
 * (colección `caregiverassignments`). Lo declara este slice porque la
 * asignación es la segunda pieza de la red del cuidador: la primera (el
 * vínculo cuidador↔familiar) también vive acá, y el `409`, el `404` uniforme
 * y la idempotencia son decisiones del mismo contrato.
 *
 * El slice `seniors` consume una PORCIÓN de lectura de este puerto a través de
 * su propio puerto angosto (`CaregiverAssignmentLookupPort`, en
 * `modules/seniors/application/`): el adaptador que extiende la autoridad por
 * RELACIÓN (`SeniorActorPort`) pregunta por la asignación `ACTIVE` de un par,
 * nunca consulta la colección por su cuenta.
 */
import type {
  AssignedSeniorSummary,
  SeniorAssignmentActiveRecord,
  SeniorAssignmentInput,
  SeniorAssignmentMemberSummary,
} from '../domain/seniorAssignment.ts';

export type {
  AssignedSeniorSummary,
  SeniorAssignmentActiveRecord,
  SeniorAssignmentInput,
  SeniorAssignmentMemberSummary,
} from '../domain/seniorAssignment.ts';

/** El resultado del alta. `ALREADY_ASSIGNED` no escribe (el 409 del contrato). */
export interface SeniorAssignmentOutcome {
  readonly outcome: 'CREATED' | 'ALREADY_ASSIGNED';
  readonly assignment: SeniorAssignmentMemberSummary;
}

/** El resultado del interruptor de confianza. `UNCHANGED` no escribe. */
export interface SeniorAssignmentTrustOutcome {
  readonly outcome: 'UPDATED' | 'UNCHANGED';
  readonly assignment: SeniorAssignmentMemberSummary;
}

export interface CaregiverAssignmentRepositoryPort {
  /**
   * S4: alta condicional de la asignación — un par (perfil, cuidador) tiene
   * UNA asignación activa (índice único parcial). Nace con la confianza
   * apagada: el interruptor es otro acto (S6). El cuidador desasignado puede
   * volver a asignarse con un documento nuevo, que conserva la historia del
   * anterior.
   */
  assign(input: SeniorAssignmentInput): Promise<SeniorAssignmentOutcome>;

  /** La asignación `ACTIVE` del par, o `null` — el 404 uniforme lo arma el caso de uso. */
  findActiveAssignment(
    seniorId: string,
    caregiverId: string,
  ): Promise<SeniorAssignmentActiveRecord | null>;

  /**
   * S5: desasignar es desactivar, nunca borrar. Escritura condicional sobre la
   * asignación `ACTIVE`: `REMOVED` es la transición; `ALREADY_REMOVED` es la
   * idempotencia (reintentar sobre lo ya desasignado no escribe nada, como en
   * T1/S9 y HU-012/S8); `NOT_ASSIGNED` es el par inexistente, el id mal
   * formado o la asignación ajena — el `404` uniforme.
   */
  unassign(
    seniorId: string,
    caregiverId: string,
    removedAt: Date,
  ): Promise<'REMOVED' | 'ALREADY_REMOVED' | 'NOT_ASSIGNED'>;

  /**
   * S6: el interruptor de confianza, en UNA escritura condicional
   * (`trusted: { $ne: pedido }`): `UPDATED` es la transición, `UNCHANGED` es
   * repetir el mismo valor — el reintento no escribe nada — y `NOT_ASSIGNED`
   * es el `404` uniforme. La regla es por (cuidador × adulto mayor): cambiarla
   * para un perfil no toca las demás asignaciones del cuidador.
   */
  setTrust(
    seniorId: string,
    caregiverId: string,
    trusted: boolean,
  ): Promise<SeniorAssignmentTrustOutcome | 'NOT_ASSIGNED'>;

  /** La asignación activa del par con el nombre del cuidador, para el `200` del interruptor. */
  getAssignmentSummary(
    seniorId: string,
    caregiverId: string,
  ): Promise<SeniorAssignmentMemberSummary | null>;

  /** Las asignaciones `ACTIVE` del perfil, de la más antigua a la más nueva. */
  listAssignmentsOfSenior(seniorId: string): Promise<SeniorAssignmentMemberSummary[]>;

  /** S4: el Espacio Cuidador — los perfiles asignados al cuidador, del más antiguo al más nuevo. */
  listAssignedSeniorsOfCaregiver(caregiverId: string): Promise<AssignedSeniorSummary[]>;

  /** Los ids de los cuidadores con asignación `ACTIVE` en el perfil (audiencia realtime del SOS, S8). */
  listActiveCaregiverIdsOfSenior(seniorId: string): Promise<string[]>;

  /**
   * S9: cae TODA la asignación `ACTIVE` que este familiar hizo a este cuidador
   * (las de otros familiares no: cada asignación guarda quién la hizo, S4).
   * Devuelve el perfil de TODAS las asignaciones del par — también las ya
   * `REMOVED`, que una interrupción pudo dejar con la transición S5 sin
   * correr — para que el caso de uso la corra en cada uno: el reintento del
   * `204` completa lo que quedó a medias (R4-RETRY-GAP). La transición es
   * idempotente, así que re-corrla sobre un perfil ya reparado no escribe nada.
   */
  dropForFamiliar(
    familiarId: string,
    caregiverId: string,
    removedAt: Date,
  ): Promise<readonly { seniorId: string }[]>;
}
