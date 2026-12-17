import { useMemo, useState, type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colores, radio } from '../tema';

/**
 * El mapa del binario FAMILIAR, como UNA sola pieza compartida (P23 · T1,
 * S5): el centro de alertas y la lectura de la ubicación montan ESTE
 * componente. Presentacional y sordo: le llegan las coordenadas que el
 * servidor trajo y dibuja. NO calcula, NO pide nada y NO conoce ninguna
 * clave.
 *
 * MAPA SIN COSTO (mapa y ubicación · T2, S1): ni clave de Google, ni cuenta
 * de facturación, ni SDK nativo. El mapa es un `WebView` que corre un
 * documento propio con la hoja de Leaflet 1.9.4 desde CDN sobre las teselas
 * públicas de OpenStreetMap (`tile.openstreetmap.org`, hasta zoom 19), con
 * un marcador en el último punto y un círculo pequeño por cada punto del
 * día si la pantalla los trae.
 *
 * El documento es autocontenido: si no hay red —ni Leaflet ni las teselas
 * cargan— el propio HTML muestra el respaldo, y si el WebView ni siquiera
 * puede montarse, `onError` lo cambia por el mismo texto en React Native.
 * En los dos casos el contenedor conserva el tamaño que tenía el mapa.
 *
 * Lo que este componente NO promete: que las teselas se dibujen en un
 * dispositivo depende de que haya red — queda como verificación manual, no
 * como prueba de esta suite. El doble del WebView para Jest vive en
 * `sos/ui/__tests__/dobleDelMapa.tsx`, mapeado globalmente desde
 * `jest.config.js`, y expone `source.html` al árbol.
 */

/** Un punto del día que la pantalla quiera dibujar como círculo pequeño. */
export interface PuntoDelMapa {
  lat: number;
  lng: number;
}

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
   * Distingue el testID del mapa en el árbol de cada pantalla
   * (`mapa-…`), para que dos pantallas puedan montar la pieza sin pisar
   * las pruebas de la otra.
   */
  sufijoDeTestId: string;
  /**
   * Los puntos del día, si la pantalla los tiene: se dibujan como círculos
   * pequeños debajo del marcador del último punto. Opcional a propósito —
   * el centro de alertas sólo conoce el punto de la emergencia.
   */
  puntosDelDia?: ReadonlyArray<PuntoDelMapa>;
}

/** La frase de respaldo cuando el mapa no puede cargar. */
export const TEXTO_SIN_CONEXION = 'Sin conexión para el mapa';

export function MapaDelFamiliar({
  lat,
  lng,
  etiquetaDelMapa,
  tituloDelMarcador,
  descripcionDelMarcador,
  sufijoDeTestId,
  puntosDelDia,
}: PropsMapaDelFamiliar): ReactElement {
  const [sinWebView, setSinWebView] = useState(false);
  const html = useMemo(
    () => documentoDelMapa({ lat, lng, tituloDelMarcador, descripcionDelMarcador, puntosDelDia }),
    [lat, lng, tituloDelMarcador, descripcionDelMarcador, puntosDelDia],
  );

  if (sinWebView) {
    return (
      <View
        testID={`mapa-${sufijoDeTestId}`}
        style={[estilos.mapa, estilos.respaldo]}
        accessibilityLabel={etiquetaDelMapa}
      >
        <Text style={estilos.textoDelRespaldo} allowFontScaling>
          {TEXTO_SIN_CONEXION}
        </Text>
      </View>
    );
  }

  return (
    <WebView
      testID={`mapa-${sufijoDeTestId}`}
      style={estilos.mapa}
      accessibilityLabel={etiquetaDelMapa}
      originWhitelist={['*']}
      source={{ html }}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      onError={() => setSinWebView(true)}
    />
  );
}

/** Un radio de manzanas alrededor del punto: ni continente ni calle. */
const ZOOM = 16;

/** Texto seguro dentro de un literal de JavaScript en `<script>`. */
function comillas(texto: string): string {
  return JSON.stringify(texto).replace(/</g, '\\u003c');
}

/**
 * El documento que corre el WebView: Leaflet 1.9.4 desde CDN, teselas de
 * OpenStreetMap hasta zoom 19, los círculos de los puntos del día (si los
 * hay) y el marcador del último punto encima. Sordo y autocontenido: no
 * habla con ninguna API nuestra ni conoce credenciales.
 */
function documentoDelMapa({
  lat,
  lng,
  tituloDelMarcador,
  descripcionDelMarcador,
  puntosDelDia,
}: {
  lat: number;
  lng: number;
  tituloDelMarcador: string;
  descripcionDelMarcador: string;
  puntosDelDia: ReadonlyArray<PuntoDelMapa> | undefined;
}): string {
  // RG-2: el número va TAL CUAL llegó del servidor, sin redondeo.
  const centro = `[${String(lat)}, ${String(lng)}]`;
  const circulos = (puntosDelDia ?? [])
    .map(
      punto =>
        `      L.circleMarker([${String(punto.lat)}, ${String(punto.lng)}], { radius: 4, color: '#1A5EA8', weight: 2, fillOpacity: 0.9 }).addTo(mapa);`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #mapa { margin: 0; padding: 0; width: 100%; height: 100%; background: ${colores.lienzo}; }
    #respaldo { display: none; position: absolute; inset: 0; align-items: center; justify-content: center;
      font-family: sans-serif; font-size: 16px; color: ${colores.tintaSecundaria}; text-align: center; padding: 12px; }
  </style>
</head>
<body>
  <div id="mapa"></div>
  <div id="respaldo">${TEXTO_SIN_CONEXION}</div>
  <script>
    (function () {
      var respaldo = function () {
        document.getElementById('respaldo').style.display = 'flex';
      };
      if (typeof L === 'undefined') { respaldo(); return; }
      try {
        var mapa = L.map('mapa', { zoomControl: false, attributionControl: true }).setView(${centro}, ${ZOOM});
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap'
        }).addTo(mapa);
${circulos === '' ? '' : `${circulos}\n`}        L.marker(${centro})
          .addTo(mapa)
          .bindTooltip(${comillas(tituloDelMarcador)})
          .bindPopup(${comillas(`${tituloDelMarcador}: ${descripcionDelMarcador}`)});
      } catch (error) {
        respaldo();
      }
    })();
  </script>
</body>
</html>`;
}

const estilos = StyleSheet.create({
  mapa: {
    width: '100%',
    height: 180,
    borderRadius: radio.chico,
  },
  respaldo: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colores.lienzo,
  },
  textoDelRespaldo: {
    color: colores.tintaSecundaria,
  },
});
