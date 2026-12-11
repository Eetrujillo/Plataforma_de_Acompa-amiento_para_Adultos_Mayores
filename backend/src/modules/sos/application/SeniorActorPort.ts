/**
 * HU-024/T3 — puerto angosto de AUTORIDAD del slice sos por RELACIÓN (S2).
 *
 * La presión sostenida es del adulto: la ruta lleva el guard de los dos roles
 * (`requireSession` + `requireActivityActor`) y la autorización FINA — qué
 * relación tiene el actor con el perfil — la resuelve el caso de uso con este
 * puerto, no el guard.
 *
 * Es el MISMO puerto que los slices activities y logbook usan: se declara
 * PROPIO del slice en vez de importarlo de activities —la misma regla de
 * `AccessibleSeniorPort`— para que `sos` no dependa del slice activities, y el
 * adaptador que lo implementa es el MISMO `createSeniorActorAdapter` de
 * `modules/seniors/infrastructure/` sobre `loadAccessibleSenior`: las tres
 * relaciones (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`) tienen una sola
 * definición en el repo.
 *
 * El puerto devuelve `null` para ajeno, inexistente, mal formado y para una
 * `SENIOR` que pregunta por otro perfil — indistinguibles: el 404 lo arma el
 * caso de uso, que es quien conoce los códigos de error.
 */
/** La forma mínima del perfil que el caso de uso necesita: id y zona. */
interface AccessibleSenior {
  readonly id: string;
  readonly timezone: string;
}

/**
 * S2: las tres relaciones posibles con el perfil del path. La ESCRITURA del
 * SOS sólo la permite la primera; la LECTURA (S5) las abre todas — atender
 * una emergencia exige verla.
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
  /** S2: la relación con el perfil, para que el caso de uso decida qué permite. */
  readonly relation: SeniorActorRelation;
}

/** El actor tal como llega de la sesión: id y rol, nunca del cuerpo. */
export interface SeniorActorRequest {
  readonly id: string;
  readonly role: string;
}

export interface SeniorActorPort {
  /**
   * S2: el perfil con la relación del actor, o `null` cuando el perfil es ajeno,
   * inexistente, está mal formado o la sesión `SENIOR` no es la suya — los
   * cuatro indistinguibles, como en el `404 SENIOR_NOT_FOUND` del slice.
   */
  resolveSeniorActor(
    seniorId: string,
    actor: SeniorActorRequest,
  ): Promise<SeniorActor | null>;
}
