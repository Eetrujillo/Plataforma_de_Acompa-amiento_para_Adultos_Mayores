/**
 * HU-024/T3 — caso de uso: activar el SOS por presión sostenida (S2-S4, S8).
 *
 * Recibe el `seniorId` del path y el ACTOR de la sesión —id y rol, nunca del
 * cuerpo— y el cuerpo crudo. El orden de los pasos es el del contrato y
 * ninguno escribe antes de tiempo:
 *
 *   1. FORMA del cuerpo: `activatedAt` OPCIONAL y `location` OPCIONAL
 *      (HU-027/S1, C3), y nada más. Un campo que la HU no define es `400
 *      INVALID_BODY` con `details.field` en vez de ignorarse (S2): un
 *      `status`, un `reportedAt` o un `id` en el cuerpo harían creer que la
 *      alerta quedó con el estado o la hora que mandó.
 *   2. FORMA de la hora (S3): si viene, tiene que ser un instante ISO-8601 con
 *      zona. Se juzga ANTES de la autoridad — igual que la `date` de la
 *      bitácora, un pedido mal formado no consulta la base ni la relación. La
 *      VENTANA (60 s de futuro, 24 h de pasado) no se puede juzgar acá porque
 *      depende del reloj: va en el paso 5, con la UNICA lectura.
 *   3. AUTORIDAD (S2): el puerto de RELACIÓN devuelve el perfil con la
 *      relación del actor. `null` es ajeno, inexistente o mal formado: el
 *      MISMO `404 SENIOR_NOT_FOUND` del slice, sin `details`. Cualquier
 *      familiar vinculado —también el de confianza— recibe `403
 *      SOS_SENIOR_ONLY`: la presión sostenida es del adulto, y un cuidador no
 *      puede disparar una alarma en un teléfono ajeno. Sin escribir nada.
 *   4. RELOJ (S3): UNA sola lectura, DESPUÉS de la autoridad — un `404` no la
 *      consume. El mismo instante sella `reportedAt` y da el `activatedAt`
 *      por defecto cuando el cuerpo no trajo hora.
 *   5. VENTANA (S3): la hora recibida se juzga contra ese `now`; fuera de la
 *      ventana es `400 INVALID_ACTIVATED_AT` — el MISMO código y el mismo
 *      campo que la forma rota, en UN solo constructor.
 *   6. ALERTA ABIERTA (S4): si ya hay una `ACTIVE` para el perfil, el plan
 *      puro del dominio decide si hay que mover la hora:
 *      - `KEEP` — la más vieja no retrocede y el empate no reescribe: se
 *        responde la MISMA alerta, `200`, sin tocar la base;
 *      - `MOVE` — una sola escritura condicional sobre la `ACTIVE`. Si matchea,
 *        `200` con la alerta movida. Si NO matchea (otro pedido movió la hora
 *        primero), se RELEE: el perdedor responde por la alerta que ganó —el
 *        mismo criterio de HU-017/HU-019, no se asume conflicto por un `null`—.
 *   7. ALERTA NUEVA (S2): si no hay ninguna abierta, la fábrica arma el
 *      documento y el puerto lo guarda: `201` con el sobre `{ alert }`.
 *
 * La hora la manda el cliente por una sola razón (S3): conservar la hora real
 * de un toque encolado sin red (HU-029). `reportedAt` SIEMPRE es del servidor,
 * y la diferencia entre los dos deja ver cuánto tardó en llegar la alerta.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { invalidLocationError, parseGeoPoint } from '../../../shared/domain/geoPoint.ts';
import type { GeoPoint } from '../../../shared/domain/geoPoint.ts';
import {
  createSosAlert,
  isActivationInstant,
  isWithinActivationWindow,
  planActivatedAtMove,
  SOS_ACTIVATED_AT_MAX_AGE_HOURS,
} from '../domain/sosAlert.ts';
import type { SosAlertRecord } from '../domain/sosAlert.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import type { SosAlertRepositoryPort } from './SosAlertRepositoryPort.ts';
import type { DeviceHeartbeatPort } from '../../device/application/DeviceHeartbeatPort.ts';
import {
  invalidActivatedAtError,
  invalidBodyError,
  SOS_CONFLICT_MESSAGE,
  SOS_SENIOR_ONLY_MESSAGE,
} from './sosMessages.ts';

/** S2: los únicos campos que esta HU define en el cuerpo del pedido. */
const REQUEST_FIELDS: readonly string[] = ['activatedAt', 'location'];

