import type {
  SeniorProfileDocument,
  SeniorProfileRecord,
} from '../domain/seniorProfile.ts';
import type { SeniorLinkRecord, SeniorLinkRole } from '../domain/seniorLink.ts';

/** Un familiar tal como lo ve el listado de vínculos del perfil (S4). */
export interface CaregiverSummary {
  readonly id: string;
  readonly fullName: string;
  readonly role: SeniorLinkRole;
  readonly linkedAt: Date;
}

/**
 * HU-012/S7-S9: resultado de revocar un vínculo, con la distinción exacta que
 * el contrato exige. `REVOKED` es la transición; `ALREADY_REVOKED` es la
 * idempotencia (204 sin efectos nuevos, S8); `NOT_LINKED` es el `404 NOT_FOUND`
 * del par inexistente o del id mal formado; `LAST_CAREGIVER` es el `409` de S9,
 * y en ese caso la revocación se deshace: el efecto neto es cero.
 */
export type RevokeCaregiverLinkOutcome =
  | 'REVOKED'
  | 'ALREADY_REVOKED'
  | 'NOT_LINKED'
  | 'LAST_CAREGIVER';

/**
 * Puerto de persistencia del slice seniors. Los vínculos viven en su propia
 * colección, así que este adaptador no lo comparte el módulo de auth (D6).
 */
export interface SeniorRepositoryPort {
  /**
   * S1/S6: escribe el perfil y el vínculo de quien lo dio de alta. Si el
   * segundo write falla, el perfil queda huérfano e inerte (D4).
   */
  createSeniorProfile(
    profile: SeniorProfileDocument,
    ownerCaregiverId: string,
    linkedAt: Date,
  ): Promise<SeniorProfileRecord>;

  /** S1/S4: solo los perfiles con un vínculo activo con este familiar. */
  listSeniorsForCaregiver(caregiverId: string): Promise<SeniorProfileRecord[]>;

  /** S5/S10: el perfil si hay vínculo activo; `null` en cualquier otro caso. */
  findSeniorForCaregiver(
    seniorId: string,
    caregiverId: string,
  ): Promise<SeniorProfileRecord | null>;

  /**
   * S1/S3: idempotente para un vínculo ya existente; nunca revoca los demás.
   * HU-012/S11: un vínculo `REVOKED` de ese par se **reactiva** en vez de
   * devolverse sin cambios —`status` a `ACTIVE`, `role` a `FAMILY`, `invitedBy`
   * del invitador nuevo y `createdAt` intacto—, en UNA escritura condicionada a
   * que el par siga `REVOKED`. Es el único camino de vuelta y lo dispara un solo
   * acto: la aceptación de una invitación de ese mismo par.
   */
  addCaregiverLink(link: SeniorLinkRecord): Promise<SeniorLinkRecord>;

  /** S4: los N familiares del perfil, con nombre y rol. */
  listCaregiversOfSenior(seniorId: string): Promise<CaregiverSummary[]>;

  /**
   * S20/S21: deja `OWNER` al vínculo indicado y `FAMILY` a todos los demás, en
   * UNA escritura sobre los vínculos activos del perfil. Es una etiqueta: no
   * cambia ninguna autorización, y por eso no toca `status` ni revoca a nadie.
   * Devuelve el id asignado, o `null` si ese familiar no tiene un vínculo
   * `ACTIVE` con el perfil (el `404` de S11).
   */
  assignPrimaryCaregiver(seniorId: string, caregiverId: string): Promise<string | null>;

  /**
   * HU-012/S7-S9: pasa el vínculo del par a `REVOKED` (desactivar, nunca
   * borrar: el documento queda con su `role`, `invitedBy` y `createdAt`). Nunca
   * toca otros vínculos, ni el perfil, ni `linkStatus`. Un id que no son 24 hex
   * devuelve `NOT_LINKED` sin llegar al driver.
   *
   * S9 no es una comprobación previa a la escritura: la transición es un
   * compare-and-set sobre el documento y, si el perfil quedaría con cero
   * vínculos `ACTIVE`, esa misma escritura se deshace. El efecto neto de un
   * `LAST_CAREGIVER` es cero y el perfil nunca queda huérfano, tampoco cuando
   * dos revocaciones simultáneas se cruzan.
   */
  revokeCaregiverLink(
    seniorId: string,
    caregiverId: string,
  ): Promise<RevokeCaregiverLinkOutcome>;
}
