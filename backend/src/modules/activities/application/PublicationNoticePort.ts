/**
 * T2/S6 — puerto del AVISO INFORMATIVO de la publicación directa.
 *
 * «Con él encendido, las actividades que ese cuidador crea se publican directo
 * (`APPROVED`) y el familiar recibe igual un aviso informativo.» La
 * publicación la escribe `CreateActivity` (la decisión vive en el caso de uso,
 * no en el cliente); el aviso sale por este puerto, que hoy NO tiene canal
 * realtime/push propio en el repo: la composición lo omite y la creación
 * funciona igual — el puerto queda documentado y enchufable para cuando el
 * canal exista, igual que `createConsolePushNotifier` esperó a Firebase.
 *
 * El contrato es el mismo que el de `SosNotifierPort` (HU-026): `publish` NUNCA
 * rechaza — un canal caído jamás convierte una actividad ya publicada en un
 * `500` — y el caso de uso además ignora un rechazo defectuoso (no bloqueante
 * por diseño, no por disciplina del implementador).
 */
import type { ActivityRecord } from '../domain/activity.ts';

export const PUBLICATION_NOTICE_KIND = 'published_by_trusted_caregiver' as const;
export type PublicationNoticeKind = typeof PUBLICATION_NOTICE_KIND;

/** El sobre del aviso: qué actividad se publicó directo, en qué perfil. */
export interface PublicationNotice {
  readonly kind: PublicationNoticeKind;
  readonly activity: ActivityRecord;
}

export interface PublicationNoticePort {
  /** Entrega el aviso al familiar del perfil. NUNCA rechaza (S6). */
  publish(notice: PublicationNotice): Promise<void>;
}
