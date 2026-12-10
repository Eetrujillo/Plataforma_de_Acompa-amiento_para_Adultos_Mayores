import { fireEvent, render, screen } from '@testing-library/react-native';
import { PantallaUbicacion } from '../PantallaUbicacion';
import type { EstadoConsentimiento } from '../useConsentimientoUbicacion';
import type { EstadoEnvio } from '../../dominio/envio';

/** P23 · T1 (S1, S2, S3): la pantalla del consentimiento del ADULTO MAYOR. */

const ZONA = 'America/Bogota';
const SENIOR_ID = '507f1f77bcf86cd799439011';

interface Props {
  consentimiento: EstadoConsentimiento;
  envio: EstadoEnvio;
  botonSos?: React.ReactElement;
}

function props({
  consentimiento = { tipo: 'inicial' } as EstadoConsentimiento,
  envio = { tipo: 'consultando' } as EstadoEnvio,
  botonSos,
}: Partial<Props> = {}) {
  const base = {
    zonaDelPerfil: ZONA,
    consentimiento: {
      estado: consentimiento,
      otorgar: jest.fn(),
      revocar: jest.fn(),
    },
    envio: {
      estado: envio,
      habilitarPermiso: jest.fn(),
      enviarAhora: jest.fn(),
    },
    alRegresar: jest.fn(),
  };
  // exactOptionalPropertyTypes: la clave `botonSos` sólo existe cuando la
  // pantalla de verdad lleva el botón.
  return botonSos === undefined ? base : { ...base, botonSos };
}

interface Instancia {
  type: unknown;
  props: Record<string, unknown>;
  findAll: (predicado: (hija: Instancia) => boolean) => Instancia[];
}

/** Orden de dos nodos en el árbol: el índice plano del barrido completo. */
function ordenDe(pantalla: ReturnType<typeof render>, ...testIds: string[]): number[] {
  const raiz = (pantalla as unknown as { UNSAFE_root?: Instancia }).UNSAFE_root;
  if (raiz === undefined) {
    throw new Error('el runner no expone el árbol para el orden');
  }
  const orden: number[] = [];
  const todos = raiz.findAll(() => true);
  todos.forEach((instancia, indice) => {
    const identificador = instancia.props.testID;
    if (typeof identificador === 'string' && testIds.includes(identificador)) {
      orden.push(indice);
    }
  });
  return orden;
}

describe('PantallaUbicacion · la finalidad se lee antes del botón (S2)', () => {
  it('el texto del para qué y de la revocación está en pantalla', () => {
    render(<PantallaUbicacion {...props()} />);

    expect(screen.getByText('Tu familia ve dónde estás para ayudarte.')).toBeTruthy();
    expect(screen.getByText('Puedes quitar el permiso cuando quieras.')).toBeTruthy();
  });

  it('la explicación aparece ANTES del botón que otorga (S2, ley-1581)', () => {
    const pantalla = render(<PantallaUbicacion {...props()} />);

    const [posFinalidad, posBoton] = ordenDe(pantalla, 'texto-finalidad', 'boton-otorgar');
    expect(posFinalidad).toBeDefined();
    expect(posBoton).toBeDefined();
    expect(posFinalidad!).toBeGreaterThan(0);
    expect(posBoton!).toBeGreaterThan(0);
    expect(posFinalidad!).toBeLessThan(posBoton!);
  });
});

describe('PantallaUbicacion · el par de instantes del sobre (S1, RG-5)', () => {
  it('el par que devolvió el servidor se muestra en la zona del perfil', () => {
    render(
      <PantallaUbicacion
        {...props({
          consentimiento: {
            tipo: 'exito',
            consentimiento: { grantedAt: '2026-01-05T14:22:00.000Z', revokedAt: null },
          },
        })}
      />,
    );

    expect(screen.getByText(/Permiso dado:/)).toBeTruthy();
    expect(screen.queryByText(/Permiso quitado:/)).toBeNull();
    // El instante es del servidor, mostrado en la zona del perfil — nunca
    // recalculado ni inventado (RG-5). En Bogotá, 14:22 UTC son 09:22.
    expect(screen.getByText(/Permiso dado:.*09:22/)).toBeTruthy();
  });

  it('la revocación muestra los dos instantes del sobre', () => {
    render(
      <PantallaUbicacion
        {...props({
          consentimiento: {
            tipo: 'exito',
            consentimiento: {
              grantedAt: '2026-01-05T14:22:00.000Z',
              revokedAt: '2026-02-10T20:31:00.000Z',
            },
          },
        })}
      />,
    );

    expect(screen.getByText(/Permiso dado:/)).toBeTruthy();
    expect(screen.getByText(/Permiso quitado:/)).toBeTruthy();
    // 20:31 UTC en Bogotá son 15:31.
    expect(screen.getByText(/Permiso quitado:.*15:31/)).toBeTruthy();
  });

  it('sin acto todavía la pantalla no finge un par', () => {
    render(<PantallaUbicacion {...props()} />);

    expect(screen.queryByText(/Permiso dado:/)).toBeNull();
    expect(screen.queryByText(/Permiso quitado:/)).toBeNull();
    expect(screen.getByText('Aquí puedes dar o quitar el permiso.')).toBeTruthy();
  });
});

