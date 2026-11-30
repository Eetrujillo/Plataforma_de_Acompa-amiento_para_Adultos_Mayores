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
}
