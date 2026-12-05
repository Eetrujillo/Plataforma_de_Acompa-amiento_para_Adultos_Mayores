/**
 * HU-024/T3 — caso de uso: la lectura mínima de la alerta abierta (S5).
 *
 * La única lectura que HU-026 va a consumir: la alerta abierta del perfil, o
 * `null` cuando no la hay — «este adulto no tiene una emergencia activa» es un
 * estado normal, no un error, así que el sobre es `{ alert: null }` y no un
 * `404`.
 *
 *   1. AUTORIDAD (S5): el puerto de RELACIÓN, como en el resto de las
 *      lecturas. Las TRES relaciones leen — el adulto mayor y toda la red de
 *      cuidadores, porque atender una emergencia exige verla — y `relation` no
 *      se consulta. Un perfil ajeno, inexistente, mal formado o el de una
 *      sesión `SENIOR` que no es la suya es el MISMO `404 SENIOR_NOT_FOUND`
 *      del slice, byte a byte.
 *   2. LECTURA (S5): `findOpen`, la consulta exacta del índice
 *      `{ seniorId, status, activatedAt: -1 }` — la `ACTIVE` del perfil, la
 *      más reciente primero.
 *
 * S8: la lectura no escribe nada. Sin canal realtime todavía (D2), esta
 * lectura es la fuente del panel: la descubre consultando, no recibiendo.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import type { SosAlertRecord } from '../domain/sosAlert.ts';
import type { SeniorActorPort } from './SeniorActorPort.ts';
import type { SosAlertRepositoryPort } from './SosAlertRepositoryPort.ts';

export interface GetOpenSosCommand {
  /** El `:id` del path: el perfil cuya alerta abierta se lee. */
  readonly seniorId: string;
  /** La sesión, nunca el cuerpo: id y rol del actor. */
  readonly actorId: string;
  /** S5: `CAREGIVER` o `SENIOR`; el puerto resuelve qué relación tiene. */
  readonly actorRole: string;
}

/** S5: el sobre `{ alert | null }` del contrato. */
export interface GetOpenSosResult {
  readonly alert: SosAlertRecord | null;
}

export class GetOpenSos {
  private readonly sosAlerts: SosAlertRepositoryPort;
  private readonly seniorActors: SeniorActorPort;

  constructor(deps: {
    sosAlerts: SosAlertRepositoryPort;
    seniorActors: SeniorActorPort;
  }) {
    this.sosAlerts = deps.sosAlerts;
    this.seniorActors = deps.seniorActors;
  }

  async execute(command: GetOpenSosCommand): Promise<GetOpenSosResult> {
    // S5: la autoridad es la de RELACIÓN, la misma del resto de las lecturas.
    // Las TRES relaciones leen; `null` es ajeno, inexistente, mal formado o
    // la sesión de otro perfil.
    const senior = await this.seniorActors.resolveSeniorActor(command.seniorId, {
      id: command.actorId,
      role: command.actorRole,
    });
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S5: la lectura es UNA, la del índice; «sin emergencia» es `null`, no un
    // error. Nada se escribe.
    return { alert: await this.sosAlerts.findOpen(senior.id) };
  }
}
