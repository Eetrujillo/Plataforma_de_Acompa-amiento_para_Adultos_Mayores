import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, UrlTile } from 'react-native-maps';
import { radio } from '../tema';

/**
 * El mapa del binario FAMILIAR, como UNA sola pieza compartida (P23 · T1,
 * S5): el centro de alertas y la lectura de la ubicación montan ESTE
 * componente — no hay dos copias del mismo `MapView`. Presentacional y
 * sordo: le llegan las coordenadas que el servidor trajo y dibuja. NO
 * calcula, NO pide nada y NO conoce ninguna clave.
 *
 * Las dos decisiones que la spec P22 dejó abiertas y hoy están tomadas:
 *
 * · PROVEEDOR NATIVO: Google Maps SDK. Es el proveedor que
 *   `react-native-maps` trae por defecto en Android y el que el manifiesto
 *   ya prepara: `com.google.android.geo.API_KEY` vale `${mapsApiKey}`, un
 *   placeholder de manifiesto que el build alimenta con `MAPS_API_KEY`. La
 *   clave vive en el BUILD, nunca acá: este archivo no la menciona, no la
 *   lee y no podría — si JS conociera una clave sería un secreto commiteable
 *   y eso lo prohíbe la regla dura del proyecto.
 *
 * · PROVEEDOR DE TESELAS: OpenStreetMap. Con `mapType="none"` la capa de
 *   base de Google NO se dibuja, y un `UrlTile` monta encima las teselas
 *   públicas de OSM hasta el zoom 19. Así el mapa que ve el familiar es de
 *   OpenStreetMap (`AGENTS.md:44`) aunque el motor nativo sea de Google, y
 *   ni el JS ni el build necesitan una clave de teselas.
 *
 * Lo que este componente NO promete: que las teselas se dibujen en un
 * dispositivo depende de que la clave existió en el build y de que haya
 * red — queda como verificación manual, no como prueba de esta suite. El
 * doble anfitrión para Jest vive en
 * `sos/ui/__tests__/dobleDelMapa.tsx`, mapeado globalmente desde
 * `jest.config.js`.
 */

export interface PropsMapaDelFamiliar {
  /** El punto que el servidor midió: sin derivación ni redondeo (RG-2). */
  lat: number;
  lng: number;
  /** RG-6: lo que TalkBack lee del mapa — cada pantalla lo dice en su voz. */
  etiquetaDelMapa: string;
  /** El rótulo del pin, en la voz de la pantalla que lo usa. */
  tituloDelMarcador: string;
  descripcionDelMarcador: string;
  /**
   * Distingue los testIDs del mapa en el árbol de cada pantalla
   * (`mapa-…`, `marcador-…`, `teselas-…`), para que dos pantallas puedan
   * montar la pieza sin pisar las pruebas de la otra.
   */
  sufijoDeTestId: string;
}

export function MapaDelFamiliar({
  lat,
  lng,
  etiquetaDelMapa,
  tituloDelMarcador,
  descripcionDelMarcador,
  sufijoDeTestId,
}: PropsMapaDelFamiliar): ReactElement {
  return (
    <MapView
      testID={`mapa-${sufijoDeTestId}`}
      style={estilos.mapa}
      mapType="none"
      accessibilityLabel={etiquetaDelMapa}
      initialRegion={{
        latitude: lat,
        longitude: lng,
        latitudeDelta: DELTA,
        longitudeDelta: DELTA,
      }}
    >
      <Marker
        testID={`marcador-${sufijoDeTestId}`}
        coordinate={{ latitude: lat, longitude: lng }}
        title={tituloDelMarcador}
        description={descripcionDelMarcador}
      />
      <UrlTile
        testID={`teselas-${sufijoDeTestId}`}
        urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maximumZ={19}
      />
    </MapView>
  );
}

/** Un radio de manzanas alrededor del punto: ni continente ni calle. */
const DELTA = 0.01;

const estilos = StyleSheet.create({
  mapa: {
    width: '100%',
    height: 180,
    borderRadius: radio.chico,
  },
});
