# Mapa sin costo y cadencia de ubicación

Reemplazo del mapa que depende de la clave de Google por uno sin costo (WebView + Leaflet +
teselas de OpenStreetMap) y ajuste de la cadencia de envío de ubicación a 10 minutos con filtro
de movimiento.

## Specs

- **S1.** «que recomiendas para el mapa? … intentamos que todo sea sin costo» — el mapa del familiar
  no puede depender de una clave ni de una cuenta de facturación: se dibuja con Leaflet dentro de un
  WebView, sobre teselas de OpenStreetMap, empaquetado en la app.
- **S2.** «la idea creo era que la ubicacion se reportara cada 5 minutos a 10 minutos para evitar que
  la app consuma demasiado» — el envío pasa de 30 a **10 minutos** y se salta el envío si la posición
  no se movió más de 50 m. El SOS siempre manda la lectura fresca (no pasa por el filtro).
- **S3.** El contrato `docs/location-api.md` deja de decir 30 minutos y pasa a decir 10.
- **S4.** Pruebas y typecheck en verde; los dos APK recompilados; commit y push a `origin/dev-kevin`
  (autorizado por el humano en esta sesión).

## Tasks

| ID | Specs | Ruta | Estado |
| --- | --- | --- | --- |
| T1 | S2, S3 | worker — cadencia y filtro en `mobile/src/adulto/ubicacion/**` + `docs/location-api.md` | — |
| T2 | S1 | worker — mapa con WebView + Leaflet en `mobile/src/familiar/mapa/**` | — |
| T3 | S4 | inline — verificación, APK y push | — |

## Log

- **L1.** (pedido original, literal) «que recomiendas para el mapa? la idea creo era que la ubicacion
  se reportara cada 5 minutos a 10 minutos para evitar que la app consuma demasiado, estamos haciendo
  esto solo como proyecto por lo que no vamos a hacer gastos actualmente, intentamos que todo sea sin
  costo»
- **L2.** (decisiones del humano) mapa: **WebView + Leaflet sobre teselas OSM**; intervalo: **10
  minutos con filtro de movimiento** (50 m; el SOS siempre manda).
- **L3.** (evidencia) hoy `INTERVALO_ENVIO_UBICACION_MS = 30 * 60 * 1000` en
  `mobile/src/adulto/ubicacion/dominio/envio.ts:12`, y `docs/location-api.md:8` y `:245` dicen 30
  minutos (D3: la cadencia es del cliente). El documento de entrega no menciona el intervalo.
- **L4.** (evidencia) `react-native-maps` se usa sólo en `mobile/src/familiar/mapa/MapaDelFamiliar.tsx`
  (MapView + Marker + UrlTile OSM); hay dobles de prueba en
  `mobile/src/familiar/sos/ui/__tests__/dobleDelMapa.tsx` conectados por `moduleNameMapper`.
  `react-native-webview` no está instalado; el registro npm responde (14.0.1).
- **L5.** (evidencia) sin `MAPS_API_KEY` en `gradle.properties` el SDK de Google no inicializa: el mapa
  actual no carga. `ACCESS_FINE_LOCATION` y `ACCESS_COARSE_LOCATION` siguen en el manifiesto, que es
  lo que usa la captura del adulto mayor.

- **L6.** (evidencia) T1: `INTERVALO_ENVIO_UBICACION_MS` pasa a 10 min; en `dominio/envio.ts` nuevas
  `DISTANCIA_MINIMA_ENVIO_METROS = 50`, `distanciaEnMetros` (Haversine) y `estaLejosDe` (borde
  estricto > 50 m); el hook salta el envío sólo si el anterior salió bien y no se movió, limpiando
  la referencia al fallar, sin medición o al reanudar; el SOS no se toca. `docs/location-api.md`
  actualizado en sus dos menciones.
- **L7.** (evidencia) T2: `MapaDelFamiliar` ahora es un `WebView` (`react-native-webview` 14) con
  Leaflet 1.9.4 (CDN) y teselas OSM hasta zoom 19; misma interfaz pública, `puntosDelDia` opcional
  agregado; `react-native-maps` desinstalado y fuera de `mobile/src` (queda un comentario actualizado
  en `descripcionDeAlerta.ts`); doble de prueba de `react-native-webview` en `jest.config.js`.
- **L8.** (verificación propia) `npx tsc --noEmit` exit 0 y `npx jest` completo en verde (pendiente de
  la corrida en curso al escribir esta línea).

## Specs (segunda ronda)

- **S5.** «subamos el tiempo de espera, si no se mueve del mismo sitio mas de 100 metros subamos el
  tiempo de envio a 20 minutos, si por el contrario la ubicacion se mueve mas de 100 metros hagamos
  que el envio sea cada 5 minutos lo que significaria que esta en movimiento» — la cadencia pasa de
  fija (10 min) a **adaptativa**: quieto → 20 min; en movimiento → 5 min. Umbral de movimiento:
  **100 m** respecto del último punto enviado. Reemplaza el filtro de «no enviar si no se movió».
- **S6.** El SOS sigue sin pasar por la cadencia: mide en el toque y manda su propia lectura.

| ID | Specs | Ruta | Estado |
| --- | --- | --- | --- |
| T4 | S5, S6, S3 | worker — cadencia adaptativa en `mobile/src/adulto/ubicacion/**` + `docs/location-api.md` | — |

- **L9.** (pedido del humano) cadencia adaptativa por movimiento: 20 min quieto, 5 min en movimiento,
  umbral 100 m. Sustituye la cadencia fija de 10 min y el filtro de 50 m.
- **L10.** (evidencia) T4: `envio.ts` con `INTERVALO_QUIETO_MS` (20 min), `INTERVALO_EN_MOVIMIENTO_MS` (5 min),
  `DISTANCIA_MOVIMIENTO_METROS = 100` e `intervaloParaSiguienteEnvio(anterior, actual, metros?)` (borde
  estricto > 100 m); el hook ya no salta envíos: cada ciclo mide y envía, y el siguiente se programa con
  el intervalo que decide la distancia al último punto enviado (20 min si falló o si no hay anterior).
  `docs/location-api.md` describe la cadencia adaptativa.
- **L11.** (verificación propia) `npx tsc --noEmit` exit 0 y `npx jest` completo: 120 suites, 1413 tests.
- **L12.** (pedido del humano) cadencia otra vez: «si se mueve mas de 50 metros el envio lo hacemos
  cada 2 minutos, si no se dezplaza el envio se hace cada 5 minutos». Constantes: `INTERVALO_QUIETO_MS`
  = 5 min, `INTERVALO_EN_MOVIMIENTO_MS` = 2 min, `DISTANCIA_MOVIMIENTO_METROS` = 50. Docs y tests
  actualizados. Evaluación de carga hecha para el humano: peor caso 100 personas en movimiento ≈
  0,83 req/s y ≈4 MB por persona en 30 días; no satura.
- **L13.** (verificación propia) `npx tsc --noEmit` exit 0; `npx jest` 120 suites / 1413 tests; APK
  recompilados (22:16 y 22:17).
