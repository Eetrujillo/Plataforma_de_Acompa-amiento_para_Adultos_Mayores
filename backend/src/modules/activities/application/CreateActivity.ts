/**
 * HU-013/T4 — caso de uso: crear una actividad (S6, S10-S12, S15-S17).
 *
 * Recibe el `seniorId` del path y el `caregiverId` de la SESIÓN como parámetros
 * (nunca `req` ni un `createdBy` del cuerpo: S11/S14) y un reloj inyectable. El
 * orden es el del contrato y ninguno de sus pasos escribe antes de tiempo:
 *
 *   1. FORMA del cuerpo: `title` y `localDateTime`, y nada más. Un campo que
 *      esta HU no define es `400 INVALID_BODY` con `details.field` en vez de
 *      ignorarse (S15): silenciar `repeat` haría que el panel creyera que la
 *      repetición quedó guardada.
 *   2. TÍTULO (S9): un solo `400 INVALID_TITLE` para el que falta, el que no es
 *      texto, el vacío tras normalizar y el que pasa los 60 puntos de código.
 *   3. HORA DE PARED (S7): forma `YYYY-MM-DDTHH:mm` y fecha que exista en el
 *      calendario. La zona todavía no se resuelve: es del perfil, no del pedido.
 *   4. PERFIL (S6/S11): el puerto devuelve el perfil autorizado por vínculo
 *      `ACTIVE`, o nada. Ajeno, inexistente y mal formado son el MISMO
 *      `404 SENIOR_NOT_FOUND` del slice, sin `details`.
 *   5. ZONA (S7/S8): el mismo `localDateTime` contra el `timezone` del perfil.
 *      Una hora que no existe en esa zona es `400 INVALID_SCHEDULED_AT`; una
 *      ambigua se resuelve en su primera ocurrencia y no es error.
 *   6. ADVERTENCIA (S10): si el instante es estrictamente anterior al reloj, la
 *      actividad se crea igual y el sobre trae `SCHEDULED_IN_PAST`. No es un
 *      `400`: la HU dice «avisa» para la fecha y «rechaza» para los títulos.
 *
 * El estado de nacimiento lo decide la fábrica del dominio (`PENDING_APPROVAL`,
 * S13); este caso de uso no tiene parámetro para pedir otro.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import {
  SCHEDULED_IN_PAST,
  createActivity,
  isValidTitle,
  isValidWallClockDateTime,
  resolveScheduledAt,
} from '../domain/activity.ts';
import type { ActivityRecord, ActivityWarning } from '../domain/activity.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import {
  INVALID_BODY_MESSAGE,
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
  SCHEDULED_IN_PAST_MESSAGE,
} from './activityMessages.ts';

/** Los únicos campos que esta HU define en el cuerpo del pedido (S15). */
const REQUEST_FIELDS: readonly string[] = ['title', 'localDateTime'];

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
  /** S10/S16: siempre arreglo; `[]` cuando no hay nada que avisar. */
  readonly warnings: readonly ActivityWarning[];
}

/** El cuerpo que esta HU entiende, ya separado de lo que no define. */
interface ActivityRequestBody {
  readonly title: unknown;
  readonly localDateTime: unknown;
}

/**
 * S15: el cuerpo tiene que ser un objeto y sólo puede traer los dos campos del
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
    // `repeat`, `description`, `status`, `createdBy` y cualquier otro campo
    // futuro: la frontera de la HU se ve en la respuesta, no en la docs.
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
  }
  return { title: raw['title'], localDateTime: raw['localDateTime'] };
}

export class CreateActivity {
  private readonly activities: ActivityRepositoryPort;
  private readonly accessibleSeniors: AccessibleSeniorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    activities: ActivityRepositoryPort;
    accessibleSeniors: AccessibleSeniorPort;
    clock: { now(): Date };
  }) {
    this.activities = deps.activities;
    this.accessibleSeniors = deps.accessibleSeniors;
    this.clock = deps.clock;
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

    // S6/S11: propiedad por vínculo `ACTIVE`; el puerto no distingue ajeno,
    // inexistente ni mal formado y tampoco mira `linkStatus` (S12).
    const senior = await this.accessibleSeniors.findAccessibleSenior(
      command.seniorId,
      command.caregiverId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S7/S8: la autoridad es el `timezone` del PERFIL. `null` es la hora que no
    // existe en esa zona (el hueco de un cambio de horario) o una zona que el
    // runtime no conoce; las dos son el mismo 400 del pedido.
    const scheduledAt = resolveScheduledAt(localDateTime, senior.timezone);
    if (scheduledAt === null) {
      throw new AppError(400, 'INVALID_SCHEDULED_AT', INVALID_SCHEDULED_AT_MESSAGE, {
        field: 'localDateTime',
      });
    }

    // S10: UNA sola lectura del reloj por pedido. Se fija acá y la fábrica la
    // recibe envuelta, así crear y advertir no pueden usar dos instantes.
    const now = this.clock.now();
    const activity = createActivity({
      seniorId: senior.id,
      title,
      scheduledAt,
      timezone: senior.timezone,
      createdBy: command.caregiverId,
      clock: { now: () => now },
    });

    // S10: la comparación es `<`, no `<=`: agendado exactamente ahora no es
    // pasado. La advertencia no cambia el estado ni bloquea la escritura.
    const warnings: readonly ActivityWarning[] =
      activity.scheduledAt.getTime() < now.getTime()
        ? [{ code: SCHEDULED_IN_PAST, message: SCHEDULED_IN_PAST_MESSAGE }]
        : [];

    return { activity: await this.activities.create(activity), warnings };
  }
}
