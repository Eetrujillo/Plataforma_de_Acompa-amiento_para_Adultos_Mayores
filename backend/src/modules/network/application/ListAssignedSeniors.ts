/**
 * T2/S4 — caso de uso: el Espacio Cuidador — los perfiles que OTRO familiar
 * le asignó al cuidador de la sesión, del más antiguo al más nuevo.
 *
 * No necesita más que la sesión: la asignación es la única fuente, y un
 * perfil sin asignación `ACTIVE` (nunca asignado, desasignado en S5, o caído
 * por la desvinculación de la red en S9) no aparece — «sin asignación no ve
 * el perfil, ni la rutina, ni la ubicación, ni la bitácora». Un perfil sin
 * asignaciones es `200` con la lista vacía, no un `404`.
 */
import type { CaregiverAssignmentRepositoryPort } from './SeniorAssignmentRepositoryPort.ts';

export interface ListAssignedSeniorsCommand {
  /** La sesión: el cuidador. Nunca el cuerpo ni un parámetro. */
  readonly caregiverId: string;
}

export class ListAssignedSeniors {
  private readonly assignments: CaregiverAssignmentRepositoryPort;

  constructor(deps: { assignments: CaregiverAssignmentRepositoryPort }) {
    this.assignments = deps.assignments;
  }

  async execute(command: ListAssignedSeniorsCommand) {
    const assignments = await this.assignments.listAssignedSeniorsOfCaregiver(
      command.caregiverId,
    );
    return { assignments };
  }
}
