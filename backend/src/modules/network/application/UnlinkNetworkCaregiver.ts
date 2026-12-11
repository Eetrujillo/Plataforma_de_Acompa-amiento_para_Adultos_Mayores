/**
 * T1/S9 — desvincular a un cuidador de la red del familiar. Escritura
 * condicional sobre el vínculo `ACTIVE`: `204` es la transición y también la
 * idempotencia (ya desvinculado), y `NOT_LINKED` es el 404 uniforme — el par
 * inexistente, el id mal formado o la lista ajena; la respuesta nunca
 * confirma que un id existe.
 *
 * GANCHO T2 (S5): al desvincular, las asignaciones cuidador×adulto mayor de
 * ese cuidador con los perfiles de este familiar caen en el mismo acto, con
 * la regla de transición de S5 (las actividades `APPROVED` se mantienen; las
 * `PENDING_APPROVAL` creadas por el cuidador saliente pasan a decisión del
 * familiar). Hoy no hay asignaciones: la desvinculación sólo retira el
 * vínculo.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { NETWORK_LINK_NOT_FOUND_MESSAGE } from './networkMessages.ts';
import type { CaregiverNetworkRepositoryPort } from './CaregiverNetworkRepositoryPort.ts';

export class UnlinkNetworkCaregiver {
  private readonly networkRepository: CaregiverNetworkRepositoryPort;
  private readonly clock: () => Date;

  constructor(deps: {
    networkRepository: CaregiverNetworkRepositoryPort;
    clock: () => Date;
  }) {
    this.networkRepository = deps.networkRepository;
    this.clock = deps.clock;
  }

  async execute(command: { familiarId: string; caregiverId: string }): Promise<void> {
    const outcome = await this.networkRepository.unlink(
      command.familiarId,
      command.caregiverId,
      this.clock(),
    );
    // `ALREADY_REMOVED` es idempotencia: otro 204 sin efectos nuevos, como en
    // HU-012/S8. Sólo `NOT_LINKED` es el 404 uniforme.
    if (outcome === 'NOT_LINKED') {
      throw new AppError(404, 'NOT_FOUND', NETWORK_LINK_NOT_FOUND_MESSAGE);
    }
  }
}
