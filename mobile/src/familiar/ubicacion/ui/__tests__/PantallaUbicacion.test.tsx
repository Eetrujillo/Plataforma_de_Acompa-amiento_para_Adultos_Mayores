import { fireEvent, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { raizDe, type Instancia } from '../../../auth/__tests__/soporte';
import { PantallaUbicacion, type PropsPantallaUbicacion } from '../PantallaUbicacion';
import type { PuntoDeUbicacion } from '../../datos/puertoUbicacion';
import type { EstadoUbicacion } from '../useUbicacion';

/**
 * Pantalla P23 presentacional (HU-027 en el binario familiar): el estado lo
 * lleva el gancho. Acá se clava el contrato y las reglas globales — el día
 * del SOBRE, el último punto en el mapa (S1), el día sin puntos como vacío
 * accionable y SIN mapa (S2), los cuatro estados de RG-4, la hora del punto
 * resuelta en la zona del PERFIL (RG-5) y cada control con rol, etiqueta y
 * pista (RG-6). El mapa se prueba contra el DOBLE global de
 * `react-native-webview`: el nodo anfitrión conserva `source.html` y en ese
 * documento se clava el punto — el dibujo es del dispositivo y de la red,
 * deuda manual declarada.
 */

const NOMBRE = 'Rosa Jiménez';
const ZONA = 'America/Bogota';
const MAPA = 'mapa-de-la-ubicacion';

function puntoDe(id: string, capturedAt: string, lat: number, lng: number): PuntoDeUbicacion {
  return {
    id,
    seniorId: '507f1f77bcf86cd799439011',
    lat,
    lng,
    capturedAt,
    recordedAt: '2026-03-14T13:00:07.456Z',
  };
}

// Los DOS puntos del día, ASCENDENTES tal como el servidor los mandó:
// 08:00 y 10:00 de pared en Bogotá — la pantalla muestra ESA pared (RG-5).
const MANANA = puntoDe('6710f2a41b2c3d4e5f607182', '2026-03-14T13:00:00.000Z', 4.711, -74.0721);
const TARDE = puntoDe('6710f2a41b2c3d4e5f607183', '2026-03-14T15:00:00.000Z', 4.712, -74.0731);

const EXITO: EstadoUbicacion = { tipo: 'exito', dia: '2026-03-14', puntos: [MANANA, TARDE] };
const EXITO_VACIO: EstadoUbicacion = { tipo: 'exito', dia: '2026-03-14', puntos: [] };

function montar(props: Partial<PropsPantallaUbicacion> = {}): ReactElement {
  const completas: PropsPantallaUbicacion = {
    nombreSenior: NOMBRE,
    zonaDelPerfil: ZONA,
    estado: EXITO,
    alReintentar: jest.fn(),
    alRegresar: jest.fn(),
    alRetrocederDia: jest.fn(),
    alAvanzarDia: jest.fn(),
    ...props,
  };
  return <PantallaUbicacion {...completas} />;
}

/** El doble del mapa es un View anfitrión: el nodo HOST lleva las props. */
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

/** El documento que el mapa le entrega al WebView. */
function htmlDelMapa(pantalla: ReturnType<typeof render>): string {
  const nodo = primero(porTestId(raizDe(pantalla), MAPA));
  const fuente = nodo.props.source as { html?: unknown } | undefined;
  if (fuente === undefined || typeof fuente.html !== 'string') {
    throw new Error('el WebView del mapa no trajo source.html');
  }
  return fuente.html;
}

function controles(raiz: Instancia): Instancia[] {
  return raiz.findAll(nodo => nodo.props.accessibilityRole === 'button');
}

describe('PantallaUbicacion · los cuatro estados de RG-4', () => {
  it('cargando: el encabezado está, con texto, y nada miente con puntos que no llegaron', () => {
    const pantalla = render(montar({ estado: { tipo: 'cargando' } }));

    expect(pantalla.getByText(`Ubicación de ${NOMBRE}`)).toBeTruthy();
    expect(pantalla.getByText('Leyendo la ubicación del día…')).toBeTruthy();
    expect(porTestId(raizDe(pantalla), MAPA)).toHaveLength(0);
  });

  it('vacío: el día sin puntos se DICE y qué hacer, no un error, y sin mapa (S2)', () => {
    const pantalla = render(montar({ estado: EXITO_VACIO }));

    expect(pantalla.getByText('Todavía no hay ubicaciones de este día')).toBeTruthy();
    expect(pantalla.getByText('Mirá otro día con los botones de arriba')).toBeTruthy();
    expect(porTestId(raizDe(pantalla), MAPA)).toHaveLength(0);
    expect(pantalla.queryByLabelText('Volver a intentar')).toBeNull();
  });

  it('error: SU mensaje del sobre — el 404 uniforme, verbatim — y UNA sola salida (RG-2/RG-4)', () => {
    const alReintentar = jest.fn();
    const pantalla = render(
      montar({
        estado: { tipo: 'error', mensaje: 'No encontramos ese perfil.' },
        alReintentar,
      }),
    );

    expect(pantalla.getByText('No encontramos ese perfil.')).toBeTruthy();
    expect(pantalla.queryByText('Sin permiso')).toBeNull();
    fireEvent.press(pantalla.getByLabelText('Volver a intentar'));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('sesión vencida (S12): la pantalla no dibuja nada, el navegador vuelve al login', () => {
    const vista = render(montar({ estado: { tipo: 'sesionVencida' } }));

    expect(vista.toJSON()).toBeNull();
  });

  it('éxito: el día del sobre con sus DOS controles de navegación (S3)', () => {
    const pantalla = render(montar());

    expect(pantalla.getByText('2026-03-14')).toBeTruthy();
    expect(pantalla.getByLabelText('Día anterior')).toBeTruthy();
    expect(pantalla.getByLabelText('Día siguiente')).toBeTruthy();
  });
});

describe('PantallaUbicacion · el último punto del día gana (S1)', () => {
  it('el mapa se centra en el punto de capturedAt MAYOR, no en el primero', () => {
    const pantalla = render(montar());

    // 15:00Z es el último que el servidor trajo: ese punto va en el mapa.
    expect(htmlDelMapa(pantalla)).toContain('L.marker([4.712, -74.0731]');
    expect(porTestId(raizDe(pantalla), MAPA)).toHaveLength(1);
  });

  it('la hora del ÚLTIMO punto, en la zona del PERFIL (RG-5)', () => {
    const pantalla = render(montar());

    // 15:00Z del servidor: 10:00 de pared en Bogotá — y no las 08:00 del punto anterior.
    expect(pantalla.getByText('Última ubicación a las 10:00')).toBeTruthy();
    expect(pantalla.queryByText('08:00')).toBeNull();
  });

  it('cuántos puntos trajo ese día: la cuenta es la del sobre', () => {
    const pantalla = render(montar());

    expect(pantalla.getByText('Puntos del día: 2')).toBeTruthy();
  });

  it('un punto solo: es él el último, con su hora', () => {
    const pantalla = render(montar({ estado: { tipo: 'exito', dia: '2026-03-14', puntos: [MANANA] } }));

    expect(htmlDelMapa(pantalla)).toContain('L.marker([4.711, -74.0721]');
    expect(pantalla.getByText('Última ubicación a las 08:00')).toBeTruthy();
    expect(pantalla.getByText('Puntos del día: 1')).toBeTruthy();
  });
});

describe('PantallaUbicacion · los controles hacen lo que dicen', () => {
  it('los dos controles del día y el de volver llaman a su acción', () => {
    const alRetrocederDia = jest.fn();
    const alAvanzarDia = jest.fn();
    const alRegresar = jest.fn();
    const pantalla = render(montar({ alRetrocederDia, alAvanzarDia, alRegresar }));

    fireEvent.press(pantalla.getByLabelText('Día anterior'));
    fireEvent.press(pantalla.getByLabelText('Día siguiente'));
    fireEvent.press(pantalla.getByLabelText('Volver'));

    expect(alRetrocederDia).toHaveBeenCalledTimes(1);
    expect(alAvanzarDia).toHaveBeenCalledTimes(1);
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });

  it('RG-6: todo control declara rol, etiqueta y pista', () => {
    const pantalla = render(montar());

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
