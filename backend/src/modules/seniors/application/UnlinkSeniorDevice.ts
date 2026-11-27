/**
 * HU-012 / T3 — desvincular el dispositivo del adulto mayor (S2, S6, S8, S12-S13).
 *
 * `DELETE /api/seniors/:id/device`: el familiar corta el vínculo entre el perfil
 * y el teléfono que lo reclamó. Dos pasos, en este orden y sin ninguno más:
 *
 *   1. AUTORIZACIÓN, que vive en este slice: `loadAccessibleSenior` resuelve la
 *      propiedad por vínculo `ACTIVE` y responde el `404 SENIOR_NOT_FOUND` de
 *      siempre — sin `details` y sin distinguir ajeno, inexistente ni mal
 *      formado (S6/S14). Un `403` confirmaría que el id existe.
 *   2. EFECTO, delegado en el puerto del slice `pairing`: una sola escritura
 *      condicional deja `linkStatus` en `PENDING` (S13) y sube `sessionVersion`
 *      (S12), que es lo que mata el JWT que el teléfono obtuvo en el canje.
 *
 * No escribe nada más: ni el vínculo del familiar, ni la ficha médica, ni la
 * evidencia de consentimiento de la Ley 1581, ni actividades o bitácora (S5,
 * S10). Desvincular a un familiar y desvincular el dispositivo son operaciones
 * distintas y ninguna implica la otra.
 */
import type { SeniorDevicePort } from '../../pairing/application/SeniorDevicePort.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';

export interface UnlinkSeniorDeviceCommand {
  readonly seniorId: string;
  /** Quien desvincula, de la sesión: tiene que tener vínculo `ACTIVE` (S6). */
  readonly caregiverId: string;
}

export class UnlinkSeniorDevice {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly seniorDevice: SeniorDevicePort;

  constructor(deps: {
    seniorRepository: SeniorRepositoryPort;
    seniorDevice: SeniorDevicePort;
  }) {
    this.seniorRepository = deps.seniorRepository;
    this.seniorDevice = deps.seniorDevice;
  }

  async execute(command: UnlinkSeniorDeviceCommand): Promise<void> {
    // S6/S14: primero la propiedad del perfil. Un `seniorId` mal formado lo
    // resuelve `loadAccessibleSenior` con el mismo 404 del slice, así que el
    // puerto del dispositivo nunca recibe un id que no autorizó.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );

    // S2/S12/S13: las dos transiciones en la misma escritura, dentro del slice
    // que es dueño de `linkStatus`.
    // S8: `NOT_LINKED` también es un éxito — el perfil ya estaba desvinculado y
    // el reintento no tiene efectos nuevos. No hay rama que lo distinga en la
    // respuesta: los dos son `204` sin cuerpo.
    await this.seniorDevice.unlinkDevice(senior.id);
  }
}
