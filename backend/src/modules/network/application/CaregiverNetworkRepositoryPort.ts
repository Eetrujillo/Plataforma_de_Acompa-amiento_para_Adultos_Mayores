/**
 * T1/S3/S9 — puerto del vínculo cuidador↔familiar. La lista es la «Lista de
 * Cuidadores Vinculados» del familiar; estar en ella NO da acceso a ningún
 * adulto mayor (S8): eso llega con la asignación de T2.
 */

/** Un miembro de cualquiera de las dos listas: cuenta, nombre y fecha. */
export interface NetworkMemberSummary {
  readonly id: string;
  readonly fullName: string;
  readonly linkedAt: Date;
}

export interface LinkCaregiverInput {
  readonly familiarId: string;
  readonly caregiverId: string;
  readonly linkedAt: Date;
}

/**
 * El resultado del alta del vínculo. `ALREADY_LINKED` es el par que ya tenía
 * un vínculo activo: no se escribe nada nuevo y la fecha que vuelve es la del
 * vínculo que ya existía, no la del intento.
 */
export interface NetworkLinkOutcome {
  readonly outcome: 'CREATED' | 'ALREADY_LINKED';
  readonly familiar: {
    readonly id: string;
    readonly fullName: string;
    readonly linkedAt: Date;
  };
}

export interface CaregiverNetworkRepositoryPort {
  /** Lectura del vínculo activo del par, para el canje (S3). */
  findActiveLink(
    familiarId: string,
    caregiverId: string,
  ): Promise<{ familiarId: string; caregiverId: string; linkedAt: Date } | null>;

  /**
   * Alta condicional del vínculo: un par tiene UN vínculo activo (índice
   * único parcial). Un par desvinculado puede volverse a vincular con un
   * documento nuevo — la historia del anterior se conserva (S9).
   */
  link(input: LinkCaregiverInput): Promise<NetworkLinkOutcome>;

  /**
   * S9: desvincular es desactivar, nunca borrar. Escritura condicional sobre
   * el vínculo `ACTIVE`: `REMOVED` es la transición; `ALREADY_REMOVED` es la
   * idempotencia (reintentar sobre lo ya desvinculado no escribe nada, como
   * en HU-012/S8); `NOT_LINKED` es el par inexistente, el id mal formado o
   * la lista ajena — el 404 uniforme.
   *
   * GANCHO T2 (S5): al desvincular, las asignaciones cuidador×adulto mayor
   * de ese cuidador con TODOS los perfiles de este familiar caen, con la
   * regla de transición de S5 (las `APPROVED` siguen, las
   * `PENDING_APPROVAL` pasan al familiar). Hoy no hay asignaciones: la
   * desvinculación sólo retira el vínculo; T2 extiende este mismo camino.
   */
  unlink(
    familiarId: string,
    caregiverId: string,
    removedAt: Date,
  ): Promise<'REMOVED' | 'ALREADY_REMOVED' | 'NOT_LINKED'>;

  /** La lista del familiar: los cuidadores vinculados a él, ordenados. */
  listCaregiversOfFamiliar(familiarId: string): Promise<NetworkMemberSummary[]>;

  /** La lista del cuidador: los familiares a los que está vinculado. */
  listFamiliarsOfCaregiver(caregiverId: string): Promise<NetworkMemberSummary[]>;
}
