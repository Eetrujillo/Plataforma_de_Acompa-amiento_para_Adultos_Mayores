/**
 * T2/S5 — caso de uso: retirar a un cuidador de un perfil, con la REGLA DE
 * TRANSICIÓN del lado servidor.
 *
 * Recibe el `seniorId` y el `caregiverId` del path y el id de la SESIÓN. El
 * orden del contrato y ninguna escritura antes de tiempo:
 *
 *   1. PERFIL (S4): quien desasigna tiene que ser un familiar con vínculo
 *      `ACTIVE` con el perfil — el mismo `404 SENIOR_NOT_FOUND` de siempre.
 *   2. ESCRITURA (S5): desasignar es desactivar, nunca borrar — UNA escritura
 *      condicional sobre la asignación `ACTIVE`. El par nunca asignado, el id
 *      mal formado y el ya desasignado distinguen `NOT_ASSIGNED` (el `404`
 *      uniforme) de la idempotencia (`ALREADY_REMOVED` → otro `204`).
 *   3. TRANSICIÓN (S5): las ocurrencias `PENDING_APPROVAL` creadas por el
 *      cuidador saliente quedan a nombre del FAMILIAR de la sesión, listas
 *      para SU decisión; las `APPROVED` y las `REJECTED` no se tocan. La
 *      escritura vive en el puerto del slice `activities` (una sola,
 *      condicional, idempotente) y corre DESPUÉS del corte de acceso: una
 *      interrupción entre las dos deja al cuidador sin acceso — un estado
 *      seguro — y el reintento (o la desvinculación de la red) completa la
 *      reasignación porque la escritura es idempotente.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { ASSIGNMENT_NOT_FOUND_MESSAGE } from './assignmentMessages.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type { PendingActivityReassignmentPort } from './PendingActivityReassignmentPort.ts';
import type { CaregiverAssignmentRepositoryPort } from './SeniorAssignmentRepositoryPort.ts';

export interface UnassignCaregiverFromSeniorCommand {
  /** El `:id` del path: el perfil del que se retira al cuidador. */
  readonly seniorId: string;
  /** El `:caregiverId` del path: el cuidador que se retira. */
  readonly caregiverId: string;
  /** La sesión: el familiar que desasigna. Nunca el cuerpo. */
  readonly familiarId: string;
}

export class UnassignCaregiverFromSenior {
  private readonly accessibleSenior: AccessibleSeniorPort;
  private readonly assignments: CaregiverAssignmentRepositoryPort;
  private readonly pendingActivities: PendingActivityReassignmentPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    accessibleSenior: AccessibleSeniorPort;
    assignments: CaregiverAssignmentRepositoryPort;
    pendingActivities: PendingActivityReassignmentPort;
    clock: { now(): Date };
  }) {
    this.accessibleSenior = deps.accessibleSenior;
    this.assignments = deps.assignments;
    this.pendingActivities = deps.pendingActivities;
    this.clock = deps.clock;
  }

  async execute(command: UnassignCaregiverFromSeniorCommand): Promise<void> {
    const senior = await this.accessibleSenior.findAccessibleSenior(
      command.seniorId,
      command.familiarId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S5: UNA escritura condicional sobre la asignación `ACTIVE`. El corte de
    // acceso va primero: `NOT_ASSIGNED` es el 404 uniforme (nunca asignado,
    // id mal formado) y `ALREADY_REMOVED` es la idempotencia.
    const outcome = await this.assignments.unassign(
      senior.id,
      command.caregiverId,
      this.clock.now(),
    );
    if (outcome === 'NOT_ASSIGNED') {
      throw new AppError(404, 'NOT_FOUND', ASSIGNMENT_NOT_FOUND_MESSAGE);
    }

    // S5: la transición corre también sobre el reintento (`ALREADY_REMOVED`):
    // es idempotente — si el primer pedido se cortó entre el corte y la
    // reasignación, el reintento completa lo que faltaba; si todo ya se
    // escribió, no matchea nada y no escribe.
    await this.pendingActivities.reassignPendingAuthor(
      senior.id,
      command.caregiverId,
      command.familiarId,
      this.clock.now(),
    );
  }
}
