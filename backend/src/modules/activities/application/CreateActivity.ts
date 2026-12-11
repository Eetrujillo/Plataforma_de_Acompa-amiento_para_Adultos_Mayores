/**
 * HU-013/T4 — caso de uso: crear una actividad (S6, S10-S12, S15-S17).
 * HU-014/T4 — crear una serie: `repeat`, N ocurrencias y el sobre con
 * `occurrences` (S5-S15).
 *
 * Recibe el `seniorId` del path y el `caregiverId` de la SESIÓN como parámetros
 * (nunca `req` ni un `createdBy` del cuerpo: S11/S14) y un reloj inyectable. El
 * orden es el del contrato y ninguno de sus pasos escribe antes de tiempo:
 *
 *   1. FORMA del cuerpo: `title`, `localDateTime` y `repeat`, y nada más. Un
 *      campo que ninguna de las dos HU define es `400 INVALID_BODY` con
 *      `details.field` en vez de ignorarse (S15).
 *   2. TÍTULO (S9): un solo `400 INVALID_TITLE` para el que falta, el que no es
 *      texto, el vacío tras normalizar y el que pasa los 60 puntos de código.
 *   3. HORA DE PARED (S7): forma `YYYY-MM-DDTHH:mm` y fecha que exista en el
 *      calendario. La zona todavía no se resuelve: es del perfil, no del pedido.
 *   4. REPETICIÓN (S5-S9): `normalizeRepeat` valida y normaliza la regla una
 *      sola vez; `null` es un único `400 INVALID_REPEAT` con
 *      `details.field: "repeat"`. Es forma del cuerpo, así que tampoco consulta
 *      la propiedad del perfil.
 *   5. PERFIL (S6/S11): el puerto devuelve el perfil autorizado por vínculo
 *      `ACTIVE`, o nada. Ajeno, inexistente y mal formado son el MISMO
 *      `404 SENIOR_NOT_FOUND` del slice, sin `details`.
 *   6. ZONA (S7/S8): el mismo `localDateTime` contra el `timezone` del perfil.
 *      Una hora que no existe en esa zona es `400 INVALID_SCHEDULED_AT`; una
 *      ambigua se resuelve en su primera ocurrencia y no es error.
 *   7. FIN DE LA SERIE (S8): `endsAt` es una fecha local, así que recién ahora
 *      —con la zona del perfil— se puede juzgar si es anterior a la fecha local
 *      de la primera ocurrencia. Si lo es, el mismo `400 INVALID_REPEAT`.
 *   8. ADVERTENCIAS (S10/S14/S15): `SCHEDULED_IN_PAST` sólo sobre la primera
 *      ocurrencia y con una comparación estricta; `OCCURRENCE_SKIPPED` cuando la
 *      expansión omitió alguna. Ninguna es un `400`: la serie se crea igual.
 *
 * El estado de nacimiento lo decide la fábrica del dominio (`PENDING_APPROVAL`,
 * S13) para cada ocurrencia; el cuerpo del pedido no tiene parámetro para pedir
 * otro (un `status` es `400 INVALID_BODY`, S15). La ÚNICA excepción es del
 * SERVIDOR: T2/S6 — la relación `ASSIGNED_CAREGIVER` con la confianza de su
 * asignación encendida publica directo (`APPROVED`) y el familiar recibe un
 * aviso informativo no bloqueante por el puerto `PublicationNoticePort` (la
 * composición lo omite mientras no exista el canal; el puerto queda enchufable).
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import {
  OCCURRENCE_SKIPPED,
  SCHEDULED_IN_PAST,
  createActivity,
  expandOccurrences,
  isEndsAtBeforeFirstDay,
  isValidTitle,
  isValidWallClockDateTime,
  normalizeRepeat,
  resolveScheduledAt,
  seriesExceedsLimit,
} from '../domain/activity.ts';
import type { ActivityRecord, ActivityWarning } from '../domain/activity.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import type { PublicationNoticePort } from './PublicationNoticePort.ts';
import { PUBLICATION_NOTICE_KIND } from './PublicationNoticePort.ts';
import {
  FORBIDDEN_MESSAGE,
  INVALID_BODY_MESSAGE,
  INVALID_REPEAT_MESSAGE,
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
  OCCURRENCE_SKIPPED_MESSAGE,
  SCHEDULED_IN_PAST_MESSAGE,
} from './activityMessages.ts';

/** Los únicos campos que estas dos HU definen en el cuerpo del pedido (S15). */
const REQUEST_FIELDS: readonly string[] = ['title', 'localDateTime', 'repeat'];

