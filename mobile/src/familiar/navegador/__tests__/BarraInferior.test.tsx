import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import { BarraInferior, type DestinoFamiliar } from '../BarraInferior';
import { colores, tipografia } from '../../tema';

/**
 * S1/S2: la barra de navegación inferior del binario familiar. Cuatro destinos
 * del sistema (Inicio · Rutina · Bitácora · Familia), botones con etiqueta de
 * texto —no hay librería de íconos—, columna de igual ancho con alto mínimo 64,
 * etiqueta de 16, activo en `tinta` con peso 700 e indicador, inactivo en
 * `tintaSecundaria`. El que decide qué vista se ve es el flujo del panel; acá
 * se mide la barra sola.
 */

const ETIQUETAS = ['Inicio', 'Rutina', 'Bitácora', 'Familia'];
const DESTINOS: DestinoFamiliar[] = ['inicio', 'rutina', 'bitacora', 'familia'];

function estiloDe(testID: string): ViewStyle {
  return StyleSheet.flatten(
    screen.getByTestId(testID).props.style as StyleProp<ViewStyle>,
  ) as ViewStyle;
}

function estiloDeTexto(etiqueta: string): TextStyle {
  return StyleSheet.flatten(
    screen.getByText(etiqueta).props.style as StyleProp<TextStyle>,
  ) as TextStyle;
}

describe('la barra inferior del familiar (S1, S2)', () => {
  it('ofrece los cuatro destinos del sistema en orden, cada uno como botón con su etiqueta y su testID', () => {
    render(<BarraInferior activo="inicio" alElegir={jest.fn()} />);

    const botones = screen.getAllByRole('button');
    expect(botones).toHaveLength(4);
    expect(botones.map(boton => boton.props.accessibilityLabel)).toEqual(ETIQUETAS);
    for (const destino of DESTINOS) {
      expect(screen.getByTestId(`destino-${destino}`)).toBeTruthy();
    }
    expect(screen.getByTestId('barra-inferior')).toBeTruthy();
  });

  it('marca con accessibilityState selected SÓLO el destino activo', () => {
    render(<BarraInferior activo="bitacora" alElegir={jest.fn()} />);

    for (const destino of DESTINOS) {
      expect(screen.getByTestId(`destino-${destino}`).props.accessibilityState).toEqual({
        selected: destino === 'bitacora',
      });
    }
  });

  it('tocar un destino avisa cuál se eligió', () => {
    const alElegir = jest.fn();
    render(<BarraInferior activo="inicio" alElegir={alElegir} />);

    fireEvent.press(screen.getByRole('button', { name: 'Familia' }));

    expect(alElegir).toHaveBeenCalledTimes(1);
    expect(alElegir).toHaveBeenCalledWith('familia');
  });

  it('cada destino es una columna de igual ancho con alto mínimo 64 y área táctil de sobra', () => {
    render(<BarraInferior activo="inicio" alElegir={jest.fn()} />);

    for (const destino of DESTINOS) {
      const estilo = estiloDe(`destino-${destino}`);
      expect(estilo.flex).toBe(1);
      expect(estilo.minHeight).toBe(64);
    }
  });

  it('pinta la etiqueta a 16: activa en tinta con peso 700 e indicador, inactiva en tintaSecundaria', () => {
    render(<BarraInferior activo="inicio" alElegir={jest.fn()} />);

    const activa = estiloDeTexto('Inicio');
    expect(activa.fontSize).toBe(tipografia.cuerpoSecundario);
    expect(activa.color).toBe(colores.tinta);
    expect(activa.fontWeight).toBe('700');

    const inactiva = estiloDeTexto('Rutina');
    expect(inactiva.fontSize).toBe(tipografia.cuerpoSecundario);
    expect(inactiva.color).toBe(colores.tintaSecundaria);

    // El indicador del activo se ve; el del inactivo queda sin pintar.
    const indicadorActivo = estiloDe('indicador-inicio');
    expect(indicadorActivo.backgroundColor).toBe(colores.tinta);
    expect(indicadorActivo.height).toBe(4);
    const indicadorInactivo = estiloDe('indicador-rutina');
    expect(indicadorInactivo.backgroundColor).toBe('transparent');
  });
});
