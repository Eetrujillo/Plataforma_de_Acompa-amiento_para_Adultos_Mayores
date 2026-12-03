import type { AxiosInstance } from 'axios';
import { SobreFueraDeContrato, alertaDelSobre, type AlertaSos } from '../dominio/alerta';

/**
 * Puerto del SOS: lo que la pantalla necesita, nada más. El adaptador real
 * (Axios) se pide por fábrica — vive en la composición, nunca dentro de la
 * interfaz —.
 */
export interface PuertoSos {
  /**
   * S6: el cuerpo es `{ activatedAt }` o `{}` y NADA más — `status`,
   * `reportedAt`, `id` o `location` viajando serían un `400 INVALID_BODY`
   * (docs/sos-api.md). El instante es del toque, capturado una vez (S4).
   */
  activar(activatedAt?: string): Promise<AlertaSos>;
  /** S9: la lectura mínima. `null` es «sin emergencia activa», no un error. */
  leerAlerta(): Promise<AlertaSos | null>;
}

/**
 * Adaptador de `POST`/`GET /api/seniors/:id/sos` (docs/sos-api.md). Los
 * errores de sesión, perfil o cuerpo llegan como el cliente los traduce:
 * `ErrorDelContrato` por `code`, `ErrorSinConexion` si el pedido no llegó —
 * acá no se inventa ninguno (S12).
 */
export function crearRepositorioSos(cliente: AxiosInstance, seniorId: string): PuertoSos {
  const ruta = `/api/seniors/${seniorId}/sos`;

  return {
    async activar(activatedAt) {
      const { data } =
        activatedAt === undefined
          ? await cliente.post<unknown>(ruta, {})
          : await cliente.post<unknown>(ruta, { activatedAt });
      // S7: el sobre `{ alert }` es el mismo para el 201 y el 200 — el
      // adaptador no distingue, y el usuario tampoco. Para la ACTIVACIÓN el
      // contrato no define `alert: null`: una respuesta así no es del
      // contrato y se rechaza en vez de falsear una activación.
      const alerta = alertaDelSobre(data);
      if (alerta === null) {
        throw new SobreFueraDeContrato();
      }
      return alerta;
    },

    async leerAlerta() {
      const { data } = await cliente.get<unknown>(ruta);
      return alertaDelSobre(data);
    },
  };
}
