/**
 * HU-022/T3 — caso de uso: el avance del rango (S2-S5, S6).
 *
 * Es el ESPEJO de `ListRoutine` y de `ListOmissions` (S3): la forma de la
 * fecha, la autoridad y la ventana son las mismas; lo que cambia es el FINAL:
 *
 *   1. FECHA y PERÍODO (S2): los dos de la query se juzgan ANTES de la
 *      autoridad — la `date` con `isCalendarDay` (la MISMA validación de la
 *      rutina y el MISMO `INVALID_DATE` de la bitácora) y el `period` con
 *      `isProgressPeriod`, la enumeración CERRADA `day|week|month` con
 *      `400 INVALID_PERIOD` propio, antes de tocar la base.
 *   2. AUTORIDAD (S6): el puerto de RELACIÓN, como la lectura de notas. Las
 *      TRES relaciones leen — el avance se muestra al adulto mayor y a toda
 *      la red de cuidadores —, `relation` no se consulta.
 *   3. DÍA y RELOJ, UNA sola lectura por pedido: el hoy del perfil cuando el
 *      pedido no trae `date`, y el MISMO instante que clasifica las ocurrencias
 *      después de leerlas — un pedido no puede resolver el rango con un reloj
 *      y vencer con otro.
 *   4. RANGO (S2/S5): `resolvePeriod` devuelve los días `YYYY-MM-DD`
 *      inclusivos; la ventana de instantes `[from, to)` la resuelve `dayWindow`
 *      con la zona del PERFIL — efecto el último día, hasta las 00:00 locales
 *      del día SIGUIENTE —, la MISMA frontera de la rutina.
 *   5. LECTURA: la agenda de la rutina del slice activities
 *      (`RoutineReaderPort`), que ya excluye lo no aprobado y lo retirado.
 *   6. AGREGACIÓN (S3/S4): `summarizeProgress` cuenta las cuatro cifras —
 *      derivadas, sin escribir nada y con el invariante
 *      `completed + expired + pending === total`—.
 *   7. SALIDA: `{ period, from, to, summary }`. `from`/`to` son los días DE
 *      CALENDARIO del rango (inclusivos; un día suelto es `from === to`) y no
 *      hay rango libre: el alcance es la enumeración (S5).
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { dayWindow, isCalendarDay, todayInZone } from '../../activities/domain/routine.ts';
import {
  isProgressPeriod,
  nextCalendarDay,
  resolvePeriod,
  summarizeProgress,
  type ProgressPeriod,
  type ProgressSummary,
} from '../domain/progress.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import type { RoutineReaderPort } from './RoutineReaderPort.ts';
import { invalidDateError, invalidPeriodError } from './logbookMessages.ts';

export interface GetProgressCommand {
  /** El `:id` del path: el perfil cuyo avance se calcula. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** La query cruda del pedido: forma de `date` y de `period`, en un lugar. */
  readonly query: { readonly period?: unknown; readonly date?: unknown };
}

/** S2: el sobre `{ period, from, to, summary }` del contrato. */
export interface GetProgressResult {
  /** El alcance SEGURO de la respuesta: el pedido, o `day` por defecto. */
  readonly period: ProgressPeriod;
  /** S2/S5: el primer día del rango, inclusivo, `YYYY-MM-DD`. */
  readonly from: string;
  /** S2/S5: el último día del rango, inclusivo, `YYYY-MM-DD`. */
  readonly to: string;
  /** S3/S4: las cuatro cifras derivadas, con el invariante exacto. */
  readonly summary: ProgressSummary;
}

/**
 * HU-022/S2 — el avance en UNA sola ruta para los tres alcances: el día, la
 * semana ISO y el mes calendario son el mismo cálculo con otro rango, y una
 * ruta evita que tres se desincronicen en el redondeo (S2). No escribe nada.
 */
export class GetProgress {
  private readonly routines: RoutineReaderPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    routines: RoutineReaderPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.routines = deps.routines;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: GetProgressCommand): Promise<GetProgressResult> {
    // S2: los dos parámetros de la query se juzgan ANTES de la autoridad — un
    // pedido mal formado no consulta la agenda ni la relación, con el mismo
    // criterio del `date` de la rutina y de la nota.
    const requestedDay = command.query.date;
    if (requestedDay !== undefined && !isCalendarDay(requestedDay)) {
      throw invalidDateError();
    }
    // S2: enumeración cerrada; `?period=` vacío, repetido o cualquier texto que
    // no sea el literal es `INVALID_PERIOD` — el default NO se adivina.
    const requestedPeriod = command.query.period;
    if (requestedPeriod !== undefined && !isProgressPeriod(requestedPeriod)) {
      throw invalidPeriodError();
    }
    const period: ProgressPeriod = requestedPeriod ?? 'day';

    // S6: la misma autoridad de la lectura de notas y de la rutina.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S1/S2: UNA sola lectura del reloj por pedido. Es la misma para el hoy
    // del perfil y para la ventana de gracia de las ocurrencias.
    const now = this.clock.now();
    const day = requestedDay ?? todayInZone(now, senior.timezone);

    // S2/S5: el rango es DÍAS de calendario inclusivos. Semana ISO con borde
    // de mes cruzado y mes calendario completo salen de resolver; los días
    // largos (o cortos, en cambio de horario) quedan de la ventana.
    const range = resolvePeriod(period, day);

    // S5: la frontera de día es la del slice: `[from, to)` en instantes UTC,
    // resuelta contra la zona del perfil —el último día hasta las 00:00
    // locales del SIGUIENTE—.
    //
    // Un día con cambio de horario que se come las 00:00 NO devuelve `null`:
    // `dayWindow` resuelve ese hueco al PRIMER instante del día con
    // `fromZonedTime` y lo documenta en su propio contrato (América/Santiago
    // 2026-09-06, América/Habana 2026-03-08, Asia/Beirut 2026-03-29 dan ventana,
    // y hay un pin que lo prueba). `null` es sólo una fecha que no es de
    // calendario —la validó el paso 1— o una zona que el runtime no conoce, que
    // no puede venir de un perfil ya validado. Se conserva como guarda defensiva
    // para no ganar un `500` si eso cambiara, no porque el `null` sea esperable.
    const start = dayWindow(range.from, senior.timezone);
    const end = dayWindow(nextCalendarDay(range.to), senior.timezone);
    if (start === null || end === null) throw invalidDateError();

    // S3: la lectura es la MISMA de la rutina — lo no aprobado y lo retirado
    // quedan fuera por la definición guardada del repositorio, no por un
    // filtro de acá.
    const agenda = await this.routines.listRoutine(senior.id, {
      from: start.from,
      to: end.from,
    });

    // S3/S4: la agregación es derivada; el mismo `now` que resolvió el rango
    // vence las sin confirmar. Nada se escribe.
    return {
      period,
      from: range.from,
      to: range.to,
      summary: summarizeProgress(agenda, range.from, range.to, senior.timezone, now),
    };
  }
}
