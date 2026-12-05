/**
 * HU-015/T4 — caso de uso: editar una actividad (S4-S18).
 *
 * Recibe el `seniorId` y el `activityId` del path y el `caregiverId` de la
 * SESIÓN, nunca del cuerpo, más un reloj inyectable. El orden es el del
 * contrato y ninguno de sus pasos escribe antes de tiempo:
 *
 *   1. FORMA del cuerpo (S5): `title`, `localDateTime` y `repeat`, al menos uno,
 *      y nada más. Un campo que la ruta no define es `400 INVALID_BODY` con
 *      `details.field`, como en la creación.
 *   2. TÍTULO, HORA DE PARED y REPETICIÓN (S6), con las mismas funciones de
 *      HU-013/HU-014 y en ese orden. Ninguno consulta la base.
 *   3. PERFIL (S14): el puerto devuelve el perfil autorizado por vínculo
 *      `ACTIVE`, o nada → el mismo `404 SENIOR_NOT_FOUND` del slice.
 *   4. ACTIVIDAD (S14): inexistente, mal formada o de otro perfil son el mismo
 *      `404 ACTIVITY_NOT_FOUND`, sin distinguirlas.
 *   5. ZONA (S18): el `localDateTime` nuevo se resuelve contra el `timezone`
 *      guardado en la ocurrencia —el snapshot de HU-013—, no contra la zona
 *      actual del perfil. Una hora que no existe es `400 INVALID_SCHEDULED_AT`.
 *   6. REGLA (S8): `endsAt` anterior al primer día y serie por encima del tope
 *      son el mismo `400 INVALID_REPEAT` de la creación.
 *   7. PLAN (S7/S9/S13): `planSeriesEdit` decide qué se actualiza en su lugar,
 *      qué se inserta y qué se borra. Sin nada de hoy en adelante, `409`.
 *   8. ESCRITURA y relectura (S15): el sobre se arma con lo que quedó guardado,
 *      no con lo que el plan creyó que iba a quedar.
 *
 * La edición no escribe `status` en ninguna ocurrencia (S10): las transiciones
 * son de HU-017.
 */
import { formatInTimeZone } from 'date-fns-tz';

import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import {
  OCCURRENCE_SKIPPED,
  SCHEDULED_IN_PAST,
  createActivity,
  isEndsAtBeforeFirstDay,
  isValidTitle,
  isValidWallClockDateTime,
  normalizeRepeat,
  resolveScheduledAt,
  seriesExceedsLimit,
} from '../domain/activity.ts';
import type { ActivityRecord, ActivityRepeat, ActivityWarning } from '../domain/activity.ts';
import { planSeriesEdit } from '../domain/seriesEdit.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort, SeriesEditWrite } from './ActivityRepositoryPort.ts';
import {
  ACTIVITY_EDIT_CLOSED_MESSAGE,
  ACTIVITY_NOT_FOUND_MESSAGE,
  INVALID_BODY_MESSAGE,
  INVALID_REPEAT_MESSAGE,
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
  OCCURRENCE_SKIPPED_MESSAGE,
  SCHEDULED_IN_PAST_MESSAGE,
} from './activityMessages.ts';

const WALL_CLOCK_FORMAT = "yyyy-MM-dd'T'HH:mm";
const ISO_DATE_FORMAT = 'yyyy-MM-dd';

/** S5: los únicos campos que la edición define en el cuerpo del pedido. */
const REQUEST_FIELDS: readonly string[] = ['title', 'localDateTime', 'repeat'];

export interface UpdateActivityCommand {
  /** El `:id` del path: el perfil al que cuelga la actividad. */
  readonly seniorId: string;
  /** El `:activityId` del path: cualquier ocurrencia de la serie. */
  readonly activityId: string;
  /** La sesión, nunca el cuerpo. */
  readonly caregiverId: string;
  /** El cuerpo crudo: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

export interface UpdateActivityResponse {
  /** S15: `occurrences[0]`. */
  readonly activity: ActivityRecord;
  /** S15: las ocurrencias de hoy en adelante, en orden cronológico. */
  readonly occurrences: readonly ActivityRecord[];
  /** S16: siempre arreglo. */
  readonly warnings: readonly ActivityWarning[];
}

/** S5: el cuerpo parcial, ya separado de lo que la ruta no define. */
interface ActivityEditBody {
  readonly title: unknown;
  readonly localDateTime: unknown;
  readonly repeat: unknown;
  readonly hasAnyField: boolean;
}

