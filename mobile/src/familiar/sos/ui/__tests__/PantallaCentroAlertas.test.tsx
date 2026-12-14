import { fireEvent, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type { AlertaSos } from '../../../../compartido/realtime/puertoRealtime';
import { raizDe, type Instancia } from '../../../auth/__tests__/soporte';
import { PantallaCentroAlertas, type PropsPantallaCentroAlertas } from '../PantallaCentroAlertas';
import type { EstadoCentro } from '../useCentroAlertas';

/**
 * Pantalla del centro de alertas presentacional (P22 · T2, HU-026 en el
 * binario familiar): el estado lo lleva el gancho. Acá se clava el contrato
 * y las reglas globales — «sin emergencia» es un ÉXITO y no un error (S1,
 * RG-4), el «Atendida» muestra el sobre que llega sin inventar estado (S4),
 * el `404` es SU mensaje del sobre y nunca «sin permiso» (S5, RG-2), la
 * ubicación es texto legible con el mapa ARRIBA de ella (S6 · T3), la hora es la
 * del servidor resuelta en la zona del PERFIL (RG-5) y cada control declara
 * rol, etiqueta y pista (RG-6).
 *
 * El mapa (S6 · T3) se prueba contra el DOBLE global de
 * `react-native-maps` (`__tests__/dobleDelMapa.tsx`, mapeado desde
 * `jest.config.js`): el nodo anfitrión conserva las props que la pantalla
 * le pasó, y con eso se clava el centro, el marcador y las teselas OSM —
 * no el dibujo, que es del dispositivo y de la clave del build.
 */

const NOMBRE = 'Rosa Jiménez';
const ZONA = 'America/Bogota';

const ALERTA: AlertaSos = {
  id: '6710f2a41b2c3d4e5f607182',
  seniorId: '507f1f77bcf86cd799439011',
  status: 'ACTIVE',
  // 08:00 de pared en Bogotá: la pantalla muestra ESA pared, no la UTC.
  activatedAt: '2026-03-14T13:00:00.000Z',
  reportedAt: '2026-03-14T13:00:01.123Z',
  location: { lat: 4.711, lng: -74.0721 },
};

const EXITO_CON_ALERTA: EstadoCentro = { tipo: 'exito', alerta: ALERTA };
const EXITO_SIN_EMERGENCIA: EstadoCentro = { tipo: 'exito', alerta: null };

function montar(props: Partial<PropsPantallaCentroAlertas> = {}): ReactElement {
  const completas: PropsPantallaCentroAlertas = {
    nombreSenior: NOMBRE,
    zonaDelPerfil: ZONA,
    estado: EXITO_SIN_EMERGENCIA,
    estadoCanal: 'conectado',
    alRecargar: jest.fn(),
    alAtender: jest.fn(),
    alRegresar: jest.fn(),
    ...props,
  };
  return <PantallaCentroAlertas {...completas} />;
}

function controles(raiz: Instancia): Instancia[] {
  return raiz.findAll(nodo => nodo.props.accessibilityRole === 'button');
}

describe('PantallaCentroAlertas · los cuatro estados de RG-4', () => {
  it('cargando: el encabezado está, con texto, y nada miente con una alerta que no llegó', () => {
    const pantalla = render(montar({ estado: { tipo: 'cargando' } }));

    expect(pantalla.getByText(`Alertas de ${NOMBRE}`)).toBeTruthy();
    expect(pantalla.getByText('Consultando las alertas…')).toBeTruthy();
  });

  it('sin emergencia: es un ÉXITO y lo dice, sin botón que no corresponda (S1, RG-4)', () => {
    const pantalla = render(montar());

    expect(pantalla.getByText('Sin emergencia')).toBeTruthy();
    expect(pantalla.queryByLabelText('Atendida')).toBeNull();
  });

  it('error: SU mensaje del sobre — el 404 uniforme, verbatim — y UNA sola salida (S5)', () => {
    const alRecargar = jest.fn();
    const pantalla = render(
      montar({ estado: { tipo: 'error', mensaje: 'No encontramos ese perfil.' }, alRecargar }),
    );

    expect(pantalla.getByText('No encontramos ese perfil.')).toBeTruthy();
    expect(pantalla.queryByText('Sin permiso')).toBeNull();
    fireEvent.press(pantalla.getByLabelText('Reintentar'));
    expect(alRecargar).toHaveBeenCalledTimes(1);
  });

  it('con alerta: la tarjeta con la hora del servidor en la zona del PERFIL (RG-5)', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA }));

    expect(pantalla.getByText('Emergencia activa')).toBeTruthy();
    // 13:00Z del servidor: 08:00 de pared en Bogotá — fecha y hora juntas.
    expect(pantalla.getByText('Activada el 14/03/2026 08:00')).toBeTruthy();
  });

  it('con alerta: la ubicación es TEXTO legible aunque el mapa ya esté encima (S6, C3)', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA }));

    expect(pantalla.getByText('Ubicación: 4.711, -74.0721')).toBeTruthy();
  });

  it('la alerta sin coordenadas es completa: sin clave no se inventa «Ubicación:» (S6, C3)', () => {
    const sinUbicacion: AlertaSos = { ...ALERTA };
    delete sinUbicacion.location;

    const pantalla = render(montar({ estado: { tipo: 'exito', alerta: sinUbicacion } }));

    expect(pantalla.getByText('Emergencia activa')).toBeTruthy();
    expect(pantalla.queryByText(/Ubicación/)).toBeNull();
  });
});

