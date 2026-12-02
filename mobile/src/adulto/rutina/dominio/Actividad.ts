/**
 * Una ocurrencia tal como la devuelve el contrato congelado
 * (docs/activities-api.md, "La rutina del día"): nueve campos, ni uno más.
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
}

/** El sobre es `{ date, activities }`: el día que el servidor devolvió. */
export interface RespuestaRutina {
  date: string;
  activities: Actividad[];
}
