import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaRegistroFamiliar, type PropsPantallaRegistro } from '../PantallaRegistroFamiliar';
import type { EstadoRegistro } from '../useRegistroFamiliar';

/**
 * P2 en pantalla (S4, S5, S6, S14, C1, C8): el casillero de la Ley 1581 nace
 * desmarcado, los tres 400 caen junto al campo y todo control lleva rol,
 * etiqueta y pista. C1: el botón de alta DICE LA VERDAD — queda deshabilitado
 * sin casillero y mientras envía, y `accessibilityState` lo anuncia igual.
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
    alVolverALogin: jest.fn(),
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

  it('sin casillero: el botón queda DESHABILITADO y no llama, y lo anuncia (C1)', () => {
    // REESCRITO (C1): antes pinneaba el defecto («el botón sigue llamando»);
    // ahora pinnea la corrección — TalkBack lee un botón deshabilitado que
    // de verdad lo está.
    const props = propsPor({ tipo: 'escribiendo' });
    render(<PantallaRegistroFamiliar {...props} />);

    const boton = screen.getByRole('button', { name: 'Crear cuenta' });
    expect(boton.props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(boton);
    expect(props.alCrearCuenta).not.toHaveBeenCalled();
  });

  it('sin casillero, tocar Crear cuenta dice qué falta, no silencio (C1)', () => {
    const props = propsPor({ tipo: 'error', mensaje: 'Marcá la casilla para continuar', campo: 'terminos' });
    render(<PantallaRegistroFamiliar {...props} />);

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Marcá la casilla para continuar')).toBeTruthy();
  });
});

describe('PantallaRegistroFamiliar · los cuatro estados (RG-4)', () => {
  it('escribiendo con casillero marcado: el botón queda habilitado', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'escribiendo' })} acepta />);

    expect(screen.getByRole('header', { name: 'Crear tu cuenta' })).toBeTruthy();
    for (const nombre of ['Nombre completo', 'Correo', 'Clave']) {
      expect(screen.getByLabelText(nombre)).toBeTruthy();
    }
    const boton = screen.getByRole('button', { name: 'Crear cuenta' });
    expect(boton.props.accessibilityState).toMatchObject({ disabled: false });
  });

  // REESCRITO (C1): antes pinneaba el defecto («el botón no se deshabilita»,
  // citando RFN-2.1, que no habla de botones); ahora el `enviando` deshabilita
  // el botón y lo anuncia — mientras el envío vuela, no hay segundo envío.
  it('enviando: el texto va y el botón queda deshabilitado y lo anuncia (C1)', () => {
    render(<PantallaRegistroFamiliar {...propsPor({ tipo: 'enviando' })} acepta />);

    expect(screen.getByText('Creando tu cuenta...')).toBeTruthy();
    const boton = screen.getByRole('button', { name: 'Crear cuenta' });
    expect(boton.props.accessibilityState).toMatchObject({ disabled: true });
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

describe('PantallaRegistroFamiliar · la salida del alta (C8)', () => {
  it('«Ya tengo cuenta» es un control secundario con rol, etiqueta y pista', () => {
    const props = propsPor({ tipo: 'escribiendo' });
    render(<PantallaRegistroFamiliar {...props} />);

    const salida = screen.getByRole('button', { name: 'Ya tengo cuenta' });
    expect(salida.props.accessibilityLabel).toBe('Ya tengo cuenta');
    expect(salida.props.accessibilityHint).toBeTruthy();
    fireEvent.press(salida);
    expect(props.alVolverALogin).toHaveBeenCalledTimes(1);
  });
});
