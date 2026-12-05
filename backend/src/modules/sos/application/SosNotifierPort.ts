/**
 * HU-026/T3 — puerto de entrega del evento del canal realtime (S5, S6).
 *
 * El caso de uso NO lo conoce: el evento lo publica el controlador después de
 * una escritura exitosa, con el sobre y el mapeo del HTTP (S6). El puerto
 * devuelve `Promise<void>` que NUNCA rechaza — el controlador no puede
 * convertir una alerta ya persistida en un `500` porque el transporte se
 * cayó —; la responsabilidad de no-rechazar la satisface
 * `createSafeSosNotifier` sobre el transporte real (Socket.IO).
 */
import type { SosAlertRecord } from '../domain/sosAlert.ts';

export type SosEventKind = 'activated' | 'attended';

/** El sobre del canal (S5): `{ kind, alert }` con la forma del HTTP (S6). */
export interface SosEvent {
  readonly kind: SosEventKind;
  readonly alert: SosAlertRecord;
}

export interface SosNotifierPort {
  /**
   * S5: entrega el evento a la audiencia del perfil. NUNCA rechaza: si el
   * canal falla, el transporte registra el `warn` y la respuesta HTTP sale
   * igual (S6).
   */
  publish(event: SosEvent): Promise<void>;
}