export interface ReportSosCommand {
  /** El `:id` del path: el perfil del adulto mayor que activó la alarma. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S2: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** El cuerpo crudo del pedido: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

/** S2/S4: el sobre de la respuesta, con la bandera del 201/200. */
export interface ReportSosResult {
  /** La alerta que LA RESPUESTA entrega: la recién creada o la que ganó. */
  readonly alert: SosAlertRecord;
  /** `true` cuando el pedido la creó (`201`); `false` cuando ya había una (`200`). */
  readonly created: boolean;
}

/** S2: la forma del cuerpo, en un solo lugar. Un cuerpo vacío (`{}`) es el
 * pedido sin hora: el reloj del servidor la fija en el paso 4.
 */
function requestFields(body: unknown): {
  readonly activatedAt?: string;
  readonly location?: unknown;
} {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw invalidBodyError();
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    throw invalidBodyError(field);
  }
  return {
    activatedAt: raw['activatedAt'] as string | undefined,
    location: raw['location'],
  };
}

export class ReportSos {
  private readonly sosAlerts: SosAlertRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  /**
   * HU-028/S1: el latido del dispositivo. Opcional a propósito en el objeto
   * de dependencias (los tests de HU-024 lo arman sin él), pero SIEMPRE
   * presente en la composición del slice (`buildSosUseCases` lo exige)
   * — un activo SOS es actividad del teléfono del adulto y actualiza el
   * latido del perfil; fallar la escritura del latido NUNCA rompe la alerta
   * (el puerto no rechaza, y este guardia lo reasegura).
   */
  private readonly deviceHeartbeat: DeviceHeartbeatPort | null;

  constructor(deps: {
    sosAlerts: SosAlertRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
    deviceHeartbeat?: DeviceHeartbeatPort;
  }) {
    this.sosAlerts = deps.sosAlerts;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
    this.deviceHeartbeat = deps.deviceHeartbeat ?? null;
  }

  async execute(command: ReportSosCommand): Promise<ReportSosResult> {
    const request = requestFields(command.body);

    // S3: la FORMA de la hora se juzga ANTES de la autoridad, con el mismo
    // criterio de la `date` de la bitácora: un pedido mal formado no consulta
    // la colección ni la relación. La ventana llega en el paso 5.
    if (
      request.activatedAt !== undefined &&
      !isActivationInstant(request.activatedAt)
    ) {
      throw invalidActivatedAtError();
    }

    // S2: la autoridad es la de RELACIÓN, la misma del resto de los slices.
    // `null` es ajeno, inexistente o mal formado: el 404 uniforme del slice.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    // S2: sólo el adulto sobre SU perfil activa el SOS. Un vinculado —también
    // el de confianza— recibe 403, no 404: quien pide ya sabe que el perfil
    // existe, porque está en su red. Nada se escribió.
    if (senior.relation !== 'SENIOR_SELF') {
      throw new AppError(403, 'SOS_SENIOR_ONLY', SOS_SENIOR_ONLY_MESSAGE);
    }

    // S3: UNA sola lectura del reloj por pedido, después de la autoridad: el
    // mismo instante sella `reportedAt` y da el `activatedAt` por defecto.
    const now = this.clock.now();

    // S3: la VENTANA se juzga contra ese `now`, con el mismo código y el mismo
    // campo que la forma rota.
    if (
      request.activatedAt !== undefined &&
      !isWithinActivationWindow(new Date(request.activatedAt), now)
    ) {
      throw invalidActivatedAtError();
    }
    const activatedAt =
      request.activatedAt !== undefined ? new Date(request.activatedAt) : now;

    // HU-027/S1: la ubicación del toque, OPCIONAL (C3). Se valida con el
    // parseador ÚNICO del repo contra el MISMO `now`: la VENTANA depende del
    // reloj (la forma no), así que el momento exacto es ACÁ, después de la
    // única lectura — un mismo `parseGeoPoint` para la alerta y para el
    // punto de seguimiento, y un solo `INVALID_LOCATION` con el mismo
    // `details.field`. La falla corta ANTES de cualquier escritura.
    let location: GeoPoint | undefined;
    if (request.location !== undefined) {
      const parsed = parseGeoPoint(
        request.location,
        now,
        SOS_ACTIVATED_AT_MAX_AGE_HOURS * 60 * 60 * 1000,
      );
      if (!parsed.ok) throw invalidLocationError();
      location = parsed.point;
    }

    // S4: una sola alerta abierta por perfil. Si ya hay una, el plan del
    // dominio decide si hay algo que escribir; reenviar no duplica.
    const open = await this.sosAlerts.findOpen(senior.id);
    if (open !== null) {
      const result: ReportSosResult = {
        alert: await this.keepOrMove(open, activatedAt),
        created: false,
      };
      // HU-028/S1: el reenvío que found la alerta ya abierta TAMBIÉN es
      // actividad del dispositivo (el teléfono se lo presentó al usuario y
      // respondió): escribe el latido con la MISMA regla del 201.
      await this.touchDevice(senior.id, now);
      return result;
    }

    // S2: la fábrica del dominio arma el documento (status ACTIVE, los dos
    // instantes ya fijados, la ubicación SI VINO — S1/C3) y el puerto lo
    // agrega a la colección.
    const alert = createSosAlert({
      seniorId: senior.id,
      activatedAt,
      reportedAt: now,
      location,
    });
    const created = await this.sosAlerts.create(alert);
    // HU-028/S1: el SOS que salió bien es un latido del teléfono del adulto.
    if (created !== null) {
      await this.touchDevice(senior.id, now);
      return { alert: created, created: true };
    }

    // S4: el índice único rechazó la inserción porque OTRA primera pulsación
    // simultánea creó la alerta entre la lectura y esta escritura. Se relee y se
    // responde por la que ganó, con `200`, PERO aplicándole la misma regla de la
    // hora: si la pulsación de este pedido es más reciente, la alerta abierta
    // avanza a su instante. Devolver la del ganador sin más perdería la hora de
    // un toque posterior (regresión que encontró el validador dirigido).
    const winner = await this.sosAlerts.findOpen(senior.id);
    if (winner !== null) {
      await this.touchDevice(senior.id, now);
      return { alert: await this.keepOrMove(winner, activatedAt), created: false };
    }
    // Si la que ganó ya se atendió (HU-026) entre la inserción fallida y la
    // relectura, la emergencia de este pedido sigue siendo real: se reintenta la
    // creación UNA vez; el índice vuelve a arbitrar y no hay bucle.
    const retried = await this.sosAlerts.create(alert);
    if (retried === null) {
      const last = await this.sosAlerts.findOpen(senior.id);
      if (last !== null) {
        await this.touchDevice(senior.id, now);
        return { alert: last, created: false };
      }
      throw new AppError(409, 'SOS_CONFLICT', SOS_CONFLICT_MESSAGE);
    }
    await this.touchDevice(senior.id, now);
    return { alert: retried, created: true };
  }

