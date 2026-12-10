import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { PantallaRutina } from '../PantallaRutina';
import { BotonSos } from '../../../sos/ui/BotonSos';
import { toque } from '../../../tema';
import type { EstadoRutina } from '../useRutina';
import type { EstadoSos } from '../../../sos/ui/useSos';
import { actividadRutina } from '../../__tests__/fabricas';

/**
 * P15 S3: la tarjeta se abre desde la rutina CON UN TOQUE. La entrada vive en
 * la pantalla de la rutina, y P14 S1 sigue rigiendo: el SOS queda a la vista —
 * la entrada no lo reemplaza ni lo tapa (SN-10).
 */

const REPOSO: EstadoSos = { tipo: 'reposo' };

function listado(): EstadoRutina {
  return {
    tipo: 'lista',
    dia: '2024-03-15',
    desactualizada: false,
    actividades: [actividadRutina({ id: 'a', title: 'Caminar 20 min' })],
  };
}

function propsPantalla(estado: EstadoRutina): {
  estado: EstadoRutina;
  onRecargar: () => void;
  ahora: number;
  sobreescrituras: Map<string, boolean>;
  timezone: string;
} {
  return {
    estado,
    onRecargar: jest.fn(),
    ahora: Date.parse('2024-03-15T15:00:00.000Z'),
    sobreescrituras: new Map<string, boolean>(),
    timezone: 'America/Bogota',
  };
}

describe('la entrada a la tarjeta médica desde la rutina (P15 S3)', () => {
  it('la entrada existe sin pasos intermedios: es un botón grande con texto, rol, etiqueta y pista', () => {
    render(<PantallaRutina {...propsPantalla(listado())} onAbrirFicha={jest.fn()} />);

    const boton = screen.getByRole('button', { name: 'Mi tarjeta médica' });
    expect(screen.getByA11yHint('Muestra tu ficha para una emergencia')).toBeTruthy();
    expect(screen.getByText('Mi tarjeta médica')).toBeTruthy();

    const plano = StyleSheet.flatten(boton.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null;
    expect(plano?.minHeight).toBeGreaterThanOrEqual(toque.minimo);
  });

  it('un toque abre la tarjeta: el navegador es decisión de la composición (S3)', () => {
    const abrir = jest.fn();
    render(<PantallaRutina {...propsPantalla(listado())} onAbrirFicha={abrir} />);

    fireEvent.press(screen.getByRole('button', { name: 'Mi tarjeta médica' }));
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('la entrada NO oculta el SOS: los dos controles están a la vista (P14 S1, SN-10)', () => {
    render(
      <PantallaRutina
        {...propsPantalla(listado())}
        onAbrirFicha={jest.fn()}
        botonSos={
          <BotonSos estado={REPOSO} iniciarPresion={jest.fn()} soltarPresion={jest.fn()} />
        }
      />,
    );

    expect(screen.getByRole('button', { name: 'Mi tarjeta médica' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
  });

  it('sin navegación de ficha no hay botón muerto (P13 R2: no falla al tocar)', () => {
    render(<PantallaRutina {...propsPantalla(listado())} />);

    expect(screen.queryByRole('button', { name: 'Mi tarjeta médica' })).toBeNull();
  });
});
