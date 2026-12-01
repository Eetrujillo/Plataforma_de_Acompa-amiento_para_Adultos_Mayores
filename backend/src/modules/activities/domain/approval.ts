/**
 * HU-017/S11-S13 — la decisión sobre una ocurrencia, en el dominio puro.
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - la enumeración de decisiones es cerrada y son las dos únicas transiciones
 *   que existen: `PENDING_APPROVAL → APPROVED | REJECTED`;
 * - una decisión ya tomada NO se reescribe: repetir el mismo signo es
 *   idempotente (no hay segunda escritura ni segundo `approvedAt`) y pedir el
 *   contrario es un conflicto, porque reescribir el registro destruiría la
 *   auditoría de S4. El camino de vuelta a «por aprobar» es el cambio de
 *   cuidador de confianza (S15), no un segundo `PUT`;
 * - la decisión es POR OCURRENCIA (S13): esta función ve una sola, y por eso no
 *   puede arrastrar a la serie ni por accidente.
 *
 * Sin Mongoose y sin Express: el caso de uso traduce estos planes a errores HTTP
 * y el adaptador los persiste con una escritura condicional.
 */
import type { ActivityRecord } from './activity.ts';

/** S11: las dos decisiones válidas, con la convención del resto del repo. */
export const APPROVAL_DECISIONS = ['APPROVED', 'REJECTED'] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

/** S8: `decision` es obligatoria y de la enumeración; nada más entra. */
export function isApprovalDecision(raw: unknown): raw is ApprovalDecision {
  return typeof raw === 'string' && (APPROVAL_DECISIONS as readonly string[]).includes(raw);
}

/**
 * S9: lo que se escribe en la ocurrencia decidida. `approvedBy` sale de la
 * sesión —nunca del cuerpo— y `approvedAt` del reloj del servidor, leído una
 * sola vez por pedido.
 */
export interface DecisionWrite {
  readonly status: ApprovalDecision;
  readonly approvedBy: string;
  readonly approvedAt: Date;
}

/** Lo que el plan puede decir: escribir, no escribir porque ya está, o negarse. */
export type DecisionPlan =
  | { readonly kind: 'WRITE'; readonly write: DecisionWrite }
  | { readonly kind: 'IDEMPOTENT' }
  | { readonly kind: 'ALREADY_DECIDED' };

/**
 * S11: el único lugar que decide si una transición se escribe.
 *
 * El mismo signo sobre una ocurrencia ya decidida devuelve el registro tal como
 * está: el reintento de un `PUT` idempotente no mueve `approvedAt` ni suma
 * escrituras. El signo contrario es un conflicto y no escribe nada.
 */
export function planDecision(
  current: ActivityRecord,
  decision: ApprovalDecision,
  write: Omit<DecisionWrite, 'status'>,
): DecisionPlan {
  if (current.status === decision) return { kind: 'IDEMPOTENT' };
  if (current.status !== 'PENDING_APPROVAL') return { kind: 'ALREADY_DECIDED' };
  return { kind: 'WRITE', write: { status: decision, ...write } };
}
