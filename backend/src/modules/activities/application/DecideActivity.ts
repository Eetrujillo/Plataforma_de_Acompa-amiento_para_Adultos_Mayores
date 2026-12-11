/**
 * HU-017/T1 — caso de uso: decidir una ocurrencia (S1, S2, S7, S9-S13).
 *
 * Recibe el `seniorId` y el `activityId` del path, el ACTOR de la sesión —id y
 * rol, nunca del cuerpo— y el cuerpo crudo. El orden de los pasos es el del
 * contrato y ninguno escribe antes de tiempo:
 *
 *   1. CUERPO (S8): `decision` obligatoria y de la enumeración; un campo que el
 *      cuerpo no define se rechaza, no se ignora.
 *   2. AUTORIDAD (S7): el puerto devuelve el perfil con la relación del actor. Un
 *      perfil ajeno, inexistente o mal formado es el mismo `404 SENIOR_NOT_FOUND`
 *      de siempre, byte a byte igual al de la creación.
 *   3. DE CONFIANZA (S2): un familiar vinculado que no es el `OWNER` recibe
 *      `403 NOT_TRUSTED_CAREGIVER` — no un `404`: quien pide ya sabe que el
 *      perfil existe, porque está vinculado.
 *   4. ACTIVIDAD (S12): inexistente, mal formada, de otro perfil o retirada son
 *      el mismo `404 ACTIVITY_NOT_FOUND` de HU-015. Aprobar no resucita nada.
 *   5. RELOJ (S9): UNA sola lectura, y sólo cuando hay algo que escribir: el
 *      reintento idempotente no lee el reloj porque no escribe.
 *   6. ESCRITURA (S11): una sola escritura CONDICIONAL sobre `PENDING_APPROVAL`.
 *      Si la ocurrencia dejó de estar por aprobar entre la lectura y la escritura
 *      —otra sesión decidió primero— la escritura no matchea y la respuesta es el
 *      mismo `409`, sin pisar el registro del que llegó antes.
 *
 * La decisión es POR OCURRENCIA (S13): este caso de uso ve una sola y no toca la
 * serie, ni sus demás ocurrencias, ni `deletedAt`.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { isApprovalDecision, planDecision } from '../domain/approval.ts';
import type { ApprovalDecision } from '../domain/approval.ts';
import type { ActivityRecord } from '../domain/activity.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import {
  ACTIVITY_ALREADY_DECIDED_MESSAGE,
  ACTIVITY_NOT_FOUND_MESSAGE,
  INVALID_BODY_MESSAGE,
  INVALID_DECISION_MESSAGE,
  NOT_TRUSTED_CAREGIVER_MESSAGE,
} from './activityMessages.ts';

/** S8: el cuerpo sólo define `decision`. */
const REQUEST_FIELDS: readonly string[] = ['decision'];

export interface DecideActivityCommand {
  /** El `:id` del path: el perfil al que cuelga la actividad. */
  readonly seniorId: string;
  /** El `:activityId` del path: la ocurrencia que se decide, no la serie. */
  readonly activityId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S7: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** El cuerpo crudo del pedido: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

/** S8: lo que el cuerpo tiene que traer, ya separado de lo que no define. */
function requestDecision(body: unknown): ApprovalDecision {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    // `status` incluido: el estado no se pide, se decide (mismo criterio de S15
    // de la creación, que ya rechaza pedir `status`).
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
  }
  const decision = raw['decision'];
  if (!isApprovalDecision(decision)) {
    throw new AppError(400, 'INVALID_DECISION', INVALID_DECISION_MESSAGE, { field: 'decision' });
  }
  return decision;
}

export class DecideActivity {
  private readonly activities: ActivityRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    activities: ActivityRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.activities = deps.activities;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: DecideActivityCommand): Promise<ActivityRecord> {
    const decision = requestDecision(command.body);

    // S7: la autoridad primero. `null` es ajeno, inexistente o mal formado.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    // S2 + T2/S8: vinculado no es lo mismo que de confianza — y el cuidador
    // ASIGNADO tampoco decide (S7: aprobar y rechazar son del familiar). Un
    // `403` y no un `404` porque quien pide ya sabe que el perfil existe:
    // puede leerlo por su asignación. La decisión sigue siendo única.
    if (senior.relation !== 'SENIOR_SELF' && senior.relation !== 'TRUSTED_CAREGIVER') {
      throw new AppError(403, 'NOT_TRUSTED_CAREGIVER', NOT_TRUSTED_CAREGIVER_MESSAGE);
    }

    // S12: el perfil acota la búsqueda, así que «de otro perfil» es el mismo
    // `null`. Una retirada vuelve de `findById` a propósito (HU-016/S7) y se
    // descarta acá: para la API una retirada ya no existe.
    const target = await this.activities.findById(senior.id, command.activityId);
    if (target === null || target.deletedAt !== undefined) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }

    // S11: el plan del dominio decide si hay algo que escribir. El reloj se lee
    // DESPUÉS del plan: un reintento idempotente no escribe ni sella.
    const now = this.clock.now();
    const plan = planDecision(target, decision, { approvedBy: command.actorId, approvedAt: now });
    if (plan.kind === 'IDEMPOTENT') return target;
    if (plan.kind === 'ALREADY_DECIDED') {
      throw new AppError(409, 'ACTIVITY_ALREADY_DECIDED', ACTIVITY_ALREADY_DECIDED_MESSAGE);
    }

    const decided = await this.activities.decide({
      seniorId: senior.id,
      activityId: target.id,
      ...plan.write,
    });
    if (decided !== null) return decided;

    // S8/S11/S12: la escritura condicional no matcheó, así que alguien escribió
    // entre la lectura y el `update`. Qué contestar depende de lo que ganó y no
    // del `null`, así que se vuelve a leer en vez de asumir un conflicto:
    // - ganó la MISMA decisión → es el `PUT` idempotente de S8: `200` sin escribir
    //   (el `approvedAt` que vale es el del que llegó primero);
    // - la retiraron → para la API ya no existe (S12): `404`, no un `409`;
    // - ganó el signo contrario → `409` de S11.
    // Sin esta relectura, dos `PUT` idénticos simultáneos rompían la promesa de
    // idempotencia del `PUT` y una retirada concurrente respondía el código
    // equivocado.
    const winner = await this.activities.findById(senior.id, target.id);
    if (winner === null || winner.deletedAt !== undefined) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }
    if (winner.status === decision) return winner;
    throw new AppError(409, 'ACTIVITY_ALREADY_DECIDED', ACTIVITY_ALREADY_DECIDED_MESSAGE);
  }
}
