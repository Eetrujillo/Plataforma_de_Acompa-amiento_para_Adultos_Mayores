import { render, screen } from '@testing-library/react-native';
import { PantallaRutina } from '../PantallaRutina';
import { BotonSos } from '../../../sos/ui/BotonSos';
import type { EstadoSos } from '../../../sos/ui/useSos';
import type { EstadoRutina } from '../useRutina';
import { actividadRutina } from '../../__tests__/fabricas';

/** T5 · la banda reservada sostiene el botón real de P14 (S1, S10). */

const REPOSO: EstadoSos = { tipo: 'reposo' };

function listado(): EstadoRutina {
  return {
    tipo: 'lista',
    dia: '2024-03-15',
    desactualizada: false,
    actividades: [actividadRutina({ id: 'a', title: 'Caminar 20 min' })],
  };
}

function propsPantalla(estado: EstadoRutina) {
  return {
    estado,
    onRecargar: jest.fn(),
    ahora: Date.parse('2024-03-15T15:00:00.000Z'),
    sobreescrituras: new Map<string, boolean>(),
    timezone: 'America/Bogota',
  };
}

describe('la banda del SOS con el botón montado (S1, S10)', () => {
  function armar(): void {
    render(
      <PantallaRutina
        {...propsPantalla(listado())}
        botonSos={
          <BotonSos estado={REPOSO} iniciarPresion={jest.fn()} soltarPresion={jest.fn()} />
        }
      />,
    );
  }

  it('el botón es un control anunciado, no un espacio muerto', () => {
    armar();

    // Encontrado sin `includeHiddenElements`: para TalkBack el control existe
    // y entra al recorrido.
    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
    expect(screen.getByText('Mantené presionado 3 segundos')).toBeTruthy();
  });

  it('la banda deja de estar declarada decorativa-oculta cuando lo sostiene', () => {
    armar();

    const banda = screen.getByTestId('banda-sos', { includeHiddenElements: true });
    expect(banda.props.accessibilityElementsHidden).toBeUndefined();
    expect(banda.props.importantForAccessibility).toBeUndefined();
    expect(banda.props['aria-hidden']).toBeUndefined();
  });

  it('sin botón, la banda sigue siendo el hueco decorativo (preserva S11 de HU-018)', () => {
    render(<PantallaRutina {...propsPantalla(listado())} />);

    const banda = screen.getByTestId('banda-sos', { includeHiddenElements: true });
    expect(banda.props.accessibilityElementsHidden).toBe(true);
    expect(banda.props.importantForAccessibility).toBe('no-hide-descendants');
    // Sin el botón montado no hay control del SOS; el refresco de la cabecera
    // es el único botón legítimo del estado lista.
    expect(screen.queryByRole('button', { name: 'Pedir ayuda' })).toBeNull();
    expect(
      screen
        .getAllByRole('button')
        .filter(boton => boton.props.accessibilityLabel !== 'Actualizar rutina'),
    ).toHaveLength(0);
  });
});
