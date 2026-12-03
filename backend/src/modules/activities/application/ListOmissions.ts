/**
 * HU-020/T2 — caso de uso: las omisiones de UN día (S2, S7).
 *
 * Es el ESPEJO de `ListRoutine`: la misma validación de `?date`, la misma
 * autoridad por `SeniorActorPort` y la misma ventana `dayWindow` — una sola
 * definición de «un día» en todo el slice (S7) —. La diferencia es un paso al
 * FINAL, y no un parámetro de la rutina:
 *
 *   1. FECHA (S7): `date` opcional, forma `YYYY-MM-DD` exacta; se juzga ANTES
 *      de la autoridad, con el MISMO validador y el mismo mensaje `400
 *      INVALID_DATE` de la rutina, para que un pedido mal formado no cueste
 *      una lectura;
 *   2. AUTORIDAD (S6): el puerto devuelve el perfil con la relación del actor,
 *      o `null` para el mismo `404 SENIOR_NOT_FOUND` uniforme de siempre. Las
 *      tres relaciones leen — el adulto mayor, el cuidador de confianza y
 *      cualquier familiar vinculado —, porque mirar no decide (S6) y la
 *      omisión es información para toda la red de cuidadores;
 *   3. RELOJ, UNA sola vez por pedido (S1): el mismo instante resuelve el hoy
 *      del perfil cuando el pedido no trae `date` y clasifica las ocurrencias
 *      después de leerlas, así un pedido no puede resolver el día con un
 *      reloj y planificar con otro;
 *   4. VENTANA (S7): `dayWindow` con el `timezone` del PERFIL, como la
 *      rutina;
 *   5. LECTURA: el repositorio devuelve la agenda del día — `APPROVED`, no
 *      retiradas, en orden de hora — con `activities.listRoutine(...)`. Esa
 *      definición vive en el puerto, no acá, y es la MISMA que la rutina lee;
 *   6. PLAN: `planOmissions` clasifica con ese instante. Nada se escribe y el
 *      conjunto es derivado (S1);
 *   7. SALIDA: `{ date, graceMinutes, omissions }`. `graceMinutes` sale de la
 *      constante del dominio: es la regla del servidor, y el cliente la
 *      muestra en vez de repetir el 30.
 *
 * Por qué una SEGUNDA ruta y no un parámetro de la rutina (S2): la agenda del
 * adulto mayor y la alerta del familiar son dos lecturas con propósitos
 * distintos, y mezclarlas obligaría a la app del adulto a entender el concepto
 * de omisión.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { dayWindow, isCalendarDay, todayInZone } from '../domain/routine.ts';
import { OMISSION_GRACE_MINUTES, planOmissions } from '../domain/omission.ts';
import type { ActivityRecord } from '../domain/activity.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { invalidDateError } from './activityMessages.ts';

export interface ListOmissionsCommand {
  /** El `:id` del path: el perfil cuyas omisiones se derivan. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** La query cruda del pedido: la forma de `date` se valida acá, en un lugar. */
  readonly query: { readonly date?: unknown };
}

/** S2: el sobre `{ date, graceMinutes, omissions }` del contrato. */
export interface ListOmissionsResult {
  /** El día local que se leyó, `YYYY-MM-DD`: el pedido o el hoy del perfil. */
  readonly date: string;
  /** S2: la regla del servidor, expuesta para que el cliente no la repita. */
  readonly graceMinutes: number;
  /** S1/S4: derivado, sin repetidos, en orden de hora. */
  readonly omissions: readonly ActivityRecord[];
}

/**
 * HU-020/S2 — la lectura derivada de omisiones: el día local del perfil y las
 * ocurrencias `APPROVED` no retiradas de ese día que ya pasaron la ventana de
 * gracia sin confirmarse. No escribe nada.
 *
 * El `400` de una `?date` inválida lo construye `invalidDateError` de
 * `activityMessages.ts`, el mismo de la rutina: la misma query no puede fallar
 * de dos formas distintas.
 */
export class ListOmissions {
  private readonly activities: ActivityRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    activities: ActivityRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.activities = deps.activities;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: ListOmissionsCommand): Promise<ListOmissionsResult> {
    // S7: `?date=` vacío, un parámetro repetido (que Express entrega como
    // arreglo) o cualquier otro texto caen acá, antes de la autoridad. El
    // validador y el mensaje son los de la rutina: una sola forma de fallar
    // para la misma query.
    const requestedDay = command.query.date;
    if (requestedDay !== undefined && !isCalendarDay(requestedDay)) {
      throw invalidDateError();
    }

    // S6: la autoridad es la de siempre, y `null` es ajeno, inexistente o mal
    // formado. Se usa el id CANÓNICO del perfil, como el resto del slice.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S1: una sola lectura del reloj por pedido. Es la misma para el hoy del
    // perfil — cuando el pedido no trae `date` — y para clasificar las
    // ocurrencias después de leerlas: un pedido no puede resolver el día con
    // un reloj y planificar con otro.
    const now = this.clock.now();
    const day = requestedDay ?? todayInZone(now, senior.timezone);

    // S7: la frontera de día es la del slice, resuelta contra la zona del
    // perfil. Un `null` acá sólo puede venir de una zona que no resuelve las
    // 00:00 —imposible: se validó al crear el perfil—, así que responde el
    // mismo 400 de la rutina antes que un `500` con el pedido a medio validar.
    const window = dayWindow(day, senior.timezone);
    if (window === null) throw invalidDateError();

    // S1: la lectura ya filtra perfil, día, `APPROVED` y no retiradas — la
    // misma consulta de la rutina, con su índice y su orden por hora —; el
    // plan agrega el plazo. Ninguna escritura de por medio: la omisión se
    // deriva al leer (S1), sin barrido ni cron ni campo guardado (D1).
    const agenda = await this.activities.listRoutine(senior.id, window);
    return {
      date: day,
      graceMinutes: OMISSION_GRACE_MINUTES,
      omissions: planOmissions(agenda, now),
    };
  }
}
