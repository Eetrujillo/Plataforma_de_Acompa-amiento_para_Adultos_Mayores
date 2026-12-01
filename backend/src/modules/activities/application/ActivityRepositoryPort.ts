import type { ActivityDocument, ActivityRecord } from '../domain/activity.ts';
import type { SeriesEditUpdate } from '../domain/seriesEdit.ts';

/**
 * HU-013 — puerto de persistencia del slice activities. La creación y su
 * repetición de HU-014, más lo que la edición de HU-015 necesita leer y
 * escribir. El listado es HU-018 y el borrado de una actividad entera HU-016:
 * adelantar cualquiera de los dos acá sería inventar su contrato.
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

  /**
   * HU-015/S14: la ocurrencia pedida, acotada al perfil. Devuelve `null` para
   * inexistente, mal formada y de otro perfil, sin distinguirlas: el caso de uso
   * responde un solo `404`.
   */
  findById(seniorId: string, activityId: string): Promise<ActivityRecord | null>;

  /**
   * HU-015/S9: todas las ocurrencias de una serie del perfil, en orden
   * cronológico. Es la consulta que el índice `{ seriesId, scheduledAt }` ya
   * sirve.
   */
  listSeries(seniorId: string, seriesId: string): Promise<readonly ActivityRecord[]>;

  /**
   * HU-015/S9: ejecuta el plan del dominio de una sola vez: actualiza en su
   * propio documento, inserta lo que falta y borra lo que sobra. Nunca reemplaza
   * un documento que todavía sirve, porque la marca de cumplimiento de HU-019
   * cuelga de él. Devuelve las ocurrencias que acaba de insertar, en orden: el
   * caso de uso las necesita para armar el sobre cuando el plan no actualizó
   * ninguna —una serie entera en el pasado, reprogramada hacia adelante—.
   */
  applySeriesEdit(write: SeriesEditWrite): Promise<readonly ActivityRecord[]>;
}

/** HU-015: lo que el plan del dominio se convierte antes de tocar la colección. */
export interface SeriesEditWrite {
  /** S9: cada una se actualiza EN SU documento, con el mismo `id`. */
  readonly updates: readonly SeriesEditUpdate[];
  /** S12: documentos nuevos, armados con la fábrica `createActivity`. */
  readonly insertions: readonly ActivityDocument[];
  /** S9/S11: ids de las ocurrencias editables que dejan de pertenecer a la serie. */
  readonly deletions: readonly string[];
  /** S7: el sello que fija el reloj del servidor, leído una sola vez por pedido. */
  readonly updatedAt: Date;
}
