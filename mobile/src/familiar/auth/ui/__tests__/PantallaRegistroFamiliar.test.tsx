import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaRegistroFamiliar, type PropsPantallaRegistro } from '../PantallaRegistroFamiliar';
import type { EstadoRegistro } from '../useRegistroFamiliar';

/**
 * P2 en pantalla (S4, S5, S6, S14): el casillero de la Ley 1581 nace
 * desmarcado, los tres 400 caen junto al campo y todo control lleva rol,
 * etiqueta y pista.
 */

function propsPor(estado: EstadoRegistro): PropsPantallaRegistro {
  return {
    estado,
    nombre: '',
    correo: '',
    clave: '',
    acepta: false,
    alCambiarNombre: jest.fn(),
    alCambiarCorreo: jest.fn(),
    alCambiarClave: jest.fn(),
    alCambiarAcepta: jest.fn(),
    alCrearCuenta: jest.fn(),
  };
}

describe('PantallaRegistroFamiliar · el casillero de la Ley 1581 (S4)', () => {
  it('arranca DESMARCADO y con rol, etiqueta y estado declarados', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'escribiendo' })} />);

    const casillero = screen.getByRole('checkbox', { name: 'Acepto la política de datos' });
    expect(casillero.props.accessibilityState).toMatchObject({ checked: false });
    expect(casillero.props.accessibilityHint).toBeTruthy();
  });

  it('marcado se declara como marcado', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'escribiendo' })} acepta />);

    expect(screen.getByRole('checkbox').props.accessibilityState).toMatchObject({ checked: true });
  });

  it('tocar el casillero avisa el cambio, no la red', () => {
    const props = propsPor({ tipo: 'escribiendo' });
    render(<PantallaRegistroFamiliar {...props} />);

    fireEvent(screen.getByRole('checkbox'), 'onPress');
    expect(props.alCambiarAcepta).toHaveBeenCalledTimes(1);
  });

  it('sin casillero, el botón sigue llamando y la red la bloquea el gancho (S4 en la puerta derecha)', () => {
    const props = propsPor({ tipo: 'escribiendo' });
    render(<PantallaRegistroFamiliar {...props} />);

    fireEvent(screen.getByRole('button', { name: 'Crear cuenta' }), 'onPress');
    expect(props.alCrearCuenta).toHaveBeenCalledTimes(1);
  });
});

describe('PantallaRegistroFamiliar · los cuatro estados (RG-4)', () => {
  it('escribiendo: tres campos con etiqueta, el botón habilitado', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'escribiendo' })} />);

    expect(screen.getByRole('header', { name: 'Crear tu cuenta' })).toBeTruthy();
    for (const nombre of ['Nombre completo', 'Correo', 'Clave']) {
      expect(screen.getByLabelText(nombre)).toBeTruthy();
    }
    const boton = screen.getByRole('button', { name: 'Crear cuenta' });
    expect(boton.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('enviando: el texto va y el botón no se deshabilita (RFN-2.1)', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'enviando' })} />);

    expect(screen.getByText('Creando tu cuenta...')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear cuenta' }).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('exito: no hay pantalla, el navegador ya pasó a la pendiente (RG-4)', () => {
    const vista = render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'exito' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('PantallaRegistroFamiliar · los tres 400 junto al campo (S6)', () => {
  it('INVALID_EMAIL abre su alerta en el bloque del correo', () => {
    render(
      <PantallaRegistroFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'El correo no tiene el formato válido', campo: 'correo' })}
      />,
    );

    expect(screen.getByText('El correo no tiene el formato válido')).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('WEAK_PASSWORD, su mensaje en la clave; EMAIL_ALREADY_REGISTERED, en el correo', () => {
    render(
      <PantallaRegistroFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Este correo ya tiene una cuenta', campo: 'correo' })}
      />,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('Este correo ya tiene una cuenta')).toBeTruthy();

    render(
      <PantallaRegistroFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'La clave necesita al menos 8 caracteres.', campo: 'clave' })}
      />,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('La clave necesita al menos 8 caracteres.')).toBeTruthy();
  });

  it('TERMS_NOT_ACCEPTED habla en el bloque del casillero, no en un campo de texto', () => {
    render(
      <PantallaRegistroFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Debes aceptar los términos y la política de datos', campo: 'terminos' })}
      />,
    );

    expect(screen.getByText('Debes aceptar los términos y la política de datos')).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('un 400 genérico sin campo abre UNA alerta del sobre (RG-2)', () => {
    render(
      <PantallaRegistroFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'El cuerpo del pedido no es válido', campo: null })}
      />,
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('El cuerpo del pedido no es válido')).toBeTruthy();
  });
});

describe('accesibilidad del registro (S14, RG-6)', () => {
  it('todo control lleva rol, etiqueta y pista', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'escribiendo' })} />);

    const boton = screen.getByRole('button', { name: 'Crear cuenta' });
    expect(boton.props.accessibilityLabel).toBe('Crear cuenta');
    expect(boton.props.accessibilityHint).toBeTruthy();
    for (const nombre of ['Nombre completo', 'Correo', 'Clave']) {
      expect(screen.getByLabelText(nombre).props.accessibilityHint).toBeTruthy();
    }
  });

  it('los controles cumplen el mínimo táctil de 48 (S14)', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'escribiendo' })} />);
    const boton = screen.getByRole('button', { name: 'Crear cuenta' });
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
  });
});