describe('PantallaUbicacion · los dos actos son controles completos (RG-6, S1)', () => {
  it('Dar permiso y Quitar permiso disparan sus actos', () => {
    const propsPantalla = props();
    render(<PantallaUbicacion {...propsPantalla} />);

    fireEvent.press(screen.getByRole('button', { name: 'Dar permiso' }));
    expect(propsPantalla.consentimiento.otorgar).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByRole('button', { name: 'Quitar permiso' }));
    expect(propsPantalla.consentimiento.revocar).toHaveBeenCalledTimes(1);
  });

  it('el acto en vuelo se dice y los botones no prometen dos veces', () => {
    render(<PantallaUbicacion {...props({ consentimiento: { tipo: 'cambiando' } })} />);

    expect(screen.getByText('Cambiando tu permiso…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dar permiso' }).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
  });
});

describe('PantallaUbicacion · el estado del envío que el servidor reporta (S3, S5)', () => {
  it('el 403 del consentimiento se muestra con SU mensaje del sobre', () => {
    render(
      <PantallaUbicacion
        {...props({
          envio: { tipo: 'sinConsentimiento', frase: 'El perfil no tiene un consentimiento vigente' },
        })}
      />,
    );

    expect(
      screen.getByText('El perfil no tiene un consentimiento vigente'),
    ).toBeTruthy();
  });

  it('la revocación en pantalla corta el envío con su frase propia', () => {
    render(
      <PantallaUbicacion {...props({ envio: { tipo: 'sinConsentimiento', frase: null } })} />,
    );

    expect(screen.getByText('Tu ubicación ya no se envía.')).toBeTruthy();
  });

  it('enviando se dice, sin promesas de más', () => {
    render(<PantallaUbicacion {...props({ envio: { tipo: 'activo' } })} />);

    expect(screen.getByText('Tu ubicación se está enviando.')).toBeTruthy();
  });

  it('sin permiso del sistema la pantalla ofrece la acción, no finge medición (S5)', () => {
    const propsPantalla = props({ envio: { tipo: 'sinPermiso' } });
    render(<PantallaUbicacion {...propsPantalla} />);

    expect(screen.getByText('Tu ubicación no se está enviando.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Habilitar ubicación' }));
    expect(propsPantalla.envio.habilitarPermiso).toHaveBeenCalledTimes(1);
  });

  it('sin medición no se envía nada y la acción de volver a probar está', () => {
    const propsPantalla = props({ envio: { tipo: 'sinMedicion' } });
    render(<PantallaUbicacion {...propsPantalla} />);

    expect(screen.getByText('Tu ubicación todavía no llegó.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Probar ahora' }));
    expect(propsPantalla.envio.enviarAhora).toHaveBeenCalledTimes(1);
  });

  it('una falla del contrato se muestra con su mensaje y una sola salida', () => {
    const propsPantalla = props({
      envio: { tipo: 'falla', frase: 'sin conexión' },
    });
    render(<PantallaUbicacion {...propsPantalla} />);

    expect(screen.getByText('sin conexión')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Probar de vuelta' }));
    expect(propsPantalla.envio.enviarAhora).toHaveBeenCalledTimes(1);
  });

  it('la primera revisión se dice con texto, no spinner desnudo (RG-4)', () => {
    render(<PantallaUbicacion {...props()} />);

    expect(screen.getByText('Revisando tu ubicación…')).toBeTruthy();
  });
});

describe('PantallaUbicacion · nunca se muestra código, id ni coordenada (SN-6, RG-1, S8)', () => {
  it('el id del perfil y los códigos del contrato no aparecen', () => {
    render(
      <PantallaUbicacion
        {...props({
          consentimiento: {
            tipo: 'error',
            mensaje: 'El perfil no tiene un consentimiento vigente',
          },
          envio: { tipo: 'activo' },
        })}
      />,
    );

    expect(screen.queryByText(new RegExp(SENIOR_ID))).toBeNull();
    expect(screen.queryByText(/INVALID_|LOCATION_|CONSENT/)).toBeNull();
    expect(screen.queryByText(/4\.711|-74\.07/)).toBeNull();
  });
});

describe('PantallaUbicacion · el error es un estado, no un control (RG-6)', () => {
  it('el bloque del error declara role="status"', () => {
    const pantalla = render(
      <PantallaUbicacion
        {...props({
          consentimiento: { tipo: 'error', mensaje: 'sin conexión' },
        })}
      />,
    );
    const raiz = (pantalla as unknown as { UNSAFE_root?: Instancia }).UNSAFE_root;
    expect(raiz).toBeDefined();
    // Sólo los anfitriones: los composites duplican el nodo en el árbol.
    const deEstado = raiz!.findAll(
      instancia => typeof instancia.type === 'string' && instancia.props.role === 'status',
    );
    expect(deEstado).toHaveLength(1);
  });
});

describe('PantallaUbicacion · el SOS nunca queda detrás (SN-10)', () => {
  /** Doble del botón del binario: sólo el control que TalkBack ve. */
  const SosDePrueba = (): React.ReactElement => {
    const { Pressable, Text } = require('react-native');
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Pedir ayuda">
        <Text>Pedir ayuda</Text>
      </Pressable>
    );
  };

  it('con el botón del binario el SOS sigue a la vista', () => {
    render(<PantallaUbicacion {...props({ botonSos: <SosDePrueba /> })} />);

    expect(screen.getAllByRole('button', { name: 'Pedir ayuda' }).length).toBeGreaterThan(0);
  });

  it('sin botón, la banda reservada queda oculta para TalkBack, no desaparece', () => {
    render(<PantallaUbicacion {...props()} />);

    const banda = screen.getByTestId('banda-sos-ubicacion', {
      includeHiddenElements: true,
    });
    expect(banda).toBeTruthy();
    expect(banda.props.accessibilityElementsHidden).toBe(true);
    expect(banda.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});
