import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import {
  PantallaDesvinculacionDispositivo,
  type PropsDesvinculacionDispositivo,
} from '../PantallaDesvinculacionDispositivo';
import type { PerfilSenior } from '../../datos/puertoPerfiles';
import type { CuidadorVinculado } from '../../datos/puertoRed';
import type { EstadoDesvinculacion } from '../useDesvinculacionDispositivo';
import { anfitrionesDe, raizDe, textosDe, type Instancia } from '../../../auth/__tests__/soporte';

/**
 * La pantalla P9 (pantallas-front §3 P9, HU-012): el DELETE del dispositivo no
 * sale de un toque — la tarjeta de confirmación grande nombra la consecuencia,
 * anuncia «Las actividades y la bitácora se conservan» (RF-9.2 visual) y
 * cancelar no deja rastro (RF-9.1, pin de seguridad). El 409 CURRENT_OWNER
 * muestra SU mensaje del sobre y OFRECE la transferencia con el puerto de P8
 * (RF-9.3). RG-3: no queda token alguno en la pantalla.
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

const MENSAJE_DEL_SOBRE = 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular';

let alReintentar: jest.Mock;
let alDesvincular: jest.Mock;
let alTransferirA: jest.Mock;
let puertosProps: PropsDesvinculacionDispositivo;

beforeEach(() => {
  alReintentar = jest.fn();
  alDesvincular = jest.fn();
  alTransferirA = jest.fn();
  puertosProps = {
    senior: ROSA,
    estado: {
      tipo: 'exito',
      contexto: { senior: ROSA, cuidadores: [JUAN, MARIA] },
    },
    alReintentar,
    alDesvincular,
    alTransferirA,
  };
});

function conEstado(estado: EstadoDesvinculacion): PropsDesvinculacionDispositivo {
  return { ...puertosProps, estado };
}

describe('la desvinculación del dispositivo (RF-9.1): un toque no dispara NADA', () => {
  it('sin confirmar el modal NO va el DELETE; confirmado va; cancelar no deja rastro (pin de seguridad)', () => {
    render(<PantallaDesvinculacionDispositivo {...puertosProps} />);

    expect(alDesvincular).not.toHaveBeenCalled();

    // La tarjeta se abre ANTES de cualquier DELETE: ésta es la primera mitad
    // del doble toque.
    fireEvent.press(screen.getByRole('button', { name: 'Desvincular el dispositivo' }));
    expect(alDesvincular).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sí, desvincular el dispositivo' })).toBeTruthy();

    // «No, cancelar» cierra sin rastro: ninguna salida ni ningún DELETE.
    fireEvent.press(screen.getByRole('button', { name: 'No, cancelar' }));
    expect(alDesvincular).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Sí, desvincular el dispositivo' })).toBeNull();

    // Confirmado va el DELETE: el segundo toque del doble.
    fireEvent.press(screen.getByRole('button', { name: 'Desvincular el dispositivo' }));
    fireEvent.press(screen.getByRole('button', { name: 'Sí, desvincular el dispositivo' }));
    expect(alDesvincular).toHaveBeenCalledTimes(1);
  });

  it('la tarjeta nombra la consecuencia y anuncia la conservación que el contrato ampara (RF-9.2 visual)', () => {
    render(<PantallaDesvinculacionDispositivo {...puertosProps} />);

    fireEvent.press(screen.getByRole('button', { name: 'Desvincular el dispositivo' }));

    expect(
      screen.getByText(
        '¿Quitar el dispositivo de Rosa Pérez? El teléfono pierde el acceso al perfil y las sesiones previas se cierran.',
        { exact: false },
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Las actividades y la bitácora se conservan/, { exact: false })).toBeTruthy();
  });

  it('la conservación también se declara en pantalla, fuera de la tarjeta (RF-9.2 visual)', () => {
    render(<PantallaDesvinculacionDispositivo {...puertosProps} />);

    expect(screen.getByText(/La actividad y la bitácora se conservan/, { exact: false })).toBeTruthy();
    const reunido = textosDe(screen.root as unknown as Instancia)
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    expect(reunido).not.toMatch(/pin/i);
    expect(reunido).not.toMatch(/token/i);
  });
});

describe('la red que queda (RF-9.2 visual, SN-4)', () => {
  it('muestra la red con SU orden y la etiqueta de PRINCIPAL por texto y forma', () => {
    render(<PantallaDesvinculacionDispositivo {...puertosProps} />);

    expect(screen.getByText('Juan Gómez')).toBeTruthy();
    expect(screen.getByText('María López')).toBeTruthy();
    expect(screen.getByText('Cuidador principal')).toBeTruthy();
    expect(screen.getByText('Familiar')).toBeTruthy();

    const principal = screen.getByText('Cuidador principal');
    const planoPrincipal = StyleSheet.flatten(principal.props.style) as Record<string, unknown>;
    expect(planoPrincipal.fontWeight).toBe('bold');

    const familiar = screen.getByText('Familiar');
    const planoFamiliar = StyleSheet.flatten(familiar.props.style) as Record<string, unknown>;
    expect(planoFamiliar.fontWeight).not.toBe('bold');
  });

  it('sin familiares vinculados el vacío dice qué pasa (RG-4)', () => {
    render(
      <PantallaDesvinculacionDispositivo
        {...conEstado({ tipo: 'exito', contexto: { senior: ROSA, cuidadores: [] } })}
      />,
    );

    expect(screen.getByText('Todavía no hay familiares vinculados.')).toBeTruthy();
  });
});

describe('el 409 CURRENT_OWNER (RF-9.3): SU mensaje y la ruta honesta', () => {
  it('muestra el mensaje del sobre sin re-escribirlo (RG-2) y ofrece la transferencia CONFIRMADA', () => {
    render(
      <PantallaDesvinculacionDispositivo
        {...conEstado({
          tipo: 'error',
          mensaje: MENSAJE_DEL_SOBRE,
          origen: 'desv',
          transferencia: {
            mensaje: MENSAJE_DEL_SOBRE,
            alternativas: [MARIA],
          },
        })}
      />,
    );

    expect(screen.getAllByText(MENSAJE_DEL_SOBRE, { exact: false }).length).toBeGreaterThan(0);

    // La ruta honesta: transferir la etiqueta con el puerto de P8.
    fireEvent.press(
      screen.getByRole('button', { name: 'Transferir la etiqueta de principal a María López' }),
    );
    expect(alTransferirA).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sí, transferir la etiqueta de principal' })).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Sí, transferir la etiqueta de principal' }));
    expect(alTransferirA).toHaveBeenCalledTimes(1);
    expect(alTransferirA).toHaveBeenCalledWith('507f1f77bcf86cd799439013');

    const reunido = textosDe(screen.root as unknown as Instancia)
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    expect(reunido).not.toMatch(/CURRENT_OWNER/);
    expect(reunido).not.toMatch(/"error"/);
  });

  it('transferida la etiqueta, vuelve a ofrecer el reintento de la desvinculación', () => {
    render(
      <PantallaDesvinculacionDispositivo
        {...conEstado({
          tipo: 'error',
          mensaje: MENSAJE_DEL_SOBRE,
          origen: 'desv',
          transferencia: {
            mensaje: MENSAJE_DEL_SOBRE,
            alternativas: [MARIA],
            transferidaA: MARIA.id,
          },
        })}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar la desvinculación' }));
    expect(alDesvincular).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sí, desvincular el dispositivo' })).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Sí, desvincular el dispositivo' }));
    expect(alDesvincular).toHaveBeenCalledTimes(1);
  });

  it('sin alternativas no hay transferencia que ofrecer: el bloque dice cómo sumarla (RG-2)', () => {
    render(
      <PantallaDesvinculacionDispositivo
        {...conEstado({
          tipo: 'error',
          mensaje: MENSAJE_DEL_SOBRE,
          origen: 'desv',
          transferencia: { mensaje: MENSAJE_DEL_SOBRE, alternativas: [] },
        })}
      />,
    );

    expect(
      screen.queryByRole('button', { name: /Transferir la etiqueta de principal/ }),
    ).toBeNull();
    expect(screen.getByText(/Primero invita a otro familiar/, { exact: false })).toBeTruthy();
  });
});

describe('los cuatro estados de la pantalla (RG-4)', () => {
  it('carga con texto, no con un spinner desnudo', () => {
    render(<PantallaDesvinculacionDispositivo {...conEstado({ tipo: 'cargando' })} />);

    expect(screen.getByText('Mirando la vinculación del dispositivo...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Desvincular el dispositivo' })).toBeTruthy();
  });

  it('éxito muestra el perfil del servidor con SU estado de vínculo', () => {
    render(<PantallaDesvinculacionDispositivo {...puertosProps} />);

    expect(screen.getByText('Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Vinculado')).toBeTruthy();
  });

  it('error sin transferencia: SU mensaje y UNA sola salida (RG-4); nunca el código del sobre (RG-1, RG-2)', () => {
    render(
      <PantallaDesvinculacionDispositivo
        {...conEstado({ tipo: 'error', mensaje: 'No encontramos ese perfil', origen: 'desv' })}
      />,
    );

    expect(screen.getByText('No encontramos ese perfil')).toBeTruthy();
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('sesión vencida (S12): la pantalla no dibuja nada, el navegador vuelve al login', () => {
    const vista = render(<PantallaDesvinculacionDispositivo {...conEstado({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('accesibilidad y táctiles (RG-6, SN-2)', () => {
  it('todo control lleva rol, etiqueta y pista', () => {
    const vista = render(<PantallaDesvinculacionDispositivo {...puertosProps} />);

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
    render(
      <PantallaDesvinculacionDispositivo
        {...conEstado({
          tipo: 'error',
          mensaje: MENSAJE_DEL_SOBRE,
          origen: 'desv',
          transferencia: { mensaje: MENSAJE_DEL_SOBRE, alternativas: [MARIA] },
        })}
      />,
    );

    fireEvent.press(
      screen.getByRole('button', { name: 'Transferir la etiqueta de principal a María López' }),
    );
    expect(screen.getByRole('button', { name: 'Sí, transferir la etiqueta de principal' })).toBeTruthy();

    // El reintento pone la tarjeta en modo desvincular.
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar la desvinculación' }));

    for (const nombre of [
      'Sí, desvincular el dispositivo',
      'No, cancelar',
      'Volver a intentar la desvinculación',
    ]) {
      const boton = screen.getByRole('button', { name: nombre });
      const planos = Array.isArray(boton.props.style)
        ? (boton.props.style.filter(Boolean) as unknown[])
            .map(estilo => StyleSheet.flatten(estilo as never) as Record<string, unknown>)
        : [StyleSheet.flatten(boton.props.style) as Record<string, unknown>];
      const alturas = planos.map(plano => plano.minHeight);
      expect(
        alturas.filter(valor => typeof valor === 'number').some(valor => Number(valor) >= 48),
      ).toBe(true);
    }
  });
});