  /**
   * HU-028/S1 — el latido del dispositivo, en su único lugar. Un SOS que
   * salió bien (creado, reenvío sobre la alerta abierta o ganador de la
   * carrera del índice) es actividad del teléfono del adulto y actualiza el
   * latido del perfil. S6: va DESPUÉS de la escritura de la alerta — sólo
   * un pedido que ya salió bien escribe el latido — y NUNCA rompe la
   * respuesta: el contrato del puerto no rechaza y este guard es el
   * cinturón de ese contrato.
   */
  private async touchDevice(seniorId: string, now: Date): Promise<void> {
    if (this.deviceHeartbeat === null) return;
    try {
      await this.deviceHeartbeat.recordDeviceActivity(seniorId, now);
    } catch {
      // La marca del latido es secundaria: la emergencia ya quedó.
    }
  }

  /**
   * S4: la regla de la hora, en UN solo lugar. Con una alerta abierta, el plan
   * puro decide: `KEEP` no escribe (la más vieja no retrocede y el empate no
   * reescribe) y `MOVE` hace la escritura condicional. Si esa escritura no
   * matchea porque otro pedido movió la hora primero, se RELEE y se responde por
   * la del ganador — nunca se asume conflicto por un `null`.
   *
   * La usan las dos entradas que pueden encontrarse con una alerta ya abierta:
   * el reenvío y la carrera de dos primeras pulsaciones que resuelve el índice.
        con la nueva MUEVE la hora — pero la UBICACIÓN NO (D2): la coordenada
   *   pertenece al PRIMER toque que originó la emergencia (el que la creó) y
   *   el reenvío no la reescribe; el seguimiento de S3 cubre el resto.
   */
  private async keepOrMove(open: SosAlertRecord, activatedAt: Date): Promise<SosAlertRecord> {
    const plan = planActivatedAtMove(activatedAt, open.activatedAt);
    if (plan.kind === 'KEEP') return open;
    const touched = await this.sosAlerts.touchActivatedAt(open.seniorId, plan.activatedAt);
    if (touched !== null) return touched;
    const winner = await this.sosAlerts.findOpen(open.seniorId);
    return winner ?? open;
  }
}
