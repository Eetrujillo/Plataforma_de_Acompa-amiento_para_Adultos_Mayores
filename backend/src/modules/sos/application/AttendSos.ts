/**
 * HU-026/T1 — caso de uso: marcar la alerta como ATENDIDA (S2, S3, S7).
 *
 * Recibe el `seniorId` del path y el ACTOR de la sesión —id y rol, nunca del
 * cuerpo— y devuelve la alerta cerrada, o `null` cuando no había ninguna
 * abierta. El orden de los pasos es el del contrato y ninguno escribe antes de
 * tiempo:
 *
 *   1. FORMA del cuerpo: NINGUNA. La ruta no define campos —quién atiende sale
 *      de la sesión y cuándo del reloj del servidor—, así que un campo en el
 *      cuerpo es `400 INVALID_BODY` con `details.field` en vez de ignorarse
 *      (la misma regla de la activación, HU-024/S2). Un cuerpo vacío es la
 *      norma.
 *   2. AUTORIDAD (S3): el puerto de RELACIÓN, la misma del `GET` de HU-024.
 *      Las TRES relaciones atienden —atender una emergencia exige verla y las
 *      etiquetas de los familiares no cambian autorizaciones (L14)—; `null` es
 *      ajeno, inexistente, mal formado o una sesión `SENIOR` que no es la suya,
 *      y los cuatro son el MISMO `404 SENIOR_NOT_FOUND` del slice.
 *   3. RELOJ (S2): UNA sola lectura, DESPUÉS de la autoridad — un `404` no la
 *      consume. Ese instante es `attendedAt`.
 *   4. ESCRITURA (S2): UNA sola, condicional sobre la alerta `ACTIVE` del
 *      perfil: estado, quién y cuándo en la misma operación. Si no matchea, no
 *      había nada que atender y la respuesta es `{ alert: null }` — el mismo
 *      estado normal que el `GET` de HU-024 modela con `null`.
 *
 * No hay relectura del `null`, y es a propósito (la diferencia con HU-017): allá
 * el perdedor de una carrera tenía que DEVOLVER la decisión del ganador, así que
 * tenía algo que releer. Acá la alerta atendida deja de ser la abierta del
 * perfil, así que la respuesta del que llega segundo es `null` en los dos
 * desenlaces —«atendida por otro» y «nunca hubo»—: no se pierde ninguna
 * respuesta. Y la emergencia nueva que pudiera nacer en el medio NO se atiende
 * por rebote: la alerta que este pedido cierra es la que estaba abierta cuando
 * llegó (S4).
 *
 * S7: la única escritura del pedido es la de `sosalerts`. Ni el perfil, ni los
 * vínculos, ni las actividades, ni la bitácora, ni el consentimiento.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import type { SosAlertRecord } from '../domain/sosAlert.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import type { SosAlertRepositoryPort } from './SosAlertRepositoryPort.ts';
import { invalidBodyError } from './sosMessages.ts';

export interface AttendSosCommand {
  /** El `:id` del path: el perfil cuya alerta se atiende. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: quién atiende es el actor de la sesión. */
  readonly actorId: string;
  /** S3: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** El cuerpo crudo: se exige vacío, como en la activación pero sin campos. */
  readonly body: unknown;
}

/** S2: el sobre de la respuesta. `null` es «no había nada abierto». */
export interface AttendSosResult {
  readonly alert: SosAlertRecord | null;
}

/**
 * S2: la forma del cuerpo, en un solo lugar. Sin `Content-Type` el cuerpo llega
 * `undefined` y un `{}` es el pedido normal: los dos son el mismo «sin cuerpo».
 */
function requireEmptyBody(body: unknown): void {
  if (body === undefined || body === null) return;
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw invalidBodyError();
  }
  const [field] = Object.keys(body as Record<string, unknown>);
  if (field !== undefined) throw invalidBodyError(field);
}

export class AttendSos {
  private readonly sosAlerts: SosAlertRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    sosAlerts: SosAlertRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.sosAlerts = deps.sosAlerts;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: AttendSosCommand): Promise<AttendSosResult> {
    // S2: la forma se juzga ANTES de la autoridad, como en la activación: un
    // pedido mal formado no consulta la relación ni la colección.
    requireEmptyBody(command.body);

    // S3: la autoridad es la de RELACIÓN, la misma de la lectura de HU-024. Las
    // TRES relaciones atienden; `null` es el 404 uniforme del slice.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S2: UNA sola lectura del reloj por pedido, después de la autoridad. Ese
    // instante es `attendedAt`: el cliente no puede elegir cuándo atendió.
    const attendedAt = this.clock.now();

    // S2: UNA sola escritura, condicional sobre la alerta `ACTIVE`. `null` es
    // «no había nada que atender» y no es un conflicto: el contrato responde lo
    // mismo que el `GET` sin emergencia.
    return { alert: await this.sosAlerts.attend(senior.id, command.actorId, attendedAt) };
  }
}
