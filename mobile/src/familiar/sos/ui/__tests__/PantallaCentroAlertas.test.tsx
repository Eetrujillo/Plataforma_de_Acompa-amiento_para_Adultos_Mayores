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
 * ubicación es texto porque el mapa no es de esta ronda (S6), la hora es la
 * del servidor resuelta en la zona del PERFIL (RG-5) y cada control declara
 * rol, etiqueta y pista (RG-6).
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

  it('con alerta: la ubicación es TEXTO legible; no hay mapa en esta ronda (S6)', () => {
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
