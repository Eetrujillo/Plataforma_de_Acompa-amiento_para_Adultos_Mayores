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
 *      // HU-027/S4 (T3): el consentimiento bloquea este endpoint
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
import type { LocationPointRepositoryPort } from './LocationPointRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { invalidBodyError, locationSeniorOnlyError } from './locationMessages.ts';

/**
 * S3: la ventana de la retención. 60 segundos al FUTURO (la tolerancia del
 * validador) y 30 días al PASADO: es el MISMO plazo de la purga de S5, de
 * modo que un punto que se acepte siempre sobreviva su primer corte y la
 * purga jamás borre enseguida lo que acabamos de guardar.
 */
const LOCATION_POINT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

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

    // HU-027/S4 (T3): el consentimiento bloquea este endpoint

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
    return { location: created };
  }
}
