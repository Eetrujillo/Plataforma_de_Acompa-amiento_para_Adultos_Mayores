import { render, screen, type RenderResult } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { PantallaRutina } from '../ui/PantallaRutina';
import { TarjetaActividad } from '../ui/TarjetaActividad';
import { SiluetaEstado } from '../ui/SiluetaEstado';
import { colores, tipografia, toque } from '../../tema';
import { actividadRutina } from './fabricas';
import type { EstadoRutina } from '../ui/useRutina';

/** S8 / S9 (SN-1, SN-2, SN-3, SN-9): accesibilidad verificable por el runner. */

/** Un listado concreto: tipo estrechado para poder leer `actividades`. */
type Listado = Extract<EstadoRutina, { tipo: 'lista' }>;

function listado(): Listado {
  return {
    tipo: 'lista',
    dia: '2024-03-15',
    desactualizada: false,
    // Deliberadamente fuera de orden por hora (RG-5): el orden lo manda el server.
    actividades: [
      actividadRutina({ id: 'a', title: 'Caminar 20 min', scheduledAt: '2024-03-15T18:00:00.000Z' }),
      actividadRutina({ id: 'b', title: 'Jugar cartas', scheduledAt: '2024-03-15T08:00:00.000Z' }),
      actividadRutina({ id: 'c', title: 'Tomar vitamina', scheduledAt: '2024-03-15T21:00:00.000Z' }),
    ],
  };
}

function propsPantalla(estado: EstadoRutina) {
  return {
    estado,
    onRecargar: jest.fn(),
    ahora: Date.parse('2024-03-15T15:00:00.000Z'),
    sobreescrituras: new Map<string, boolean>(),
    timezone: 'America/Bogota',
  };
}

interface Instancia {
  type: unknown;
  props: { style?: unknown } & Record<string, unknown>;
  findAll: (predicado: (hija: Instancia) => boolean) => Instancia[];
}

function raizDe(pantalla: RenderResult): Instancia {
  const raiz = (pantalla as unknown as { UNSAFE_root?: Instancia }).UNSAFE_root;
  if (raiz === undefined) {
    throw new Error('el runner no expone el árbol para las pruebas de estilos');
  }
  return raiz;
}

