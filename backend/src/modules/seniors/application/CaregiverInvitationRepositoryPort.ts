/**
 * HU-011 — puerto de persistencia de la invitación de otro familiar.
 *
 * La invitación es una credencial pendiente, no un vínculo: vive en su propia
 * colección y este puerto la administra. La aceptación reclamada se convierte en
 * vínculo por `SeniorRepositoryPort.addCaregiverLink`, nunca por acá.
 */

/** La invitación tal como la recuerda la base: hechos, nunca el token en claro. */
export interface CaregiverInvitationRecord {
  readonly id: string;
  readonly seniorId: string;
  readonly invitedBy: string;
  readonly email: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

/** Lo que ve el panel: sin token, sin hash y sin hechos internos. */
export interface PendingInvitationSummary {
  readonly id: string;
  readonly email: string;
  readonly invitedBy: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export interface IssueInvitationInput {
  readonly seniorId: string;
  readonly invitedBy: string;
  /** Correo ya normalizado por el caso de uso. */
  readonly email: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly now: Date;
}

export interface CaregiverInvitationRepositoryPort {
  /**
   * S23: revoca la pendiente anterior del mismo par `(seniorId, email)` y crea
   * la nueva, en ese orden — igual que la emisión del QR invalida antes de
   * crear. La exclusividad no la da ese barrido, que sólo alcanza a las filas ya
   * escritas (advisory R3-001): la da el índice parcial único del modelo, y el
   * adaptador reintenta una vez cuando una emisión simultánea del mismo par
   * pierde contra el duplicado. Un token superado nunca queda vivo: dejarlo vivo
   * después de re-invitar es exactamente lo que este criterio prohíbe.
   */
  issueInvitation(input: IssueInvitationInput): Promise<CaregiverInvitationRecord>;

  /**
   * S22: reclamo de un solo uso en UNA escritura condicional (`usedAt: null`,
   * `revokedAt: null`, vigente). Devuelve la invitación reclamada o `null` si
   * otro pedido ganó la carrera o la invitación ya no servía.
   */
  claimInvitation(tokenHash: string, now: Date): Promise<CaregiverInvitationRecord | null>;

  /** S5/S6: la lectura previa que decide sin quemar nada (correo de la sesión). */
  findByTokenHash(tokenHash: string): Promise<CaregiverInvitationRecord | null>;

  /**
   * S16: fija `revokedAt` si la invitación sigue pendiente y pertenece a ese
   * perfil. `null` cuando no hay nada pendiente que revocar.
   */
  revokeInvitation(
    seniorId: string,
    invitationId: string,
    now: Date,
  ): Promise<CaregiverInvitationRecord | null>;

  /** S15: las pendientes del perfil, de la más reciente a la más antigua. */
  listPendingInvitations(seniorId: string, now: Date): Promise<PendingInvitationSummary[]>;
}
