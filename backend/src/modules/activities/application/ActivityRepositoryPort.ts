import type { ActivityDocument, ActivityRecord } from '../domain/activity.ts';
import type { DecisionWrite } from '../domain/approval.ts';
import type { CompletionDirection } from '../domain/completion.ts';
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
   * HU-015/S9: todas las ocurrencias de una serie del perfil, en orden
   * cronológico. Es la consulta que el índice `{ seriesId, scheduledAt }` ya
   * sirve.
   *
   * HU-016/S10: **devuelve también las retiradas**. Mirar o no las retiradas es
   * decisión del caso de uso: el plan de la edición las necesita para negarse con
   * `404`, y la rutina del día (HU-018) es la que filtra `deletedAt: null`.
   */
  listSeries(seniorId: string, seriesId: string): Promise<readonly ActivityRecord[]>;

  /**
   * HU-017/S14: la RUTINA del día: las ocurrencias del perfil que caen en el
   * intervalo semiabierto `[from, to)` —el día local ya resuelto por
   * `dayWindow`—, en orden cronológico.
   *
   * El filtro de estado y de retiro vive ACÁ a propósito: `status: 'APPROVED'` y
   * `deletedAt` ausente son la definición GUARDADA de «aparece en la rutina» —la
   * misma que la reapertura de S15 revierte al devolver la ocurrencia a
   * `PENDING_APPROVAL`—. Repetirla en cada lector dejaría dos definiciones del
   * mismo criterio; y `deletedAt` ausente, no `null`, es la forma en que el
   * retiro suave de HU-016 marca lo retirado.
   *
   * Lo que NO se decide acá es QUÉ es «un día»: la ventana llega resuelta desde
   * el dominio con la zona del perfil, para que un repositorio no pueda
   * introducir una segunda frontera de día.
   */
  listRoutine(
    seniorId: string,
    window: { readonly from: Date; readonly to: Date },
  ): Promise<readonly ActivityRecord[]>;

  /**
   * HU-017/S15: las ocurrencias DECIDIDAS del perfil —`APPROVED` o `REJECTED`—
   * que no están retiradas, en orden cronológico. Es la lectura que el plan de la
   * reapertura necesita cuando cambia el cuidador de confianza.
   *
   * Qué se reabre NO se decide acá: el repositorio devuelve lo decidido y el
   * dominio (`planApprovalReset`) elige los ids, con la frontera de día local de
   * cada ocurrencia. Filtrar en la consulta por fecha obligaría a repetir en
   * Mongo una regla que ya vive en el dominio, y a hacerlo con una sola zona.
   */
  listDecided(seniorId: string): Promise<readonly ActivityRecord[]>;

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

  /**
   * HU-017/S11: escribe la decisión sobre UNA ocurrencia, en una sola escritura
   * CONDICIONAL a que siga `PENDING_APPROVAL` y no esté retirada. Devuelve la
   * ocurrencia ya decidida, o `null` cuando el filtro no matcheó: alguien decidió
   * primero, o la retiraron, y esa escritura manda. Es lo que hace que dos
   * sesiones simultáneas no se pisen el registro de S4.
   *
   * Nunca toca otras ocurrencias de la serie (S13), ni `deletedAt`, ni `title`.
   */
  decide(write: ActivityDecisionWrite): Promise<ActivityRecord | null>;

  /**
   * T2/S5: la REGLA DE TRANSICIÓN al desasignar — UNA escritura condicional:
   * las ocurrencias `PENDING_APPROVAL`, no retiradas y creadas por
   * `fromCaregiverId` en el perfil pasan a nombre de `toFamiliarId`, con el
   * sello del reloj del pedido en `updatedAt`. Las `APPROVED` y las
   * `REJECTED` no matchean (la decisión es de la ocurrencia y el historial no
   * se reescribe) y una retirada tampoco. Es idempotente: repetirla sobre lo
   * ya movido no matchea nada y no escribe. Devuelve cuántas escribió.
   */
  reassignPendingAuthorship(write: {
    readonly seniorId: string;
    readonly fromCaregiverId: string;
    readonly toFamiliarId: string;
    readonly now: Date;
  }): Promise<number>;

  /**
   * HU-017/S15: reabre esas ocurrencias en UNA escritura: `status` vuelve a
   * `PENDING_APPROVAL`, se quitan `approvedBy` y `approvedAt` y se sella
   * `updatedAt` con el reloj del caso de uso.
   *
   * Es la ÚNICA escritura del slice que revierte una decisión —una decisión
   * tomada no se reescribe (S11): el camino de vuelta es el cambio de cuidador de
   * confianza, y llega por acá— y no borra nada (S5): los documentos quedan, con
   * su `deletedAt` si lo tenían. Un arreglo vacío no toca la colección, que es lo
   * que hace que reintentar la reasignación sea un no-op.
   */
  resetApproval(ids: readonly string[], write: { readonly updatedAt: Date }): Promise<void>;

  /**
   * HU-019/S1/S2/S5/S6: escribe —o borra— la MARCA DE CUMPLIMIENTO de UNA
   * ocurrencia, en una sola escritura CONDICIONAL a que siga `APPROVED`, no esté
   * retirada y, al confirmar, no tenga ya la marca; o, al deshacer, la tenga.
   *
   * Devuelve la ocurrencia ya escrita, o `null` cuando el filtro no matcheó:
   * alguien confirmó primero, la retiraron o dejó de estar aprobada, y esa
   * escritura manda. El `null` NO es un conflicto: el caso de uso relee y
   * responde por lo que ganó (S6).
   *
   * Confirmar sella `completedAt` y `updatedAt` con el MISMO instante del reloj
   * del caso de uso (S1); deshacer hace desaparecer `completedAt` —no lo deja en
   * `null`— y sella `updatedAt` (S2). Nunca toca `status` (S3), ni otras
   * ocurrencias de la serie, ni `title`, ni `deletedAt`.
   */
  writeCompletion(write: ActivityCompletionWrite): Promise<ActivityRecord | null>;
}

/**
 * HU-017: lo que se escribe en la ocurrencia decidida. El `seniorId` acota la
 * escritura al perfil autorizado, igual que `findById`, para que un id de otro
 * perfil no pueda decidirse por salto.
 */
export interface ActivityDecisionWrite extends DecisionWrite {
  readonly seniorId: string;
  readonly activityId: string;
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

/**
 * HU-019/S1/S6: lo que se escribe en la marca de UNA ocurrencia. `seniorId`
 * acota la escritura al perfil autorizado, igual que `findById`, para que un id
 * de otro perfil no pueda confirmarse por salto.
 */
export interface ActivityCompletionWrite {
  readonly seniorId: string;
  readonly activityId: string;
  /** S2/S8: la dirección de la marca —confirmar la escribe, deshacer la borra—. */
  readonly direction: CompletionDirection;
  /**
   * S1: el reloj del caso de uso, leído UNA sola vez: es el `completedAt` al
   * confirmar y el `updatedAt` en las dos direcciones.
   */
  readonly now: Date;
  /**
   * S9/HU-029: el instante del toque que el cliente mandó, ya validado por el
   * caso de uso (forma ISO-8601 con zona + ventana). Sólo llega en `CONFIRM`
   * y sólo entonces: la marca se escribe con SU hora y `updatedAt` sigue con
   * el reloj del servidor. Ausente ⇒ el comportamiento de HU-019 intacto.
   */
  readonly completedAt?: Date;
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
