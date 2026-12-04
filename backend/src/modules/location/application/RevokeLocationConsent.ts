/**
 * HU-027/T3 — caso de uso: revocar el consentimiento de ubicación (S4, C6).
 *
 * El orden no escribe antes de tiempo:
 *
 *   1. AUTORIDAD (S4 = la MISMA del punto, S3): el puerto de RELACIÓN del
 *      slice. `null` es ajeno, inexistente o mal formado: el MISMO `404
 *      SENIOR_NOT_FOUND` del slice, sin `details`. Sólo `SENIOR_SELF`
 *      revoca: el consentimiento es del adulto y el dato es SUYO — un
 *      familiar vinculado recibe `403 LOCATION_SENIOR_ONLY` SIN escribir ni
 *      borrar. La ruta no lleva cuerpo y el caso de uso no lo mira: nada
 *      del pedido decide este acto.
 *   2. RELOJ (S4): UNA sola lectura, después de la autoridad — el instante
 *      del `revokedAt`.
 *   3. ESTADO: leer antes de actuar, para las dos idempotencias:
 *      - revocado ya: responde lo mismo SIN escribir ni RE-borrar puntos;
 *      - nunca otorgado: no hay acto que refechar ni dato que borrar —
 *        responde la pareja `null`/`null` sin escribir.
 *   4. DATOS (S4/C6): borrar los puntos de seguimiento del perfil va
 *      PRIMERO — la finalidad consentida desaparece y Ley 1581 no admite
 *      conservar el dato sin ella. Va por el puerto del slice (corte POR
 *      PERFIL, que NO es el corte por fecha de la purga S5) y JAMÁS toca el
 *      vínculo, las actividades, la bitácora ni la alerta — el `location` de
 *      un SOS no es un punto de seguimiento (C8). Si el proceso muere entre
 *      las dos escrituras, el estado intermedio es seguro: sin puntos
 *      (que ninguna ruta vuelve a crear sin consentimiento) y consentimiento
 *      aún vigente que un reintento de `DELETE` cierra.
 *   5. ESCRITURA (S4): el puerto fija `revokedAt` y conserva el
 *      `grantedAt` — el momento del consentimiento es historia. Responde
 *      `{ locationConsent }` con la pareja de instantes guardada.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import type { LocationConsent, LocationConsentPort } from './LocationConsentPort.ts';
import type { LocationPointRepositoryPort } from './LocationPointRepositoryPort.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import { locationSeniorOnlyError } from './locationMessages.ts';

export interface RevokeLocationConsentCommand {
  /** El `:id` del path: el perfil del adulto mayor que revoca. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S3/S4: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación hay. */
  readonly actorRole: string;
}

/** S4: el sobre de la respuesta. */
export interface RevokeLocationConsentResult {
  readonly locationConsent: LocationConsent;
}

/** La pareja vacía: nunca hubo consentimiento (S4), no se inventa revocación. */
const NOTHING_TO_REVOKE: LocationConsent = { grantedAt: null, revokedAt: null };

export class RevokeLocationConsent {
  private readonly consents: LocationConsentPort;
  /** HU-027/S4: los puntos del perfil, en el corte POR PERFIL de la revocación. */
  private readonly locationPoints: LocationPointRepositoryPort;
  private readonly seniorActors: SeniorActorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    consents: LocationConsentPort;
    locationPoints: LocationPointRepositoryPort;
    seniorActors: SeniorActorPort;
    clock: { now(): Date };
  }) {
    this.consents = deps.consents;
    this.locationPoints = deps.locationPoints;
    this.seniorActors = deps.seniorActors;
    this.clock = deps.clock;
  }

  async execute(command: RevokeLocationConsentCommand): Promise<RevokeLocationConsentResult> {
    // S4: la MISMA autoridad fina del punto (S3) — el 404 uniforme y el 403
    // del vinculado, con nada escrito ni borrado por un 403.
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

    // S4: leer antes de actuar sostiene las DOS idempotencias — ni la
    // revocación repetida refechan ni el «nunca otorgado» inventa estado.
    const current = await this.consents.findConsent(senior.id);
    if (current === null || current.grantedAt === null) {
      return { locationConsent: NOTHING_TO_REVOKE };
    }
    if (current.revokedAt !== null) {
      return { locationConsent: current };
    }

    // S4/C6: los puntos salen PRIMERO (persistencia sin la finalidad que la
    // ley exige), en el corte por perfil del puerto; lo demás queda intacto.
    await this.locationPoints.deletePointsOfSenior(senior.id);

    // S4: la escritura conserva `grantedAt` (historia) y fija `revokedAt`.
    const revoked = await this.consents.revoke(senior.id, now);
    return { locationConsent: revoked };
  }
}
