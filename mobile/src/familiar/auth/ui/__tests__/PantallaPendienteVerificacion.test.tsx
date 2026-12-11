import { render, screen, fireEvent } from '@testing-library/react-native';
import {
  PantallaPendienteVerificacion,
  type PropsPendiente,
} from '../PantallaPendienteVerificacion';
import type { EstadoPendiente } from '../usePendienteVerificacion';

/**
 * P3 en pantalla (S7, S8, S14): registro ⇒ pendiente; reenvío con la cuenta
 * del 429 deshabilitada; confirmado ofrece ir al login. El canje 🔴 quedó
 * bloqueado por R4: esta pantalla no pide un token al usuario bajo ninguna
 * forma (no hay campo, no hay pegado, no hay deep link todavía).
 */

function propsPor(estado: EstadoPendiente): PropsPendiente {
  return {
    estado,
    correo: 'ana@x.com',
    restante: null,
    alPedirOtroEnlace: jest.fn(),
    alEntrar: jest.fn(),
    alYaTengoCuenta: jest.fn(),
  };
}

describe('PantallaPendienteVerificacion · estado pendiente del registro (S7, RF-3.1)', () => {
  it('muestra el literal «Te enviamos el enlace…» y a quién', () => {
    render(<PantallaPendienteVerificacion {...propsPor({ tipo: 'pendiente', enviado: true })} />);

    expect(screen.getByRole('header', { name: 'Revisá tu correo' })).toBeTruthy();
    expect(screen.getByText('Te enviamos el enlace de verificación.')).toBeTruthy();
    expect(screen.getByText('Lo mandamos a ana@x.com.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir otro enlace' }).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('cuando el envío del registro falló, la pantalla no miente (S5, verificationSent=false)', () => {
    render(<PantallaPendienteVerificacion {...propsPor({ tipo: 'pendiente', enviado: false })} />);

    expect(screen.getByRole('header', { name: 'Revisá tu correo' })).toBeTruthy();
    expect(screen.getByText('El enlace todavía no salió.')).toBeTruthy();
    // El reenvío es la salida en los dos casos.
    expect(screen.getByRole('button', { name: 'Pedir otro enlace' })).toBeTruthy();
  });

  it('sin correo no hay línea rota: el estado vacío se declara (C10)', () => {
    render(
      <PantallaPendienteVerificacion {...propsPor({ tipo: 'pendiente', enviado: false })} correo="" />,
    );

    expect(screen.getByText('No sabemos a qué correo llegó el enlace.')).toBeTruthy();
    expect(screen.queryByText(/Lo mandamos a/)).toBeNull();
  });
});

describe('PantallaPendienteVerificacion · reenvío bajo contrato (S8, RF-3.2)', () => {
  it('mientras pide, el botón queda deshabilitado y con texto (RG-4)', () => {
    render(<PantallaPendienteVerificacion {...propsPor({ tipo: 'reenviando' })} />);

    expect(screen.getByText('Pidiendo el enlace...')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir otro enlace' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('el 429 muestra SU texto, deshabilita el botón y enseña 1:00:00', () => {
    render(
      <PantallaPendienteVerificacion
        {...propsPor({ tipo: 'error', mensaje: 'Pediste demasiados enlaces de verificación.', bloqueado: true })}
        restante={3600}
      />,
    );

    expect(screen.getByText('Pediste demasiados enlaces de verificación.')).toBeTruthy();
    expect(screen.getByText('Podés pedir otro enlace en 1:00:00.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir otro enlace' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('tras la ventana, el botón vuelve a estar disponible (sin rueda por detrás)', () => {
    render(<PantallaPendienteVerificacion {...propsPor({ tipo: 'pendiente', enviado: true })} />);

    fireEvent(screen.getByRole('button', { name: 'Pedir otro enlace' }), 'onPress');
    expect(screen.getByRole('button', { name: 'Pedir otro enlace' }).props.accessibilityState).toMatchObject({ disabled: false });
  });
});

describe('PantallaPendienteVerificacion · enlace vencido y confirmado (S7, S8)', () => {
  it('INVALID_TOKEN es la MISMA frase (RG-2), y la salida sigue siendo pedir otro enlace', () => {
    render(
      <PantallaPendienteVerificacion
        {...propsPor({ tipo: 'error', mensaje: 'El enlace de verificación no es válido o venció.', bloqueado: false })}
      />,
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('El enlace de verificación no es válido o venció.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir otro enlace' }).props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('confirmado: el texto del estado y UNA salida, ir a entrar sin sesión (S7)', () => {
    render(<PantallaPendienteVerificacion {...propsPor({ tipo: 'confirmado' })} />);

    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    expect(screen.getByText('Tu correo quedó verificado.')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('accesibilidad de la pendiente (S14, RG-6)', () => {
  it('la salida «Ya tengo cuenta» lleva rol, etiqueta y pista (C8)', () => {
    const props = propsPor({ tipo: 'pendiente', enviado: true });
    render(<PantallaPendienteVerificacion {...props} />);

    const salida = screen.getByRole('button', { name: 'Ya tengo cuenta' });
    expect(salida.props.accessibilityHint).toBeTruthy();
    fireEvent.press(salida);
    expect(props.alYaTengoCuenta).toHaveBeenCalledTimes(1);
  });

  it('todo control lleva rol, etiqueta y pista', () => {
    const props = propsPor({ tipo: 'pendiente', enviado: true });
    render(<PantallaPendienteVerificacion {...props} />);

    const boton = screen.getByRole('button', { name: 'Pedir otro enlace' });
    expect(boton.props.accessibilityLabel).toBe('Pedir otro enlace');
    expect(boton.props.accessibilityHint).toBeTruthy();

    fireEvent(boton, 'onPress');
    expect(props.alPedirOtroEnlace).toHaveBeenCalledTimes(1);
  });

  it('en confirmado, la única salida lleva rol, etiqueta y pista', () => {
    const props = propsPor({ tipo: 'confirmado' });
    render(<PantallaPendienteVerificacion {...props} />);

    const boton = screen.getByRole('button', { name: 'Ir a entrar' });
    expect(boton.props.accessibilityHint).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);

    fireEvent(boton, 'onPress');
    expect(props.alEntrar).toHaveBeenCalledTimes(1);
  });
});
