import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { raizDe, type Instancia } from '../../auth/__tests__/soporte';
import { MapaDelFamiliar, type PropsMapaDelFamiliar } from '../MapaDelFamiliar';

/**
 * La pieza compartida del mapa del binario familiar (P23 · T1, S5): UNA sola
 * unidad de `react-native-maps` para el centro de alertas y para la lectura
 * de la ubicación. Se prueba contra el DOBLE global de `react-native-maps`
 * (`sos/ui/__tests__/dobleDelMapa.tsx`, mapeado desde `jest.config.js`): el
 * nodo anfitrión conserva las props que la pantalla le pasó, y con eso se
 * clava el centro, el marcador y las teselas OSM — no el dibujo, que es del
 * dispositivo y de la clave que el build alimenta. La clave NO entra al
 * JavaScript: acá no se menciona, no se lee y no podría.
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

describe('MapaDelFamiliar · una sola pieza del binario familiar (S5)', () => {
  it('se centra en el punto que le dieron, con la capa nula debajo de las teselas OSM', () => {
    const pantalla = render(montar());

    const mapa = porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion');
    expect(mapa).toHaveLength(1);
    const vistaDelMapa = primero(mapa);
    expect(vistaDelMapa.props.mapType).toBe('none');
    expect(vistaDelMapa.props.initialRegion).toEqual({
      latitude: 4.711,
      longitude: -74.0721,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });
    expect(vistaDelMapa.props.accessibilityLabel).toBe('Mapa de la ubicación del adulto mayor');

    const marcador = porTestId(raizDe(pantalla), 'marcador-de-la-ubicacion');
    expect(marcador).toHaveLength(1);
    expect(primero(marcador).props.coordinate).toEqual({ latitude: 4.711, longitude: -74.0721 });

    const teselas = porTestId(raizDe(pantalla), 'teselas-de-la-ubicacion');
    expect(teselas).toHaveLength(1);
    const vistaDeTeselas = primero(teselas);
    expect(vistaDeTeselas.props.urlTemplate).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(vistaDeTeselas.props.maximumZ).toBe(19);
  });

  it('otra pantalla monta SU mapa con OTROS testIDs y OTRO rótulo: nada se pisa', () => {
    const pantalla = render(
      montar({
        sufijoDeTestId: 'de-la-alerta',
        etiquetaDelMapa: 'Mapa de la ubicación de la emergencia',
        tituloDelMarcador: 'Emergencia',
      }),
    );

    expect(porTestId(raizDe(pantalla), 'mapa-de-la-alerta')).toHaveLength(1);
    expect(porTestId(raizDe(pantalla), 'marcador-de-la-alerta')).toHaveLength(1);
    expect(porTestId(raizDe(pantalla), 'teselas-de-la-alerta')).toHaveLength(1);
    expect(porTestId(raizDe(pantalla), 'mapa-de-la-ubicacion')).toHaveLength(0);
    expect(primero(porTestId(raizDe(pantalla), 'mapa-de-la-alerta')).props.accessibilityLabel).toBe(
      'Mapa de la ubicación de la emergencia',
    );
  });

  it('el punto va TAL CUAL llegó: sin redondeo ni derivación (RG-2)', () => {
    const pantalla = render(montar({ lat: 4.7110123, lng: -74.07219 }));

    expect(primero(porTestId(raizDe(pantalla), 'marcador-de-la-ubicacion')).props.coordinate).toEqual(
      { latitude: 4.7110123, longitude: -74.07219 },
    );
  });
});
