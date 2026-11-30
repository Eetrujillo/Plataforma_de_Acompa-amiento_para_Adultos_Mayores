/**
 * HU-013/T4 — puerto angosto de AUTORIZACIÓN del slice activities (S6, S11).
 *
 * Crear una actividad exige ser dueño del perfil, y la propiedad no vive en la
 * actividad: vive en el vínculo (`seniorlinks`), que es del slice `seniors`.
 * Por eso este slice declara lo único que necesita —el perfil autorizado y su
 * `timezone`— y el adaptador que lo implementa vive en
 * `modules/seniors/infrastructure/AccessibleSeniorAdapter.ts`, sobre
 * `loadAccessibleSenior`, el camino canónico de HU-005.
 *
 * Es el mismo reparto del puerto `SeniorDevicePort` (HU-012): un slice declara,
 * el slice dueño del dato implementa. Dos slices leyendo la misma colección de
 * vínculos con dos reglas distintas es cómo se pierde la propiedad.
 *
 * El puerto NO mira `linkStatus`: un perfil `PENDING` puede tener actividades
 * esperando (S12), y `activities` nunca escribe ese campo.
 */
export interface AccessibleSenior {
  /** El id canónico del perfil (ObjectId en hex), ya autorizado. */
  readonly id: string;
  /** El `timezone` IANA del perfil: la autoridad para resolver la hora de pared (S7). */
  readonly timezone: string;
}

export interface AccessibleSeniorPort {
  /**
   * S11: el perfil si el familiar de la sesión tiene un vínculo `ACTIVE` con
   * él —sin distinción de `role`—; `null` en cualquier otro caso: ajeno,
   * inexistente o id mal formado, los tres indistinguibles.
   *
   * Devuelve `null` en vez de lanzar para que el `404 SENIOR_NOT_FOUND` del
   * slice lo arme el caso de uso, que es quien conoce los códigos de error.
   */
  findAccessibleSenior(seniorId: string, caregiverId: string): Promise<AccessibleSenior | null>;
}
