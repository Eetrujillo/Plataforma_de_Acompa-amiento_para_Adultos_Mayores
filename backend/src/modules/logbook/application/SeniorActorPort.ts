/**
 * HU-022/T3 — puerto de AUTORIZACIÓN del slice logbook por RELACIÓN (S6).
 *
 * Era lo que faltaba del par: la escritura de HU-021 se autoriza con el
 * vínculo (`AccessibleSeniorPort`), pero la LECTURA también la abre una sesión
 * `SENIOR` — el adulto mayor lee la bitácora de SU perfil sin credenciales —,
 * y para eso no basta el id del familiar: hace falta saber qué relación tiene
 * el actor con el perfil (S6).
 *
 * Es el MISMO puerto que el slice activities usa para la rutina (HU-017/S7):
 * se declara PROPIO del slice en vez de importarlo de activities —la misma
 * regla de `AccessibleSeniorPort`— para que `logbook` no dependa del slice
 * activities, y el adaptador que lo implementa es el MISMO
 * `createSeniorActorAdapter` de `modules/seniors/infrastructure/` sobre
 * `loadAccessibleSenior`: las tres relaciones (`SENIOR_SELF`,
 * `TRUSTED_CAREGIVER`, `CAREGIVER`) tienen una sola definición en el repo.
 *
 * El puerto devuelve `null` para ajeno, inexistente, mal formado y para una
 * `SENIOR` que pregunta por otro perfil — indistinguibles: el 404 lo arma el
 * caso de uso, que es quien conoce los códigos de error.
 */
import type { AccessibleSenior } from './AccessibleSeniorPort.ts';

/**
 * S6: las tres relaciones posibles con el perfil del path. Lectura para TODAS:
 * mirar no decide (ni la escritura de notas es decisión de confianza).
 */
export type SeniorActorRelation =
  | 'SENIOR_SELF'
  | 'TRUSTED_CAREGIVER'
  | 'CAREGIVER'
  // T2/S8: la cuarta relación — el cuidador ASIGNADO a este perfil por un
  // familiar de la red T1 (S4). Las lecturas pasan (mirar no decide), la
  // escritura de notas de bitácora y el atender un SOS pasan (S7), y lo que
  // exige `SENIOR_SELF` sigue exigiéndolo (el SOS, la ubicación, el
  // consentimiento): ninguna regla nueva, la misma comparación estricta.
  | 'ASSIGNED_CAREGIVER';

/** Lo que el puerto devuelve cuando el actor puede ver el perfil. */
export interface SeniorActor extends AccessibleSenior {
  /** S6: la relación con el perfil, para que el caso de uso decida qué permite. */
  readonly relation: SeniorActorRelation;
}

/** El actor tal como llega de la sesión: id y rol, nunca del cuerpo. */
export interface SeniorActorRequest {
  readonly id: string;
  readonly role: string;
}

export interface SeniorActorPort {
  /**
   * S6: el perfil con la relación del actor, o `null` cuando el perfil es ajeno,
   * inexistente, está mal formado o la sesión `SENIOR` no es la suya — los
   * cuatro indistinguibles, como en el `404 SENIOR_NOT_FOUND` del slice.
   */
  resolveSeniorActor(
    seniorId: string,
    actor: SeniorActorRequest,
  ): Promise<SeniorActor | null>;
}
