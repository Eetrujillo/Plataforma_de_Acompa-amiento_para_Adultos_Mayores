import { randomUUID } from 'node:crypto';

import {
  createOwnerLink,
  isObjectIdHex,
  reactivateLink,
  revokeLink,
  wouldLeaveSeniorOrphan,
} from '../../src/modules/seniors/domain/seniorLink.ts';
import type { SeniorLinkRecord } from '../../src/modules/seniors/domain/seniorLink.ts';
import type {
  LinkStatus,
  SeniorProfileDocument,
  SeniorProfileRecord,
} from '../../src/modules/seniors/domain/seniorProfile.ts';
import type {
  CaregiverSummary,
  RevokeCaregiverLinkOutcome,
  SeniorRepositoryPort,
} from '../../src/modules/seniors/application/SeniorRepositoryPort.ts';
import type {
  SeniorDevicePort,
  UnlinkDeviceOutcome,
} from '../../src/modules/pairing/application/SeniorDevicePort.ts';

/** Id como los ObjectId de Mongo: 24 caracteres hexadecimales. */
function fakeObjectIdHex(): string {
  return randomUUID().replace(/-/g, '').slice(0, 24);
}

/**
 * Doble en memoria del puerto del slice seniors (D6). Perfiles en un `Map`,
 * vínculos en un array. `caregiverNames` suplanta la colección `users`: el
 * listado de familiares completo el nombre desde la cuenta del caregiver.
 *
 * Los fallos se simulan con `createError` (rechaza el alta entera) y
 * `linkError` (el perfil queda guardado sin vínculo, D4 — igual que el
 * adaptador real, que no usa transacción).
 */
export class InMemorySeniorRepository implements SeniorRepositoryPort {
  readonly profiles = new Map<string, SeniorProfileRecord>();
  readonly links: SeniorLinkRecord[] = [];
  /** caregiverId → fullName, como la colección `users` lo haría. */
  readonly caregiverNames = new Map<string, string>();
  createError: Error | null = null;
  linkError: Error | null = null;
  createCalls = 0;
  linkCalls = 0;
  /** HU-012: revocaciones pedidas y cuántas de ellas escribieron de verdad (S8/S9). */
  revokeCalls = 0;
  revokeWrites = 0;

  async createSeniorProfile(
    profile: SeniorProfileDocument,
    ownerCaregiverId: string,
    linkedAt: Date,
  ): Promise<SeniorProfileRecord> {
    this.createCalls += 1;
    if (this.createError !== null) throw this.createError;
    const record: SeniorProfileRecord = {
      id: fakeObjectIdHex(),
      fullName: profile.fullName,
      timezone: profile.timezone,
      linkStatus: profile.linkStatus,
      createdAt: linkedAt,
      bloodType: profile.bloodType,
      allergies: profile.allergies,
      conditions: profile.conditions,
      medications: profile.medications,
      emergencyContact: profile.emergencyContact,
    };
    this.profiles.set(record.id, record);
    this.linkCalls += 1;
    if (this.linkError !== null) throw this.linkError;
    // D4: segundo write del alta. Si `linkError` está sembrado, el perfil ya
    // quedó guardado y queda huérfano: nadie lo lista, abre ni reclama.
    this.links.push(
      createOwnerLink({
        seniorId: record.id,
        caregiverId: ownerCaregiverId,
        createdAt: linkedAt,
      }),
    );
    return record;
  }

  async listSeniorsForCaregiver(caregiverId: string): Promise<SeniorProfileRecord[]> {
    const seniorIds = new Set(
      this.links
        .filter((link) => link.status === 'ACTIVE' && link.caregiverId === caregiverId)
        .map((link) => link.seniorId),
    );
    // Mismo orden observable que el adaptador real: más reciente primero.
    return [...this.profiles.values()]
      .filter((profile) => seniorIds.has(profile.id))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  }

  async findSeniorForCaregiver(
    seniorId: string,
    caregiverId: string,
  ): Promise<SeniorProfileRecord | null> {
    // Como el driver real con un ObjectId, la comparación no distingue
    // mayúsculas: un id de 24 hex en mayúsculas encuentra el mismo perfil.
    const requested = seniorId.toLowerCase();
    const linked = this.links.some(
      (link) =>
        link.status === 'ACTIVE' &&
        link.seniorId.toLowerCase() === requested &&
        link.caregiverId === caregiverId,
    );
    if (!linked) return null;
    return this.profiles.get(requested) ?? null;
  }

  async addCaregiverLink(link: SeniorLinkRecord): Promise<SeniorLinkRecord> {
    this.linkCalls += 1;
    // S3: un vínculo ya existente no se duplica y no toca a los demás, como el
    // upsert del adaptador real. HU-012/S11: si además está `REVOKED`, se
    // reactiva con la MISMA transición del dominio que usa el adaptador (y por
    // eso conserva la fecha del alta original); un `ACTIVE` se devuelve tal cual.
    const index = this.links.findIndex(
      (candidate) =>
        candidate.seniorId === link.seniorId && candidate.caregiverId === link.caregiverId,
    );
    const existing = index === -1 ? undefined : this.links[index];
    if (existing !== undefined) {
      const reactivated = reactivateLink(existing, link.invitedBy);
      if (reactivated === existing) return existing;
      if (this.linkError !== null) throw this.linkError;
      this.links[index] = reactivated;
      return reactivated;
    }
    if (this.linkError !== null) throw this.linkError;
    this.links.push(link);
    return link;
  }

