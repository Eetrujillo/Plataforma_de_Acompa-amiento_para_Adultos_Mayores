import type { AxiosInstance } from 'axios';
import { colapsarEspacios } from '../../auth/dominio/normalizar';
import type { DatosAltaPerfil, PerfilSenior, PuertoPerfiles } from './puertoPerfiles';

/**
 * Adaptador HTTP del puerto de perfiles (tramo B, T1): un axios del cliente
 * compartido contra las rutas congeladas de `docs/seniors-api.md`. El
 * cliente no interpreta ni re-escribe: los errores del sobre suben tal cual
 * como `ErrorDelContrato` (RG-2) y el orden de la lista es el del servidor
 * (S1) — ni reordenado ni filtrado.
 *
 * S5: el `caregiverId` del alta lo pone el servidor desde la sesión; el
 * cuerpo se arma con EXACTAMENTE los campos del contrato. S7: ni PIN, clave
 * ni credencial del adulto mayor viajan acá — no existen en el contrato.
 */
export function crearPerfiles(cliente: AxiosInstance): PuertoPerfiles {
  return {
    async listar(): Promise<PerfilSenior[]> {
      const respuesta = await cliente.get<{ seniors: PerfilSenior[] }>('/api/seniors');
      return respuesta.data.seniors;
    },

    async obtener(id: string): Promise<PerfilSenior> {
      const respuesta = await cliente.get<PerfilSenior>(`/api/seniors/${id}`);
      return respuesta.data;
    },

    async crear(datos: DatosAltaPerfil): Promise<PerfilSenior> {
      const cuerpo: {
        fullName: string;
        timezone: string;
        bloodType?: DatosAltaPerfil['bloodType'];
        allergies: string[];
        conditions: string[];
        medications: string[];
        emergencyContact: { fullName: string; phone: string };
      } = {
        // El nombre colapsa espacios antes de viajar (mismo criterio de auth);
        // las reglas de largo/las listas las decide el servidor y la pantalla
        // muestra SU 400 con SU mensaje (S6, RG-2).
        fullName: colapsarEspacios(datos.fullName),
        // S8: la zona elegida viaja tal cual; el servidor la valida y NUNCA
        // el cliente la corrige por su cuenta.
        timezone: datos.timezone,
        allergies: datos.allergies,
        conditions: datos.conditions,
        medications: datos.medications,
        emergencyContact: {
          fullName: colapsarEspacios(datos.emergencyContact.fullName),
          phone: datos.emergencyContact.phone.trim(),
        },
      };
      // S6: sin grupo elegido el campo no viaja (no se inventa un valor del
      // enum); con grupo, viaja de la enumeración cerrada.
      if (datos.bloodType !== undefined) {
        cuerpo.bloodType = datos.bloodType;
      }
      const respuesta = await cliente.post<PerfilSenior>('/api/seniors', cuerpo);
      return respuesta.data;
    },
  };
}

export type { PuertoPerfiles };
