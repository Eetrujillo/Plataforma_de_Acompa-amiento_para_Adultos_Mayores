/**
 * T2/S4 — caso de uso: las asignaciones `ACTIVE` de UN perfil, del más
 * antiguo al más nuevo. Es la lectura de administración del familiar: sin
 * ella, la desasignación y el interruptor no son observables. Lo ve cualquier
 * familiar vinculado — mirar no decide (la misma regla de la rutina y de la
 * bitácora) —; ajeno, inexistente y mal formado responden el `404` uniforme.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type { CaregiverAssignmentRepositoryPort } from './SeniorAssignmentRepositoryPort.ts';

export interface ListAssignmentsOfSeniorCommand {
  /** El `:id` del path. */
  readonly seniorId: string;
  /** La sesión: el familiar que consulta. Nunca el cuerpo. */
  readonly familiarId: string;
}

export class ListAssignmentsOfSenior {
  private readonly accessibleSenior: AccessibleSeniorPort;
  private readonly assignments: CaregiverAssignmentRepositoryPort;

  constructor(deps: {
    accessibleSenior: AccessibleSeniorPort;
    assignments: CaregiverAssignmentRepositoryPort;
  }) {
    this.accessibleSenior = deps.accessibleSenior;
    this.assignments = deps.assignments;
  }

  async execute(command: ListAssignmentsOfSeniorCommand) {
    const senior = await this.accessibleSenior.findAccessibleSenior(
      command.seniorId,
      command.familiarId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    const assignments = await this.assignments.listAssignmentsOfSenior(senior.id);
    return { assignments };
  }
}
