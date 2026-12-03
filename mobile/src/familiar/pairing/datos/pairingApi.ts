import type { AxiosInstance } from 'axios';
import type { EmisionDeQr, PuertoPairing } from './puertoPairing';

/**
 * Adaptador HTTP del puerto de emisión del QR (tramo C, T1): el axios del
 * cliente compartido contra la ruta congelada de `docs/pairing-api.md` §
 * POST /api/pairing/qr.
 *
 * S5: el cuerpo es EXACTAMENTE `{ seniorId }` (el caregiverId lo pone el
 * servidor desde la sesión) y la respuesta sube TAL CUAL — no se decodifica
 * el data URL, no se toca el token, y ningún log de este módulo toca el
 * cuerpo: la credencial vive sólo dentro de la imagen.
 *
 * S6: los errores del sobre suben tal cual como `ErrorDelContrato` (RG-2):
 * la traducción por `code` es de la pantalla del tramo C, nunca del
 * adaptador.
 */
export function crearPairing(cliente: AxiosInstance): PuertoPairing {
  return {
    async emitir(seniorId: string): Promise<EmisionDeQr> {
      const respuesta = await cliente.post<EmisionDeQr>('/api/pairing/qr', { seniorId });
      return respuesta.data;
    },
  };
}

export type { PuertoPairing };
