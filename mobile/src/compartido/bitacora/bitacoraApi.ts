import type { AxiosInstance } from 'axios';
import type {
  CuerpoDeNota,
  DiaDeBitacora,
  PuertoBitacora,
  SobreDeNota,
} from './puertoBitacora';

/**
 * Adaptador HTTP del puerto de la bitácora contra la ruta congelada de
 * `docs/logbook-api.md` (HU-021 y HU-022). Lo usan los DOS binarios: el
 * familiar escribe y lee, el adulto mayor lee con su propia sesión.
 *
 * RG-2: el cliente no interpreta ni re-escribe — el sobre sube tal cual y
 * los errores del contrato (`INVALID_NOTE`, `INVALID_DATE`, `INVALID_BODY`,
 * el `404 SENIOR_NOT_FOUND` uniforme) llegan como `ErrorDelContrato` con SU
 * mensaje y SU `details.field`.
 *
 * RG-5: sin `?date` el servidor contesta el HOY DEL PERFIL; el cliente no lo
 * inventa con el reloj del teléfono. Escribir manda sólo el contenido.
 */
export function crearBitacora(cliente: AxiosInstance): PuertoBitacora {
  return {
    async listarNotas(seniorId: string, dia?: string): Promise<DiaDeBitacora> {
      const ruta = `/api/seniors/${seniorId}/logbook`;
      // Sin día NO se manda el parámetro: su ausencia es la instrucción
      // «el hoy del perfil», que sólo el servidor sabe resolver.
      const respuesta = await cliente.get<DiaDeBitacora>(
        dia === undefined ? ruta : `${ruta}?date=${dia}`,
      );
      return respuesta.data;
    },

    async crearNota(seniorId: string, cuerpo: CuerpoDeNota): Promise<SobreDeNota> {
      const respuesta = await cliente.post<SobreDeNota>(
        `/api/seniors/${seniorId}/logbook`,
        cuerpo,
      );
      return respuesta.data;
    },
  };
}

export type { PuertoBitacora };
