/**
 * HU-022/T3 — puerto de LECTURA de la agenda (S3, S5).
 *
 * El avance se deriva de las ocurrencias que la agenda sirve —APPROVED y no
 * retiradas, la MISMA definición de la rutina que HU-017 lee—, así que la
 * consulta va por el MISMO adaptador de `modules/seniors` que usa el slice
 * activities, sobre el índice `{ seniorId, status, scheduledAt }` y con el
 * filtro guardado de «aparece en la rutina». Declararlo angosto y propio (y no
 * importar el `ActivityRepositoryPort` de activities) es la misma regla que los
 * dos puertos de autorización: dos slices que necesitan lo mismo declaran el
 * mismo puerto y un solo adaptador lo cumple
 *
 * La forma de la ocurrencia es la del DOMINIO de activities —import de
 * dominio→dominio, la misma dirección y por el mismo motivo que
 * `todayInZone`/`isOmitted`: dos representaciones del mismo documento llevarían
 * a que rutina y avance agregaran cosas distintas—.
 *
 * Lo que NO se decide acá es QUÉ es «un día» ni «un rango»: la ventana llega
 * resuelta por el caso de uso con `dayWindow`, para que ningún repositorio
 * introduzca una segunda frontera.
 */
import type { ActivityRecord } from '../../activities/domain/activity.ts';

export interface RoutineReaderPort {
  /**
   * S3/S5: las ocurrencias del perfil en el intervalo SEMIABIERTO
   * `[from, to)` de instantes UTC, en orden cronológico. El filtro
   * `APPROVED` + retiradas ausente vive en el adaptador: es la definición
   * guardada de «aparece en la rutina».
   */
  listRoutine(
    seniorId: string,
    window: { readonly from: Date; readonly to: Date },
  ): Promise<readonly ActivityRecord[]>;
}
