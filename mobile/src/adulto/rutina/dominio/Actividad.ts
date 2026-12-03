/**
 * Una ocurrencia tal como la devuelve el contrato congelado
 * (docs/activities-api.md, "La rutina del día" y "Confirmar el cumplimiento"):
 * nueve campos base, más los que la decisión y la marca del servidor agregan.
 */
export type EstatusOcurrencia = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface Actividad {
  id: string;
  seniorId: string;
  title: string;
  /** ISO 8601 en UTC. La hora se muestra en el `timezone` del perfil (RG-5). */
  scheduledAt: string;
  timezone: string;
  status: EstatusOcurrencia;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  /**
   * La marca del servidor (docs/activities-api.md, "Confirmar el
   * cumplimiento"): ISO-8601 UTC, sellada por el instante que llegó el PUT —
   * nunca una hora elegida por el cliente (S3). Su clave sólo existe cuando
   * la marca está; deshacer la quita, sin dejar `null`.
   */
  completedAt?: string;
}

/** El sobre es `{ date, activities }`: el día que el servidor devolvió. */
export interface RespuestaRutina {
  date: string;
  activities: Actividad[];
}
