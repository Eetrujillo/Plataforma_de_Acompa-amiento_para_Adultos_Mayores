/**
 * T2/S4 — caso de uso: el familiar asigna a un cuidador de SU red a un perfil
 * concreto.
 *
 * Recibe el `seniorId` del path, el `caregiverId` del cuerpo y el id de la
 * SESIÓN (nunca del cuerpo: S14). El orden del contrato:
 *
 *   1. FORMA del cuerpo: sólo `caregiverId`, y que sea texto. Cualquier otro
 *      campo es `400 INVALID_BODY` con `details.field`.
 *   2. PERFIL (S4): quien asigna tiene que ser un familiar con vínculo
 *      `ACTIVE` con el perfil. Ajeno, inexistente y mal formado son el mismo
 *      `404 SENIOR_NOT_FOUND` del slice, sin `details`.
 *   3. RED (S4): el cuidador tiene que estar en LA RED DE QUIEN ASIGNA
 *      (vínculo cuidador↔familiar `ACTIVE` de T1). Estar en otra red, no
 *      estar y el id mal formado responden el MISMO `404 NOT_FOUND` byte a
 *      byte — nunca se confirma que una cuenta exista.
 *   4. ESCRITURA (S4): alta condicional; nace con la confianza apagada (S6).
 *      El par ya asignado responde `409 ASSIGNMENT_ALREADY_ACTIVE` sin
 *      escribir: el estado es persistente y el reintento da el mismo error,
 *      como el `409 NETWORK_ALREADY_LINKED` de T1.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import {
  ASSIGNMENT_ALREADY_ACTIVE_MESSAGE,
  ASSIGNMENT_INVALID_BODY_MESSAGE,
} from './assignmentMessages.ts';
import { NETWORK_LINK_NOT_FOUND_MESSAGE } from './networkMessages.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type { CaregiverNetworkRepositoryPort } from './CaregiverNetworkRepositoryPort.ts';
import type { CaregiverAssignmentRepositoryPort } from './SeniorAssignmentRepositoryPort.ts';
import type { SeniorAssignmentMemberSummary } from '../domain/seniorAssignment.ts';

/** El único campo que este contrato define en el cuerpo. */
const REQUEST_FIELDS: readonly string[] = ['caregiverId'];

export interface AssignCaregiverToSeniorCommand {
  /** El `:id` del path: el perfil al que se asigna el cuidador. */
  readonly seniorId: string;
  /** La sesión: el familiar que asigna. Nunca el cuerpo. */
  readonly familiarId: string;
  /** El cuerpo crudo del pedido: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

function requestBody(body: unknown): string {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', ASSIGNMENT_INVALID_BODY_MESSAGE);
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    throw new AppError(400, 'INVALID_BODY', ASSIGNMENT_INVALID_BODY_MESSAGE, { field });
  }
  const caregiverId = raw['caregiverId'];
  if (typeof caregiverId !== 'string') {
    throw new AppError(400, 'INVALID_BODY', ASSIGNMENT_INVALID_BODY_MESSAGE, {
      field: 'caregiverId',
    });
  }
  return caregiverId;
}

export class AssignCaregiverToSenior {
  private readonly accessibleSenior: AccessibleSeniorPort;
  private readonly networkRepository: CaregiverNetworkRepositoryPort;
  private readonly assignments: CaregiverAssignmentRepositoryPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    accessibleSenior: AccessibleSeniorPort;
    networkRepository: CaregiverNetworkRepositoryPort;
    assignments: CaregiverAssignmentRepositoryPort;
    clock: { now(): Date };
  }) {
    this.accessibleSenior = deps.accessibleSenior;
    this.networkRepository = deps.networkRepository;
    this.assignments = deps.assignments;
    this.clock = deps.clock;
  }

  async execute(
    command: AssignCaregiverToSeniorCommand,
  ): Promise<{ created: boolean; assignment: SeniorAssignmentMemberSummary }> {
    const caregiverId = requestBody(command.body);

    // S4: el familiar de la sesión tiene que tener el vínculo `ACTIVE` del
    // perfil. El 404 es el del slice, sin `details`.
    const senior = await this.accessibleSenior.findAccessibleSenior(
      command.seniorId,
      command.familiarId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S4: el cuidador tiene que estar en la red de QUIEN ASIGNA (T1). Un id
    // mal formado y un cuidador que no está responden lo mismo: el 404
    // uniforme nunca confirma que la cuenta exista.
    const membership = await this.networkRepository.findActiveLink(
      command.familiarId,
      caregiverId,
    );
    if (membership === null) {
      throw new AppError(404, 'NOT_FOUND', NETWORK_LINK_NOT_FOUND_MESSAGE);
    }

    // S4/S6: el alta condicional; el par ya activo es el `409` persistente.
    const outcome = await this.assignments.assign({
      seniorId: senior.id,
      caregiverId,
      assignedBy: command.familiarId,
      assignedAt: this.clock.now(),
    });
    if (outcome.outcome === 'ALREADY_ASSIGNED') {
      throw new AppError(409, 'ASSIGNMENT_ALREADY_ACTIVE', ASSIGNMENT_ALREADY_ACTIVE_MESSAGE);
    }
    return { created: true, assignment: outcome.assignment };
  }
}
