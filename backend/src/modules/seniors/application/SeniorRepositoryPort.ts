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
 * del par inexistente o del id mal formado; `CURRENT_OWNER` es el `409` de S9:
 * el `OWNER` del perfil no se revoca, así que no se escribe nada.
 */
export type RevokeCaregiverLinkOutcome =
  | 'REVOKED'
  | 'ALREADY_REVOKED'
  | 'NOT_LINKED'
  | 'CURRENT_OWNER';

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
   * HU-017/S7: el perfil por id, sin vínculo de por medio: es la lectura de la
   * sesión del propio adulto mayor. `null` para inexistente y para id mal
   * formado, indistinguibles a propósito: el 404 del slice nunca confirma que
   * el perfil exista.
   */
  findSeniorProfileById(seniorId: string): Promise<SeniorProfileRecord | null>;

  /**
   * HU-017/S6: el rol del vínculo `ACTIVE` de ese par —`'OWNER'` es el cuidador
   * de confianza—, o `null` si no hay vínculo o algún id está mal formado.
   */
  findActiveCaregiverRole(seniorId: string, caregiverId: string): Promise<SeniorLinkRole | null>;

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
   * S20/S21: deja `OWNER` al vínculo indicado y `FAMILY` al principal anterior,
   * en dos escrituras: primero promueve al objetivo con una escritura condicionada
   * a su vínculo `ACTIVE`, después degrada UN solo principal ajeno —el `OWNER`
   * activo más antiguo y distinto del objetivo—. El objetivo nunca se degrada en
   * su propia petición, y la víctima se elige con una regla que cualquier petición
   * concurrente calcula igual, así que dos reasignaciones simultáneas convergen en
   * vez de limpiarse. Una interrupción entre las dos escrituras deja un principal
   * de más: es un estado seguro —los dos autorizan y los dos quedan protegidos de
   * la revocación— que nunca deja el perfil sin principal. Es una etiqueta: no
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
   * S9 es la regla del `OWNER`, sostenida por construcción: la transición es
   * UNA escritura condicionada al par `ACTIVE` y `FAMILY`. El `OWNER` activo no
   * se revoca —devuelve `CURRENT_OWNER` y no escribe nada: se transfiere
   * primero con `assignPrimaryCaregiver`—, así que el perfil nunca queda sin
   * vínculos activos, tampoco con revocaciones simultáneas.
   */
  revokeCaregiverLink(
    seniorId: string,
    caregiverId: string,
  ): Promise<RevokeCaregiverLinkOutcome>;
}
