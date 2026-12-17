import { act, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { raizDe, type Instancia } from '../../auth/__tests__/soporte';
import { MapaDelFamiliar, type PropsMapaDelFamiliar } from '../MapaDelFamiliar';

/**
 * La pieza compartida del mapa del binario familiar (P23 · T1 · S5; mapa
 * sin costo · T2 · S1): UNA sola unidad de `react-native-webview` para el
 * centro de alertas y para la lectura de la ubicación. Se prueba contra el
 * DOBLE global de `react-native-webview`
 * (`sos/ui/__tests__/dobleDelMapa.tsx`, mapeado desde `jest.config.js`): el
 * nodo anfitrión conserva `source.html`, y con ese documento se clava el
 * centro, el marcador y las teselas OSM — el mapa no depende de ninguna
 * clave ni de una cuenta de facturación. El dibujo es del dispositivo y de
 * la red: deuda manual declarada en la spec.
 */

function montar(props: Partial<PropsMapaDelFamiliar> = {}): ReactElement {
  const completas: PropsMapaDelFamiliar = {
    lat: 4.711,
    lng: -74.0721,
    etiquetaDelMapa: 'Mapa de la ubicación del adulto mayor',
    tituloDelMarcador: 'Última ubicación',
    descripcionDelMarcador: 'El punto más reciente de este día',
    sufijoDeTestId: 'de-la-ubicacion',
    ...props,
  };
  return <MapaDelFamiliar {...completas} />;
}

/** El doble es un View anfitrión: el nodo HOST lleva las props intactas. */
function porTestId(raiz: Instancia, id: string): Instancia[] {
  return raiz.findAll(nodo => typeof nodo.type === 'string' && nodo.props.testID === id);
}

function primero(instancias: Instancia[]): Instancia {
  const [instancia] = instancias;
  if (instancia === undefined) {
    throw new Error('el nodo del mapa no se montó en el árbol');
  }
  return instancia;
}

/** Las medidas del nodo del mapa, ya aplanadas del estilo. */
function estiloDe(nodo: Instancia): { width?: unknown; height?: unknown } {
  const aplanado = StyleSheet.flatten(nodo.props.style as never) as
    | { width?: unknown; height?: unknown }
    | null
    | undefined;
  if (aplanado === undefined || aplanado === null) {
    throw new Error('el nodo del mapa no trae estilo');
  }
  return aplanado;
}

/** El documento que el mapa le entrega al WebView. */
function htmlDe(pantalla: ReturnType<typeof render>, id: string): string {
  const nodo = primero(porTestId(raizDe(pantalla), id));
  const fuente = nodo.props.source as { html?: unknown } | undefined;
  if (fuente === undefined || typeof fuente.html !== 'string') {
    throw new Error('el WebView del mapa no trajo source.html');
  }
  return fuente.html;
}

describe('MapaDelFamiliar · una sola pieza del binario familiar (S5 · S1)', () => {
  it('se dibuja con Leaflet 1.9.4 desde CDN sobre teselas OSM hasta zoom 19, centrado en el punto', () => {
    const pantalla = render(montar());

    const mapa = porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion');
    expect(mapa).toHaveLength(1);
    expect(primero(mapa).props.accessibilityLabel).toBe('Mapa de la ubicación del adulto mayor');

    const html = htmlDe(pantalla, 'mapa-de-la-ubicacion');
    // Hoja de Leaflet 1.9.4 desde CDN: sin clave, sin cuenta de facturación.
    expect(html).toContain('leaflet@1.9.4/dist/leaflet.css');
    expect(html).toContain('leaflet@1.9.4/dist/leaflet.js');
    // Teselas públicas de OpenStreetMap, hasta el zoom 19.
    expect(html).toContain('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(html).toContain('maxZoom: 19');
    // El centro y el marcador, en el punto que le dieron.
    expect(html).toContain('setView([4.711, -74.0721]');
    expect(html).toContain('L.marker([4.711, -74.0721]');
    expect(html).toContain('Última ubicación');
    expect(html).toContain('El punto más reciente de este día');
  });

  it('el contenedor mide lo mismo que el mapa de antes: ancho completo y 180 de alto', () => {
    const pantalla = render(montar());

    const estilo = estiloDe(primero(porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion')));
    expect(estilo.width).toBe('100%');
    expect(estilo.height).toBe(180);
  });

  it('otra pantalla monta SU mapa con OTRO testID y OTRO rótulo: nada se pisa', () => {
    const pantalla = render(
      montar({
        sufijoDeTestId: 'de-la-alerta',
        etiquetaDelMapa: 'Mapa de la ubicación de la emergencia',
        tituloDelMarcador: 'Emergencia',
      }),
    );

    expect(porTestId(raizDe(pantalla), 'mapa-de-la-alerta')).toHaveLength(1);
    expect(porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion')).toHaveLength(0);
    expect(primero(porTestId(raizDe(pantalla), 'mapa-de-la-alerta')).props.accessibilityLabel).toBe(
      'Mapa de la ubicación de la emergencia',
    );
    expect(htmlDe(pantalla, 'mapa-de-la-alerta')).toContain('Emergencia');
  });

  it('el punto va TAL CUAL llegó: sin redondeo ni derivación (RG-2)', () => {
    const pantalla = render(montar({ lat: 4.7110123, lng: -74.07219 }));

    const html = htmlDe(pantalla, 'mapa-de-la-ubicacion');
    expect(html).toContain('setView([4.7110123, -74.07219]');
    expect(html).toContain('L.marker([4.7110123, -74.07219]');
  });

  it('los puntos del día se dibujan como círculos pequeños cuando la prop los trae', () => {
    const pantalla = render(
      montar({
        puntosDelDia: [
          { lat: 4.711, lng: -74.0721 },
          { lat: 4.712, lng: -74.0731 },
        ],
      }),
    );

    const html = htmlDe(pantalla, 'mapa-de-la-ubicacion');
    expect(html).toContain('L.circleMarker([4.711, -74.0721]');
    expect(html).toContain('L.circleMarker([4.712, -74.0731]');
  });

  it('sin puntos del día no inventa círculos: sólo el marcador del último punto', () => {
    const pantalla = render(montar());

    const html = htmlDe(pantalla, 'mapa-de-la-ubicacion');
    expect(html).not.toContain('L.circleMarker');
    expect(html).toContain('L.marker([4.711, -74.0721]');
  });

  it('si el WebView falla, muestra el texto de respaldo sin romper y conserva el tamaño', () => {
    const pantalla = render(montar());
    const nodoDelMapa = primero(porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion'));

    act(() => {
      (nodoDelMapa.props.onError as () => void)();
    });

    expect(pantalla.getByText('Sin conexión para el mapa')).toBeTruthy();
    expect(pantalla.queryByText(/Última ubicación/)).toBeNull();
    const estilo = estiloDe(primero(porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion')));
    expect(estilo.width).toBe('100%');
    expect(estilo.height).toBe(180);
  });

  it('es presentacional: dibuja lo que le llega y no llama a la API', () => {
    const buscar = jest.spyOn(globalThis, 'fetch');
    try {
      render(montar());
      expect(buscar).not.toHaveBeenCalled();
    } finally {
      buscar.mockRestore();
    }
  });
});
