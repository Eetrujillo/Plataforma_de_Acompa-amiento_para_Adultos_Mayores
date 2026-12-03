/**
 * HU-021/T3 — puerto angosto de AUTORIZACIÓN del slice logbook (S5).
 *
 * Escribir una nota exige ser un familiar vinculado, y la propiedad no vive
 * en la nota: vive en el vínculo (`seniorlinks`), que es del slice `seniors`.
 * Por eso este slice declara lo único que necesita —el perfil autorizado y su
 * `timezone`, que resuelve el hoy del perfil (S6)— y el adaptador que lo
 * implementa es el de `modules/seniors/infrastructure/AccessibleSeniorAdapter.ts`,
 * sobre `loadAccessibleSenior`, el camino canónico de HU-005: el MISMO
 * adaptador que el slice activities usa para su propio puerto, así que hay una
 * sola definición de «puede escribir en este perfil».
 *
 * El puerto es PROPIO del slice en vez de importar `AccessibleSeniorPort` de
 * activities para que `logbook` no dependa del slice activities: dos slices que
 * necesitan lo mismo declaran el mismo puerto, y un solo adaptador lo cumple.
 * Si mañana la bitácora necesitara saber algo distinto (p. ej. el `linkStatus`),
 * se cambia acá sin tocar la rutina.
 *
 * Devuelve `null` en vez de lanzar para que el `404 SENIOR_NOT_FOUND` del
 * slicing lo arme el caso de uso, que es quien conoce los códigos de error.
 */
export interface AccessibleSenior {
  /** El id canónico del perfil (ObjectId en hex), ya autorizado. */
  readonly id: string;
  /** El `timezone` IANA del perfil: la autoridad del «hoy» de la nota (S6). */
  readonly timezone: string;
}

export interface AccessibleSeniorPort {
  /**
   * S5: el perfil si el familiar de la sesión tiene un vínculo `ACTIVE` con
   * él —sin distinción de `role`, cualquier vinculado escribe—; `null` en
   * cualquier otro caso: ajeno, inexistente o id mal formado, los tres
   * indistinguibles.
   */
  findAccessibleSenior(seniorId: string, caregiverId: string): Promise<AccessibleSenior | null>;
}
