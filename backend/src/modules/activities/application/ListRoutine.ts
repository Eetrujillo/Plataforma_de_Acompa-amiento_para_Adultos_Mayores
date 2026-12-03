/**
 * HU-017/T3 — caso de uso: la rutina de UN día (S3, S14).
 *
 * Recibe el `seniorId` del path, el ACTOR de la sesión —id y rol, nunca del
 * cuerpo— y la query cruda. El orden de los pasos es el del contrato:
 *
 *   1. FECHA (S14): `date` es opcional, pero si viene tiene que ser un día de
 *      calendario `YYYY-MM-DD`. Se juzga ANTES de la autoridad: un pedido mal
 *      formado no llega a consultar la colección ni a resolver el vínculo, así
 *      que un `400` no cuesta una lectura.
 *   2. AUTORIDAD (S7): el puerto devuelve el perfil con la relación del actor.
 *      Un perfil ajeno, inexistente o mal formado es el mismo `404
 *      SENIOR_NOT_FOUND` de siempre, byte a byte igual al de la creación.
 *   3. DÍA (S14): el pedido o, si no vino, HOY en la zona del perfil. El reloj
 *      se lee SÓLO en ese caso: con `date` explícito el pedido es completo y el
 *      «ahora» del servidor no tiene nada que decidir.
 *   4. VENTANA (S14): `dayWindow` convierte el día local en el intervalo
 *      semiabierto `[from, to)` de instantes UTC, con el `timezone` del PERFIL
 *      —el de la agenda de hoy, no el snapshot de cada ocurrencia—, que es la
 *      misma frontera de día del resto del slice.
 *   5. LECTURA: el repositorio devuelve sólo las ocurrencias de ese intervalo
 *      que están `APPROVED` y no retiradas, en orden de hora. Esa definición vive
 *      en el puerto, no acá: es la definición guardada de «aparece en la rutina»
 *      y repetirla en cada lector las dejaría discrepar.
 *
 * POR QUÉ LAS TRES RELACIONES LEEN (S14): `SENIOR_SELF`, `TRUSTED_CAREGIVER` y
 * `CAREGIVER` pueden pedir la rutina porque mirar no decide. El `403
 * NOT_TRUSTED_CAREGIVER` protege el acto de aprobar o rechazar (S2), no el de
 * ver: el adulto mayor ve su día, y cualquier familiar vinculado —`profiles-
 * hexagonal` §2, permisos equivalentes— también. Acotar la lectura a la etiqueta
 * de confianza escondería la rutina a la mitad de la red de cuidadores sin que
 * ninguna HU lo pida, y este caso de uso ni siquiera mira `relation`.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { dayWindow, isCalendarDay, todayInZone } from '../domain/routine.ts';
import type { ActivityRecord } from '../domain/activity.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { invalidDateError } from './activityMessages.ts';

export interface ListRoutineCommand {
  /** El `:id` del path: el perfil cuya rutina se lee. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** La query cruda del pedido: la forma de `date` se valida acá, en un lugar. */
  readonly query: { readonly date?: unknown };
}

/** S14: el sobre `{ date, activities }` del contrato. */
export interface ListRoutineResult {
  /** El día local que se devolvió, `YYYY-MM-DD`: el pedido o el hoy del perfil. */
  readonly date: string;
  /** Sólo `APPROVED` y no retiradas, en orden de hora. */
  readonly activities: readonly ActivityRecord[];
}

/**
 * S14 — la rutina del día: el día local del perfil (el pedido o su hoy) y las
 * ocurrencias `APPROVED` no retiradas de ese día, en orden de hora.
 *
 * El `400` de una `?date` inválida lo construye `invalidDateError` de
 * `activityMessages.ts`, compartido con la lectura de omisiones (HU-020): la
 * misma query no puede fallar de dos formas distintas.
 */
export class ListRoutine {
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

  async execute(command: ListRoutineCommand): Promise<ListRoutineResult> {
    // S14: `?date=` vacío, un parámetro repetido (que Express entrega como
    // arreglo) o cualquier otro texto caen acá, antes de la autoridad.
    const requestedDay = command.query.date;
    if (requestedDay !== undefined && !isCalendarDay(requestedDay)) {
      throw invalidDateError();
    }

    // S7: la autoridad es la de siempre, y `null` es ajeno, inexistente o mal
    // formado. Se usa el id CANÓNICO del perfil, como el resto del slice.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S14: el reloj se lee SÓLO cuando el pedido no trae día. El «hoy» es el del
    // perfil, no el del servidor: a las 21:00 de Bogotá el día del adulto mayor
    // no es el de UTC.
    const day = requestedDay ?? todayInZone(this.clock.now(), senior.timezone);

    // S14: la frontera de día es la del slice, resuelta contra la zona del
    // perfil. Un `null` acá sólo puede venir de una zona que no resuelve las
    // 00:00 —imposible: se validó al crear el perfil—, así que responde el mismo
    // 400 antes que un `500` con la mitad del pedido validada.
    const window = dayWindow(day, senior.timezone);
    if (window === null) throw invalidDateError();

    const activities = await this.activities.listRoutine(senior.id, window);
    return { date: day, activities };
  }
}
