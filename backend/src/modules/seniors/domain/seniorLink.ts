/**
 * HU-005 — vínculo adulto mayor ↔ familiar. La colección de vínculos es la
 * única fuente de propiedad: `User.caregiverId` dejó de existir (decisión D1
 * de odd/tasks/hu-005-seniors-vinculos.md).
 */

/** Informativo: el rol no cambia permisos (S2). */
export type SeniorLinkRole = 'OWNER' | 'FAMILY';

/** Solo un vínculo activo autoriza; revocar es desactivar, nunca borrar (S3). */
export type SeniorLinkStatus = 'ACTIVE' | 'REVOKED';

export interface SeniorLinkRecord {
  readonly seniorId: string;
  readonly caregiverId: string;
  readonly role: SeniorLinkRole;
  readonly status: SeniorLinkStatus;
  /** Quién agregó el vínculo; `null` en el alta del panel. */
  readonly invitedBy: string | null;
  readonly createdAt: Date;
}

export interface OwnerLinkInput {
  readonly seniorId: string;
  readonly caregiverId: string;
  readonly createdAt: Date;
}

export interface FamilyLinkInput extends OwnerLinkInput {
  readonly invitedBy: string;
}

/** S1: el alta del panel deja el primer vínculo, el del familiar que lo creó. */
export function createOwnerLink(input: OwnerLinkInput): SeniorLinkRecord {
  return Object.freeze({
    seniorId: input.seniorId,
    caregiverId: input.caregiverId,
    role: 'OWNER' as const,
    status: 'ACTIVE' as const,
    invitedBy: null,
    createdAt: input.createdAt,
  });
}

/** S1/S3: el segundo familiar entra como FAMILY y no toca los vínculos existentes. */
export function createFamilyLink(input: FamilyLinkInput): SeniorLinkRecord {
  return Object.freeze({
    seniorId: input.seniorId,
    caregiverId: input.caregiverId,
    role: 'FAMILY' as const,
    status: 'ACTIVE' as const,
    invitedBy: input.invitedBy,
    createdAt: input.createdAt,
  });
}

export function isActiveLink(link: SeniorLinkRecord): boolean {
  return link.status === 'ACTIVE';
}

/**
 * HU-012/S7/S10: revocar es **desactivar, nunca borrar**. El registro conserva
 * `role`, `invitedBy` y `createdAt`; sólo cambia `status`. Es idempotente: un
 * vínculo ya `REVOKED` se devuelve tal cual (S8), así el caso de uso no escribe
 * de nuevo sobre lo que ya está en su estado final.
 */
export function revokeLink(link: SeniorLinkRecord): SeniorLinkRecord {
  if (link.status === 'REVOKED') return link;
  return Object.freeze({ ...link, status: 'REVOKED' as const });
}

/**
 * HU-012/S11: los campos que escribe la reactivación de un vínculo revocado.
 * `createdAt` no está en la lista a propósito: la fecha del alta original se
 * conserva. Lo usan la transición del dominio y el adaptador Mongoose, para que
 * la regla del estado y del rol viva en un solo lugar.
 */
export function reactivationFields(
  invitedBy: SeniorLinkRecord['invitedBy'],
): Pick<SeniorLinkRecord, 'role' | 'status' | 'invitedBy'> {
  return { role: 'FAMILY', status: 'ACTIVE', invitedBy };
}

/**
 * HU-012/S11: un vínculo `REVOKED` vuelve a `ACTIVE` **sólo** por la aceptación
 * de una invitación de ese mismo par (HU-011), que es un acto explícito del
 * invitado con su propia sesión. El par no se mueve —mismo `seniorId` y mismo
 * `caregiverId`— y se conserva el `createdAt` del alta original: se reactiva el
 * documento, nunca se crea otro. Es idempotente: un vínculo ya `ACTIVE` se
 * devuelve tal cual, así reconfirmarlo no escribe nada.
 */
export function reactivateLink(
  link: SeniorLinkRecord,
  invitedBy: SeniorLinkRecord['invitedBy'],
): SeniorLinkRecord {
  if (link.status === 'ACTIVE') return link;
  return Object.freeze({
    seniorId: link.seniorId,
    caregiverId: link.caregiverId,
    ...reactivationFields(invitedBy),
    createdAt: link.createdAt,
  });
}

/**
 * HU-012/S9: un perfil sin ningún vínculo `ACTIVE` no se puede volver a
 * administrar — ninguna ruta crea un vínculo desde cero —, así que revocar al
 * último familiar no se permite. `links` son los de un solo adulto mayor.
 */
export function wouldLeaveSeniorOrphan(
  links: readonly SeniorLinkRecord[],
  caregiverId: string,
): boolean {
  const active = links.filter(isActiveLink);
  return active.length === 1 && active[0]?.caregiverId === caregiverId;
}

/**
 * S2: OWNER y FAMILY autorizan igual. `links` son los de un solo adulto mayor;
 * filtrarlos es responsabilidad de la consulta.
 */
export function canCaregiverAccessSenior(
  links: readonly SeniorLinkRecord[],
  caregiverId: string,
): boolean {
  return links.some((link) => isActiveLink(link) && link.caregiverId === caregiverId);
}

/** S1: los N familiares vinculados, sin repetir. */
export function linkedCaregiverIds(links: readonly SeniorLinkRecord[]): string[] {
  const ids = links.filter(isActiveLink).map((link) => link.caregiverId);
  return [...new Set(ids)];
}

/** S19: un id que no es un ObjectId no llega al driver (sería un 500, no el 404 prometido). */
export function isObjectIdHex(value: string): boolean {
  return /^[0-9a-fA-F]{24}$/.test(value);
}
