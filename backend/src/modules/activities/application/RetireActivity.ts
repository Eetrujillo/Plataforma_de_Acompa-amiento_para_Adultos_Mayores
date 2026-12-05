/**
 * HU-016/T2 — caso de uso: retirar una actividad de la rutina (S3, S5-S10).
 *
 * Recibe el `seniorId` y el `activityId` del path y el `caregiverId` de la
 * SESIÓN, nunca del cuerpo, más un reloj inyectable. El orden es el del contrato
 * y ninguno de sus pasos escribe antes de tiempo:
 *
 *   1. PERFIL (S8): el puerto devuelve el perfil autorizado por vínculo `ACTIVE`,
 *      o nada → el mismo `404 SENIOR_NOT_FOUND` del slice, byte a byte igual al
 *      de la creación.
 *   2. ACTIVIDAD (S8): inexistente, mal formada o de otro perfil son el mismo
 *      `404 ACTIVITY_NOT_FOUND` de HU-015, sin distinguirlas.
 *   3. RELOJ (S5): UNA sola lectura por pedido. Es el `deletedAt` de todas las
 *      ocurrencias y la frontera de día al mismo tiempo.
 *   4. SERIE (S4/S10): `:activityId` puede ser cualquier ocurrencia; lo que se
 *      retira es la serie. La lectura excluye las retiradas, así que si el
 *      objetivo es una de ellas se agrega a mano para no perderlo de vista —y
 *      `planRetirement` lo descarta igual, porque su retiro ya está escrito (S7).
 *   5. PLAN (S3/S6): `planRetirement` decide qué ocurrencias se marcan: las de
 *      hoy en adelante, en el día local de su propio snapshot de zona. El pasado
 *      no se toca, y por eso lo retirado sigue siendo auditable.
 *   6. ESCRITURA (S5/S7): una sola escritura condicional. Sin ids no se escribe
 *      nada y la respuesta sigue siendo éxito —reintentar es otro `204`.
 *
 * Sin cuerpo de respuesta: el caso de uso devuelve `void` y el controlador
 * responde `204`. Ninguna ocurrencia pierde su documento y `status` no se mueve
 * (S5): las transiciones son de HU-017.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../../seniors/application/loadAccessibleSenior.ts';
import { planRetirement } from '../domain/retirement.ts';
import type { ActivityRecord } from '../domain/activity.ts';
import type { AccessibleSeniorPort } from './AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort } from './ActivityRepositoryPort.ts';
import { ACTIVITY_NOT_FOUND_MESSAGE } from './activityMessages.ts';

export interface RetireActivityCommand {
  /** El `:id` del path: el perfil al que cuelga la actividad. */
  readonly seniorId: string;
  /** El `:activityId` del path: cualquier ocurrencia de la serie. */
  readonly activityId: string;
  /** La sesión, nunca el cuerpo: es el `deletedBy` del retiro. */
  readonly caregiverId: string;
}

export class RetireActivity {
  private readonly activities: ActivityRepositoryPort;
  private readonly accessibleSeniors: AccessibleSeniorPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    activities: ActivityRepositoryPort;
    accessibleSeniors: AccessibleSeniorPort;
    clock: { now(): Date };
  }) {
    this.activities = deps.activities;
    this.accessibleSeniors = deps.accessibleSeniors;
    this.clock = deps.clock;
  }

  async execute(command: RetireActivityCommand): Promise<void> {
    const senior = await this.accessibleSeniors.findAccessibleSenior(
      command.seniorId,
      command.caregiverId,
    );
    if (senior === null) {
      throw new AppError(404, 'SENIOR_NOT_FOUND', SENIOR_NOT_FOUND_MESSAGE);
    }

    // S8: el perfil acota la búsqueda, así que la actividad de otro perfil es el
    // mismo `null` que una que no existe. Una ya retirada SÍ vuelve, a propósito:
    // es lo que permite que el reintento responda otro `204` (S7).
    const target = await this.activities.findById(senior.id, command.activityId);
    if (target === null) {
      throw new AppError(404, 'ACTIVITY_NOT_FOUND', ACTIVITY_NOT_FOUND_MESSAGE);
    }

    // S5/S6: una sola lectura del reloj. Es el `deletedAt` de la escritura y la
    // frontera de día del plan, así que no puede haber dos «ahora» en un pedido.
    const now = this.clock.now();

    // S4: la unidad que se retira es la serie. Una actividad suelta es su propia
    // serie de una, así que la lectura y el plan son los mismos.
    const current =
      target.seriesId === undefined
        ? [target]
        : await this.activities.listSeries(senior.id, target.seriesId);

    // S10: la lectura de la serie devuelve también las retiradas, así que el
    // objetivo ya viene en la lista; el merge queda como guarda por si alguna
    // lectura futura filtra, y el plan descarta las retiradas por `deletedAt`.
    const series: readonly ActivityRecord[] = current.some(
      (occurrence) => occurrence.id === target.id,
    )
      ? current
      : [target, ...current];

    const ids = planRetirement(series, now);
    // S7: sin nada que retirar no se escribe y la respuesta sigue siendo éxito:
    // el estado ya es el que el panel pidió.
    if (ids.length === 0) return;

    await this.activities.retire(ids, { deletedAt: now, deletedBy: command.caregiverId });
  }
}
