import type { AxiosInstance } from 'axios';
import { fichaDelCuerpo, type FichaMedica } from '../dominio/fichaMedica';

/**
 * Puerto de la ficha: una sola lectura. La autoriza la sesión `SENIOR` que ya
 * vive en el Keychain (P15 S3): el adulto mayor no escribe ninguna credencial,
 * el token sale del Keystore por el cliente inyectado.
 */
export interface PuertoFichaMedica {
  leer(): Promise<FichaMedica>;
}

/**
 * Adaptador de `GET /api/seniors/:id/medical` (docs/seniors-api.md).
 * Los errores llegan como los traduce el cliente: `ErrorDelContrato` por
 * `code`, `ErrorSinConexion` si el pedido no llegó — acá no se inventa
 * ninguno (S5, RG-2).
 */
export function crearRepositorioFichaMedica(
  cliente: AxiosInstance,
  seniorId: string,
): PuertoFichaMedica {
  const ruta = `/api/seniors/${seniorId}/medical`;

  return {
    async leer() {
      const { data } = await cliente.get<unknown>(ruta);
      return fichaDelCuerpo(data);
    },
  };
}
