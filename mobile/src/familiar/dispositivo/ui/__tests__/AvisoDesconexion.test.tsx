import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { PerfilSenior } from '../../../perfiles/datos/puertoPerfiles';
import { textosDe, type Instancia } from '../../../auth/__tests__/soporte';
import { AvisoDesconexion, type PropsAvisoDesconexion } from '../AvisoDesconexion';
import type { AvisoDePerfil } from '../useAvisoDesconexion';

/**
 * La banda del aviso de desconexión (P24 · T1) es PRESENTACIONAL: el nombre
 * y la zona salen de la lista del panel, nunca del evento (S1). La hora se
 * resuelve en la zona del PERFIL (RG-5); el texto dice qué hacer y nunca
 * qué falló, sin ids ni códigos (RG-1); el descarte es un botón etiquetado,
 * no un gesto escondido (RG-6).
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  // Zona que NO es la del teléfono de pruebas (UTC): la hora mostrada tiene
  // que ser la pared del perfil.
  timezone: 'Asia/Tokyo',
  linkStatus: 'LINKED',
  createdAt: '2026-10-01T10:00:00.000Z',
};

const PEDRO: PerfilSenior = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Pedro Gómez',
  timezone: 'America/Bogota',
  linkStatus: 'LINKED',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const ID_DESCONOCIDO = '999f1f77bcf86cd799439099';

// 13:00Z del servidor: 22:00 de pared en Tokio y 13:00 en el UTC de pruebas.
const AVISO_ROSA: AvisoDePerfil = { seniorId: ROSA.id, lastSeenAt: '2026-03-14T13:00:00.000Z' };
const AVISO_PEDRO: AvisoDePerfil = {
  seniorId: PEDRO.id,
  lastSeenAt: '2026-03-14T13:30:00.000Z',
};

function montar(props: Partial<PropsAvisoDesconexion> = {}): ReturnType<typeof render> {
  const completas: PropsAvisoDesconexion = {
    avisos: [AVISO_ROSA],
    perfiles: [ROSA, PEDRO],
    estadoCanal: 'conectado',
    alDescartar: jest.fn(),
    ...props,
  };
  return render(<AvisoDesconexion {...completas} />);
}

function textos(raiz: Instancia): string {
  return textosDe(raiz)
    .map(nodo => String(nodo.props.children ?? ''))
    .join(' | ');
}

describe('AvisoDesconexion · el aviso del perfil (S1, S2)', () => {
  it('el evento se muestra con el NOMBRE de la lista del panel, no con el id', () => {
    montar();

    expect(screen.getByText('Aviso de Rosa Pérez')).toBeTruthy();
    const reunidos = textos(screen.root as unknown as Instancia);
    expect(reunidos).not.toMatch(ROSA.id);
  });

  it('la hora es la de la zona del PERFIL, no la del teléfono (RG-5)', () => {
    montar();

    expect(screen.getByText('Última actividad: 14/03/2026 22:00')).toBeTruthy();
    const reunidos = textos(screen.root as unknown as Instancia);
    // La pared del teléfono de pruebas (13:00) no aparece: manda la zona del perfil.
    expect(reunidos).not.toMatch('13:00');
  });

  it('cada perfil con aviso lleva SU tarjeta y SU hora', () => {
    montar({ avisos: [AVISO_ROSA, AVISO_PEDRO] });

    expect(screen.getByText('Aviso de Rosa Pérez')).toBeTruthy();
    expect(screen.getByText('Aviso de Pedro Gómez')).toBeTruthy();
    expect(screen.getByText('Última actividad: 14/03/2026 22:00')).toBeTruthy();
    expect(screen.getByText('Última actividad: 14/03/2026 08:30')).toBeTruthy();
  });

  it('el texto dice qué hacer, no qué falló, y no hay códigos (RG-1, RG-2)', () => {
    montar();

    expect(screen.getByText('Entrá a ver cómo está.')).toBeTruthy();
    const reunidos = textos(screen.root as unknown as Instancia);
    expect(reunidos).not.toMatch(/device:disconnected/);
    expect(reunidos).not.toMatch(/404/);
    expect(reunidos).not.toMatch(/error/i);
  });
});

describe('AvisoDesconexion · el perfil que la lista no conoce', () => {
  it('lo dice sin inventar un nombre', () => {
    montar({ avisos: [{ seniorId: ID_DESCONOCIDO, lastSeenAt: '2026-03-14T13:00:00.000Z' }] });

    expect(screen.getByText('Aviso de un adulto mayor')).toBeTruthy();
    expect(screen.getByText('Un adulto mayor que acompañás no figura en la lista.')).toBeTruthy();
    const reunidos = textos(screen.root as unknown as Instancia);
    expect(reunidos).not.toMatch(ID_DESCONOCIDO);
  });

  it('el aviso desconocido usa la zona por defecto del contrato (RG-5)', () => {
    montar({ avisos: [{ seniorId: ID_DESCONOCIDO, lastSeenAt: '2026-03-14T13:00:00.000Z' }] });

    expect(screen.getByText('Última actividad: 14/03/2026 08:00')).toBeTruthy();
  });
});

describe('AvisoDesconexion · el descarte (S3, RG-6)', () => {
  it('el botón etiquetado avisa con ESE perfil y el gancho se ocupa de quitarlo', () => {
    const alDescartar = jest.fn();
    montar({ alDescartar });

    fireEvent.press(screen.getByRole('button', { name: 'Descartar el aviso de Rosa Pérez' }));

    expect(alDescartar).toHaveBeenCalledTimes(1);
    expect(alDescartar).toHaveBeenCalledWith(ROSA.id);
  });

  it('sin avisos y con el canal vivo la banda no dibuja nada', () => {
    const banda = montar({ avisos: [] });

    expect(banda.toJSON()).toBeNull();
  });
});

describe('AvisoDesconexion · el estado del canal (S4)', () => {
  it('reconectando: lo dice y no lo disfraza de fallo del panel', () => {
    montar({ estadoCanal: 'reconectando', avisos: [] });

    expect(screen.getByText('Conexión en tiempo real: reconectando…')).toBeTruthy();
  });

  it('sin canal: lo dice y deja claro que el panel sigue leyendo por HTTP', () => {
    montar({ estadoCanal: 'sinCanal', avisos: [] });

    expect(
      screen.getByText('Sin conexión en tiempo real. La pantalla sigue consultando al servidor.'),
    ).toBeTruthy();
  });

  it('conectado y sin avisos: nada se dice del canal', () => {
    const banda = montar({ estadoCanal: 'conectado', avisos: [] });

    expect(banda.toJSON()).toBeNull();
  });
});

describe('AvisoDesconexion · accesibilidad declarada (RG-6)', () => {
  it('todo control lleva rol, etiqueta y pista', () => {
    montar({ avisos: [AVISO_ROSA, AVISO_PEDRO] });

    const controles = (screen.root as unknown as Instancia).findAll(
      nodo => nodo.props.accessibilityRole !== undefined,
    );
    expect(controles.length).toBeGreaterThanOrEqual(2);
    for (const control of controles) {
      expect(typeof control.props.accessibilityLabel).toBe('string');
      expect((control.props.accessibilityLabel as string).length).toBeGreaterThan(0);
      expect(typeof control.props.accessibilityHint).toBe('string');
      expect((control.props.accessibilityHint as string).length).toBeGreaterThan(0);
    }
  });

  it('el descarte cumple el mínimo táctil de 48 (SN-2)', () => {
    montar();

    const boton = screen.getByRole('button', { name: 'Descartar el aviso de Rosa Pérez' });
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
  });
});
