/**
 * T2/S6 — caso de uso: el interruptor de confianza de una asignación.
 *
 * «El familiar puede activar un interruptor en un cuidador para un adulto
 * mayor específico.» Con él encendido, las actividades que ESE cuidador crea
 * en ESE perfil se publican directo (`APPROVED`) y el familiar recibe un
 * aviso informativo — la publicación vive en el caso de uso `CreateActivity`
 * del slice `activities`, que consulta la relación y la confianza por el
 * puerto `SeniorActorPort` (S8). Apagar el interruptor NO retrocede ninguna
 * ocurrencia ya publicada: el estado es de la ocurrencia y la decisión no se
 * deshace.
 *
 * El orden del contrato:
 *   1. FORMA del cuerpo: sólo `trusted`, booleano. Cualquier otra cosa es
 *      `400 INVALID_BODY` con `details.field`.
 *   2. PERFIL (S4): un familiar con vínculo `ACTIVE`; el mismo 404 del slice.
 *   3. ESCRITURA (S6): UNA escritura condicional (`trusted: { $ne: pedido }`)
 *      sobre la asignación `ACTIVE` — `UPDATED` escribe, `UNCHANGED` es
 *      repetir el mismo valor y no escribe nada, `NOT_ASSIGNED` es el `404`
 *      uniforme (nunca asignado, id mal formado o ya desasignado).
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import {
  ASSIGNMENT_INVALID_BODY_MESSAGE,
  ASSIGNMENT_NOT_FOUND_MESSAGE,
} from './assignmentMessages.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type {
  CaregiverAssignmentRepositoryPort,
  SeniorAssignmentTrustOutcome,
} from './SeniorAssignmentRepositoryPort.ts';

/** El único campo que este contrato define en el cuerpo. */
const REQUEST_FIELDS: readonly string[] = ['trusted'];

export interface SetAssignmentTrustCommand {
  /** El `:id` del path: el perfil cuya asignación se enciende o apaga. */
  readonly seniorId: string;
  /** El `:caregiverId` del path: la asignación que se toca. */
  readonly caregiverId: string;
  /** La sesión: el familiar. Nunca el cuerpo. */
  readonly familiarId: string;
  /** El cuerpo crudo del pedido. */
  readonly body: unknown;
}

function requestTrusted(body: unknown): boolean {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', ASSIGNMENT_INVALID_BODY_MESSAGE);
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    throw new AppError(400, 'INVALID_BODY', ASSIGNMENT_INVALID_BODY_MESSAGE, { field });
  }
  const trusted = raw['trusted'];
  if (typeof trusted !== 'boolean') {
    throw new AppError(400, 'INVALID_BODY', ASSIGNMENT_INVALID_BODY_MESSAGE, { field: 'trusted' });
  }
  return trusted;
}

export class SetAssignmentTrust {
  private readonly accessibleSenior: AccessibleSeniorPort;
  private readonly assignments: CaregiverAssignmentRepositoryPort;

  constructor(deps: {
    accessibleSenior: AccessibleSeniorPort;
    assignments: CaregiverAssignmentRepositoryPort;
  }) {
    this.accessibleSenior = deps.accessibleSenior;
    this.assignments = deps.assignments;
  }

  async execute(
    command: SetAssignmentTrustCommand,
  ): Promise<SeniorAssignmentTrustOutcome['assignment']> {
    const trusted = requestTrusted(command.body);

    const senior = await this.accessibleSenior.findAccessibleSenior(
      command.seniorId,
      command.familiarId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S6: UNA escritura condicional; `NOT_ASSIGNED` es el 404 uniforme.
    const outcome = await this.assignments.setTrust(senior.id, command.caregiverId, trusted);
    if (outcome === 'NOT_ASSIGNED') {
      throw new AppError(404, 'NOT_FOUND', ASSIGNMENT_NOT_FOUND_MESSAGE);
    }
    return outcome.assignment;
  }
}
