/**
 * T1/S3 — la lista del cuidador: los familiares a los que está vinculado (su
 * «lista» propia). El cuidadorId sale SIEMPRE de la sesión, nunca de un
 * parámetro.
 */
import type {
  CaregiverNetworkRepositoryPort,
  NetworkMemberSummary,
} from './CaregiverNetworkRepositoryPort.ts';

export class ListFamiliarsOfCaregiver {
  private readonly networkRepository: CaregiverNetworkRepositoryPort;

  constructor(deps: { networkRepository: CaregiverNetworkRepositoryPort }) {
    this.networkRepository = deps.networkRepository;
  }

  async execute(command: { caregiverId: string }): Promise<NetworkMemberSummary[]> {
    return this.networkRepository.listFamiliarsOfCaregiver(command.caregiverId);
  }
}