/**
 * S5: objeto, sólo los tres campos y al menos uno. Un cuerpo que no es objeto no
 * tiene campo que marcar, así que el `INVALID_BODY` va sin `details`; uno vacío
 * tampoco: no hay campo que señalar, pero tampoco una edición que hacer.
 */
function requestBody(body: unknown): ActivityEditBody {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    // `status`, `seriesId`, `createdBy`: la frontera de la HU se ve en la
    // respuesta, no en lo que el cuerpo logra colar.
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
  }
  const title = raw['title'];
  const localDateTime = raw['localDateTime'];
  const repeat = raw['repeat'];
  if (title === undefined && localDateTime === undefined && repeat === undefined) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  return { title, localDateTime, repeat, hasAnyField: true };
}

/** S7: la fecha local de un instante en la zona del snapshot. */
function localDay(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, ISO_DATE_FORMAT);
}

export class UpdateActivity {
  private readonly activities: ActivityRepositoryPort;
  private readonly accessibleSeniors: AccessibleSeniorPort;
  private readonly clock: { now(): Date };
  private readonly newSeriesId: () => string;

  constructor(deps: {
    activities: ActivityRepositoryPort;
    accessibleSeniors: AccessibleSeniorPort;
    clock: { now(): Date };
    /**
     * S17: el id que sella una actividad suelta cuando se convierte en serie.
     * Obligatorio y sin default, igual que en la creación.
     */
    newSeriesId: () => string;
  }) {
    this.activities = deps.activities;
    this.accessibleSeniors = deps.accessibleSeniors;
    this.clock = deps.clock;
    this.newSeriesId = deps.newSeriesId;
  }

  async execute(command: UpdateActivityCommand): Promise<UpdateActivityResponse> {
    const request = requestBody(command.body);

    // S6: un solo código por campo, y ninguno toca la base.
    const title = request.title;
    if (title !== undefined && (typeof title !== 'string' || !isValidTitle(title))) {
      throw new AppError(400, 'INVALID_TITLE', INVALID_TITLE_MESSAGE, { field: 'title' });
    }
    const localDateTime = request.localDateTime;
    if (
      localDateTime !== undefined &&
      (typeof localDateTime !== 'string' || !isValidWallClockDateTime(localDateTime))
    ) {
      throw new AppError(400, 'INVALID_SCHEDULED_AT', INVALID_SCHEDULED_AT_MESSAGE, {
        field: 'localDateTime',
      });
    }
    // S6: `normalizeRepeat` sólo se llama cuando el cuerpo trae la regla; el
    // campo ausente significa «la regla guardada», no `ONCE`.
    const repeatFromBody = request.repeat === undefined ? undefined : normalizeRepeat(request.repeat);
    if (request.repeat !== undefined && repeatFromBody === null) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }

    const senior = await this.accessibleSeniors.findAccessibleSenior(
      command.seniorId,
      command.caregiverId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S14: el perfil acota la búsqueda, así que la actividad de otro perfil es
    // el mismo `null` que una que no existe.
    const target = await this.activities.findById(senior.id, command.activityId);
    if (target === null) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }

    // S9: la unidad que se edita es la serie. Una actividad suelta es su propia
    // serie de una, así que la lectura y el plan son los mismos.
    const current =
      target.seriesId === undefined
        ? [target]
        : await this.activities.listSeries(senior.id, target.seriesId);

