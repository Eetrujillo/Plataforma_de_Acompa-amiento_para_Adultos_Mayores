/**
 * HU-019/T3 — caso de uso: confirmar y deshacer el cumplimiento de UNA
 * ocurrencia (S1-S9).
 *
 * Es UN caso de uso y no dos, igual que la decisión de HU-017: confirmar y
 * deshacer comparten autoridad, hallazgo de la ocurrencia, frontera de día y
 * escritura condicional, y lo único que cambia es la dirección de la marca. Dos
 * casos de uso duplicarían esas cuatro reglas y, con el tiempo, las
 * desincronizarían.
 *
 * El orden de los pasos es el del contrato y ninguno escribe antes de tiempo:
 *
 *   1. CUERPO (S1/S8/S9): sin campo, la marca la pone el servidor — `{}` y el
 *      cuerpo vacío pasan y cualquier campo no definido se rechaza con `400
 *      INVALID_BODY`. Con la segunda excepción declarada del repo (S9/HU-029,
 *      hermana de `activatedAt` del SOS), el `completedAt` del cuerpo es el
 *      instante del toque que una confirmación offline conservó: se valida
 *      forma antes de la autoridad y ventana después del reloj, con la misma
 *      disciplina del SOS.
 *   2. AUTORIDAD (S7): el perfil con la relación del actor, por el MISMO puerto
 *      angosto de la decisión (`SeniorActorPort`). Ajeno, inexistente o mal
 *      formado es el `404 SENIOR_NOT_FOUND` de siempre.
 *   3. DE CONFIANZA (S7): un familiar vinculado sin la etiqueta recibe `403
 *      NOT_TRUSTED_CAREGIVER` —no `404`: quien pide ya sabe que el perfil existe.
 *   4. ACTIVIDAD (S7): inexistente, mal formada, de otro perfil o retirada son
 *      el mismo `404 ACTIVITY_NOT_FOUND` byte a byte que el de la edición.
 *   5. RELOJ (S1): UNA sola lectura por pedido, y el mismo instante para la marca
 *      y para `updatedAt`. Nunca de `timestamps` de Mongoose.
 *   6. PLAN (S3, S4, S5): sólo `APPROVED`, sólo el día local de hoy, y sin
 *      reescribir una marca existente. Sus ramas sin escritura se responden con
 *      el registro tal como está, que es lo que hace idempotentes a las dos
 *      operaciones.
 *   7. ESCRITURA (S6): una sola, condicional. Si no matchea —otra sesión
 *      escribió entre la lectura y el `update`— NO se asume conflicto: se relee y
 *      se responde por lo que ganó. Es el defecto crítico que encontró la
 *      revisión de HU-017 y acá se repite la misma estructura a propósito.
 *
 * La marca es POR OCURRENCIA (S3): este caso de uso no toca la serie, ni sus
 * demás ocurrencias, ni `deletedAt`, ni `status`.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import {
  isActivationInstant,
} from '../../../shared/domain/geoPoint.ts';
import { isWithinCompletionWindow, planCompletion } from '../domain/completion.ts';
import type { CompletionDirection } from '../domain/completion.ts';
import type { ActivityRecord } from '../domain/activity.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import {
  ACTIVITY_COMPLETION_CONFLICT_MESSAGE,
  ACTIVITY_DAY_CLOSED_MESSAGE,
  ACTIVITY_NOT_APPROVED_MESSAGE,
  ACTIVITY_NOT_FOUND_MESSAGE,
  INVALID_BODY_MESSAGE,
  INVALID_COMPLETED_AT_MESSAGE,
  NOT_TRUSTED_CAREGIVER_COMPLETION_MESSAGE,
} from './activityMessages.ts';

/**
 * S8/S9: `PUT` acepta el cuerpo vacío, `{}` o `{ completedAt }` — con la
 * segunda excepción declarada del repo (hermana de `activatedAt` del SOS),
 * la confirmación offline manda SU hora del toque. Cualquier OTRO campo se
 * rechaza con `INVALID_BODY` y `details.field`, y un `completedAt` que no
 * sea un texto con forma de instante se rechaza con `INVALID_COMPLETED_AT`
 * (la FORMA se juzga acá, ANTES de la autoridad, como en el SOS; la VENTANA
 * depende del reloj y la juzga el caso de uso después de la única lectura).
 * `DELETE` no tiene cuerpo, así que ni se mira.
 *
 * La lista de campos definidos queda escrita explícita para que el día que
 * alguien agregue uno tenga que pasar por esta función.
 */
function readCompletionBody(body: unknown): { completedAt?: string } {
  // Express 4 deja `{}` cuando el pedido no trae cuerpo; `undefined` llega en las
  // pruebas que llaman al caso de uso sin pasar por el parser.
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  const keys = Object.keys(body as Record<string, unknown>);
  if (keys.length > 1 || (keys.length === 1 && keys[0] !== 'completedAt')) {
    // El primer campo que la ruta no define nombra el rechazo, como S1.
    const field = keys.find((key) => key !== 'completedAt') ?? keys[0];
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
  }
  const raw = (body as Record<string, unknown>).completedAt;
  if (raw !== undefined) {
    // S9: la forma es del texto con zona, ANTES de la autoridad. Un no-texto
    // es el mismo código del mismo campo.
    if (typeof raw !== 'string' || !isActivationInstant(raw)) {
      throw new AppError(400, 'INVALID_COMPLETED_AT', INVALID_COMPLETED_AT_MESSAGE, {
        field: 'completedAt',
      });
    }
    return { completedAt: raw };
  }
  return {};
}

