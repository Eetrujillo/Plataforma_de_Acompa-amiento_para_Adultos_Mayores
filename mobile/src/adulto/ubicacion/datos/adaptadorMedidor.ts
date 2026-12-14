import { PermissionsAndroid } from 'react-native';
import type {
  EstadoPermisoUbicacion,
  MedidorUbicacion,
  MedicionUbicacion,
} from '../dominio/medicion';

/**
 * Adaptador del GPS del teléfono (P23 · T2, S5). El permiso se consulta con
 * la API del núcleo de React Native (Android): el estado que la pantalla
 * muestra es SIEMPRE verificado contra el sistema, nunca supuesto.
 *
 * La MEDICIÓN necesita un módulo nativo de geolocalización que este repo
 * todavía no instala: es la deuda declarada del binario — igual que la prueba
 * de dispositivo con GPS real y el envío con la app cerrada. La fuente entra
 * inyectada por la composición cuando exista; mientras falte, `medir`
 * responde `null` — sin medición, NUNCA coordenadas inventadas ni «la última
 * conocida» (S5) —.
 */
export interface FuenteGps {
  medir(): Promise<MedicionUbicacion | null>;
}

export function crearMedidorDispositivo(fuenteGps: FuenteGps | null = null): MedidorUbicacion {
  return {
    async consultarPermiso(): Promise<EstadoPermisoUbicacion> {
      const concedido = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      return concedido ? 'concedido' : 'noConcedido';
    },

    async pedirPermiso(): Promise<EstadoPermisoUbicacion> {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
      // La respuesta del diálogo no basta: el estado queda verificado (S5).
      const concedido = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      return concedido ? 'concedido' : 'noConcedido';
    },

    async medir(): Promise<MedicionUbicacion | null> {
      if (fuenteGps === null) {
        // Deuda declarada: sin fuente nativa no hay medición, y una medición
        // fija o vieja sería mentirle al adulto (S5).
        return null;
      }
      return fuenteGps.medir();
    },
  };
}