describe('PantallaCentroAlertas · el mapa de la alerta (S6 · T3)', () => {
  /** El doble del mapa es un View anfitrión: el nodo HOST lleva las props
   * que la pantalla le pasó; el compuesto de encima repite el testID. */
  function porTestId(raiz: Instancia, id: string): Instancia[] {
    return raiz.findAll(nodo => typeof nodo.type === 'string' && nodo.props.testID === id);
  }

  /** El único anfitrión con ese testID: si no está, falla con causa clara. */
  function primero(instancias: Instancia[]): Instancia {
    const [instancia] = instancias;
    if (instancia === undefined) {
      throw new Error('el nodo del mapa no se montó en el árbol');
    }
    return instancia;
  }

  it('con ubicación: el mapa se centra en la alerta, con su marcador y las teselas OSM sobre la capa nula', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA }));

    const mapa = porTestId(raizDe(pantalla), 'mapa-de-la-alerta');
    expect(mapa).toHaveLength(1);
    const vistaDelMapa = primero(mapa);
    expect(vistaDelMapa.props.mapType).toBe('none');
    expect(vistaDelMapa.props.initialRegion).toEqual({
      latitude: 4.711,
      longitude: -74.0721,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });

    const marcador = porTestId(raizDe(pantalla), 'marcador-de-la-alerta');
    expect(marcador).toHaveLength(1);
    expect(primero(marcador).props.coordinate).toEqual({ latitude: 4.711, longitude: -74.0721 });

    const teselas = porTestId(raizDe(pantalla), 'teselas-de-la-alerta');
    expect(teselas).toHaveLength(1);
    const vistaDeTeselas = primero(teselas);
    expect(vistaDeTeselas.props.urlTemplate).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(vistaDeTeselas.props.maximumZ).toBe(19);
  });

  it('sin ubicación: no hay mapa y la tarjeta queda exactamente como siempre', () => {
    const sinUbicacion: AlertaSos = { ...ALERTA };
    delete sinUbicacion.location;

    const pantalla = render(montar({ estado: { tipo: 'exito', alerta: sinUbicacion } }));

    expect(
      porTestId(raizDe(pantalla), 'mapa-de-la-alerta'),
    ).toHaveLength(0);
    expect(pantalla.queryByText(/Ubicación/)).toBeNull();
    expect(pantalla.getByText('Emergencia activa')).toBeTruthy();
  });

  it('el mapa va ARRIBA del texto: las coordenadas son el camino garantizado cuando el mapa no carga', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA }));

    // El TEXTO está aunque el mapa falte: sin clave, sin datos o sin red,
    // el familiar sigue sabiendo DÓNDE (el orden visual lo cubre la suite
    // de estilo; acá se clava que ambos aparecen juntos).
    expect(pantalla.getByText('Ubicación: 4.711, -74.0721')).toBeTruthy();
    expect(porTestId(raizDe(pantalla), 'mapa-de-la-alerta')).toHaveLength(1);
  });
});

describe('PantallaCentroAlertas · atender (S4)', () => {
  it('el botón grande manda el «Atendida» y el gancho se ocupa del POST sin cuerpo', () => {
    const alAtender = jest.fn();
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA, alAtender }));

    fireEvent.press(pantalla.getByLabelText('Atendida'));

    expect(alAtender).toHaveBeenCalledTimes(1);
  });

  it('el aviso del sobre atendido se muestra tal como el estado lo trae', () => {
    const pantalla = render(
      montar({ estado: { tipo: 'exito', alerta: null, aviso: 'alertaAtendida' } }),
    );

    expect(pantalla.getByText('Emergencia atendida')).toBeTruthy();
    expect(pantalla.getByText('Sin emergencia')).toBeTruthy();
  });
});

