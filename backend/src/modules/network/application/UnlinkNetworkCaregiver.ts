/**
 * T1/S9 + T2/S9 — desvincular a un cuidador de la red del familiar. Escritura
 * condicional sobre el vínculo `ACTIVE`: `204` es la transición y también la
 * idempotencia (ya desvinculado), y `NOT_LINKED` es el 404 uniforme — el par
 * inexistente, el id mal formado o la lista ajena; la respuesta nunca
 * confirma que un id exista.
 *
 * T2/S9 — el gancho está conectado: al desvincular, TODAS las asignaciones
 * cuidador×adulto mayor que ESTE familiar hizo a ese cuidador caen en el
 * mismo acto, y cada una corre la regla de transición de S5 (las actividades
 * `APPROVED` se mantienen; las `PENDING_APPROVAL` creadas por el cuidador
 * saliente quedan a nombre del familiar). Las asignaciones hechas por OTROS
 * familiares no se tocan: cada asignación guarda quién la hizo (S4).
 *
 * El orden es el del corte de acceso primero: vínculo → asignaciones →
 * transición por perfil. Las dos primeras escrituras son condicionales y la
 * tercera es idempotente; la lista de perfiles incluye las asignaciones ya
 * REMOVED (R4-RETRY-GAP), así que un reintento sobre lo ya desvinculado
 * vuelve a correr la transición en cada perfil y completa lo que una
 * interrupción dejó a medias.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { NETWORK_LINK_NOT_FOUND_MESSAGE } from './networkMessages.ts';
import type { CaregiverNetworkRepositoryPort } from './CaregiverNetworkRepositoryPort.ts';
import type { PendingActivityReassignmentPort } from './PendingActivityReassignmentPort.ts';
import type { CaregiverAssignmentRepositoryPort } from './SeniorAssignmentRepositoryPort.ts';

export class UnlinkNetworkCaregiver {
  private readonly networkRepository: CaregiverNetworkRepositoryPort;
  private readonly assignments: CaregiverAssignmentRepositoryPort;
  private readonly pendingActivities: PendingActivityReassignmentPort;
  private readonly clock: () => Date;

  constructor(deps: {
    networkRepository: CaregiverNetworkRepositoryPort;
    assignments: CaregiverAssignmentRepositoryPort;
    pendingActivities: PendingActivityReassignmentPort;
    clock: () => Date;
  }) {
    this.networkRepository = deps.networkRepository;
    this.assignments = deps.assignments;
    this.pendingActivities = deps.pendingActivities;
    this.clock = deps.clock;
  }

  async execute(command: { familiarId: string; caregiverId: string }): Promise<void> {
    // UNA sola lectura del reloj por pedido: es el instante de TODAS las
    // escrituras (vínculo, asignaciones y transición), como en el resto del repo.
    const now = this.clock();
    const outcome = await this.networkRepository.unlink(
      command.familiarId,
      command.caregiverId,
      now,
    );
    // `ALREADY_REMOVED` es idempotencia: otro 204 sin efectos nuevos, como en
    // HU-012/S8. Sólo `NOT_LINKED` es el 404 uniforme.
    if (outcome === 'NOT_LINKED') {
      throw new AppError(404, 'NOT_FOUND', NETWORK_LINK_NOT_FOUND_MESSAGE);
    }

    // T2/S9: las asignaciones de ESTE familiar caen, y en cada perfil caído
    // corre la transición S5. También sobre el reintento: las escrituras son
    // idempotentes y un corte entre ellas se auto-repara aquí.
    const dropped = await this.assignments.dropForFamiliar(
      command.familiarId,
      command.caregiverId,
      now,
    );
    for (const assignment of dropped) {
      await this.pendingActivities.reassignPendingAuthor(
        assignment.seniorId,
        command.caregiverId,
        command.familiarId,
        now,
      );
    }
  }
}
