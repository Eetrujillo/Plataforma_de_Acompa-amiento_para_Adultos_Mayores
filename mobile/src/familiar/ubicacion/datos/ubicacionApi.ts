import type { AxiosInstance } from 'axios';
import type { DiaDeUbicacion, PuertoUbicacion } from './puertoUbicacion';

/**
 * Adaptador HTTP del puerto de la ubicación contra la ruta congelada de
 * `docs/location-api.md` (HU-027 lectura), en el estilo de
 * `compartido/bitacora/bitacoraApi.ts`.
 *
 * RG-2: el cliente no interpreta ni re-escribe — el sobre `{ date, points }`
 * sube TAL CUAL, con los puntos en el orden que el SERVIDOR decidió
 * (ascendentes por `capturedAt`): reordenarlos acá sería que el cliente
 * cuente una historia distinta de la que el servidor guardó. Los errores del
 * contrato — el `404 SENIOR_NOT_FOUND` uniforme, el `401` — llegan como
 * `ErrorDelContrato` con SU mensaje: un perfil que no es de la red de uno es
 * «no encontrado», nunca «sin permiso».
 */
export function crearUbicacion(cliente: AxiosInstance): PuertoUbicacion {
  return {
    async leerPuntos(seniorId: string, dia?: string): Promise<DiaDeUbicacion> {
      const ruta = `/api/seniors/${seniorId}/location`;
      // Sin día NO se manda el parámetro: su ausencia es la instrucción
      // «el hoy del perfil», que sólo el servidor sabe resolver (RG-5) —
      // el cliente no inventa un hoy con el reloj del teléfono.
      const respuesta = await cliente.get<DiaDeUbicacion>(
        dia === undefined ? ruta : `${ruta}?date=${dia}`,
      );
      return respuesta.data;
    },
  };
}

export type { PuertoUbicacion, DiaDeUbicacion, PuntoDeUbicacion } from './puertoUbicacion';
