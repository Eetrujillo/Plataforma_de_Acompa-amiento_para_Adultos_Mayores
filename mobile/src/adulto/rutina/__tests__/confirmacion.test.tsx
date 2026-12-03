import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { RenderResult } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { crearAlmacenEnMemoria } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { colores } from '../../tema';
import { guardarRutina } from '../datos/almacenRutina';
import { PantallaRutina } from '../ui/PantallaRutina';
import { useRutina } from '../ui/useRutina';
import { repositorioConPromesasPendientes } from './soporte';
import { actividadRutina, sobreRutina } from './fabricas';
import type { Almacen } from '../../../compartido/almacen/almacen';
import type { RepositorioRutina } from '../datos/repositorioRutina';

/**
 * Los cuatro criterios literales del backlog de HU-019 (S1..S4), recorridos de
 * punta a punta: el toque del adulto mayor en la pantalla real contra el doble
 * del repositorio que implementan lo que el contrato responde.
 */

const INSTANTE = Date.parse('2024-03-15T15:00:00.000Z');
const MARCA_DEL_SERVIDOR = '2024-03-15T15:32:07.000Z';

interface Plan {
  escrituras: ReturnType<typeof repositorioConPromesasPendientes>['escrituras'];
  avanzarReloj: (ms: number) => void;
  reloj: () => number;
  pantalla: RenderResult;
}

function montar(copiaLocal: boolean): Plan {
  let instante = INSTANTE;
  const almacen = crearAlmacenEnMemoria();
  if (copiaLocal) {
    guardarRutina(
      almacen,
      sobreRutina([
        actividadRutina({ id: 'a-1', title: 'Caminar 20 min', scheduledAt: '2024-03-15T15:00:00.000Z' }),
      ]),
    );
  }
  const { repositorio, escrituras } = repositorioConPromesasPendientes();
  const pantalla = render(
    <AgendaConGancho repositorio={repositorio} almacen={almacen} reloj={() => instante} />,
  );
  return {
    escrituras,
    reloj: () => instante,
    avanzarReloj: (ms: number) => {
      instante += ms;
    },
    pantalla,
  };
}

function AgendaConGancho({
  repositorio,
  almacen,
  reloj,
}: {
  repositorio: RepositorioRutina;
  almacen: Almacen;
  reloj: () => number;
}) {
  const { estado, recargar, confirmar, deshacer, sobreescrituras, ventanas, aviso } = useRutina({
    repositorio,
    almacen,
    reloj,
  });
  return (
    <PantallaRutina
      estado={estado}
      onRecargar={recargar}
      ahora={reloj()}
      sobreescrituras={sobreescrituras}
      ventanas={ventanas}
      onConfirmar={confirmar}
      onDeshacer={deshacer}
      aviso={aviso}
      timezone="America/Bogota"
    />
  );
}

describe('S1 · el toque pinta «Completada» antes de que el servidor conteste', () => {
  it('la tarjeta pasa a Completada de inmediato, sin esperar al PUT', () => {
    montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));

    expect(screen.getByText('Completada')).toBeTruthy();
  });

  it('si el servidor rechaza, la tarjeta vuelve sola al estado anterior y lo dice', async () => {
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    await act(async () => {
      caso.escrituras[0]?.rechazar(
        new ErrorDelContrato(409, {
          error: { code: 'ACTIVITY_NOT_APPROVED', message: 'La actividad no está aprobada.' },
        }),
      );
    });

    expect(screen.queryByText('Completada')).toBeNull();
    expect(screen.getByText('Vencida')).toBeTruthy();
    expect(screen.getByText('La actividad no está aprobada.')).toBeTruthy();

    // S9: el control queda usable otra vez: un reintento sale de nuevo.
    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    expect(caso.escrituras).toHaveLength(2);
  });
});

describe('S2 · «Deshacer» vive durante 10 segundos y desaparece', () => {
  it('tras el toque aparece Deshacer y a los 10 s ya no está, sin hablar con el servidor', async () => {
    jest.useFakeTimers();
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    expect(screen.getByRole('button', { name: 'Deshacer Caminar 20 min' })).toBeTruthy();

    await act(async () => {
      caso.escrituras[0]?.resolver(
        actividadRutina({ id: 'a-1', completedAt: MARCA_DEL_SERVIDOR }),
      );
    });

    // Pasa la ventana: el reloj avanza y el temporizador poda el control.
    caso.avanzarReloj(10_000 + 1);
    await act(async () => {
      jest.advanceTimersByTime(10_000 + 1);
    });

    expect(screen.queryByRole('button', { name: 'Deshacer Caminar 20 min' })).toBeNull();
    // La ventana no es una escritura demorada: sólo el PUT inicial viajó (S8).
    expect(caso.escrituras).toHaveLength(1);
  });

  it('Deshacer dentro de la ventana vuelve la tarjeta al estado anterior', async () => {
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    await act(async () => {
      caso.escrituras[0]?.resolver(
        actividadRutina({ id: 'a-1', completedAt: MARCA_DEL_SERVIDOR }),
      );
    });

    fireEvent.press(screen.getByRole('button', { name: 'Deshacer Caminar 20 min' }));

    // Optimista también el deshacer: vuelve sin esperar al DELETE.
    expect(screen.queryByText('Completada')).toBeNull();
    expect(screen.getByText('Vencida')).toBeTruthy();
    expect(caso.escrituras[1]?.tipo).toBe('deshacer');

    await act(async () => {
      caso.escrituras[1]?.resolver(actividadRutina({ id: 'a-1' }));
    });

    expect(screen.getByText('Vencida')).toBeTruthy();
  });
});

