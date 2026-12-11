/**
 * HU-027/T4 — caso de uso: los puntos del día (S1-S6).
 *
 * Es el ESPEJO de `ListNotes` del slice logbook: la misma secuencia y el
 * mismo orden de pasos, con el puerto de autoridad propio del slice y otra
 * persistencia — y una diferencia de fondo: el punto no guarda el día como
 * texto, guarda el INSTANTE de la captura, así que la frontera de día es la
 * ventana `dayWindow` de la rutina, resuelta contra la zona del perfil.
 *
 *   1. FECHA (S1): `date` es opcional, pero si viene tiene que ser un día de
 *      calendario `YYYY-MM-DD`. Se juzga ANTES de la autoridad, con
 *      `isCalendarDay` —la MISMA validación de la rutina y de la bitácora— y
 *      el `400 INVALID_DATE` del slice: un pedido mal formado no llega a
 *      consultar la colección ni a resolver la relación.
 *   2. AUTORIDAD (S3): el puerto de RELACIÓN devuelve el perfil con la
 *      relación del actor. Un perfil ajeno, inexistente, mal formado o el de
 *      una sesión `SENIOR` que no es la suya es el MISMO `404
 *      SENIOR_NOT_FOUND` del slice, byte a byte — `relation` no se mira: las
 *      TRES relaciones leen (`SENIOR_SELF`, `TRUSTED_CAREGIVER`,
 *      `CAREGIVER`), porque mirar no decide.
 *   3. DÍA: el pedido o, si no vino, el HOY del perfil en su zona. El reloj
 *      se lee SÓLO en ese caso: con `date` explícito el pedido es completo.
 *   4. VENTANA (S6): la frontera del día es `dayWindow` sobre la zona del
 *      perfil — la MISMA de la rutina —, porque el punto vive en
 *      `capturedAt`, no en un texto de día.
 *   5. LECTURA (S1/S6): el repositorio devuelve los puntos del día en orden
 *      de `capturedAt` ASCENDENTE sobre el índice
 *      `{ seniorId, capturedAt: -1 }` que el slice ya declaró.
 *
 * S4/S5: la lectura NO escribe nada — ni purga, ni revoca, ni toca el
 * consentimiento. El consentimiento gobierna la CAPTURA del punto; leer no
 * lo exige.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { dayWindow, isCalendarDay, todayInZone } from '../../activities/domain/routine.ts';
import type { LocationPointRecord } from '../domain/locationPoint.ts';
import type { LocationPointRepositoryPort } from './LocationPointRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { invalidDateError } from './locationMessages.ts';

export interface ListPointsCommand {
  /** El `:id` del path: el perfil cuya ubicación se lee. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** La query cruda del pedido: la forma de `date` se valida acá, en un lugar. */
  readonly query: { readonly date?: unknown };
}

/** S1: el sobre `{ date, points }` del contrato. */
export interface ListPointsResult {
  /** El día local que se leyó, `YYYY-MM-DD`: el pedido o el hoy del perfil. */
  readonly date: string;
  /** Los puntos del día, en orden de `capturedAt` ascendente (S6). */
  readonly points: readonly LocationPointRecord[];
}

/**
 * HU-027/T4 — la lectura del día de la ubicación: día local del perfil y
 * puntos en orden de captura. No escribe nada (S4) y no exige el
 * consentimiento (S5).
 *
 * El `400` de una `?date` inválida lo construye `invalidDateError` de
 * `locationMessages.ts`, con la MISMA regla `isCalendarDay` y el MISMO
 * `details.field: "date"` de la rutina y de la bitácora.
 */
export class ListPoints {
  private readonly locationPoints: LocationPointRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    locationPoints: LocationPointRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.locationPoints = deps.locationPoints;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: ListPointsCommand): Promise<ListPointsResult> {
    // S1: `?date=` vacío, parámetro repetido (arreglo en Express) o cualquier
    // otro texto caen acá, antes de la autoridad.
    const requestedDay = command.query.date;
    if (requestedDay !== undefined && !isCalendarDay(requestedDay)) {
      throw invalidDateError();
    }

    // S3: la autoridad es la de RELACIÓN, la misma del resto de las lecturas.
    // `null` es ajeno, inexistente, mal formado o la sesión de otro perfil.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S1: el reloj se lee SÓLO cuando el pedido no trae día — el hoy del
    // perfil, no el del servidor (la misma regla de la rutina).
    const day = requestedDay ?? todayInZone(this.clock.now(), senior.timezone);

    // S6: la frontera del día es `dayWindow` sobre la zona del perfil — la
    // MISMA de la rutina. Un `null` acá sólo puede venir de una zona que no
    // resuelve las 00:00 —imposible: se validó al crear el perfil—, así que
    // responde el mismo 400 antes que un `500` con la mitad del pedido
    // validada (la misma guarda defensiva de `ListRoutine`).
    const window = dayWindow(day, senior.timezone);
    if (window === null) throw invalidDateError();

    // S1/S6: la lectura es UNA, por perfil y ventana del día; el orden de la
    // línea de tiempo lo pone el repositorio con el índice
    // `{ seniorId, capturedAt: -1 }` y su sort explícito.
    const points = await this.locationPoints.listByDay(senior.id, window);
    return { date: day, points };
  }
}