describe('PantallaCentroAlertas · el estado del canal (S3)', () => {
  it('reconectando: la pantalla lo dice y sigue mostrando lo que leyó', () => {
    const pantalla = render(
      montar({ estado: EXITO_CON_ALERTA, estadoCanal: 'reconectando' }),
    );

    expect(pantalla.getByText('Conexión en tiempo real: reconectando…')).toBeTruthy();
    expect(pantalla.getByText('Emergencia activa')).toBeTruthy();
  });

  it('sin canal: la pantalla lo dice y deja claro que el HTTP sigue', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA, estadoCanal: 'sinCanal' }));

    expect(
      pantalla.getByText('Sin conexión en tiempo real. La pantalla sigue consultando al servidor.'),
    ).toBeTruthy();
  });

  it('conectado: no se dice nada del canal', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA, estadoCanal: 'conectado' }));

    expect(pantalla.queryByText(/tiempo real/)).toBeNull();
  });
});

describe('PantallaCentroAlertas · releer y navegación', () => {
  it('«Actualizar» vuelve a pedirle la abierta al servidor (D3)', () => {
    const alRecargar = jest.fn();
    const pantalla = render(montar({ alRecargar }));

    fireEvent.press(pantalla.getByLabelText('Actualizar'));

    expect(alRecargar).toHaveBeenCalledTimes(1);
  });

  it('«Volver» regresa al panel', () => {
    const alRegresar = jest.fn();
    const pantalla = render(montar({ alRegresar }));

    fireEvent.press(pantalla.getByLabelText('Volver'));

    expect(alRegresar).toHaveBeenCalledTimes(1);
  });
});

describe('PantallaCentroAlertas · el interruptor del modo guardia (S5)', () => {
  /** S5: el interruptor vive en el centro de alertas, con rol, etiqueta y
   * estado de accesibilidad. Sin el prop no existe: las suites viejas no
   * lo ven (el centro de alertas no cambia por sí solo). */
  it('sin el prop, no hay interruptor y la pantalla queda exactamente igual', () => {
    const pantalla = render(montar());

    expect(pantalla.queryByLabelText('Modo guardia')).toBeNull();
    expect(pantalla.getByText('Sin emergencia')).toBeTruthy();
  });

  it('el interruptor declara rol `switch`, etiqueta, pista y el estado ACTUAL (RG-6)', () => {
    const pantalla = render(
      montar({ guardia: { activa: false, alternar: () => Promise.resolve() } }),
    );

    const interruptor = pantalla.getByLabelText('Modo guardia');
    expect(interruptor.props.accessibilityRole).toBe('switch');
    expect(interruptor.props.accessibilityHint).toBe(
      'Mantiene la escucha de emergencias aunque la app esté en segundo plano',
    );
    expect(interruptor.props.accessibilityState).toMatchObject({ checked: false });
  });

  it('activa, el estado del interruptor lo dice (checked)', () => {
    const pantalla = render(
      montar({ guardia: { activa: true, alternar: () => Promise.resolve() } }),
    );

    expect(pantalla.getByLabelText('Modo guardia').props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('tocarlo llama al alternar del gancho de la guardia', () => {
    const alternar = jest.fn();
    const pantalla = render(montar({ guardia: { activa: false, alternar } }));

    fireEvent.press(pantalla.getByLabelText('Modo guardia'));

    expect(alternar).toHaveBeenCalledTimes(1);
  });

  it('el interruptor NO toca el resto del centro: la alerta se sigue mostrando', () => {
    const pantalla = render(
      montar({ estado: EXITO_CON_ALERTA, guardia: { activa: true, alternar: () => Promise.resolve() } }),
    );

    expect(pantalla.getByText('Emergencia activa')).toBeTruthy();
    expect(pantalla.getByLabelText('Modo guardia')).toBeTruthy();
  });
});

describe('PantallaCentroAlertas · accesibilidad declarada (RG-6)', () => {
  it('todo control declara rol, etiqueta y pista', () => {
    const pantalla = render(montar({ estado: EXITO_CON_ALERTA }));

    const todos = controles(raizDe(pantalla));
    expect(todos.length).toBeGreaterThanOrEqual(4);
    for (const control of todos) {
      expect(typeof control.props.accessibilityLabel).toBe('string');
      expect((control.props.accessibilityLabel as string).length).toBeGreaterThan(0);
      expect(typeof control.props.accessibilityHint).toBe('string');
      expect((control.props.accessibilityHint as string).length).toBeGreaterThan(0);
    }
  });
});

describe('PantallaCentroAlertas · el permiso negado del modo guardia (S6)', () => {
  it('dice que falta el permiso de notificaciones cuando el interruptor no pudo encender', () => {
    const pantalla = render(
      montar({
        guardia: { activa: false, permisoDenegado: true, alternar: () => Promise.resolve() },
      }),
    );

    expect(
      pantalla.getByText(/Falta el permiso de notificaciones/),
    ).toBeTruthy();
  });

  it('sin la marca de permiso negado no muestra el aviso', () => {
    const pantalla = render(
      montar({ guardia: { activa: false, alternar: () => Promise.resolve() } }),
    );

    expect(pantalla.queryByText(/Falta el permiso de notificaciones/)).toBeNull();
  });
});
