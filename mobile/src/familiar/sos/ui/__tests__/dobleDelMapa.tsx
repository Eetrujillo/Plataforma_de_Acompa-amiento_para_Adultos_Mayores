import { createElement } from 'react';
import type { ComponentType, ReactElement } from 'react';
import { View } from 'react-native';

/**
 * Doble del módulo NATIVO `react-native-maps` para TODO el runner (P22 · T3).
 *
 * El módulo real exige su lado nativo al IMPORTARLO —
 * `TurboModuleRegistry.getEnforcing('RNMapsAirModule')` explota sin el
 * binario de Android —, así que cualquier suite que cargue una pantalla
 * que importe el mapa necesita el doble, y por eso vive acá: una sola
 * pieza, mapeada globalmente desde `jest.config.js`
 * (`moduleNameMapper['react-native-maps']`).
 *
 * Cada componente del paquete es un View ANFITRIÓN que conserva TODAS las
 * props que la pantalla le pasó: la suite las lee del árbol renderizado y
 * así prueba qué le pide la pantalla al mapa, no el dibujo — el dibujo es
 * cosa del dispositivo y de la clave que el build alimenta
 * (`MAPS_API_KEY` → `${mapsApiKey}`), deuda manual declarada en la spec.
 *
 * Es un doble, no una burla del contrato: los TIPOS que `tsc` ve siguen
 * siendo los del paquete real; este archivo sólo corre en Jest.
 */

type PropsAnfitrion = Record<string, unknown>;

/** Un View anfitrión: props intactas, sin comportamiento. */
function anfitrion(props: PropsAnfitrion): ReactElement {
  return createElement(
    View as unknown as ComponentType<PropsAnfitrion>,
    props,
  );
}

export { anfitrion as default, anfitrion as MapView, anfitrion as Marker, anfitrion as UrlTile };
