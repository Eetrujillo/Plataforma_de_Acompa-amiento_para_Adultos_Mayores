import { toSeniorMedicalRecord } from '../domain/seniorProfile.ts';
import type { SeniorMedicalRecord } from '../domain/seniorProfile.ts';
import { loadAccessibleSenior, seniorNotFoundError } from './loadAccessibleSenior.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';

/**
 * R3/S3 — la ficha médica la lee quien es dueño del perfil o quien está
 * vinculado a él. Hasta hoy exigía rol `CAREGIVER` a secas (el guard
 * `requireCaregiver`), y el adulto mayor no podía ver sus propios datos —ni su
 * contacto de emergencia—. La ruta admite las dos sesiones (`requireSession` +
 * `requireActivityActor`, el guard compuesto de la rutina y la decisión) y la
 * AUTORIZACIÓN FINA vive acá, con UNA regla por rama — el puerto
 * `SeniorActorPort` de la rutina y la decisión ya NO participa: verificar el
 * vínculo dos veces era redundancia, y el review R3 la refutó por mutación.
 *
 * Base de la regla: el rol de la sesión lo resuelve el SERVIDOR (el lector de
 * sesión, no el JWT) y está cerrado a `CAREGIVER | SENIOR`; la sesión `SENIOR`
 * nace del canje del QR, así que su `sub` ES el id del perfil.
 *
 *   1. PROPIEDAD (S3): sesión `SENIOR` — el perfil es legible sii
 *      `actorId === seniorId`. Cualquier otro perfil es `404`, SIN I/O extra:
 *      preguntar por el id basta, y una segunda verificación no protege nada.
 *      `findSeniorProfileById` es la única lectura de producción de esta rama.
 *   2. VÍNCULO (S3): sesión `CAREGIVER` — el camino canónico de HU-005
 *      (`loadAccessibleSenior`, vínculo `ACTIVE`, sin la etiqueta `OWNER`:
 *      leer no es decidir). Ese mismo camino devuelve el documento para la
 *      proyección: una sola consulta de vínculo, una sola carga del perfil.
 *   3. EL RESTO → `404`: el guard ya admite sólo los dos roles, así que esta
 *      rama es la barrera de cierre — sin I/O y sin pista de por qué falló.
 *   4. PROYECCIÓN (S5): sale de `toSeniorMedicalRecord`, con los mismos cinco
 *      campos de siempre. Abrir la lectura a otro rol no abre campos nuevos:
 *      ningún dato del documento sale por fuera de la proyección.
 */
export class GetSeniorMedicalRecord {
  private readonly seniorRepository: SeniorRepositoryPort;

  constructor(deps: { seniorRepository: SeniorRepositoryPort }) {
    this.seniorRepository = deps.seniorRepository;
  }

  async execute(command: {
    seniorId: string;
    /** El actor de la SESIÓN: id y rol, nunca del cuerpo del pedido (S5/S10). */
    actorId: string;
    actorRole: string;
  }): Promise<SeniorMedicalRecord> {
    // S3-1, PROPIEDAD: la sesión `SENIOR` lee sólo su propio perfil. La regla
    // es del id, y el id ya está: un actorId distinto es `404` sin consultar
    // NADA. (La comparación no distingue mayúsculas porque el id del driver
    // tampoco: el canje del QR ve un id igual de case-insensitivo.)
    if (command.actorRole === 'SENIOR') {
      if (command.actorId.toLowerCase() !== command.seniorId.toLowerCase()) {
        throw seniorNotFoundError();
      }
      const ownProfile = await this.seniorRepository.findSeniorProfileById(command.seniorId);
      if (ownProfile === null) throw seniorNotFoundError();
      return toSeniorMedicalRecord(ownProfile);
    }

    // S3-2, VÍNCULO: el único camino de un `CAREGIVER` — el puerto canónico de
    // HU-005, que también devuelve el documento para la proyección. Sin una
    // verificación de vínculo extra por delante: sería leer la misma
    // colección dos veces para una regla que ya se decidió.
    if (command.actorRole === 'CAREGIVER') {
      const linked = await loadAccessibleSenior(
        this.seniorRepository,
        command.seniorId,
        command.actorId,
      );
      return toSeniorMedicalRecord(linked);
    }

    // S3-3: el guard compuesto ya admite sólo `CAREGIVER` y `SENIOR`. Si algo
    // entra más acá, es el `404` uniforme de siempre, sin I/O y sin pista.
    throw seniorNotFoundError();
  }
}
