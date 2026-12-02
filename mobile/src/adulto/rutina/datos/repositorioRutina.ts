import type { AxiosInstance } from 'axios';
import type { Actividad, RespuestaRutina } from '../dominio/Actividad';

/**
 * Puerto de lectura de la rutina. El contrato congelado es
 * `GET /api/seniors/:id/activities` con sesión de rol SENIOR; sin `?date` el
 * servidor resuelve «el hoy del perfil» en su timezone, así que el cliente no
 * manda fecha y no adivina el día (RG-5).
 */
export interface RepositorioRutina {
  obtenerDelDia(): Promise<RespuestaRutina>;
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
    typeof posible.status === 'string'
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
  return {
    async obtenerDelDia() {
      const { data } = await cliente.get<unknown>(`/api/seniors/${seniorId}/activities`);
      return aRespuesta(data);
    },
  };
}
