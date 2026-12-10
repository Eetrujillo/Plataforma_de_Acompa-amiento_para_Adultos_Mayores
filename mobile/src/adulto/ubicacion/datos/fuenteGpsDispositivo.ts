import type { MedicionUbicacion } from '../dominio/medicion';
import type { FuenteGps } from './adaptadorMedidor';

/**
 * La medición real del teléfono (P23 · S5): el módulo nativo de geolocalización
 * detrás de `FuenteGps`, para que el gancho y la pantalla sigan probándose con
 * un doble y este archivo sea el ÚNICO que toca el GPS del aparato.
 *
 * Lo que se captura es el instante de la medición (`capturedAt`), no el de la
 * respuesta del sistema: `capturedAt` es del cliente y es lo que el contrato
 * `docs/location-api.md` valida contra su ventana. Sin posición no hay medición
 * (`null`): nunca se inventa ni se reusa la última conocida (S5).
 */
const OPCIONES_DE_MEDICION = {
  enableHighAccuracy: true,
  // Techo de espera: pasado el minuto la cadencia de 10 minutos ya se perdió
  // y una medición vieja vale menos que ninguna.
  timeout: 60_000,
  maximumAge: 0,
} as const;

export function crearFuenteGps(): FuenteGps {
  return {
    async medir(): Promise<MedicionUbicacion | null> {
      // Import perezoso a propósito: el módulo nativo revienta al cargarse
      // cuando no está enlazado (el runner de pruebas no lo enlaza), así que se
      // toca SOLO cuando de verdad hay que medir. Los tests usan su doble.
      const { default: Geolocation } = await import('@react-native-community/geolocation');
      return new Promise(resuelto => {
        Geolocation.getCurrentPosition(
          posicion => {
            resuelto({
              lat: posicion.coords.latitude,
              lng: posicion.coords.longitude,
              // El contrato omite `accuracy` cuando no existe; el GPS puede
              // devolverla nula, y `null` no es un número del contrato.
              ...(typeof posicion.coords.accuracy === 'number'
                ? { accuracy: posicion.coords.accuracy }
                : {}),
              capturedAt: new Date().toISOString(),
            });
          },
          // El fallo del GPS no es un error de la pantalla: es «sin medición».
          () => {
            resuelto(null);
          },
          OPCIONES_DE_MEDICION,
        );
      });
    },
  };
}