  async listCaregiversOfSenior(seniorId: string): Promise<CaregiverSummary[]> {
    // Se agrupan por caregiverId: el primero de cada uno conserva su rol.
    const seen = new Map<string, { role: SeniorLinkRecord['role']; linkedAt: Date }>();
    for (const link of this.links) {
      if (link.status !== 'ACTIVE' || link.seniorId !== seniorId) continue;
      if (seen.has(link.caregiverId)) continue;
      seen.set(link.caregiverId, { role: link.role, linkedAt: link.createdAt });
    }
    const summaries: CaregiverSummary[] = [];
    for (const [id, meta] of seen) {
      const fullName = this.caregiverNames.get(id);
      // Igual que el adaptador real: sin cuenta con nombre, no aparece.
      if (fullName === undefined) continue;
      summaries.push({ id, fullName, role: meta.role, linkedAt: meta.linkedAt });
    }
    return summaries;
  }

  async assignPrimaryCaregiver(seniorId: string, caregiverId: string): Promise<string | null> {
    // S11: sólo un vínculo activo puede ser principal.
    const target = this.links.find(
      (link) =>
        link.seniorId === seniorId && link.caregiverId === caregiverId && link.status === 'ACTIVE',
    );
    if (target === undefined) return null;
    // S20/S21: etiqueta, no privilegio. Los registros del dominio están
    // congelados, así que se reemplazan; `status` no se toca.
    this.links.forEach((link, index) => {
      if (link.seniorId !== seniorId || link.status !== 'ACTIVE') return;
      this.links[index] = Object.freeze({
        ...link,
        role: link.caregiverId === caregiverId ? ('OWNER' as const) : ('FAMILY' as const),
      });
    });
    return caregiverId;
  }

  /**
   * HU-012/S7-S9: mismo contrato que el adaptador real. La transición y la
   * regla del último familiar salen del dominio (`revokeLink`,
   * `wouldLeaveSeniorOrphan`), así que el doble no puede desviarse de él.
   */
  async revokeCaregiverLink(
    seniorId: string,
    caregiverId: string,
  ): Promise<RevokeCaregiverLinkOutcome> {
    this.revokeCalls += 1;
    if (!isObjectIdHex(seniorId) || !isObjectIdHex(caregiverId)) return 'NOT_LINKED';
    const requested = seniorId.toLowerCase();
    const index = this.links.findIndex(
      (link) =>
        link.seniorId.toLowerCase() === requested &&
        link.caregiverId.toLowerCase() === caregiverId.toLowerCase(),
    );
    if (index === -1) return 'NOT_LINKED';
    const current = this.links[index];
    if (current === undefined) return 'NOT_LINKED';
    const revoked = revokeLink(current);
    if (revoked === current) return 'ALREADY_REVOKED';
    const ofSenior = this.links.filter((link) => link.seniorId.toLowerCase() === requested);
    if (wouldLeaveSeniorOrphan(ofSenior, current.caregiverId)) return 'LAST_CAREGIVER';
    this.links[index] = revoked;
    this.revokeWrites += 1;
    return 'REVOKED';
  }
}

/** El estado de vinculación de un perfil tal como el adaptador real lo guarda. */
export interface SeniorDeviceState {
  readonly linkStatus: LinkStatus;
  /** `null` se lee como 0, la misma lectura del resto de la plataforma (S12). */
  readonly sessionVersion: number | null;
}

/**
 * HU-012/T3 — doble en memoria del puerto del DISPOSITIVO (`SeniorDevicePort`).
 *
 * Espeja la escritura condicional del adaptador real: filtro
 * `linkStatus: { $ne: 'PENDING' }` y, en UNA sola operación, `linkStatus` a
 * `PENDING` y `sessionVersion` + 1. Un perfil ya `PENDING` —o desconocido— no
 * matchea y no escribe nada (S8). Los dos efectos van juntos porque el doble
 * guarda un único registro, igual que el documento `User`.
 */
export class InMemorySeniorDevice implements SeniorDevicePort {
  readonly seniors = new Map<string, SeniorDeviceState>();
  /** Llamadas al puerto, incluidas las que no escriben. */
  unlinkCalls = 0;
  /** Escrituras que efectivamente cambiaron el estado (S8: el reintento no escribe). */
  unlinkWrites = 0;
  /** Los ids que llegaron al puerto, en orden: pina que el 404 no pasa por acá. */
  readonly calls: string[] = [];

  seed(seniorId: string, state: SeniorDeviceState): void {
    this.seniors.set(seniorId, { ...state });
  }

  async unlinkDevice(seniorId: string): Promise<UnlinkDeviceOutcome> {
    this.unlinkCalls += 1;
    this.calls.push(seniorId);
    const state = this.seniors.get(seniorId);
    // El filtro real es `{ _id, linkStatus: { $ne: 'PENDING' } }`: un PENDING y
    // un documento inexistente no matchean y dejan el `sessionVersion` quieto.
    if (state === undefined || state.linkStatus === 'PENDING') return 'NOT_LINKED';
    this.seniors.set(seniorId, {
      linkStatus: 'PENDING',
      sessionVersion: (state.sessionVersion ?? 0) + 1,
    });
    this.unlinkWrites += 1;
    return 'UNLINKED';
  }
}
