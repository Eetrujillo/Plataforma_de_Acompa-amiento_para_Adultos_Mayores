import type { AxiosInstance } from 'axios';
import { consentimientoDelSobre, type ConsentimientoUbicacion } from '../dominio/consentimiento';
import type { PuntoUbicacion } from '../dominio/punto';

/**
 * Puerto de ubicación del binario ADULTO MAYOR (P23 · T1,
 * `docs/location-api.md`). Las tres rutas son actos del PROPIO adulto con su
 * sesión (`SENIOR_SELF`): un familiar vinculado —aunque sea el cuidador de
 * confianza— recibe `403 LOCATION_SENIOR_ONLY`, por eso este puerto no existe
 * en el binario del familiar. El `seniorId` entra por parámetro y la
 * composición lo ata con la sesión, como `crearRepositorioBitacora`.
 */
export interface PuertoUbicacion {
  /**
   * S1: el cuerpo es VACÍO — la ruta no define NI UN campo y el
   * `grantedAt` lo fija el servidor con su reloj (ley-1581 §8). Mandar
   * cualquier campo sería un `400 INVALID_BODY`.
   */
  otorgarConsentimiento(seniorId: string): Promise<ConsentimientoUbicacion>;

  /** S1/S3: el mismo sobre, con `revokedAt` fijado por el servidor. */
  revocarConsentimiento(seniorId: string): Promise<ConsentimientoUbicacion>;

  /**
   * S4: el cuerpo ES el punto — exactamente `{ lat, lng, accuracy?,
   * capturedAt }` y nada más. El sobre `201 { location }` es el recibo del
   * servidor y aquí no se consume: la pantalla no lo necesita.
   */
  enviarPunto(seniorId: string, punto: PuntoUbicacion): Promise<void>;
}

export function crearRepositorioUbicacion(cliente: AxiosInstance): PuertoUbicacion {
  return {
    async otorgarConsentimiento(seniorId) {
      // S1: SIN segundo argumento — axios no manda cuerpo y el Content-Type
      // no sale: la ruta no define ni un campo.
      const { data } = await cliente.post<unknown>(`/api/seniors/${seniorId}/location-consent`);
      return consentimientoDelSobre(data);
    },

    async revocarConsentimiento(seniorId) {
      const { data } = await cliente.delete<unknown>(`/api/seniors/${seniorId}/location-consent`);
      return consentimientoDelSobre(data);
    },

    async enviarPunto(seniorId, punto) {
      /**
       * S4: el objeto se arma campo por campo, no con un spread — un spread
       * arrastraría la clave `accuracy: undefined` cuando la medición no la
       * trae, y el contrato la deja AUSENTE, no `undefined`.
       */
      const cuerpo: Record<string, unknown> = {
        lat: punto.lat,
        lng: punto.lng,
        capturedAt: punto.capturedAt,
      };
      if (punto.accuracy !== undefined) {
        cuerpo.accuracy = punto.accuracy;
      }
      await cliente.post<unknown>(`/api/seniors/${seniorId}/location`, cuerpo);
    },
  };
}
