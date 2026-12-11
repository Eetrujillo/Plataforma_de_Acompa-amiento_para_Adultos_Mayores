import { render, screen, fireEvent } from '@testing-library/react-native';
import { PantallaRedVinculada, type PropsPantallaRedVinculada } from '../PantallaRedVinculada';
import type { EstadoRedVinculada } from '../useRedVinculada';

/**
 * La pantalla de las dos listas de la cuenta (S3/S9): «Cuidadores en mi
 * lista» con la desvinculación CONFIRMADA en un modal que avisa que las
 * asignaciones caen, y «Familiares que te vincularon» sólo lectura. Cada
 * estado con su texto y una sola salida (RG-4).
 */

const LINKED_AT = '2026-11-06T22:00:00.000Z';
/** La frase EXACTA del aviso S9 dentro del modal. */
const AVISO_S9 =
  'Al desvincularlo se va de tu lista y pierde el acceso a todos los adultos mayores que le hayas asignado. Sus propuestas pendientes pasan a tu revisión.';

let alReintentar: jest.Mock;
let alRegresar: jest.Mock;
let alDesvincular: jest.Mock;

function propsDe(estado: EstadoRedVinculada): PropsPantallaRedVinculada {
  return { estado, alReintentar, alRegresar, alDesvincular };
}

function exito(): EstadoRedVinculada {
  return {
    tipo: 'exito',
    cuidadores: [
      { caregiverId: 'c1', fullName: 'Luis Rojo', linkedAt: LINKED_AT },
      { caregiverId: 'c2', fullName: 'Marta Azul', linkedAt: LINKED_AT },
    ],
    familiars: [{ familiarId: 'f1', fullName: 'Ana Gómez', linkedAt: LINKED_AT }],
  };
}

beforeEach(() => {
  alReintentar = jest.fn();
  alRegresar = jest.fn();
  alDesvincular = jest.fn();
});

describe('las dos listas (S3)', () => {
  it('los cuidadores con su botón Desvincular; los familiares son sólo lectura', () => {
    render(<PantallaRedVinculada {...propsDe(exito())} />);

    expect(screen.getByRole('header', { name: 'Cuidadores en mi lista' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Familiares que te vincularon' })).toBeTruthy();
    expect(screen.getByText('Luis Rojo')).toBeTruthy();
    expect(screen.getByText('Ana Gómez')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Desvincular a Luis Rojo' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Desvincular a Marta Azul' })).toHaveLength(1);
    // Ana Gómez no tiene botón: la lista de familiares no se edita acá.
    expect(screen.queryByRole('button', { name: /Ana Gómez/ })).toBeNull();
  });

  it('la desvinculación sale por el modal: Confirmar pasa el id, Cancelar no llama nada', () => {
    render(<PantallaRedVinculada {...propsDe(exito())} />);

    fireEvent.press(screen.getByRole('button', { name: 'Desvincular a Luis Rojo' }));
    expect(screen.getByText(AVISO_S9)).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alDesvincular).not.toHaveBeenCalled();
    expect(screen.queryByText(AVISO_S9)).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Desvincular a Luis Rojo' }));
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar desvinculación' }));
    expect(alDesvincular).toHaveBeenCalledTimes(1);
    expect(alDesvincular).toHaveBeenCalledWith('c1');
  });
});

describe('los estados (RG-4, RG-6)', () => {
  it('cargando con texto', () => {
    render(<PantallaRedVinculada {...propsDe({ tipo: 'cargando' })} />);

    expect(screen.getByText('Mirando tu red...')).toBeTruthy();
  });

  it('las dos listas vacías son el estado vacío, no un error', () => {
    render(<PantallaRedVinculada {...propsDe({ tipo: 'exito', cuidadores: [], familiars: [] })} />);

    expect(screen.getByText('Todavía no hay cuidadores en tu lista.')).toBeTruthy();
    expect(screen.getByText('Todavía no hay familiares que te hayan vinculado.')).toBeTruthy();
  });

  it('error con SU mensaje y UNA sola salida', () => {
    render(<PantallaRedVinculada {...propsDe({ tipo: 'error', mensaje: 'sin conexión' })} />);

    expect(screen.getByText('sin conexión')).toBeTruthy();
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('un 401 deja el árbol NULO: la voz la toma el navegador del login (S12)', () => {
    const vista = render(<PantallaRedVinculada {...propsDe({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});
