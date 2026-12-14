/**
 * Puerto de actividades del familiar (P17/P18/P19 · HU-013/HU-014/HU-015/
 * HU-016/HU-017 y la rutina compartida de HU-018). Los contratos congelados
 * son `docs/activities-api.md`: la rutina de un día local, la creación con
 * su `repeat` y sus `warnings`, la edición de la serie, el retiro suave y
 * la decisión de una ocurrencia (aprobar/rechazar).
 * Las pantallas hablan con este puerto; el adaptador HTTP vive en
 * `actividadesApi.ts` y los dobles de los tests no tocan axios.
 */

/**
 * La actividad en JSON son los NUEVE campos del contrato más los aditivos
 * de HU-017/HU-019: `seriesId` y `repeat` nunca viajan (son persistencia),
 * y `approvedBy`/`approvedAt`/`completedAt` sólo aparecen cuando existen —
 * un campo que no existe no llega `null`.
 */
export type EstadoDeActividad = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';


export interface Actividad {
  id: string;
  seniorId: string;
  title: string;
  /** El instante UTC que el SERVIDOR resolvió con la zona del perfil. */
  scheduledAt: string;
  /** El snapshot del `timezone` del perfil al crear: no se recalcula. */
  timezone: string;
  status: EstadoDeActividad;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  completedAt?: string;
}

/** Los avisos de HU-013/HU-014 llegan tal cual: nada se re-escribe (RG-2). */
export interface AvisoDelContrato {
  code: string;
  message: string;
}

/**
 * La regla de repetición con la forma del contrato: `ONCE` sin acompañantes;
 * `DAILY`/`WEEKLY` con EXACTAMENTE uno de `endsAt` o `maxOccurrences`, y en
 * `WEEKLY` los días ISO 1..7 únicos. La forma exacta la valida el dominio
 * (`validar.ts`, la MISMA regla) y decide el servidor.
 */
export interface RepeatDeActividad {
  type: 'ONCE' | 'DAILY' | 'WEEKLY';
  daysOfWeek?: number[];
  endsAt?: string;
  maxOccurrences?: number;
}

export interface CuerpoDeCreacion {
  title: string;
  /** Hora de PARED `YYYY-MM-DDTHH:mm` SIN zona (RG-5). */
  localDateTime: string;
  repeat?: RepeatDeActividad;
}

/** El PATCH es parcial y de al menos un campo: un cuerpo vacío es un 400. */
export interface CuerpoDeEdicion {
  title?: string;
  localDateTime?: string;
  repeat?: RepeatDeActividad;
}

/**
 * El sobre del slice: sin serie es `{ activity, warnings }` y con serie
 * agrega `occurrences` (todas, en orden, con la primera incluida). Un
 * campo ausente del sobre no aparece; `warnings` es SIEMPRE un arreglo.
 */
export interface SobreDeActividad {
  activity: Actividad;
  occurrences?: Actividad[];
  warnings: AvisoDelContrato[];
}

/** La rutina de un día local: `APPROVED` y no retiradas, ordenadas por hora. */
export interface RutinaDelDia {
  date: string;
  activities: Actividad[];
}

/**
 * La decisión de HU-017: la enumeración cerrada del contrato. El signo
 * viaja tal cual; cualquier otro valor sería `400 INVALID_DECISION`.
 */
export type DecisionDeAprobacion = 'APPROVED' | 'REJECTED';

/**
 * El sobre de la decisión: el de la creación SIN `warnings` y SIN
 * `occurrences` — la decisión no habla del pedido, habla de LA ocurrencia
 * que el `:activityId` del path señala (S1).
 */
export interface SobreDeDecision {
  activity: Actividad;
}

export interface PuertoActividades {
  /**
   * GET /api/seniors/:id/activities sin `?date`: el HOD del perfil lo dice
   * el servidor (a las 21:00 de Bogotá el día del adulto mayor no es el que
   * dice el reloj del servidor) y llega como `date` del sobre. RG-5.
   */
  listarRutina(seniorId: string): Promise<RutinaDelDia>;
  /** POST · HU-013/HU-014: 201 con `warnings` (la fecha pasada AVISA, no rechaza). */
  crear(seniorId: string, cuerpo: CuerpoDeCreacion): Promise<SobreDeActividad>;
  /** PATCH · HU-015: reescribe la serie de hoy en adelante; el pasado no se toca. */
  editar(seniorId: string, activityId: string, parche: CuerpoDeEdicion): Promise<SobreDeActividad>;
  /** DELETE · HU-016: 204 sin cuerpo; el reintento es otro 204 sin efectos nuevos. */
  retirar(seniorId: string, activityId: string): Promise<void>;
  /**
   * PUT …/approval · HU-017: decide UNA ocurrencia —la del path— con la
   * decisión; no arrastra a la serie (S3). El servidor escribe
   * `approvedBy`/`approvedAt`, no se deshace y sólo se decide lo que está
   * `PENDING_APPROVAL`. Repetir el MISMO signo es otro `200` idempotente
   * (S4); el signo contrario es `409 ACTIVITY_ALREADY_DECIDED` y lo
   * retirado es `404`.
   * RG-2: el `403 NOT_TRUSTED_CAREGIVER` sube tal cual, con SU código y SU
   * mensaje claro del servidor — el cliente no lo re-escribe.
   */
  decidir(
    seniorId: string,
    activityId: string,
    decision: DecisionDeAprobacion,
  ): Promise<SobreDeDecision>;
}
