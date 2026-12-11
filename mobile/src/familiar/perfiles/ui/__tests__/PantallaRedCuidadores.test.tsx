import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaRedCuidadores, type PropsRedCuidadores } from '../PantallaRedCuidadores';
import type { PerfilSenior } from '../../datos/puertoPerfiles';
import type { CuidadorVinculado } from '../../datos/puertoRed';
import { anfitrionesDe, raizDe, textosDe, type Instancia } from '../../../auth/__tests__/soporte';

/**
 * La pantalla P8 (HU-005, desvincular de HU-012), tras S2 de rol-cuidador
 * (T9): «cada perfil de Adulto Mayor está vinculado exclusivamente a un
 * único Familiar... no existen sub-roles de familiares observadores ni
 * administradores secundarios». La pantalla ya NO ofrece invitar familiares
 * secundarios: ni formulario, ni aviso del 202, ni lista de invitaciones
 * pendientes, ni revocación. Lo que queda: el listado de quién tiene acceso
 * con la etiqueta de PRINCIPAL por texto y forma — nunca sólo color (SN-4) —,
 * la transferencia de la etiqueta y la desvinculación con su tarjeta grande
 * (RF-8.4). SU mensaje del contrato en el error (RG-2) y los cuatro estados
 * (RG-4).
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'LINKED',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const JUAN: CuidadorVinculado = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Juan Gómez',
  role: 'OWNER',
  linkedAt: '2026-10-01T10:00:00.000Z',
};

const MARIA: CuidadorVinculado = {
  id: '507f1f77bcf86cd799439013',
  fullName: 'María López',
  role: 'FAMILY',
  linkedAt: '2026-11-05T20:41:00.000Z',
};

let puertosProps: PropsRedCuidadores;
let alReintentar: jest.Mock;
let alRegresar: jest.Mock;
let alAsignarPrincipal: jest.Mock;
let alDesvincular: jest.Mock;

beforeEach(() => {
  alReintentar = jest.fn();
  alRegresar = jest.fn();
  alAsignarPrincipal = jest.fn();
  alDesvincular = jest.fn();
  puertosProps = {
    senior: ROSA,
    estado: { tipo: 'cargando' },
    alReintentar,
    alRegresar,
    alAsignarPrincipal,
    alDesvincular,
  };
});

function conExito(overrides: { cuidadores?: CuidadorVinculado[] } = {}): PropsRedCuidadores {
  return {
    ...puertosProps,
    estado: { tipo: 'exito', cuidadores: overrides.cuidadores ?? [JUAN, MARIA] },
  };
}

function propsPor(estado: PropsRedCuidadores['estado']): PropsRedCuidadores {
  return { ...puertosProps, estado };
}

describe('la superficie de invitación ya no existe (S2 de rol-cuidador, T9)', () => {
  it('no ofrece invitar: ni campo de correo, ni botón, ni encabezado', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    expect(screen.queryByLabelText('Correo del familiar a invitar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Invitar' })).toBeNull();
    expect(screen.queryByText('Invitar a otro familiar')).toBeNull();
  });

  it('no muestra invitaciones pendientes ni revocación', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    expect(screen.queryByText('Invitaciones pendientes')).toBeNull();
    expect(screen.queryByText('No hay invitaciones pendientes.')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Revocar la invitación de ana@example.com' }),
    ).toBeNull();
  });

  it('el aviso fijo del 202 ya no existe', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    expect(
      screen.queryByText(
        'La invitación se envió. La persona la acepta desde su propio correo; si todavía no tiene cuenta, se registra con esa dirección.',
      ),
    ).toBeNull();
  });

  it('el listado de acceso y la desvinculación SIGUEN ahí (HU-005, HU-012)', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    expect(screen.getByText('Familiares vinculados')).toBeTruthy();
    expect(screen.getByText('Juan Gómez')).toBeTruthy();
    expect(screen.getByText('María López')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Desvincular a María López' })).toBeTruthy();
  });
});

describe('el listado de los vinculados (P8a, HU-005, SN-4)', () => {
  it('muestra a cada vinculado con SU orden y muestra la etiqueta de PRINCIPAL por texto', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    expect(screen.getByText('Juan Gómez')).toBeTruthy();
    expect(screen.getByText('María López')).toBeTruthy();
    expect(screen.getByText('Cuidador principal')).toBeTruthy();
    expect(screen.getByText('Familiar')).toBeTruthy();
    const textos = textosDe(screen.root as unknown as Instancia).map(nodo =>
      String(nodo.props.children ?? ''),
    );
    expect(textos.indexOf('Juan Gómez')).toBeLessThan(textos.indexOf('María López'));
  });

  it('la etiqueta de principal se distingue por FORMA, no sólo por color (SN-4)', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    const principal = screen.getByText('Cuidador principal');
    const planoPrincipal = StyleSheet.flatten(principal.props.style) as Record<string, unknown>;
    expect(planoPrincipal.fontWeight).toBe('bold');

    const familiar = screen.getByText('Familiar');
    const planoFamiliar = StyleSheet.flatten(familiar.props.style) as Record<string, unknown>;
    expect(planoFamiliar.fontWeight).not.toBe('bold');
  });

  it('al PRINCIPAL no se le ofrece desvincular ni asignar: el servidor respondería 409 garantizado (RF-8.4)', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    expect(screen.queryByRole('button', { name: /Desvincular a Juan Gómez/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Asignar principal a Juan Gómez/ })).toBeNull();
  });
});

describe('la confirmación de las acciones (RF-8.4): un toque no dispara NADA', () => {
  it('Desvincular: sin confirmar NO va el DELETE; confirmado va CON SU id; cancelar no hace nada (HU-012, RF-8.5)', () => {
    const props = conExito();
    render(<PantallaRedCuidadores {...props} />);

    // RF-8.4: la tarjeta de confirmación se abre ANTES de cualquier DELETE.
    fireEvent.press(screen.getByRole('button', { name: 'Desvincular a María López' }));
    expect(alDesvincular).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'No, cancelar' }));
    expect(alDesvincular).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Sí, quitar el acceso' })).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Desvincular a María López' }));
    expect(screen.getByText('¿Quitar el acceso de María López a este perfil?', { exact: false })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Sí, quitar el acceso' }));
    expect(alDesvincular).toHaveBeenCalledTimes(1);
    expect(alDesvincular).toHaveBeenCalledWith('507f1f77bcf86cd799439013');
  });

  it('Asignar principal: confirmado va el PUT con el id del vinculado elegido (P8d)', () => {
    const props = conExito();
    render(<PantallaRedCuidadores {...props} />);

    fireEvent.press(screen.getByRole('button', { name: 'Asignar principal a María López' }));
    expect(alAsignarPrincipal).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'Sí, asignar la etiqueta de principal' }));
    expect(alAsignarPrincipal).toHaveBeenCalledTimes(1);
    expect(alAsignarPrincipal).toHaveBeenCalledWith('507f1f77bcf86cd799439013');
  });

  it('las tarjetas usan el mismo control grande: 48 mínimo y una sola tarjeta a la vez', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    fireEvent.press(screen.getByRole('button', { name: 'Desvincular a María López' }));
    const confirmar = screen.getByRole('button', { name: 'Sí, quitar el acceso' });
    const plano = StyleSheet.flatten(confirmar.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
    // Sólo la tarjeta actual está abierta: no hay otra confirmación pendiente.
    expect(screen.queryByRole('button', { name: 'Sí, asignar la etiqueta de principal' })).toBeNull();
  });
});

describe('los cuatro estados de la pantalla (RG-4)', () => {
  it('carga con texto, no con un spinner desnudo', () => {
    render(<PantallaRedCuidadores {...propsPor({ tipo: 'cargando' })} />);

    expect(screen.getByText('Mirando la red de cuidadores...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Red de cuidadores' })).toBeTruthy();
  });

  it('error con SU mensaje y UNA sola salida (RG-4); nunca el código del sobre (RG-1, RG-2)', () => {
    const props = propsPor({
      tipo: 'error',
      mensaje: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
    });
    render(<PantallaRedCuidadores {...props} />);

    expect(
      screen.getByText('Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular'),
    ).toBeTruthy();
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(props.alReintentar).toHaveBeenCalledTimes(1);
    const reunidos = textosDe(screen.root as unknown as Instancia)
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    expect(reunidos).not.toMatch(/CURRENT_OWNER/);
    expect(reunidos).not.toMatch(/"error"/);
  });

  it('carga con lista vacía: el vacío es un texto accionable (RG-4)', () => {
    render(<PantallaRedCuidadores {...conExito({ cuidadores: [] })} />);

    expect(screen.getByText('Todavía no hay familiares vinculados.')).toBeTruthy();
  });

  it('sesión vencida (S12): la pantalla no dibuja nada, el navegador vuelve al login', () => {
    const vista = render(<PantallaRedCuidadores {...propsPor({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('accesibilidad y táctiles (RG-6, SN-2)', () => {
  it('todo control lleva rol, etiqueta y pista', () => {
    const vista = render(<PantallaRedCuidadores {...conExito()} />);

    const controles = anfitrionesDe(raizDe(vista)).filter(
      nodo => nodo.props.accessibilityRole !== undefined,
    );
    expect(controles.length).toBeGreaterThan(0);
    for (const control of controles) {
      expect(control.props.accessibilityLabel).toBeTruthy();
      expect(control.props.accessibilityHint).toBeTruthy();
    }
  });

  it('todos los botones cumplen el mínimo táctil de 48 (SN-2)', () => {
    render(<PantallaRedCuidadores {...conExito()} />);

    for (const nombre of [
      'Volver al panel',
      'Desvincular a María López',
      'Asignar principal a María López',
    ]) {
      const boton = screen.getByRole('button', { name: nombre });
      const planos = Array.isArray(boton.props.style)
        ? (boton.props.style.filter(Boolean) as unknown[])
            .map(estilo => StyleSheet.flatten(estilo as never) as Record<string, unknown>)
        : [StyleSheet.flatten(boton.props.style) as Record<string, unknown>];
      const alturas = planos.map(plano => plano.minHeight);
      expect(alturas.filter(valor => typeof valor === 'number').some(valor => Number(valor) >= 48)).toBe(true);
    }
  });
});
