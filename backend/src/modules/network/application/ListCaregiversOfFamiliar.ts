/**
 * T1/S3 — la lista del familiar: los cuidadores vinculados a él. La lista
 * vive en su propio caso de uso para que el guard de sesión del router sea
 * la única puerta: el familiarId sale SIEMPRE de la sesión, nunca de un
 * parámetro (ningún id ajeno se consulta).
 */
import type {
  CaregiverNetworkRepositoryPort,
  NetworkMemberSummary,
} from './CaregiverNetworkRepositoryPort.ts';

export class ListCaregiversOfFamiliar {
  private readonly networkRepository: CaregiverNetworkRepositoryPort;

  constructor(deps: { networkRepository: CaregiverNetworkRepositoryPort }) {
    this.networkRepository = deps.networkRepository;
  }

  async execute(command: { familiarId: string }): Promise<NetworkMemberSummary[]> {
    return this.networkRepository.listCaregiversOfFamiliar(command.familiarId);
  }
}