export interface CompleteActivityCommand {
  /** El `:id` del path: el perfil al que cuelga la ocurrencia. */
  readonly seniorId: string;
  /** El `:activityId` del path: la ocurrencia, no la serie. */
  readonly activityId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S7: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** S1: el cuerpo crudo; `PUT` lo valida, `DELETE` no trae. */
  readonly body: unknown;
  /** S2/S8: confirmar escribe la marca, deshacer la borra. */
  readonly direction: CompletionDirection;
}

export class CompleteActivity {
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

  async execute(command: CompleteActivityCommand): Promise<ActivityRecord> {
    // S8/S9: la FORMA del cuerpo y del instante se juzgan ANTES de la autoridad
    // (mismo criterio del SOS): un pedido mal formado no consulta la base ni
    // la relación.
    const body = command.direction === 'CONFIRM' ? readCompletionBody(command.body) : {};

    // S7: la autoridad primero. `null` es ajeno, inexistente o mal formado, y
    // una sesión `SENIOR` ni siquiera resuelve el perfil de otro.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    // S7 + T2/S8: vinculado no es lo mismo que de confianza — y el cuidador
    // ASIGNADO tampoco confirma el cumplimiento (S7: aprobar y confirmar son
    // del familiar). Un `403` y no un `404` porque quien pide ya sabe que el
    // perfil existe: puede leerlo por su asignación.
    if (senior.relation !== 'SENIOR_SELF' && senior.relation !== 'TRUSTED_CAREGIVER') {
      throw new AppError(403, 'NOT_TRUSTED_CAREGIVER', NOT_TRUSTED_CAREGIVER_COMPLETION_MESSAGE);
    }

    // S7: el perfil acota la búsqueda, así que «de otro perfil» es el mismo
    // `null`. `findById` devuelve también las retiradas (HU-016/S7) y se
    // descartan acá: para la API una retirada ya no existe.
    const target = await this.activities.findById(senior.id, command.activityId);
    if (target === null || target.deletedAt !== undefined) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }

    // S1: el reloj se lee UNA vez, y es el mismo instante para la marca y para el
    // sello. Se lee aunque el plan sea idempotente porque la frontera de día
    // (S4) depende de «hoy»: sin él no hay forma de saber si la ocurrencia sigue
    // siendo de hoy.
    const now = this.clock.now();
    // S9: la VENTANA del instante del cliente se juzga DESPUÉS de la única
    // lectura del reloj (depende de él), igual que en el SOS.
    let instant: Date | undefined;
    if (body.completedAt !== undefined) {
      instant = new Date(body.completedAt);
      if (!isWithinCompletionWindow(instant, now)) {
        throw new AppError(400, 'INVALID_COMPLETED_AT', INVALID_COMPLETED_AT_MESSAGE, {
          field: 'completedAt',
        });
      }
    }
    const plan = planCompletion(target, command.direction, now, instant);
    if (plan.kind === 'IDEMPOTENT') return target;
    if (plan.kind === 'NOT_APPROVED') {
      throw new AppError(409, 'ACTIVITY_NOT_APPROVED', ACTIVITY_NOT_APPROVED_MESSAGE);
    }
    if (plan.kind === 'DAY_CLOSED') {
      throw new AppError(409, 'ACTIVITY_DAY_CLOSED', ACTIVITY_DAY_CLOSED_MESSAGE);
    }
    // El plan ya descartó lo retirado, así que esta rama es defensa del contrato
    // del dominio, no un caso esperable.
    if (plan.kind === 'RETIRED') {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }

    const written = await this.activities.writeCompletion({
      seniorId: senior.id,
      activityId: target.id,
      direction: command.direction,
      now,
      // S9: la marca del toque, no la de la sincronización.
      ...(instant !== undefined ? { completedAt: instant } : {}),
    });
    if (written !== null) return written;

    // S6: el `null` no es un conflicto, es «no escribí yo». Se relee y se responde
    // por lo que ganó, con el MISMO plan: si el que ganó escribió la misma
    // dirección, el plan vuelve `IDEMPOTENT` y la respuesta es su instante —el
    // del primer toque, que es la evidencia—; si la retiraron, `404`; si la
    // reabrieron, `409 NOT_APPROVED`; si el día cerró entre la lectura y la
    // escritura, `409 DAY_CLOSED`.
    const winner = await this.activities.findById(senior.id, target.id);
    if (winner === null || winner.deletedAt !== undefined) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }
    const afterRace = planCompletion(winner, command.direction, now, instant);
    if (afterRace.kind === 'IDEMPOTENT') return winner;
    if (afterRace.kind === 'NOT_APPROVED') {
      throw new AppError(409, 'ACTIVITY_NOT_APPROVED', ACTIVITY_NOT_APPROVED_MESSAGE);
    }
    if (afterRace.kind === 'DAY_CLOSED') {
      throw new AppError(409, 'ACTIVITY_DAY_CLOSED', ACTIVITY_DAY_CLOSED_MESSAGE);
    }
    // Queda un desenlace que el contrato no enumera: la marca volvió a estar como
    // este pedido la quería, es decir cambió de signo DOS veces entre la lectura
    // y la escritura. No hubo segunda escritura y no se adivina: `409` honesto, y
    // el cliente repite —las dos operaciones son idempotentes (S5)—.
    throw new AppError(409, 'ACTIVITY_COMPLETION_CONFLICT', ACTIVITY_COMPLETION_CONFLICT_MESSAGE);
  }
}
