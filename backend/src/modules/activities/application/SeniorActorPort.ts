/**
 * HU-017/S2, S7, S14 — puerto angosto de AUTORIZACIÓN de la decisión.
 *
 * Aprobar una actividad es lo único del slice que exige más que «estás
 * vinculado»: el adulto mayor o el cuidador de confianza. Esa relación vive en
 * `seniorlinks` (la colección del slice `seniors`), así que `activities` declara
 * lo único que necesita —quién actúa, con qué relación y sobre qué zona— y el
 * adaptador que lo implementa vive en
 * `modules/seniors/infrastructure/SeniorActorAdapter.ts`, sobre el mismo camino
 * canónico de HU-005 que `AccessibleSeniorPort` (S6, S11).
 *
 * Es el mismo reparto del puerto `SeniorDevicePort` (HU-012): un slice declara,
 * el slice dueño del dato implementa. Dos slices leyendo la misma colección de
 * vínculos con dos reglas distintas es cómo se pierde la propiedad.
 *
 * La relación NO es un permiso genérico: dice quién actúa para que el caso de
 * uso aplique SU regla (mirar la rutina no exige ser el de confianza; decidir
 * sí). El puerto no conoce códigos HTTP ni responde `403`.
 */
import type { AccessibleSenior } from './AccessibleSeniorPort.ts';

/**
 * S7/S14/T2 — las relaciones posibles con el perfil del path.
 *
 * - `SENIOR_SELF` — la sesión del adulto mayor sobre su propio perfil;
 * - `TRUSTED_CAREGIVER` — un familiar vinculado con `role: 'OWNER'` (S6);
 * - `CAREGIVER` — cualquier otro familiar vinculado, con permisos equivalentes
 *   salvo decidir (S2);
 * - `ASSIGNED_CAREGIVER` (T2/S8) — un cuidador de la red T1 que OTRO familiar
 *   asignó al perfil (S4). La asignación es la cuarta relación y cada caso de
 *   uso aplica SU regla: las lecturas pasan (mirar no decide), la escritura
 *   de la bitácora y el atender un SOS pasan (S7), decidir NO (`403
 *   NOT_TRUSTED_CAREGIVER`, el mismo código del familiar sin la etiqueta) y
 *   la creación mira la confianza de la asignación (S6).
 */
export type SeniorActorRelation =
  | 'SENIOR_SELF'
  | 'TRUSTED_CAREGIVER'
  | 'CAREGIVER'
  | 'ASSIGNED_CAREGIVER';

/** Lo que el puerto devuelve cuando el actor puede ver el perfil. */
export interface SeniorActor extends AccessibleSenior {
  /** S7: la relación con el perfil, para que el caso de uso decida qué permite. */
  readonly relation: SeniorActorRelation;
  /**
   * T2/S6: la confianza de la asignación — sólo tiene sentido (y puede ser
   * `true`) con la relación `ASSIGNED_CAREGIVER`; en las demás queda
   * `undefined` y nadie la consulta. Con ella encendida, las actividades que
   * el cuidador crea en ESE perfil se publican directo (`APPROVED`) y el
   * familiar recibe un aviso informativo.
   */
  readonly trustedAssignment?: boolean;
}

/** El actor tal como llega de la sesión: id y rol, nunca del cuerpo. */
export interface SeniorActorRequest {
  readonly id: string;
  readonly role: string;
}

export interface SeniorActorPort {
  /**
   * S7: el perfil con la relación del actor, o `null` cuando el perfil es ajeno,
   * inexistente o el id está mal formado —los tres indistinguibles, como en el
   * `404 SENIOR_NOT_FOUND` del slice—.
   *
   * Una sesión `SENIOR` sólo resuelve su PROPIO perfil: preguntar por otro
   * devuelve `null`, nunca una respuesta que confirme que existe.
   */
  resolveSeniorActor(seniorId: string, actor: SeniorActorRequest): Promise<SeniorActor | null>;
}
