/**
 * Puerto de la red de cuidadores (P8 · HU-005 + HU-011, y desvincular de
 * HU-012). Los contratos congelados son `docs/seniors-api.md`: los tres
 * listados, las invitaciones, la etiqueta de principal y la revocación de un
 * vínculo. Las pantallas hablan con este puerto; el adaptador HTTP vive en
 * `redApi.ts` y los dobles de los tests no tocan axios.
 */

/**
 * P8a (HU-005): un familiar del perfil. El `role` es la etiqueta
 * informativa del vínculo: `OWNER` es el cuidador principal, `FAMILY` es
 * cualquier otro vinculado. Es una etiqueta, no un privilegio (skill
 * profiles-hexagonal §2).
 */
export interface CuidadorVinculado {
  id: string;
  fullName: string;
  role: 'OWNER' | 'FAMILY';
  linkedAt: string;
}

/**
 * P8c: una invitación pendiente. El token en claro NUNCA aparece en esta
 * pantalla (RG-3): viaja sólo en el correo, y el contrato de listar no lo expone.
 */
export interface InvitacionPendiente {
  id: string;
  email: string;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

/** P8b: lo único que el 202 da, exista o no la cuenta. */
export interface InvitacionEmitida {
  expiresAt: string;
}

/** P8d: lo único que confirma la transferencia de la etiqueta. */
export interface AsignacionPrincipal {
  primaryCaregiverId: string;
}

export interface PuertoRed {
  /** P8a: GET /api/seniors/:id/caregivers — del vínculo más antiguo al más nuevo. */
  listarCuidadores(seniorId: string): Promise<CuidadorVinculado[]>;
  /** P8b: POST /api/seniors/:id/invitations — 202 SIEMPRE, con o sin cuenta (RF-8.1). */
  invitar(seniorId: string, email: string): Promise<InvitacionEmitida>;
  /** P8c: GET /api/seniors/:id/invitations — sólo las pendientes, la más reciente primero. */
  listarInvitaciones(seniorId: string): Promise<InvitacionPendiente[]>;
  /** P8c: DELETE /api/seniors/:id/invitations/:invitationId — 204; nada pierde nada. */
  revocarInvitacion(seniorId: string, invitationId: string): Promise<void>;
  /** P8d: PUT /api/seniors/:id/primary-caregiver — la etiqueta se transfiere. */
  asignarPrincipal(seniorId: string, caregiverId: string): Promise<AsignacionPrincipal>;
  /** HU-012: DELETE /api/seniors/:id/caregivers/:caregiverId — el vínculo pasa a REVOKED. */
  desvincularCuidador(seniorId: string, caregiverId: string): Promise<void>;
  /**
   * P9 (HU-012): DELETE /api/seniors/:id/device — el teléfono del adulto
   * mayor deja de valer (sessionVersion sube) y `linkStatus` vuelve a
   * 'PENDING'. No revoca vínculos, no borra actividades ni bitácora y el
   * reintento sobre lo ya desvinculado también es `204`.
   */
  desvincularDispositivo(seniorId: string): Promise<void>;
}
