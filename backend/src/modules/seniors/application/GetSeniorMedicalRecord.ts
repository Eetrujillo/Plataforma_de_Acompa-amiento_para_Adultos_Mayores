import { toSeniorMedicalRecord } from '../domain/seniorProfile.ts';
import type { SeniorMedicalRecord } from '../domain/seniorProfile.ts';
import { loadAccessibleSenior, seniorNotFoundError } from './loadAccessibleSenior.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import type { SeniorActorPort } from '../../activities/application/SeniorActorPort.ts';

/**
 * R3/S3/S4 — la ficha médica la lee quien es dueño del perfil o quien está
 * vinculado a él. Hasta hoy exigía rol `CAREGIVER` a secas (el guard
 * `requireCaregiver`), y el adulto mayor no podía ver sus propios datos —ni su
 * contacto de emergencia—. Ahora la ruta admite las dos sesiones
 * (`requireActivityActor`, el guard compuesto de la rutina y la decisión) y la
 * AUTORIZACIÓN FINA vive acá:
 *
 *   1. RELACIÓN (S4): el puerto `SeniorActorPort` —el mismo de la rutina y la
 *      decisión, implementado en este slice— devuelve el perfil con la relación
 *      del actor, o `null` para ajeno, inexistente, mal formado y para una
 *      sesión `SENIOR` que no es la suya: los cuatro casos son el mismo
 *      `404 SENIOR_NOT_FOUND`, byte a byte, y acá ya no se distinguen.
 *   2. TRADUCCIÓN (S3): las TRES relaciones leen. Para un familiar vinculado es
 *      LA LECTURA DE HOY (por vínculo `ACTIVE`, con la carga del contacto de
 *      emergencia; la etiqueta `OWNER` no hace falta: leer no es decidir). Para
 *      la sesión del propio adulto mayor, el perfil por id — el único camino
 *      que su cuenta puede recorrer.
 *   3. PROYECCIÓN (S5): sale de `toSeniorMedicalRecord`, con los mismos cinco
 *      campos de siempre. Abrir la lectura a otro rol no abre campos nuevos:
 *      ningún dato del documento sale por fuera de la proyección.
 */
export class GetSeniorMedicalRecord {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly seniorActors: SeniorActorPort;

  constructor(deps: {
    seniorRepository: SeniorRepositoryPort;
    seniorActors: SeniorActorPort;
  }) {
    this.seniorRepository = deps.seniorRepository;
    this.seniorActors = deps.seniorActors;
  }

  async execute(command: {
    seniorId: string;
    /** El actor de la SESIÓN: id y rol, nunca del cuerpo del pedido (S5/S10). */
    actorId: string;
    actorRole: string;
  }): Promise<SeniorMedicalRecord> {
    // S4: la relación se consulta ANTES de leer el documento. `null` no llega a
    // ninguna lectura: es el 404 canónico del slice, sin pista de cuál fue.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) throw seniorNotFoundError();

    // S3: la traducción de la relación es del caso de uso, no del controlador.
    if (senior.relation === 'SENIOR_SELF') {
      const ownProfile = await this.seniorRepository.findSeniorProfileById(senior.id);
      if (ownProfile === null) throw seniorNotFoundError();
      return toSeniorMedicalRecord(ownProfile);
    }

    // La lectura por vínculo de HOY: el puerto canónico carga el mismo camino de
    // HU-005 (vínculo `ACTIVE`, sin exigir la etiqueta `OWNER`).
    const linked = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.actorId,
    );
    return toSeniorMedicalRecord(linked);
  }
}
