import { fireEvent, render, screen } from '@testing-library/react-native';
import type { EstadoNuevaClave } from '../useNuevaClave';
import { PantallaNuevaClave } from '../PantallaNuevaClave';

/**
 * Pantalla P4b. La entrada de la clave es GRANDE (RF-4.2) y siempre
 * sensible; los estados (RG-4) pintan texto. RG-6: los tres atributos.
 */

function propsBase(estado: EstadoNuevaClave): {
  estado: EstadoNuevaClave;
  clave: string;
  alCambiarClave: (v: string) => void;
  alGuardar: () => void;
  alVolverALogin: () => void;
} {
  return {
    estado,
    clave: '',
    alCambiarClave: jest.fn(),
    alGuardar: jest.fn(),
    alVolverALogin: jest.fn(),
  };
}

describe('PantallaNuevaClave · los estados (RG-4, S2, S5)', () => {
  it('escribiendo: campo grande presente y botón deshabilitado sin clave', () => {
    render(<PantallaNuevaClave {...propsBase({ tipo: 'escribiendo' })} />);

    expect(screen.getByLabelText('Clave nueva')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guardar la clave' })).toBeDisabled();
  });

  it('exito: la pantalla cierra con la frase y la salida al login (S5)', () => {
    const props = propsBase({ tipo: 'exito' });
    render(<PantallaNuevaClave {...props} clave="clave1234" />);

    expect(screen.getByText('Se cambió tu clave.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Volver al inicio de sesión' }),
    ).toBeTruthy();
  });

  it('error: el mensaje del sobre es exacto (S6)', () => {
    render(
      <PantallaNuevaClave
        {...propsBase({ tipo: 'error', mensaje: 'El enlace no sirve' })}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('El enlace no sirve');
  });

  it('enviando: texto en el botón, siempre contando qué hace', () => {
    const props = propsBase({ tipo: 'enviando' });
    render(<PantallaNuevaClave {...props} clave="clave1234" />);

    expect(screen.getByText('Guardando la clave...')).toBeTruthy();
  });

  it('escribir y guardar llama sus callbacks', () => {
    const props = propsBase({ tipo: 'escribiendo' });
    render(<PantallaNuevaClave {...props} clave="clave1234" />);

    fireEvent(screen.getByRole('button', { name: 'Guardar la clave' }), 'onPress');
    fireEvent(screen.getByRole('button', { name: 'Volver al inicio de sesión' }), 'onPress');

    expect(props.alGuardar).toHaveBeenCalledTimes(1);
    expect(props.alVolverALogin).toHaveBeenCalledTimes(1);
  });
});
