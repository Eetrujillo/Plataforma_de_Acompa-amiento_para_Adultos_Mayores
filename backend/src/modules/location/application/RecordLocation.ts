/**
 * HU-027/T2 — caso de uso: guardar UN punto del rastreo (S2, S3, D3).
 *
 * Recibe el `seniorId` del path y el ACTOR de la sesión —id y rol, nunca del
 * cuerpo— y el cuerpo crudo. El orden de los pasos no escribe antes de
 * tiempo:
 *
 *   1. FORMA del cuerpo: el cuerpo ENTÉRO es el punto (`{ lat, lng,
 *      accuracy?, capturedAt }`, S3) y nada más. Un campo que el contrato no
 *      define es `400 INVALID_BODY` con `details.field` — un `reportedAt` o
 *      un `id` harían creer que el punto quedó con lo que mandó.
 *   2. AUTORIDAD (S3): el puerto de RELACIÓN del slice. `null` es ajeno,
 *      inexistente o mal formado: el MISMO `404 SENIOR_NOT_FOUND` del slice,
 *      sin `details`. Sólo `SENIOR_SELF` escribe: el punto lo manda el
 *      teléfono del adulto, y un familiar vinculado —también el de
 *      confianza— recibe `403 LOCATION_SENIOR_ONLY` SIN escribir: la
 *      ubicación del adulto no es un dato que la red pida a un cuidador.
 *   2b. CONSENTIMIENTO (S4, T3): DESPUÉS de la autoridad va el
 *       consentimiento vigente del perfil — otorgado y no revocado —, en UN
 *       código `403 LOCATION_CONSENT_REQUIRED`; si falta, nada se escribe
 *       ni el reloj se consume (S3).
 *
 *   3. RELOJ (S3): UNA sola lectura, DESPUÉS de la autoridad — un `404` no
 *      la consume. El mismo instante sella `recordedAt` y juzga la ventana.
 *   4. PUNTO (S3): `parseGeoPoint` con la VENTANA de la retención (60 s al
 *      futuro, 30 días al pasado — un punto más viejo que la purga se
 *      rechaza ACÁ en vez de guardarse para que S5 lo borre enseguida), el
 *      ÚNICO código del slice para la coordenada rota: `400
 *      INVALID_LOCATION` con `details.field: "location"` — el MISMO código
 *      y el MISMO campo que la alerta SOS (S1), porque la forma es la misma.
 *   5. ESCRITURA (S3): la fábrica del slice arma el documento y el puerto
 *      lo AGREGA — rastrear es anexar historia, nunca un update; responde
 *      `201` con el sobre `{ location }`.
 *
 * D3: el envío cada 30 minutos es del cliente — el servidor recibe, valida y
 * guarda; no programa nada.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { invalidLocationError, parseGeoPoint } from '../../../shared/domain/geoPoint.ts';
import {
  createLocationPoint,
} from '../domain/locationPoint.ts';
import type { LocationPointRecord } from '../domain/locationPoint.ts';
import { LOCATION_RETENTION_MS } from '../domain/locationRetention.ts';
import type { LocationConsentPort } from './LocationConsentPort.ts';
import type { LocationPointRepositoryPort } from './LocationPointRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import type { DeviceHeartbeatPort } from '../../device/application/DeviceHeartbeatPort.ts';
import {
  invalidBodyError,
  locationConsentRequiredError,
  locationSeniorOnlyError,
} from './locationMessages.ts';

// S3: la ventana es la MISMA retención de la purga, en UNA sola definición
// del dominio (locationRetention): 60 segundos al FUTURO (la tolerancia del
// validador) y 30 días al PASADO, de modo que un punto que se acepte siempre
// sobreviva su primer corte y la purga jamás borre enseguida lo que acabamos
// de guardar. Renombrado local que conserva el nombre del caller.
const LOCATION_POINT_MAX_AGE_MS = LOCATION_RETENTION_MS;

/** S3: los únicos campos que esta HU define EN EL CUERPO entero (es el punto). */
const REQUEST_FIELDS: readonly string[] = ['lat', 'lng', 'accuracy', 'capturedAt'];

export interface RecordLocationCommand {
  /** El `:id` del path: el perfil del adulto mayor cuyo teléfono midió. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S3: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
  /** El cuerpo crudo del pedido: la forma se valida acá, en un solo lugar. */
  readonly body: unknown;
}

/** S3: el sobre de la respuesta. */
export interface RecordLocationResult {
  readonly location: LocationPointRecord;
}

/**
 * S3: la forma del cuerpo, en un solo lugar. La forma INTERNA del punto
 * (`lat`, `lng`, `capturedAt` obligatorios) la juzga `parseGeoPoint` en el
 * paso 4 — acá sólo se rechaza lo que el contrato no define y lo que no es
 * objeto, con el `INVALID_BODY` del slice.
 */
