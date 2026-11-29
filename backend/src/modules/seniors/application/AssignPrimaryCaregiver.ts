/**
 * HU-011 / T4 — asignar el cuidador principal entre los familiares vinculados
 * (S10/S20/S21).
 *
 * Es una **etiqueta, no un privilegio** (`profiles-hexagonal §2`, HU-005
 * S1/S2): el vínculo indicado pasa a `OWNER` y el principal anterior vuelve a
 * `FAMILY`, sin tocar `status` ni revocar a nadie. Son dos escrituras del
 * repositorio —promover al objetivo, después degradar UN principal ajeno—, no
 * una transacción: una interrupción entre las dos deja un principal de más, que
 * es un estado seguro porque ninguno de los dos puede revocarse y el perfil
 * nunca queda sin vínculo activo (S9 de HU-012). Los N familiares siguen
 * teniendo permisos equivalentes; convertir el principal en un rol con más
 * permisos reabriría una HU cerrada.
 *
 * Un `caregiverId` mal formado o sin vínculo `ACTIVE` con el perfil responde
 * `404 NOT_FOUND`, y un familiar sin vínculo con el perfil recibe el mismo
 * `404 SENIOR_NOT_FOUND` de siempre: nunca se confirma que una cuenta exista.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';
import { CAREGIVER_NOT_LINKED_MESSAGE } from './invitationMessages.ts';

export interface AssignPrimaryCaregiverCommand {
  readonly seniorId: string;
  /** Quien pide el cambio, de la sesión: tiene que estar vinculado (S11). */
  readonly caregiverId: string;
  /** El familiar que pasa a ser principal, del cuerpo del pedido. */
  readonly targetCaregiverId: string;
}

export interface AssignPrimaryCaregiverResult {
  readonly primaryCaregiverId: string;
}

export class AssignPrimaryCaregiver {
  private readonly seniorRepository: SeniorRepositoryPort;

  constructor(deps: { seniorRepository: SeniorRepositoryPort }) {
    this.seniorRepository = deps.seniorRepository;
  }

  async execute(
    command: AssignPrimaryCaregiverCommand,
  ): Promise<AssignPrimaryCaregiverResult> {
    // S11: sin vínculo con el perfil no se asigna: el 404 del slice, no un 403.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );

    // S20: un id que no tiene forma de ObjectId no llega al driver (sería un
    // 500 del cast) y el contrato promete 404 para ese caso.
    if (!isObjectIdHex(command.targetCaregiverId)) {
      throw new AppError(404, 'NOT_FOUND', CAREGIVER_NOT_LINKED_MESSAGE);
    }

    const assigned = await this.seniorRepository.assignPrimaryCaregiver(
      senior.id,
      command.targetCaregiverId,
    );
    if (assigned === null) {
      throw new AppError(404, 'NOT_FOUND', CAREGIVER_NOT_LINKED_MESSAGE);
    }
    return { primaryCaregiverId: assigned };
  }
}
