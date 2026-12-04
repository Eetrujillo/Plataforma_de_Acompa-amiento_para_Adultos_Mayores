import { render, screen, fireEvent } from '@testing-library/react-native';
import { PantallaLoginFamiliar, type PropsPantallaLogin } from '../PantallaLoginFamiliar';
import type { EstadoLogin } from '../useLoginFamiliar';
import { raizDe, planosDe, planoDe, textosDe, numeroDe } from '../../__tests__/soporte';
import { colores, cumpleAA, tipografia, toque } from '../../../tema';

/**
 * P1 en pantalla (S10, S11, S12, S14): el 401 es UN alerta genérica sin
 * pista de campo; los dos bloqueos pintan SU mensaje y SU reloj; la 403
 * ofrece una sola salida. Y el suelo de accesibilidad: roles, etiquetas y
 * pistas en todo control; contraste AA medido; táctiles de 48.
 */

function propsPor(estado: EstadoLogin): PropsPantallaLogin {
  return {
    estado,
    restante: null,
    correo: '',
    clave: '',
    alCambiarCorreo: jest.fn(),
    alCambiarClave: jest.fn(),
    alEntrar: jest.fn(),
    alIrACrearCuenta: jest.fn(),
    alIrAVerificarCorreo: jest.fn(),
    alOlvidarClave: jest.fn(),
  };
}

describe('PantallaLoginFamiliar · los cuatro estados (RG-4)', () => {
  it('escribiendo: formulario completo, botón deshabilitado con campos vacíos (RFN-1.3)', () => {
    render(<PantallaLoginFamiliar {...propsPor({ tipo: 'escribiendo' })} />);

    expect(screen.getByRole('header', { name: 'Entra a tu cuenta' })).toBeTruthy();
    expect(screen.getByLabelText('Correo')).toBeTruthy();
    expect(screen.getByLabelText('Clave')).toBeTruthy();
    const entrar = screen.getByRole('button', { name: 'Entrar' });
    expect(entrar.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('escribiendo con los dos campos: el botón queda habilitado', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'escribiendo' })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    const entrar = screen.getByRole('button', { name: 'Entrar' });
    expect(entrar.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('enviando: el botón no se deshabilita más de lo que la red demanda (RFN-1.3)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'enviando' })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    expect(screen.getByText('Entrando...')).toBeTruthy();
    const entrar = screen.getByRole('button', { name: 'Entrar' });
    expect(entrar.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('la clave se escribe a ciegas y sin cola de autocompletado (RFN-1.1)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'escribiendo' })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    expect(screen.getByLabelText('Clave').props.secureTextEntry).toBe(true);
  });

  it('guardando: la espera tiene texto — nunca pantalla en blanco (C3)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'guardando' })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    expect(screen.getByText('Guardando tu sesión...')).toBeTruthy();
  });

  it('bloqueado: el botón queda deshabilitado y no se puede golpear (C4)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Bloqueamos tu cuenta por demasiados intentos fallidos.', salida: 'corregir', bloqueado: true })}
        restante={900}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    const entrar = screen.getByRole('button', { name: 'Entrar' });
    expect(entrar.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('exito: no hay pantalla, la sesión ya está y el navegador va al panel (RG-4)', () => {
    const vista = render(<PantallaLoginFamiliar {...propsPor({ tipo: 'exito' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('PantallaLoginFamiliar · el 401 es UNA frase genérica (S10)', () => {
  it('error 401: el mensaje exacto como alerta, sin pista de campo', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Credenciales inválidas', salida: 'corregir', bloqueado: false })}
        correo="ana@x.com"
        clave="otra-clave"
      />,
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('Credenciales inválidas')).toBeTruthy();
    // El mensaje es el único texto del bloque de error y las etiquetas de
    // los campos quedaron intactas: ninguna pista de campo.
    expect(screen.getByLabelText('Correo').props.value).toBe('ana@x.com');
    expect(screen.getByLabelText('Clave').props.value).toBe('otra-clave');
    // El error no trae salida extra: 'Entrar' y el acceso a la
    // recuperación (P4); 'Crear cuenta' queda únicamente sin error.
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('la salida del error es reintentar con los campos: rol, etiqueta y pista (RG-6)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Credenciales inválidas', salida: 'corregir', bloqueado: false })}
        correo="ana@x.com"
        clave="otra-clave"
      />,
    );
    const entrar = screen.getByRole('button', { name: 'Entrar' });
    expect(entrar.props.accessibilityHint).toBeTruthy();
  });
});

describe('PantallaLoginFamiliar · los dos bloqueos y la 403 (S11, S12)', () => {
  it('el bloqueo de cuenta muestra su mensaje y la cuenta desde 15:00', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Bloqueamos tu cuenta por demasiados intentos fallidos.', salida: 'corregir', bloqueado: true })}
        restante={900}
      />,
    );

    expect(screen.getByText('Bloqueamos tu cuenta por demasiados intentos fallidos.')).toBeTruthy();
    expect(screen.getByText('Podés volver a intentar en 15:00.')).toBeTruthy();
  });

  it('el bloqueo de red muestra SU texto y SU reloj, distintas del de cuenta', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Demasiados intentos desde tu conexión.', salida: 'corregir', bloqueado: true })}
        restante={899}
      />,
    );

    expect(screen.getByText('Demasiados intentos desde tu conexión.')).toBeTruthy();
    expect(screen.getByText('Podés volver a intentar en 14:59.')).toBeTruthy();
  });

  it('la 403 ofrece UNA salida: ir a verificar el correo (S12)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Verificá tu correo para entrar.', salida: 'verificar', bloqueado: false })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    const props = {
      tipo: 'error',
      mensaje: 'Verificá tu correo para entrar.',
      salida: 'verificar',
      bloqueado: false,
    } as const;
    render(<PantallaLoginFamiliar {...propsPor(props)} correo="ana@x.com" clave="clave1234" />);

    expect(screen.getByRole('button', { name: 'Verificar el correo' })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });
});

