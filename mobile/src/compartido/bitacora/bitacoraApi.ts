import type { AxiosInstance } from 'axios';
import type {
  CuerpoDeNota,
  DiaDeBitacora,
  PeriodoDeAvance,
  PuertoBitacora,
  SobreDeAvance,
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
 *
 * S8: el avance es UNA ruta para los tres alcances. El rango lo calcula el
 * SERVIDOR y el sobre sube tal cual — el cliente no re-deriva ninguna cifra.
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

    async leerAvance(
      seniorId: string,
      period: PeriodoDeAvance,
      dia?: string,
    ): Promise<SobreDeAvance> {
      const ruta = `/api/seniors/${seniorId}/progress?period=${period}`;
      // El `date` es OPCIONAL y va DESPUÉS del `period`: sin él el servidor
      // abre el rango en el hoy del perfil, que sólo él sabe resolver. El
      // rango (`from`/`to`) nunca se manda: el contrato no lo acepta.
      const respuesta = await cliente.get<SobreDeAvance>(
        dia === undefined ? ruta : `${ruta}&date=${dia}`,
      );
      return respuesta.data;
    },
  };
}

export type { PuertoBitacora };
