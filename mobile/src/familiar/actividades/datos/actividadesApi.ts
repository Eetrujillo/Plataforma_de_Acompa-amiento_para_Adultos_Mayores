import type { AxiosInstance } from 'axios';
import type {
  Actividad,
  CuerpoDeCreacion,
  CuerpoDeEdicion,
  DecisionDeAprobacion,
  PuertoActividades,
  RutinaDelDia,
  SobreDeActividad,
  SobreDeDecision,
} from './puertoActividades';

/**
 * Adaptador HTTP del puerto de actividades (P17/P18/P19): el axios del
 * cliente compartido contra las rutas congeladas de `docs/activities-api.md`
 * (HU-013/HU-014, HU-015, el retiro de HU-016, la decisión de HU-017 y la
 * rutina de HU-018 que comparten las dos apps).
 *
 * RG-2: el cliente no interpreta ni re-escribe — los errores del sobre suben
 * tal cual como `ErrorDelContrato`, incluidos el `400 INVALID_*` con SU
 * `details.field`, el `404` uniforme del slice y el `409` su mensaje; RG-5:
 * la hora viaja como PARED sin zona y el `?date` de la rutina no lo inventa
 * el cliente — su ausencia le dice al servidor «hoy del perfil».
 */
export function crearActividades(cliente: AxiosInstance): PuertoActividades {
  return {
    async listarRutina(seniorId: string): Promise<RutinaDelDia> {
      // Sin `?date`: el hoy del perfil lo resuelve el servidor en SU zona.
      const respuesta = await cliente.get<RutinaDelDia>(`/api/seniors/${seniorId}/activities`);
      return respuesta.data;
    },

    async crear(seniorId: string, cuerpo: CuerpoDeCreacion): Promise<SobreDeActividad> {
      const respuesta = await cliente.post<SobreDeActividad>(
        `/api/seniors/${seniorId}/activities`,
        cuerpo,
      );
      return sobreDe(respuesta.data);
    },

    async editar(
      seniorId: string,
      activityId: string,
      parche: CuerpoDeEdicion,
    ): Promise<SobreDeActividad> {
      const respuesta = await cliente.patch<SobreDeActividad>(
        `/api/seniors/${seniorId}/activities/${activityId}`,
        parche,
      );
      return sobreDe(respuesta.data);
    },

    async retirar(seniorId: string, activityId: string): Promise<void> {
      // 204 No Content: el retiro Suave marca `deletedAt`/`deletedBy` y no
      // destruye nada; el reintento es otro `204` sin efectos nuevos y el
      // cuerpo no existe en ninguno de los dos.
      await cliente.delete(`/api/seniors/${seniorId}/activities/${activityId}`);
    },

    async decidir(
      seniorId: string,
      activityId: string,
      decision: DecisionDeAprobacion,
    ): Promise<SobreDeDecision> {
      // El cuerpo es EXACTAMENTE `{ decision }`: cualquier otro campo es
      // `400 INVALID_BODY` y un valor fuera de la enumeración es `400
      // INVALID_DECISION` (S1). El PUT es idempotente: repetir el mismo
      // signo es otro `200` con el mismo cuerpo y sin escribir nada (S4);
      // el signo contrario sube tal cual como `409
      // ACTIVITY_ALREADY_DECIDED` (RG-2) y lo retirado como `404`. El
      // `approvedBy` lo saca el servidor de la SESIÓN, nunca del cuerpo.
      const respuesta = await cliente.put<SobreDeDecision>(
        `/api/seniors/${seniorId}/activities/${activityId}/approval`,
        { decision },
      );
      return respuesta.data;
    },
  };
}

/**
 * El sobre de una única vez NO tiene `occurrences`; el de una serie sí.
 * Tal como llega: nada se inventa ni se reordena (RG-2).
 */
function sobreDe(data: SobreDeActividad): SobreDeActividad {
  if (data.occurrences === undefined) {
    return { activity: data.activity, warnings: data.warnings };
  }
  return data;
}

export type { PuertoActividades };