export interface CreateActivityCommand {
  /** El `:id` del path: el perfil al que cuelga la actividad (S14). */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo (S11/S14). */
  readonly caregiverId: string;
  /** El cuerpo crudo del pedido: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

export interface CreateActivityResponse {
  readonly activity: ActivityRecord;
  /**
   * HU-014/S13: SÓLO con `DAILY` o `WEEKLY`; la primera ocurrencia incluida, en
   * orden cronológico. Sin repetición la clave no existe, y el sobre es el de
   * HU-013 byte a byte.
   */
  readonly occurrences?: readonly ActivityRecord[];
  /** S10/S16: siempre arreglo; `[]` cuando no hay nada que avisar. */
  readonly warnings: readonly ActivityWarning[];
}

/** El cuerpo que estas HU entienden, ya separado de lo que no definen. */
interface ActivityRequestBody {
  readonly title: unknown;
  readonly localDateTime: unknown;
  readonly repeat: unknown;
}

/**
 * S15: el cuerpo tiene que ser un objeto y sólo puede traer los campos del
 * contrato. Un cuerpo que no es objeto no tiene campo que marcar, así que el
 * `INVALID_BODY` va sin `details` (el mismo criterio del alta de perfiles).
 */
function requestBody(body: unknown): ActivityRequestBody {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    // `description`, `status`, `createdBy` y cualquier otro campo futuro: la
    // frontera de la HU se ve en la respuesta, no en la docs.
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
  }
  return { title: raw['title'], localDateTime: raw['localDateTime'], repeat: raw['repeat'] };
}

export class CreateActivity {
  private readonly activities: ActivityRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly publicationNotices?: PublicationNoticePort;
  private readonly clock: { now(): Date };
  private readonly newSeriesId: () => string;

  constructor(deps: {
    activities: ActivityRepositoryPort;
    seniorActors: SeniorActorPort;
    /** T2/S6: el aviso informativo de la publicación directa; opcional, no bloqueante. */
    publicationNotices?: PublicationNoticePort;
    clock: { now(): Date };
    /**
     * HU-014/S12: el id que comparten las ocurrencias de una serie. Obligatorio
     * y sin default: una composición que lo olvide no arranca. Lo genera la
     * composición del módulo, porque `application` no conoce Mongoose.
     */
    newSeriesId: () => string;
  }) {
    this.activities = deps.activities;
    this.seniorActors = deps.seniorActors;
    this.publicationNotices = deps.publicationNotices;
    this.clock = deps.clock;
    this.newSeriesId = deps.newSeriesId;
  }

  async execute(command: CreateActivityCommand): Promise<CreateActivityResponse> {
    const request = requestBody(command.body);

    // S9: falta, no es texto, queda vacío tras normalizar o pasa los 60 — un
    // solo código, porque para el cliente el problema es el mismo campo.
    const title = request.title;
    if (typeof title !== 'string' || !isValidTitle(title)) {
      throw new AppError(400, 'INVALID_TITLE', INVALID_TITLE_MESSAGE, { field: 'title' });
    }

    // S7: la forma de la hora de pared y su existencia en el calendario. La
    // zona se resuelve después, contra la del perfil (S8).
    const localDateTime = request.localDateTime;
    if (typeof localDateTime !== 'string' || !isValidWallClockDateTime(localDateTime)) {
      throw new AppError(400, 'INVALID_SCHEDULED_AT', INVALID_SCHEDULED_AT_MESSAGE, {
        field: 'localDateTime',
      });
    }

    // S5-S9: la regla se normaliza UNA vez y es el único lugar donde se juzga.
    // El campo ausente es `ONCE`, y por eso una actividad de HU-013 no toca
    // ninguna de las ramas de repetición de abajo.
    const repeat = normalizeRepeat(request.repeat);
    if (repeat === null) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }

    // S6/S11 + T2/S8: la autoridad es la RELACIÓN, no sólo el vínculo — el
    // cuidador ASIGNADO (S4) también crea actividades. El puerto no distingue
    // ajeno, inexistente ni mal formado y tampoco mira `linkStatus` (S12).
    // `SENIOR_SELF` no crea actividades para nadie (S7); por HTTP es
    // inalcanzable — el guard de la ruta exige la sesión `CAREGIVER` —, pero
    // la regla se responde igual y no se hereda a la creación.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.caregiverId,
      role: 'CAREGIVER',
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    if (senior.relation === 'SENIOR_SELF') {
      throw new AppError(403, 'FORBIDDEN', FORBIDDEN_MESSAGE);
    }

    // T2/S6: la publicación directa es de la RELACIÓN con la confianza de su
    // asignación encendida — por (cuidador × adulto mayor), nunca un campo del
    // cuerpo. Sin confianza (o sin asignación) nace por aprobar, como siempre.
    const publishApproved =
      senior.relation === 'ASSIGNED_CAREGIVER' && senior.trustedAssignment === true;

