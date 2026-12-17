import { createElement } from 'react';
import type { ComponentType, ReactElement } from 'react';
import { View } from 'react-native';

/**
 * Doble del módulo NATIVO `react-native-webview` para TODO el runner
 * (mapa sin costo · T2, S1).
 *
 * El módulo real exige su lado nativo al IMPORTARLO — el binario de Android
 * trae la vista `RNCWebView` —, así que cualquier suite que cargue una
 * pantalla que importe el mapa necesita el doble, y por eso vive acá: una
 * sola pieza, mapeada globalmente desde `jest.config.js`
 * (`moduleNameMapper['react-native-webview']`).
 *
 * El doble es un View ANFITRIÓN que conserva TODAS las props que la pantalla
 * le pasó — incluido `source.html`, el documento que el mapa le entrega al
 * WebView —: la suite lee ese HTML del árbol renderizado y así clava el
 * centro, el marcador y las teselas OSM, no el dibujo (que es del
 * dispositivo y de la red, deuda manual declarada en la spec).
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

export { anfitrion as default, anfitrion as WebView };