function requestShape(body: unknown): void {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw invalidBodyError();
  }
  const raw = body as Record<string, unknown>;
  for (const field of Object.keys(raw)) {
    if (REQUEST_FIELDS.includes(field)) continue;
    throw invalidBodyError(field);
  }
}

export class RecordLocation {
  private readonly locationPoints: LocationPointRepositoryPort;
  /** HU-027/T3: el consentimiento vigente del perfil, del puerto propio del slice. */
  private readonly consents: LocationConsentPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  /**
   * HU-028/S1: el latido del dispositivo. Opcional en la clase para no
   * partir los tests de HU-027, pero OBLIGATORIO en la composición real
   * (`buildLocationUseCases` lo exige): un punto es latido.
   */
  private readonly deviceHeartbeat: DeviceHeartbeatPort | null;

  constructor(deps: {
    locationPoints: LocationPointRepositoryPort;
    consents: LocationConsentPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
    deviceHeartbeat?: DeviceHeartbeatPort;
  }) {
    this.locationPoints = deps.locationPoints;
    this.consents = deps.consents;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
    this.deviceHeartbeat = deps.deviceHeartbeat ?? null;
  }

  async execute(command: RecordLocationCommand): Promise<RecordLocationResult> {
    // S3: la forma del cuerpo ENTEro va antes de la autoridad, como en el
    // SOS: un pedido que el contrato no define no consulta la relación.
    requestShape(command.body);

    // S3: la autoridad es la de RELACIÓN, la misma del resto de los slices.
    // `null` es ajeno, inexistente o mal formado: el 404 uniforme del slice.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    // S3: el punto lo manda el teléfono del adulto y de nadie más. Un
    // vinculado —también el de confianza— recibe 403, no 404: quien pide ya
    // sabe que el perfil existe, porque está en su red. Sin escribir nada.
    if (senior.relation !== 'SENIOR_SELF') {
      throw locationSeniorOnlyError();
    }

    // HU-027/S4 (T3): el punto exige un consentimiento VIGENTE del perfil —
    // otorgado y no revocado. Nunca otorgado o revocado responde el MISMO
    // `403 LOCATION_CONSENT_REQUIRED` y NO escribe (C4/C6): el rastreo sin
    // la finalidad consentida sería el dato que la Ley 1581 no admite
    // conservar. El caso de uso lee el consentimiento por el puerto propio
    // del slice; la revocación de `RevokeLocationConsent` deja este estado
    // exactamente en «revocado», así que el mismo acto que borra los puntos
    // vuelve a cerrar el grifo. Va DESPUÉS de la autoridad (el 404/403 de
    // relación manda primero) y ANTES de la única lectura del reloj: un 403
    // de consentimiento no consume nada que la ventana necesite.
    const consent = await this.consents.findConsent(senior.id);
    if (consent === null || consent.grantedAt === null || consent.revokedAt !== null) {
      throw locationConsentRequiredError();
    }

    // S3: UNA sola lectura del reloj por pedido, después de la autoridad: el
    // mismo instante sella `recordedAt` y juzga la ventana del punto.
    const now = this.clock.now();

    // S3: el punto completo (forma + ventana) pasa por el parseador ÚNICO
    // del repo — el MISMO código de la alerta SOS (S1) — con la ventana de
    // la retención (30 días al pasado, la tolerancia de 60 s al futuro del
    // parseador): lo que ya venció se rechaza en vez de guardarse para que
    // la purga de S5 lo borre enseguida.
    const parsed = parseGeoPoint(
      command.body,
      now,
      LOCATION_POINT_MAX_AGE_MS,
    );
    if (!parsed.ok) throw invalidLocationError();

    // S3: la fábrica del slice arma el documento y el puerto lo agrega: dos
    // envíos son dos puntos — el rastreo es historia, no un update.
    const point = createLocationPoint({
      seniorId: senior.id,
      point: parsed.point,
      recordedAt: now,
    });
    const created = await this.locationPoints.create(point);
    // HU-028/S1: el punto del teléfono es TAMBIÉN el latido del dispositivo
    // — UNA escritura mueve `lastSeenAt` y limpia el aviso de silencio
    // pendiente (S3/D3). Va DESPUÉS de la del punto (S6: sólo un pedido que
    // ya salió bien escribe el latido) y NUNCA rompe la respuesta.
    if (this.deviceHeartbeat !== null) {
      try {
        await this.deviceHeartbeat.recordDeviceActivity(senior.id, now);
      } catch {
        // La marca del latido es secundaria: el punto ya quedó.
      }
    }
    return { location: created };
  }
}