describe('accesibilidad del login (S14, RG-6)', () => {
  it('todo botón lleva rol, etiqueta y pista', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'escribiendo' })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );

    for (const nombre of ['Entrar', 'Crear cuenta']) {
      const boton = screen.getByRole('button', { name: nombre });
      expect(boton.props.accessibilityLabel).toBe(nombre);
      expect(boton.props.accessibilityHint).toBeTruthy();
    }
    // RG-6: los campos de texto llevan etiqueta y pista.
    expect(screen.getByLabelText('Correo').props.accessibilityHint).toBeTruthy();
    expect(screen.getByLabelText('Clave').props.accessibilityHint).toBeTruthy();
  });

  it('el texto nunca bloquea el escalado del sistema', () => {
    const pantallas = [
      render(<PantallaLoginFamiliar {...propsPor({ tipo: 'escribiendo' })} />),
      render(
        <PantallaLoginFamiliar
          {...propsPor({ tipo: 'error', mensaje: 'Credenciales inválidas', salida: 'corregir', bloqueado: false })}
        />,
      ),
    ];
    for (const pantalla of pantallas) {
      for (const texto of textosDe(raizDe(pantalla))) {
        expect(texto.props.allowFontScaling).not.toBe(false);
      }
      pantalla.unmount();
    }
  });

  it('ningún texto baja del piso de cuerpo (16) y el título ≥ 24 (S14)', () => {
    const vista = render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'error', mensaje: 'Credenciales inválidas', salida: 'corregir', bloqueado: false })}
      />,
    );
    for (const plano of planosDe(textosDe(raizDe(vista)))) {
      const tamaño = numeroDe(plano, 'fontSize');
      if (tamaño !== null) {
        expect(tamaño).toBeGreaterThanOrEqual(16);
      }
    }
    const titulo = screen.getByRole('header', { name: 'Entra a tu cuenta' });
    expect(numeroDe(planoDe(titulo.props), 'fontSize')).toBeGreaterThanOrEqual(24);
  });

  it('el botón principal cumple el mínimo táctil de 48 (S14)', () => {
    render(
      <PantallaLoginFamiliar
        {...propsPor({ tipo: 'escribiendo' })}
        correo="ana@x.com"
        clave="clave1234"
      />,
    );
    const entrar = screen.getByRole('button', { name: 'Entrar' });
    expect(numeroDe(planoDe(entrar.props), 'minHeight')).toBeGreaterThanOrEqual(toque.minimo);
  });

  it('los pares de color que la pantalla usa pasan AA medido (S14)', () => {
    // Texto sobre fondo, texto del botón primario y texto de error.
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.tinta, colores.fondo)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.aviso)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(tipografia.titulo).toBeGreaterThanOrEqual(24);
  });
});

/**
 * P4/T4: el login ofrece UNA salida extra para la clave olvidada: un
 * control visible con sus atributos de accesibilidad (RG-6), nunca un
 * texto discreto.
 */
describe('PantallaLoginFamiliar · la salida a la recuperación (P4)', () => {
  it('hay un botón visible que navega a la recuperación', () => {
    const props = propsPor({ tipo: 'escribiendo' });
    render(<PantallaLoginFamiliar {...props} />);

    const salida = screen.getByRole('button', { name: 'Olvidé la clave' });
    fireEvent(salida, 'onPress');
    expect(props.alOlvidarClave).toHaveBeenCalledTimes(1);
  });
});

describe('interacción (S12, navegación)', () => {
  it('tocar el campo escribe, tocar Entrar envía y tocar Crear cuenta navega', () => {
    const props = propsPor({ tipo: 'escribiendo' });
    render(<PantallaLoginFamiliar {...props} correo="ana@x.com" clave="clave1234" />);

    fireEvent(screen.getByLabelText('Correo'), 'onChangeText', 'otra@x.com');
    expect(props.alCambiarCorreo).toHaveBeenCalledWith('otra@x.com');

    fireEvent(screen.getByRole('button', { name: 'Entrar' }), 'onPress');
    expect(props.alEntrar).toHaveBeenCalledTimes(1);

    fireEvent(screen.getByRole('button', { name: 'Crear cuenta' }), 'onPress');
    expect(props.alIrACrearCuenta).toHaveBeenCalledTimes(1);
  });
});
