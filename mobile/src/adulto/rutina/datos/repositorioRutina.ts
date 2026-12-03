import type { AxiosInstance } from 'axios';
import type { Actividad, RespuestaRutina } from '../dominio/Actividad';

/**
 * Puerto de lectura y de escritura del cumplimiento de la rutina. Las lecturas
 * van contra `GET /api/seniors/:id/activities` con sesión de rol SENIOR; sin
 * `?date` el servidor resuelve «el hoy del perfil» en su timezone, así que el
 * cliente no manda fecha y no adivina el día (RG-5).
 *
 * La escritura es el sub-recurso de cumplimiento
 * (docs/activities-api.md, "Confirmar el cumplimiento"): `PUT …/completion`
 * confirma y `DELETE …/completion` deshace; las dos responden `200 {
 * activity }` y son idempotentes. El cuerpo es `{}` — la ruta no define
 * campos, y mandar `completedAt` o `status` es `400 INVALID_BODY` (S5).
 */
export interface RepositorioRutina {
  obtenerDelDia(): Promise<RespuestaRutina>;
  /** Confirma el cumplimiento: la marca la sella el servidor (S3). */
  confirmarCumplimiento(actividadId: string): Promise<Actividad>;
  /** Deshace el cumplimiento: la ocurrencia vuelve sin marca. */
  deshacerCumplimiento(actividadId: string): Promise<Actividad>;
}

export class RespuestaFueraDeContrato extends Error {
  constructor() {
    super('la respuesta de la rutina no tiene la forma del contrato');
    this.name = 'RespuestaFueraDeContrato';
  }
}

function esActividad(valor: unknown): valor is Actividad {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const posible = valor as Record<string, unknown>;
  return (
    typeof posible.id === 'string' &&
    typeof posible.title === 'string' &&
    typeof posible.scheduledAt === 'string' &&
    typeof posible.timezone === 'string' &&
    typeof posible.status === 'string' &&
    // La marca es del servidor: llega si está, y si no está, no llega (S7).
    (posible.completedAt === undefined || typeof posible.completedAt === 'string')
  );
}

function aRespuesta(cuerpo: unknown): RespuestaRutina {
  if (typeof cuerpo !== 'object' || cuerpo === null) {
    throw new RespuestaFueraDeContrato();
  }
  const sobre = cuerpo as { date?: unknown; activities?: unknown };
  if (typeof sobre.date !== 'string' || !Array.isArray(sobre.activities)) {
    throw new RespuestaFueraDeContrato();
  }
  const activities = sobre.activities.filter(esActividad);
  return { date: sobre.date, activities };
}

export function crearRepositorioRutina(
  cliente: AxiosInstance,
  seniorId: string,
): RepositorioRutina {
  const ruta = (actividadId: string): string =>
    `/api/seniors/${seniorId}/activities/${actividadId}/completion`;

  return {
    async obtenerDelDia() {
      const { data } = await cliente.get<unknown>(`/api/seniors/${seniorId}/activities`);
      return aRespuesta(data);
    },

    /**
     * El cuerpo es `{}` y nada más: el put de esta ruta no define campos, y
     * `completedAt` o `status` viajando serían un 400 (S5). La actividad que
     * vuelve trae la hora sellada por el servidor (S3).
     */
    async confirmarCumplimiento(actividadId) {
      const { data } = await cliente.put<unknown>(ruta(actividadId), {});
      return aActividad(data);
    },

    async deshacerCumplimiento(actividadId) {
      const { data } = await cliente.delete<unknown>(ruta(actividadId));
      return aActividad(data);
    },
  };
}

/**
 * El sobre del write es `{ activity: … }` en las dos respuestas — la
 * ocurrencia no deja la API ni al deshacer (docs/activities-api.md). Una
 * respuesta que no llega completa es un error, no una ocurrencia inventada.
 */
function aActividad(cuerpo: unknown): Actividad {
  if (typeof cuerpo !== 'object' || cuerpo === null) {
    throw new RespuestaFueraDeContrato();
  }
  const sobre = (cuerpo as { activity?: unknown }).activity;
  if (!esActividad(sobre)) {
    throw new RespuestaFueraDeContrato();
  }
  return sobre;
}