describe('S3 · la hora que se muestra es la del servidor', () => {
  it('mientras el PUT no volvió no hay hora inventada; al responder llega la del server', async () => {
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    expect(screen.queryByText('Hecha a las 10:32')).toBeNull();

    await act(async () => {
      caso.escrituras[0]?.resolver(
        actividadRutina({ id: 'a-1', completedAt: MARCA_DEL_SERVIDOR }),
      );
    });

    // 15:32:07 UTC son 10:32 en la zona de Bogotá (RG-5).
    expect(screen.getByText('Hecha a las 10:32')).toBeTruthy();
  });
});

describe('S4 · el control de confirmar cumple 48×48 y se anuncia', () => {
  it('la tarjeta tocable es un botón con etiqueta y pista que nombran la actividad', () => {
    montar(true);

    expect(screen.getByRole('button', { name: '10:00, Caminar 20 min, Vencida' })).toBeTruthy();
    expect(screen.getByA11yHint('Marca que ya hiciste Caminar 20 min')).toBeTruthy();
  });

  it('el toque de la tarjeta y el control son táctiles: 48 de alto y separación de 8', () => {
    montar(true);

    const tarjeta = screen.getByTestId('actividad-a-1');
    const plano = StyleSheet.flatten(tarjeta.props.style) as Record<string, unknown>;
    expect(plano.minHeight).toBeGreaterThanOrEqual(48);
    expect(plano.marginBottom).toBeGreaterThanOrEqual(8);
  });
});

describe('S6 · los rechazos del contrato se dicen, sin reintentos en bucle', () => {
  it('el aviso con la frase del servidor y exactamente un pedido por toque', async () => {
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));

    await act(async () => {
      caso.escrituras[0]?.rechazar(
        new ErrorDelContrato(409, {
          error: { code: 'ACTIVITY_DAY_CLOSED', message: 'La actividad ya no es de hoy.' },
        }),
      );
    });

    expect(screen.getByText('La actividad ya no es de hoy.')).toBeTruthy();
    expect(caso.escrituras).toHaveLength(1);
  });

  it('una respuesta fuera del contrato trae el aviso genérico, no uno inventado', async () => {
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    await act(async () => {
      caso.escrituras[0]?.rechazar(new ErrorSinConexion());
    });

    expect(screen.getByText('sin conexión')).toBeTruthy();
  });
});

describe('S10 · el verde de Completada nunca viste el rojo del SOS', () => {
  interface Instancia {
    props: { style?: unknown } & Record<string, unknown>;
    findAll: (predicado: (hija: Instancia) => boolean) => Instancia[];
  }

  function raizDe(pantalla: RenderResult): Instancia {
    const raiz = (pantalla as unknown as { UNSAFE_root?: Instancia }).UNSAFE_root;
    if (raiz === undefined) {
      throw new Error('el runner no expone el árbol para el barrido de colores');
    }
    return raiz;
  }

  function coloresDe(raiz: Instancia): Set<string> {
    const usados = new Set<string>();
    for (const instancia of raiz.findAll(() => true)) {
      const plano = instancia.props.style;
      if (typeof plano === 'object' && plano !== null) {
        for (const llave of ['backgroundColor', 'borderColor', 'color']) {
          const valor = (plano as Record<string, unknown>)[llave];
          if (typeof valor === 'string') {
            usados.add(valor.toUpperCase());
          }
        }
      }
    }
    return usados;
  }

  it('la confirmación es verde de éxito, sin ningún rojo del SOS', async () => {
    const caso = montar(true);

    fireEvent.press(screen.getByLabelText('10:00, Caminar 20 min, Vencida'));
    await act(async () => {
      caso.escrituras[0]?.resolver(
        actividadRutina({ id: 'a-1', completedAt: MARCA_DEL_SERVIDOR }),
      );
    });

    expect(screen.getByText('Completada')).toBeTruthy();
    const usados = coloresDe(raizDe(caso.pantalla));
    // El estado usa el verde del tema (SN-4)…
    expect(usados).toContain(colores.exito.toUpperCase());
    // …y el rojo queda reservado para el SOS: nada de esta pantalla lo viste.
    expect(usados.has(colores.sos.toUpperCase())).toBe(false);
    expect(usados.has(colores.sosProfundo.toUpperCase())).toBe(false);
  });
});
