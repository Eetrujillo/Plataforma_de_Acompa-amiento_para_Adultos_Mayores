/**
 * HU-027/T3 — caso de uso: otorgar el consentimiento de ubicación (S4, C4).
 *
 * Recibe el `seniorId` del path y el ACTOR de la sesión —id y rol, nunca del
 * cuerpo— y el cuerpo crudo (que tiene que quedar VACÍO). El orden no
 * escribe antes de tiempo:
 *
 *   1. FORMA del cuerpo: el pedido no define NINGÚN campo — el cuerpo entero
 *      vacío. Un campo que el contrato no define es `400 INVALID_BODY` con
 *      `details.field`: un `grantedAt` del cliente haría creer que él elige
 *      el instante del acto, cuando el MOMENTO del consentimiento lo fija el
 *      servidor con su reloj (Ley 1581: la evidencia es del que la guarda).
 *      Un cuerpo que no es objeto va SIN `details` (mismo criterio del punto).
 *   2. AUTORIDAD (S4 = la MISMA del punto, S3): el puerto de RELACIÓN del
 *      slice. `null` es ajeno, inexistente o mal formado: el MISMO `404
 *      SENIOR_NOT_FOUND` del slice, sin `details`. Sólo `SENIOR_SELF`
 *      otorga: el consentimiento es del adulto y el dato es SUYO — un
 *      familiar vinculado recibe `403 LOCATION_SENIOR_ONLY` SIN escribir.
 *   3. RELOJ (S4): UNA sola lectura, después de la autoridad — el instante
 *      del `grantedAt`.
 *   4. IDEMPOTENCIA (S4): leer antes de escribir. Si el consentimiento ya
 *      está otorgado y no revocado, el caso de uso DEVUELVE el leído y no
 *      escribe — el momento del consentimiento es historia y no se
 *      reescribe: dos `POST` no refechan la prueba de Ley 1581.
 *   5. ESCRITURA (S4): el puerto fija `grantedAt` nuevo y limpia
 *      `revokedAt` — un reotorgamiento tras una revocación es un acto NUEVO,
 *      no un parche del anterior. Responde el estado guardado.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import type { LocationConsent, LocationConsentPort } from './LocationConsentPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import {
  invalidBodyError,
  locationSeniorOnlyError,
} from './locationMessages.ts';

export interface GrantLocationConsentCommand {
  /** El `:id` del path: el perfil del adulto mayor que consiente. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S3/S4: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación hay. */
  readonly actorRole: string;
  /** El cuerpo crudo del pedido: tiene que quedar VACÍO. */
  readonly body: unknown;
}

/** S4: el sobre de la respuesta. */
export interface GrantLocationConsentResult {
  readonly locationConsent: LocationConsent;
}

/** S4: la forma del cuerpo vacío, en un solo lugar. */
function requestShape(body: unknown): void {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw invalidBodyError();
  }
  const keys = Object.keys(body as Record<string, unknown>);
  if (keys.length === 0) return;
  // S4: cualquier campo —uno solo alcanza— es un pedido que el contrato
  // no define, con el campo marcado para que el cliente sepa cuál sobra.
  throw invalidBodyError(keys[0]);
}

export class GrantLocationConsent {
  private readonly consents: LocationConsentPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    consents: LocationConsentPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.consents = deps.consents;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: GrantLocationConsentCommand): Promise<GrantLocationConsentResult> {
    requestShape(command.body);

    // S4: la MISMA autoridad fina del punto (S3) — el 404 uniforme y el 403
    // del vinculado, con nada escrito por un 403.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }
    if (senior.relation !== 'SENIOR_SELF') {
      throw locationSeniorOnlyError();
    }

    // S4: UNA sola lectura del reloj, después de la autoridad.
    const now = this.clock.now();

    // S4: idempotencia por LECTURA — un consentimiento ya vigente conserva
    // su `grantedAt` original y no toca la base.
    const current = await this.consents.findConsent(senior.id);
    if (current !== null && current.grantedAt !== null && current.revokedAt === null) {
      return { locationConsent: current };
    }

    // S4: el otorgamiento escribe el acto completo; el instante es del
    // reloj del servidor, del pedido que cruzó la autoridad.
    const granted = await this.consents.grant(senior.id, now);
    return { locationConsent: granted };
  }
}
