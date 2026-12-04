/**
 * HU-027/T3 — adaptador del puerto `LocationConsentPort` sobre la colección
 * `users` (S4: el consentimiento es un dato del perfil del adulto mayor).
 *
 * Vive en el slice location y LEE SU DATO por la MISMA vía que
 * `MongooseSeniorRepository` lee `UserModel`: una colección, un documento,
 * y el consentimiento es un subdocumento opcional del perfil — el slice
 * seniors sigue siendo el dueño de la colección; acá no se reemplaza el
 * perfil, se toca UNA pareja de campos (S4, Ley 1581: la evidencia fija el
 * servidor con su reloj).
 *
 * Guard hex idéntico al del repositorio de seniors (mismo `isObjectIdHex`):
 * un id mal formado NO llega al driver — en lectura responde `null` (el
 * `null` del puerto ya es «nunca otorgado» para el caso de uso) y en
 * escritura se hace ruido en vez de mentir: el caso de uso DEBE haber
 * resuelto la autoridad antes de escribir, y una escritura sobre un id
 * mal formado es un bug del caller, no un estado del perfil.
 */
import { UserModel } from '../../../shared/models/User.ts';
import type { LocationConsent, LocationConsentPort } from '../application/LocationConsentPort.ts';
import { isObjectIdHex } from '../../seniors/domain/seniorLink.ts';

/**
 * El subdocumento tal como lo entrega `lean()`: los dos campos son
 * opcionales porque el subdocumento es opcional y sin defaults, y ambos
 * significan «nunca otorgado» (S4).
 */
interface PersistedConsent {
  grantedAt?: Date | null;
  revokedAt?: Date | null;
}

interface PersistedConsentDocument {
  _id: { toString(): string };
  locationConsent?: PersistedConsent | null;
}

/** Mapeo campo por campo: lo ausente es `null`, jamás `undefined` (S4). */
function mapConsent(doc: PersistedConsentDocument): LocationConsent {
  const consent = doc.locationConsent;
  return {
    grantedAt: consent?.grantedAt ?? null,
    revokedAt: consent?.revokedAt ?? null,
  };
}

/** Guard de escritura: falla ruidoso, el mismo criterio de los otros adaptadores. */
function requireSeniorId(seniorId: string): void {
  if (!isObjectIdHex(seniorId)) {
    throw new Error('La escritura del consentimiento exige un seniorId en 24 hex');
  }
}

export function createSeniorLocationConsentAdapter(): LocationConsentPort {
  return {
    // S4: la lectura del consentimiento es del perfil `SENIOR`, sin más — y
    // un id mal formado es el mismo `null` que «nunca otorgado»: el 404 lo
    // arma el caso de uso, que responde uniforme (el 500 del driver no existe).
    async findConsent(seniorId: string): Promise<LocationConsent | null> {
      if (!isObjectIdHex(seniorId)) return null;
      const doc = await UserModel.findOne(
        { _id: seniorId, role: 'SENIOR' },
        { locationConsent: 1 },
      ).lean();
      if (doc === null) return null;
      // Proyección: el documento de vuelta trae el perfil con las demás
      // claves; el mapeo sólo mira el subdocumento opcional (S4).
      return mapConsent(doc as unknown as PersistedConsentDocument);
    },

    // S4: la transición completa — el subdocumento ENTÉRO se reescribe con
    // `grantedAt` nuevo y `revokedAt` limpio. Una escritura condicionada al
    // perfil `SENIOR`: si el perfil ya no existe el filtro no matchea y se
    // hace ruido, porque el caso de uso ya resolvió la autoridad antes.
    async grant(seniorId: string, grantedAt: Date): Promise<LocationConsent> {
      requireSeniorId(seniorId);
      const doc = await UserModel.findOneAndUpdate(
        { _id: seniorId, role: 'SENIOR' },
        { $set: { locationConsent: { grantedAt, revokedAt: null } } },
        { new: true, projection: { locationConsent: 1 } },
      ).lean();
      if (doc === null) {
        throw new Error(`No hay perfil senior ${seniorId} para el consentimiento de ubicación`);
      }
      return mapConsent(doc as unknown as PersistedConsentDocument);
    },

    // S4: la revocación fija SÓLO `revokedAt` — `grantedAt` queda (el
    // momento del consentimiento es historia) — y una sola escritura
    // condicionada al perfil. El subdocumento existe ya (el caso de uso
    // sólo llama esto sobre un consentimiento otorgado y no revocado).
    async revoke(seniorId: string, revokedAt: Date): Promise<LocationConsent> {
      requireSeniorId(seniorId);
      const doc = await UserModel.findOneAndUpdate(
        { _id: seniorId, role: 'SENIOR' },
        { $set: { 'locationConsent.revokedAt': revokedAt } },
        { new: true, projection: { locationConsent: 1 } },
      ).lean();
      if (doc === null) {
        throw new Error(`No hay perfil senior ${seniorId} para la revocación de ubicación`);
      }
      return mapConsent(doc as unknown as PersistedConsentDocument);
    },
  };
}