    // HU-016/S9-S10: si ALGUNA ocurrencia de `current` está retirada, la serie se
    // retiró y no se edita. La guarda es una sola y va después de armar `current`,
    // que ya incluye al objetivo cuando no hay serie: editar una ocurrencia pasada
    // que quedó viva re-expandiría la serie e insertaría ocurrencias nuevas en las
    // fechas retiradas, que es exactamente lo que el retiro prohíbe.
    if (current.some((occurrence) => occurrence.deletedAt !== undefined)) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }

    // S18: la zona manda desde el snapshot guardado en la ocurrencia.
    const timezone = target.timezone;
    const repeat: ActivityRepeat = repeatFromBody ?? target.repeat ?? { type: 'ONCE' };

    // S8: el ancla de la re-expansión es la PRIMERA ocurrencia de la serie, no la
    // del path: `:activityId` puede ser cualquier ocurrencia, y `endsAt` y el
    // tope se juzgan contra el día en que la serie arranca.
    const anchor = current[0];
    if (anchor === undefined) {
      // Invariante: la serie siempre trae al menos la ocurrencia pedida.
      throw new Error('la edición necesita la primera ocurrencia de la serie');
    }
    const anchorWallClock =
      typeof localDateTime === 'string'
        ? localDateTime
        : formatInTimeZone(anchor.scheduledAt, anchor.timezone, WALL_CLOCK_FORMAT);

    if (typeof localDateTime === 'string' && resolveScheduledAt(localDateTime, timezone) === null) {
      throw new AppError(400, 'INVALID_SCHEDULED_AT', INVALID_SCHEDULED_AT_MESSAGE, {
        field: 'localDateTime',
      });
    }
    // S8: las dos reglas de la serie que necesitan el ancla y la zona.
    if (repeat.type !== 'ONCE' && isEndsAtBeforeFirstDay(repeat, anchorWallClock, timezone)) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }
    if (repeat.type !== 'ONCE' && seriesExceedsLimit(anchorWallClock, repeat)) {
      throw new AppError(400, 'INVALID_REPEAT', INVALID_REPEAT_MESSAGE, { field: 'repeat' });
    }

    // S7: una sola lectura del reloj por pedido: la frontera de día, el sello de
    // la escritura y la advertencia comparten el mismo instante.
    const now = this.clock.now();
    const seriesId = target.seriesId ?? this.newSeriesId();

    const plan = planSeriesEdit({
      current,
      seriesId,
      ...(typeof title === 'string' ? { title } : {}),
      ...(typeof localDateTime === 'string' ? { localDateTime } : {}),
      repeat,
      now,
    });

    // S13: sin nada de hoy en adelante no hay edición que hacer, y no se escribe.
    if (plan.editableFirst === null) {
      throw new AppError(409, 'ACTIVITY_EDIT_CLOSED', ACTIVITY_EDIT_CLOSED_MESSAGE);
    }

    // S12: las ocurrencias nuevas nacen con la fábrica de HU-013, es decir
    // `PENDING_APPROVAL`, y con el título vigente de la serie.
    const fixedClock = { now: () => now };
    const newTitle = typeof title === 'string' ? title : target.title;
    const write: SeriesEditWrite = {
      updates: plan.updates,
      insertions: plan.insertions.map((instant) =>
        createActivity({
          seniorId: senior.id,
          title: newTitle,
          scheduledAt: instant,
          timezone,
          createdBy: command.caregiverId,
          clock: fixedClock,
          // S17: una sola vez no lleva serie, tampoco en la ocurrencia que nace.
          ...(repeat.type === 'ONCE' ? {} : { seriesId, repeat }),
        }),
      ),
      deletions: plan.deletions,
      updatedAt: now,
    };
    // S15: el sobre se arma con lo que quedó guardado. Una sola ocurrencia no
    // tiene serie que listar: se relee su documento o, si el plan sólo insertó
    // —una serie entera en el pasado reprogramada hacia adelante—, la ocurrencia
    // que acaba de nacer.
    const inserted = await this.activities.applySeriesEdit(write);
    const stored =
      repeat.type === 'ONCE'
        ? await this.retainedOne(senior.id, plan.updates[0]?.id, inserted)
        : await this.activities.listSeries(senior.id, seriesId);
    const occurrences = stored.filter(
      (record) => localDay(record.scheduledAt, record.timezone) >= plan.today,
    );
    const activity = occurrences[0];
    if (activity === undefined) {
      // Invariante: el plan garantizó al menos una ocurrencia editable.
      throw new Error('la edición no dejó ninguna ocurrencia de hoy en adelante');
    }

    // S16: las mismas dos advertencias de la creación, sobre el resultado.
    const warnings: ActivityWarning[] = [];
    if (plan.editableFirst.getTime() < now.getTime()) {
      warnings.push({ code: SCHEDULED_IN_PAST, message: SCHEDULED_IN_PAST_MESSAGE });
    }
    if (plan.skipped > 0) {
      warnings.push({ code: OCCURRENCE_SKIPPED, message: OCCURRENCE_SKIPPED_MESSAGE });
    }

    return { activity, occurrences, warnings };
  }

  /** S17: la ocurrencia que sobrevive a un pase a `ONCE`, releída por id. */
  private async retainedOne(
    seniorId: string,
    id: string | undefined,
    inserted: readonly ActivityRecord[],
  ): Promise<readonly ActivityRecord[]> {
    if (id === undefined) return inserted;
    const record = await this.activities.findById(seniorId, id);
    return record === null ? inserted : [record];
  }
}
