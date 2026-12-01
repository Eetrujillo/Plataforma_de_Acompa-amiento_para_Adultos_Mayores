import type { ActivityDocument, ActivityRecord } from '../domain/activity.ts';
import type { SeriesEditUpdate } from '../domain/seriesEdit.ts';

/**
 * HU-013 — puerto de persistencia del slice activities. La creación y su
 * repetición de HU-014, más lo que la edición de HU-015 necesita leer y
 * escribir, y el retiro suave de HU-016. El listado es HU-018.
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
   *
   * HU-016/S7-S9: devuelve la ocurrencia **aunque esté retirada**. Es a
   * propósito y cada caso de uso decide qué hace con eso: el `DELETE` la
   * encuentra marcada y responde otro `204` sin tocar nada (S7), mientras que la
   * edición es la que responde `404` porque para la API una retirada ya no
   * existe (S9). Filtrar acá dejaría al `DELETE` sin forma de distinguir «no
   * existe» de «ya retirada» y lo obligaría a escribir un 404 en el reintento.
   */
  findById(seniorId: string, activityId: string): Promise<ActivityRecord | null>;

  /**
   * HU-015/S9: todas las ocurrencias EDITABLES de una serie del perfil, en orden
   * cronológico. Es la consulta que el índice `{ seriesId, scheduledAt }` ya
   * sirve.
   *
   * HU-016/S10: **excluye** las ocurrencias retiradas. Lo que se retiró no vuelve
   * por una edición: la reconciliación de HU-015 no las ve, así que nunca las
   * empareja ni las reescribe. Consecuencia útil para el retiro: sobre una serie
   * con ocurrencias retiradas, la lista puede no traer la pedida, y el caso de
   * uso la agrega a mano para no perder de vista su objetivo.
   */
  listSeries(seniorId: string, seriesId: string): Promise<readonly ActivityRecord[]>;

  /**
   * HU-016/S5/S7: escribe el retiro de esos documentos UNA sola vez: les pone
   * `deletedAt` y `deletedBy` y no reescribe el de una ocurrencia que ya lo
   * tenía. Un arreglo vacío no toca la colección, que es lo que hace que un
   * reintento —o una serie entera en el pasado— sea un `204` sin efectos
   * nuevos.
   */
  retire(ids: readonly string[], retirement: ActivityRetirement): Promise<void>;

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

/**
 * HU-016/S5: lo que se escribe en cada ocurrencia retirada. El instante es el
 * del reloj del servidor, leído una sola vez por pedido, y el autor sale de la
 * sesión —nunca del cuerpo—.
 */
export interface ActivityRetirement {
  readonly deletedAt: Date;
  readonly deletedBy: string;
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
