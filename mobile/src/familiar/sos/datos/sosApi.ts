import type { AxiosInstance } from 'axios';
import type { PuertoSos, SobreDeAlerta } from './puertoSos';

/**
 * Adaptador HTTP del puerto SOS contra las rutas congeladas de
 * `docs/sos-api.md` (HU-024 lectura + HU-026 «Atendida»), en el estilo de
 * `compartido/bitacora/bitacoraApi.ts`.
 *
 * RG-2: el cliente no interpreta ni re-escribe — `{ alert: null }` y el
 * sobre de la alerta suben tal cual, y el `404 SENIOR_NOT_FOUND` uniforme
 * llega como `ErrorDelContrato` con SU mensaje: un perfil que no es de la
 * red de uno es «no encontrado», nunca «sin permiso» (S5).
 */
export function crearSos(cliente: AxiosInstance): PuertoSos {
  return {
    async leerAbierta(seniorId: string): Promise<SobreDeAlerta> {
      // No hay ruta de historial: la pantalla nunca promete una lista de
      // alertas pasadas — el módulo sólo sirve LA abierta (S1).
      const respuesta = await cliente.get<SobreDeAlerta>(`/api/seniors/${seniorId}/sos`);
      return respuesta.data;
    },

    async atender(seniorId: string): Promise<SobreDeAlerta> {
      // S4: POST SIN cuerpo — ni un campo. `attendedBy` y `attendedAt` los
      // pone el servidor con la sesión y su reloj; mandar cualquier campo,
      // un `attendedAt` incluido, es `400 INVALID_BODY`. El cuerpo vacío es
      // la norma del contrato.
      const respuesta = await cliente.post<SobreDeAlerta>(
        `/api/seniors/${seniorId}/sos/attend`,
      );
      return respuesta.data;
    },
  };
}

export type { PuertoSos, SobreDeAlerta };
