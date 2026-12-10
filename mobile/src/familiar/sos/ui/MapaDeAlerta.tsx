import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, UrlTile } from 'react-native-maps';
import { radio } from '../../tema';

/**
 * El mapa de la alerta SOS en el panel del familiar (P22 · T3, HU-026).
 * Presentacional y sordo: le llegan las coordenadas que el servidor trajo y
 * dibuja. NO calcula, NO pide nada y NO conoce ninguna clave.
 *
 * Las dos decisiones que la spec dejaba abiertas y hoy están tomadas:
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
 * red — queda como verificación manual, no como prueba de esta suite.
 */

export interface PropsMapaDeAlerta {
  /** El punto que el servidor midió: sin derivación ni redondeo (RG-2). */
  location: { lat: number; lng: number };
}

export function MapaDeAlerta({ location }: PropsMapaDeAlerta): ReactElement {
  return (
    <MapView
      testID="mapa-de-la-alerta"
      style={estilos.mapa}
      mapType="none"
      accessibilityLabel="Mapa de la ubicación de la emergencia"
      initialRegion={{
        latitude: location.lat,
        longitude: location.lng,
        latitudeDelta: DELTA,
        longitudeDelta: DELTA,
      }}
    >
      <Marker
        testID="marcador-de-la-alerta"
        coordinate={{ latitude: location.lat, longitude: location.lng }}
        title="Emergencia"
        description="Última ubicación del adulto mayor"
      />
      <UrlTile
        testID="teselas-de-la-alerta"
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
