/**
 * HU-022/T3 — caso de uso: las notas del día (S1, S6).
 *
 * Es el ESPEJO de `ListRoutine` del slice activities: la misma secuencia y el
 * mismo orden de pasos, con otro puerto de autoridad y otra persistencia.
 *
 *   1. FECHA (S1): `date` es opcional, pero si viene tiene que ser un día de
 *      calendario `YYYY-MM-DD`. Se juzga ANTES de la autoridad, con
 *      `isCalendarDay` —la MISMA validación de la rutina— y el MISMO mensaje
 *      `400 INVALID_DATE` de la escritura: un pedido mal formado no llega a
 *      consultar la colección ni a resolver la relación.
 *   2. AUTORIDAD (S6): el puerto de RELACIÓN devuelve el perfil con la relación
 *      del actor. Un perfil ajeno, inexistente, mal formado o el de una sesión
 *      `SENIOR` que no es la suya es el MISMO `404 SENIOR_NOT_FOUND` del slice,
 *      byte a byte — `relation` no se mira: las TRES relaciones leen.
 *   3. DÍA: el pedido o, si no vino, el HOY del perfil en su zona. El reloj se
 *      lee SÓLO en ese caso: con `date` explícito el pedido es completo.
 *   4. LECTURA (S1): el repositorio devuelve las notas del día en orden de
 *      `createdAt` ASCENDENTE — el orden en que el familiar las escribió, que
 *      es el de la línea de tiempo. Esa definición vive en el puerto.
 *
 * S8: la lectura no escribe nada y las notas no se editan ni se retiran: sólo
 * devuelve lo que existe.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { isCalendarDay, todayInZone } from '../../activities/domain/routine.ts';
import type { LogEntryRecord } from '../domain/logEntry.ts';
import type { LogEntryRepositoryPort } from './LogEntryRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { invalidDateError } from './logbookMessages.ts';

export interface ListNotesCommand {
  /** El `:id` del path: el perfil cuya bitácora se lee. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** La query cruda del pedido: la forma de `date` se valida acá, en un lugar. */
  readonly query: { readonly date?: unknown };
}

/** S1: el sobre `{ date, notes }` del contrato. */
export interface ListNotesResult {
  /** El día local que se leyó, `YYYY-MM-DD`: el pedido o el hoy del perfil. */
  readonly date: string;
  /** Las notas del día, en orden de `createdAt` ascendente (S1). */
  readonly notes: readonly LogEntryRecord[];
}

/**
 * HU-022/S1 — la lectura del día de la bitácora: día local del perfil y notas
 * en orden de escritura. No escribe nada.
 *
 * El `400` de una `?date` inválida lo construye `invalidDateError` de
 * `logbookMessages.ts`, el mismo del alta: la misma query no puede fallar de
 * dos formas distintas entre escribir y leer.
 */
export class ListNotes {
  private readonly logEntries: LogEntryRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    logEntries: LogEntryRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.logEntries = deps.logEntries;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: ListNotesCommand): Promise<ListNotesResult> {
    // S1: `?date=` vacío, parámetro repetido (arreglo en Express) o cualquier
    // otro texto caen acá, antes de la autoridad.
    const requestedDay = command.query.date;
    if (requestedDay !== undefined && !isCalendarDay(requestedDay)) {
      throw invalidDateError();
    }

    // S6: la autoridad es la de RELACIÓN, la misma del resto de las lecturas.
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

    // S1: la lectura es UNA, por perfil y día; el orden de escritura lo pone
    // el repositorio con el índice `{ seniorId, date, createdAt }`.
    const notes = await this.logEntries.listByDay(senior.id, day);
    return { date: day, notes };
  }
}
