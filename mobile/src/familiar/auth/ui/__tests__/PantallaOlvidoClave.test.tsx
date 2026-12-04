import { fireEvent, render, screen } from '@testing-library/react-native';
import { PantallaOlvidoClave } from '../PantallaOlvidoClave';
import type { EstadoOlvido } from '../useOlvidoClave';

/**
 * Pantalla P4a. Presentacional: los estados (RG-4) pintan texto, nunca un
 * vacío; los controles llevan sus tres atributos de accesibilidad (RG-6).
 */

function propsBase(estado: EstadoOlvido): {
  estado: EstadoOlvido;
  restante: number | null;
  correo: string;
  alCambiarCorreo: (v: string) => void;
  alPedirEnlace: () => void;
  alVolverALogin: () => void;
} {
  return {
    estado,
    restante: null,
    correo: '',
    alCambiarCorreo: jest.fn(),
    alPedirEnlace: jest.fn(),
    alVolverALogin: jest.fn(),
  };
}

describe('PantallaOlvidoClave · los cuatro estados (RG-4, S1, S4)', () => {
  it('escribiendo: campo + botón deshabilitado sin correo', () => {
    render(
      <PantallaOlvidoClave
        {...propsBase({ tipo: 'escribiendo' })}
      />,
    );

    expect(screen.getByLabelText('Correo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir el enlace' })).toBeDisabled();
  });

  it('enviado: la frase genérica no dice si el correo existe (S4), y hay salida al login', () => {
    render(
      <PantallaOlvidoClave {...propsBase({ tipo: 'enviado' })} />,
    );

    expect(
      screen.getByText('Si ese correo tiene una cuenta, le enviamos un enlace.'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Pedir el enlace' }),
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Volver al inicio de sesión' })).toBeTruthy();
  });

  it('error: el mensaje del sobre se muestra tal cual con su salida única', () => {
    render(
      <PantallaOlvidoClave
        {...propsBase({
          tipo: 'error',
          mensaje: 'El correo no cumple el formato',
          bloqueado: false,
        })}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('El correo no cumple el formato');
  });

  it('enviando: el botón dice lo que hace, no un spinner (RG-4)', () => {
    const props = propsBase({ tipo: 'enviando' });
    render(<PantallaOlvidoClave {...props} correo="ana@x.com" />);

    expect(screen.getByText('Enviando...')).toBeTruthy();
  });

  it('tocar los controles dispara sus callbacks', () => {
    const props = propsBase({ tipo: 'escribiendo' });
    render(<PantallaOlvidoClave {...props} correo="ana@x.com" />);

    fireEvent(screen.getByRole('button', { name: 'Pedir el enlace' }), 'onPress');
    fireEvent(screen.getByRole('button', { name: 'Volver al inicio de sesión' }), 'onPress');

    expect(props.alPedirEnlace).toHaveBeenCalledTimes(1);
    expect(props.alVolverALogin).toHaveBeenCalledTimes(1);
  });
});
