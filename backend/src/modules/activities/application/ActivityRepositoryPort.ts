import type { ActivityDocument, ActivityRecord } from '../domain/activity.ts';

/**
 * HU-013 — puerto de persistencia del slice activities. Sólo la creación: el
 * listado es HU-018, la edición HU-015 y el borrado HU-016, así que adelantar
 * cualquiera de las tres acá sería inventar su contrato.
 */
export interface ActivityRepositoryPort {
  /**
   * S14: escribe la actividad que armó `createActivity` —ya con el título
   * normalizado, el instante UTC, el snapshot de la zona y el estado de
   * nacimiento— y devuelve la forma persistida con su id.
   */
  create(activity: ActivityDocument): Promise<ActivityRecord>;

  /**
   * HU-014/S12: escribe la serie completa en un solo paso y devuelve las
   * ocurrencias EN EL ORDEN en que se pidieron —el de `expandOccurrences`, que
   * es cronológico—. El caso de uso arma cada documento con la misma fábrica
   * que el alta suelta, así que todas nacen con el mismo estado, el mismo
   * `seriesId` y el mismo sello de tiempo.
   */
  createMany(activities: readonly ActivityDocument[]): Promise<readonly ActivityRecord[]>;
}