function planosDe(instancias: Instancia[]): Array<Record<string, unknown>> {
  const planos: Array<Record<string, unknown>> = [];
  for (const instancia of instancias) {
    if (typeof instancia.props.style === 'string' || instancia.props.style === undefined) {
      continue;
    }
    const plano = StyleSheet.flatten(instancia.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null
      | undefined;
    if (plano !== null && plano !== undefined) {
      planos.push(plano);
    }
  }
  return planos;
}

function textosDe(raiz: Instancia): Instancia[] {
  return raiz.findAll(instancia => instancia.type === 'Text');
}

/** Los nodos del árbol de react-test-renderer se duplican por cada componente:
 * hay una instancia por composite (fn) y otra por anfitrión (View/Text). El
 * barrido de estilos y roles mira solo los anfitriones para no contar dos
 * veces lo mismo. */
function anfitrionesDe(raiz: Instancia): Instancia[] {
  return raiz.findAll(instancia => typeof instancia.type === 'string');
}

function coloresDe(planos: Array<Record<string, unknown>>): string[] {
  const usados = new Set<string>();
  for (const plano of planos) {
    for (const [llave, valor] of Object.entries(plano)) {
      if (llave.toLowerCase().includes('color') && typeof valor === 'string') {
        usados.add(valor.toUpperCase());
      }
    }
  }
  return [...usados];
}

function numeroDe(plano: Record<string, unknown> | null, llave: string): number | null {
  if (plano === null) {
    return null;
  }
  const valor = plano[llave];
  return typeof valor === 'number' ? valor : null;
}

describe('accesibilidad · roles, etiquetas y ayudas (S8, RG-6)', () => {
  it('el encabezado es un header accesible y la fecha viaja con su día', () => {
    render(<PantallaRutina {...propsPantalla(listado())} />);
    expect(screen.getByRole('header', { name: 'Mi rutina' })).toBeTruthy();
  });

  it('en error la única salida es un botón completo: rol, etiqueta y ayuda', () => {
    render(<PantallaRutina {...propsPantalla({ tipo: 'error' })} />);

    expect(screen.getByRole('button', { name: 'Probar de vuelta' })).toBeTruthy();
    expect(screen.getByA11yHint('Vuelve a buscar tus actividades de hoy')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('en carga y en vacío no hay controles sin propósito', () => {
    const carga = render(<PantallaRutina {...propsPantalla({ tipo: 'cargando' })} />);
    expect(carga.queryByRole('button')).toBeNull();
    carga.unmount();

    const vacio = render(
      <PantallaRutina {...propsPantalla({ tipo: 'vacio', dia: '2024-03-15', desactualizada: false })} />,
    );
    expect(vacio.queryByRole('button')).toBeNull();
  });

  it('la banda de copia guardada se comporta como estado, no como control', () => {
    const pantalla = render(
      <PantallaRutina
        {...propsPantalla({ tipo: 'lista', dia: '2024-03-15', desactualizada: true, actividades: listado().actividades })}
      />,
    );
    expect(screen.getByText('Sin conexión. Mostrando tu rutina.')).toBeTruthy();
    // La banda declara role="status" y no es un botón ni un enlace: una sola
    // anfitriona con ese rol.
    const deEstado = anfitrionesDe(raizDe(pantalla)).filter(
      instancia => instancia.props.role === 'status',
    );
    expect(deEstado).toHaveLength(1);
    // La banda no es un botón: la única salida del estado lista es el refresco
    // manual legítimo de la cabecera.
    const botones = screen
      .getAllByRole('button')
      .filter(boton => boton.props.accessibilityLabel !== 'Actualizar rutina');
    expect(botones).toHaveLength(0);
  });

  it('la tarjeta se lee entera: hora, título y estado en una etiqueta', () => {
    render(<TarjetaActividad hora="10:00" titulo="Jugar cartas" estado="PARA_HOY" />);
    expect(screen.getByLabelText('10:00, Jugar cartas, Pendiente')).toBeTruthy();
  });

  it('la tarjeta sin acción es un resumen, no un botón muerto', () => {
    render(<TarjetaActividad hora="10:00" titulo="Jugar cartas" estado="VENCIDA" />);
    expect(screen.getByRole('summary', { name: '10:00, Jugar cartas, Vencida' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('la tarjeta de confirmar es botón: rol, etiqueta y pista nombran la actividad (S4)', () => {
    render(
      <TarjetaActividad hora="10:00" titulo="Jugar cartas" estado="VENCIDA" onConfirmar={jest.fn()} />,
    );

    expect(screen.getByRole('button', { name: '10:00, Jugar cartas, Vencida' })).toBeTruthy();
    expect(screen.getByA11yHint('Marca que ya hiciste Jugar cartas')).toBeTruthy();
  });

  it('Deshacer es un botón propio que nombra la actividad, no «este botón» (S2, S4)', () => {
    render(
      <TarjetaActividad
        hora="10:00"
        titulo="Jugar cartas"
        estado="CUMPLIDA"
        onDeshacer={jest.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Deshacer Jugar cartas' })).toBeTruthy();
    expect(screen.getByA11yHint('Quita la marca de Jugar cartas')).toBeTruthy();
  });

  it('la silueta del estado no entra en el recorrido de TalkBack', () => {
    const pantalla = render(<SiluetaEstado estado="PARA_HOY" />);
    const raiz = raizDe(pantalla);
    // La caja se declara oculta para la accesibilidad (una sola anfitriona) y
    // no trae nada legible: ni etiqueta, ni rol, ni texto dentro.
    const cajas = anfitrionesDe(raiz).filter(
      instancia => instancia.props['aria-hidden'] === true,
    );
    expect(cajas).toHaveLength(1);
    expect(cajas[0]!.props.accessibilityLabel).toBeUndefined();
    expect(cajas[0]!.props.accessibilityRole).toBeUndefined();
    expect(cajas[0]!.findAll(instancia => instancia.type === 'Text')).toHaveLength(0);
  });

  it('los Textos no bloquean el escalado del sistema (allowFontScaling)', () => {
    for (const pantalla of [
      render(<PantallaRutina {...propsPantalla({ tipo: 'cargando' })} />),
      render(<PantallaRutina {...propsPantalla({ tipo: 'error' })} />),
      render(<PantallaRutina {...propsPantalla(listado())} />),
      render(<PantallaRutina {...propsPantalla({ tipo: 'vacio', dia: '2024-03-15', desactualizada: false })} />),
      render(<TarjetaActividad hora="10:00" titulo="Jugar cartas" estado="PARA_HOY" />),
    ]) {
      for (const texto of textosDe(raizDe(pantalla))) {
        expect(texto.props.allowFontScaling).not.toBe(false);
      }
      pantalla.unmount();
    }
  });
});

describe('tipografía · SN-1: cuerpo ≥ 20, título ≥ 28, páginas escalables', () => {
  it('ningún texto de la rutina baja del piso de cuerpo (20)', () => {
    const pantallas = [
      render(<PantallaRutina {...propsPantalla({ tipo: 'cargando' })} />),
      render(<PantallaRutina {...propsPantalla({ tipo: 'error' })} />),
      render(<PantallaRutina {...propsPantalla({ tipo: 'vacio', dia: '2024-03-15', desactualizada: false })} />),
      render(<PantallaRutina {...propsPantalla(listado())} />),
      render(<TarjetaActividad hora="10:00" titulo="Jugar cartas" estado="PARA_HOY" />),
    ];
    for (const pantalla of pantallas) {
      const tamaños = planosDe(textosDe(raizDe(pantalla)))
        .map(plano => numeroDe(plano, 'fontSize'))
        .filter((tamaño): tamaño is number => tamaño !== null);
      expect(tamaños.length).toBeGreaterThan(0);
      for (const tamaño of tamaños) {
        expect(tamaño).toBeGreaterThanOrEqual(tipografia.pisoCuerpo);
      }
      pantalla.unmount();
    }
  });

  it('el título de la pantalla está en el rango de títulos (≥ 28)', () => {
    render(<PantallaRutina {...propsPantalla(listado())} />);
    const encabezado = screen.getByText('Mi rutina');
    const tamaño = numeroDe(
      StyleSheet.flatten(encabezado.props.style as StyleProp<TextStyle>) as Record<string, unknown> | null,
      'fontSize',
    );
    expect(tamaño).not.toBeNull();
    expect(tamaño!).toBeGreaterThanOrEqual(tipografia.pisoTitulo);
  });
});

describe('táctiles · SN-2: 48×48 con 8 px de separación', () => {
  it('la salida del error cumple la altura mínima de un control', () => {
    render(<PantallaRutina {...propsPantalla({ tipo: 'error' })} />);
    const boton = screen.getByRole('button');
    const plano = StyleSheet.flatten(boton.props.style as StyleProp<TextStyle>) as Record<string, unknown> | null;
    const altura = numeroDe(plano, 'minHeight');
    expect(altura).not.toBeNull();
    expect(altura!).toBeGreaterThanOrEqual(toque.minimo);
  });

  it('las tarjetas ya cumplen el tamaño de un control y quedan separadas entre sí', () => {
    render(<PantallaRutina {...propsPantalla(listado())} />);

    const tarjetas = screen.getAllByTestId(/^actividad-/);
    expect(tarjetas.length).toBeGreaterThanOrEqual(2);
    for (const tarjeta of tarjetas) {
      const plano = StyleSheet.flatten(tarjeta.props.style as StyleProp<TextStyle>) as Record<string, unknown> | null;
      const altura = numeroDe(plano, 'minHeight');
      const separación = numeroDe(plano, 'marginBottom');
      expect(altura).not.toBeNull();
      expect(altura!).toBeGreaterThanOrEqual(toque.minimo);
      expect(separación).not.toBeNull();
      expect(separación!).toBeGreaterThanOrEqual(toque.separacion);
    }
  });
});

describe('color · SN-9: el rojo del SOS no viste otro rol', () => {
  const rojosDelSos = [colores.sos.toUpperCase(), colores.sosProfundo.toUpperCase()];

  it('ningún estado de la pantalla usa el rojo del SOS (con control positivo del barrido)', () => {
    for (const estado of [
      { tipo: 'cargando' } as const,
      { tipo: 'error' } as const,
      { tipo: 'vacio', dia: '2024-03-15', desactualizada: false } as const,
      { tipo: 'vacio', dia: '2024-03-15', desactualizada: true } as const,
      listado(),
      { tipo: 'lista', dia: '2024-03-15', desactualizada: true, actividades: listado().actividades } as EstadoRutina,
    ]) {
      const pantalla = render(<PantallaRutina {...propsPantalla(estado)} />);
      const usados = coloresDe(planosDe(raizDe(pantalla).findAll(() => true)));
      for (const rojo of rojosDelSos) {
        expect(usados).not.toContain(rojo);
      }
      pantalla.unmount();
    }
  });

  it('el barrido sí ve los colores: el error pinta su botón y el éxito traza sus tarjetas', () => {
    const error = render(<PantallaRutina {...propsPantalla({ tipo: 'error' })} />);
    expect(coloresDe(planosDe(raizDe(error).findAll(() => true)))).toContain(
      colores.exito.toUpperCase(),
    );
    error.unmount();

    const exito = render(<PantallaRutina {...propsPantalla(listado())} />);
    expect(coloresDe(planosDe(raizDe(exito).findAll(() => true)))).toContain(
      colores.linea.toUpperCase(),
    );
  });

  it('la tarjeta y sus siluetas, en los tres estados, tampoco visten el rojo del SOS', () => {
    for (const estado of ['PARA_HOY', 'CUMPLIDA', 'VENCIDA'] as const) {
      const silueta = render(<SiluetaEstado estado={estado} />);
      const usadosSilueta = coloresDe(planosDe(raizDe(silueta).findAll(() => true)));
      for (const rojo of rojosDelSos) {
        expect(usadosSilueta).not.toContain(rojo);
      }
      silueta.unmount();

      const tarjeta = render(<TarjetaActividad hora="10:00" titulo="Jugar cartas" estado={estado} />);
      const usadosTarjeta = coloresDe(planosDe(raizDe(tarjeta).findAll(() => true)));
      for (const rojo of rojosDelSos) {
        expect(usadosTarjeta).not.toContain(rojo);
      }
      tarjeta.unmount();
    }
  });
});