    // S7/S8: la autoridad es el `timezone` del PERFIL. `null` es la hora que no
    // existe en esa zona (el hueco de un cambio de horario) o una zona que el
    // runtime no conoce; las dos son el mismo 400 del pedido. La primera
    // ocurrencia de una serie NUNCA se omite: pasa por acá como cualquier otra.
    const scheduledAt = resolveScheduledAt(localDateTime, senior.timezone);
    if (scheduledAt === null) {
      throw new AppError(400, 'INVALID_SCHEDULED_AT', INVALID_SCHEDULED_AT_MESSAGE, {
        field: 'localDateTime',
      });
    }

    // S8: `endsAt` es una fecha LOCAL del perfil, así que la comparación sólo
    // tiene sentido con la zona ya resuelta. Es el mismo 400 de la regla.
    if (repeat.type !== 'ONCE' && isEndsAtBeforeFirstDay(repeat, localDateTime, senior.timezone)) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }

    // R1-001/R3-002/R4-001: el tope de la serie es una regla del CONTRATO, no un
    // corte silencioso del bucle. Una serie que no entra en el tope es el mismo
    // 400 de la regla, en vez de un 201 con la serie truncada.
    if (repeat.type !== 'ONCE' && seriesExceedsLimit(localDateTime, repeat)) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }

    // S10: UNA sola lectura del reloj por pedido. Se fija acá y la fábrica la
    // recibe envuelta, así todas las ocurrencias y la advertencia comparten el
    // mismo instante.
    const now = this.clock.now();
    const fixedClock = { now: () => now };

    // S14: la comparación es `<`, no `<=`: agendado exactamente ahora no es
    // pasado. Se evalúa sobre la PRIMERA ocurrencia generada —en `WEEKLY` puede
    // no ser el día del pedido—, nunca una por una.
    const pastWarnings = (instant: Date): ActivityWarning[] =>
      instant.getTime() < now.getTime()
        ? [{ code: SCHEDULED_IN_PAST, message: SCHEDULED_IN_PAST_MESSAGE }]
        : [];

    const base = {
      seniorId: senior.id,
      title,
      timezone: senior.timezone,
      createdBy: command.caregiverId,
      clock: fixedClock,
    };

    // S13: sin repetición —campo ausente o `ONCE` explícito— el sobre es el de
    // HU-013 byte a byte: ni `seriesId` ni `repeat` en el documento, ni
    // `occurrences` en la respuesta, ni una clave de más con `undefined`.
    if (repeat.type === 'ONCE') {
      const document = createActivity({ ...base, scheduledAt }, { publishApproved });
      const activity = await this.activities.create(document);
      // T2/S6: el aviso informativo va DESPUÉS de la escritura, una vez por
      // pedido, y nunca convierte la publicación en un error (no bloqueante).
      if (publishApproved) await this.notifyPublication(activity);
      return { activity, warnings: pastWarnings(scheduledAt) };
    }

    // S12: UN `seriesId` para toda la serie, aunque termine en una sola
    // ocurrencia, y la misma regla normalizada en cada documento.
    const seriesId = this.newSeriesId();
    const expansion = expandOccurrences(
      { localDateTime, timezone: senior.timezone, scheduledAt },
      repeat,
    );

    // S15: si el hueco se comió todos los días elegidos no hay nada que crear.
    if (expansion.occurrences.length === 0) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }
    const documents = expansion.occurrences.map((instant) =>
      createActivity({ ...base, scheduledAt: instant, seriesId, repeat }, { publishApproved }),
    );
    const occurrences = await this.activities.createMany(documents);
    const first = occurrences[0];
    if (first === undefined) {
      // Invariante: la expansión siempre devuelve al menos una ocurrencia.
      throw new Error('createMany no devolvió ninguna ocurrencia de la serie');
    }
    // T2/S6: UN aviso por pedido, con la primera ocurrencia publicada.
    if (publishApproved) await this.notifyPublication(first);

    const warnings = pastWarnings(first.scheduledAt);

    // S15: una ocurrencia omitida se avisa y no consume cupo; no es un `400`.
    if (expansion.skipped > 0) {
      warnings.push({ code: OCCURRENCE_SKIPPED, message: OCCURRENCE_SKIPPED_MESSAGE });
    }

    return { activity: first, occurrences, warnings };
  }

  /**
   * T2/S6: el aviso informativo de la publicación directa. Un aviso por
   * pedido (con la primera ocurrencia), no bloqueante: el contrato del puerto
   * promete no rechazar — como `SosNotifierPort` — y el caso de uso además
   * ignora un rechazo defectuoso para que un canal caído jamás convierta una
   * actividad ya publicada en un `500`.
   */
  private async notifyPublication(activity: Awaited<ReturnType<ActivityRepositoryPort['create']>>): Promise<void> {
    if (this.publicationNotices === undefined) return;
    try {
      await this.publicationNotices.publish({ kind: PUBLICATION_NOTICE_KIND, activity });
    } catch {
      // No bloqueante: la publicación ya se escribió.
    }
  }
}