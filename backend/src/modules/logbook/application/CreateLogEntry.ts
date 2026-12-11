/**
 * HU-021/T3 — caso de uso: registrar una nota en la bitácora (S2-S6).
 *
 * Recibe el `seniorId` del path y el `caregiverId` de la SESIÓN como parámetros
 * (nunca `req` ni un `createdBy` del cuerpo: S3) y un reloj inyectable. El
 * orden es el del contrato y ninguno de sus pasos escribe antes de tiempo:
 *
 *   1. FORMA del cuerpo: `content` y la `date` OPCIONAL, y nada más. Un campo
 *      que la HU no define es `400 INVALID_BODY` con `details.field` en vez de
 *      ignorarse (S3): un `createdAt`, un `createdBy`, un `id` o un `seniorId`
 *      en el cuerpo harían creer al panel que la nota quedó con la hora, el
 *      autor o el perfil que mandó.
 *   2. CONTENIDO (S4): un solo `400 INVALID_NOTE` para el que falta, el que no
 *      es texto, el vacío o sólo espacios tras normalizar y el que pasa los
 *      1000 puntos de código (la misma regla del título, con otro límite).
 *   3. FECHA EXPLÍCITA (S6): `isCalendarDay`, la MISMA validación de la rutina.
 *      Se juzga ANTES de la autoridad: un pedido mal formado no consulta la
 *      colección ni el vínculo, igual que en la rutina (HU-017/S14).
 *   4. PERFIL (S5 + T2/S8): el puerto de RELACIÓN devuelve el perfil con la
 *      relación del actor. CUALQUIER vínculo `ACTIVE` escribe —familiar, con
 *      o sin la etiqueta— y, desde T2/S8, también el CUIDADOR ASIGNADO (S7:
 *      «escribir la bitácora — sí»); una sesión `SENIOR` no escribe la
 *      bitácora de nadie. Ajeno, inexistente y mal formado son el MISMO `404
 *      SENIOR_NOT_FOUND` del slice, sin `details`.
 *   5. FECHA POR OMISIÓN (S6): sin `date`, el hoy del PERFIL con
 *      `todayInZone` —la MISMA función de «hoy» de la rutina y de HU-019, para
 *      que no haya dos definiciones de «hoy» en el repo— y el mismo instante
 *      del reloj que sella `createdAt`.
 *   6. ESCRITURA (S2): la fábrica del dominio arma la nota (contenido ya
 *      normalizado) y el puerto la agrega a la colección: `POST` y no `PUT`,
 *      dos pedidos iguales son dos notas distintas. El sobre es `{ note }`.
 *
 * El reloj se lee UNA sola vez por pedido (S3), DESPUÉS de la autoridad: un
 * `404` no consume una lectura, y `createdAt` y el hoy del perfil comparten el
 * mismo instante.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
// Cruzar a `modules/activities/domain/routine.ts` es la decisión tomada a
// propósito (ver el header del caso de uso): `isCalendarDay` y `todayInZone`
// son reglas de CALENDARIO, no mensajes ni errores HTTP, y una sola definición
// de «fecha de calendario» y «hoy del perfil» evita que rutina, marca de
// cumplimiento y bitácora discrepen sobre qué día es hoy. La dirección es
// dominio→dominio y el porqué está escrito contra el precedente de HU-019,
// que reusa la MISMA `todayInZone` exactamente por esto.
import { isCalendarDay, todayInZone } from '../../activities/domain/routine.ts';
// El 404 canónico SIN `details` tiene una sola definición en el repo; los
// mensajes 404 son el único import de application que el propio slice
// activities acepta hacia el slice seniors, y acá se repite el criterio.
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { createLogEntry, isValidLogContent } from '../domain/logEntry.ts';
import type { LogEntryRecord } from '../domain/logEntry.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { FORBIDDEN_MESSAGE } from './logbookMessages.ts';
import type { LogEntryRepositoryPort } from './LogEntryRepositoryPort.ts';
import {
  INVALID_BODY_MESSAGE,
  INVALID_NOTE_MESSAGE,
  invalidDateError,
} from './logbookMessages.ts';

/** Los únicos campos que esta HU define en el cuerpo del pedido (S2/S3). */
const REQUEST_FIELDS: readonly string[] = ['content', 'date'];

export interface CreateLogEntryCommand {
  /** El `:id` del path: el perfil al que cuelga la nota (S1). */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo (S3/S5). */
  readonly caregiverId: string;
  /** El cuerpo crudo del pedido: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

export interface CreateLogEntryResponse {
  /** El sobre del contrato: la nota que LA RESPUESTA ACABA de crear. */
  readonly note: LogEntryRecord;
}

/** El cuerpo que esta HU entiende, ya separado de lo que no define. */
interface LogEntryRequestBody {
  readonly content: unknown;
  readonly date: unknown;
}

/**
 * S2/S3: el cuerpo tiene que ser un objeto y sólo puede traer los campos del
 * contrato. Un cuerpo que no es objeto no tiene campo que marcar, así que el
 * `INVALID_BODY` va sin `details` (el mismo criterio del alta de perfiles y de
 * la creación de actividades).
 */
function requestBody(body: unknown): LogEntryRequestBody {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
  }
  return { content: raw['content'], date: raw['date'] };
}

export class CreateLogEntry {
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

  async execute(command: CreateLogEntryCommand): Promise<CreateLogEntryResponse> {
    const request = requestBody(command.body);

    // S4: falta, no es texto, queda vacío tras normalizar o pasa los 1000 — un
    // solo código, porque para el cliente el problema es el mismo campo.
    const content = request.content;
    if (typeof content !== 'string' || !isValidLogContent(content)) {
      throw new AppError(400, 'INVALID_NOTE', INVALID_NOTE_MESSAGE, { field: 'content' });
    }

    // S6: la fecha EXPLÍCITA se juzga ANTES de la autoridad, igual que en la
    // rutina: un `date` mal formado no consulta la base (S6, «y sin consultar»).
    // La ausencia se deja para el paso 5: el hoy del perfil necesita la zona
    // resuelta por el puerto.
    if (request.date !== undefined && !isCalendarDay(request.date)) {
      throw invalidDateError();
    }

    // S5 + T2/S8: la autoridad es la RELACIÓN. Cualquier vínculo `ACTIVE`
    // escribe (S5, perfiles-hexagonal §1) y, desde T2, también el cuidador
    // asignado (S7). Una sesión `SENIOR` no escribe la bitácora de nadie: por
    // HTTP lo bloquea el guard de la ruta, y la rama de `SENIOR_SELF` es
    // defensiva — responde 403 sin heredar la escritura.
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

    // S3: UNA sola lectura del reloj por pedido, después de la autoridad: el
    // mismo instante resuelve el hoy del perfil y sella `createdAt`.
    const now = this.clock.now();
    const day = request.date !== undefined ? request.date : todayInZone(now, senior.timezone);

    // S2/S6: el texto del día se guarda tal cual (`YYYY-MM-DD`) y la zona del
    // perfil como snapshot; la fábrica normaliza el contenido y congela el
    // documento: ni `id`, ni una clave de más.
    const entry = createLogEntry({
      seniorId: senior.id,
      date: day,
      timezone: senior.timezone,
      content,
      createdBy: command.caregiverId,
      createdAt: now,
    });
    return { note: await this.logEntries.create(entry) };
  }
}
