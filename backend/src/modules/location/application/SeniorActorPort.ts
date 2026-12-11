/**
 * HU-027/T2 — puerto angosto de AUTORIDAD del slice location, la copia
 * PROPIA del slice (la misma decisión de `sos` sobre el de activities, y de
 * activities sobre seniors): la ruta lleva el guard de los dos roles y la
 * autorización FINA — qué relación tiene el actor — la resuelve el caso de
 * uso con este tipo, no el guard. Es ESTRUCTURALMENTE igual al de los otros
 * slices y lo implementa el MISMO adaptador `createSeniorActorAdapter`, así
 * que las tres relaciones tienen una sola definición en el repo y `location`
 * no depende del slice activities para compilar.
 *
 * El puerto devuelve `null` para ajeno, inexistente, mal formado y para una
 * sesión `SENIOR` que pregunta por otro perfil — indistinguibles: el 404 lo
 * arma el caso de uso, que es quien conoce los códigos de error.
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
export interface SeniorActor {
  readonly id: string;
  readonly timezone: string;
  /** S3: la relación con el perfil, para que el caso de uso decida qué permite. */
  readonly relation: SeniorActorRelation;
}

/** El actor tal como llega de la sesión: id y rol, nunca del cuerpo. */
export interface SeniorActorRequest {
  readonly id: string;
  readonly role: string;
}

export interface SeniorActorPort {
  resolveSeniorActor(
    seniorId: string,
    actor: SeniorActorRequest,
  ): Promise<SeniorActor | null>;
}
