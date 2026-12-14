import { render, screen, type RenderResult } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { PantallaBitacora } from '../ui/PantallaBitacora';
import { colores, cumpleAA, tipografia, toque } from '../../tema';
import { MANANA, TARDE } from './soporte';
import type { EstadoBitacora } from '../ui/useBitacora';

/** S9 (SN-1, SN-2, SN-3, SN-9): accesibilidad verificable por el runner. */

function props(estado: EstadoBitacora) {
  return {
    zonaDelPerfil: 'America/Bogota',
    estado,
    alReintentar: jest.fn(),
    alRegresar: jest.fn(),
  };
}

const CON_NOTAS: EstadoBitacora = { tipo: 'exito', dia: '2026-03-14', notas: [TARDE, MANANA] };
const SIN_NOTAS: EstadoBitacora = { tipo: 'exito', dia: '2026-03-14', notas: [] };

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

describe('tipografía · SN-1: cuerpo ≥ 20, título ≥ 28, páginas escalables', () => {
  it('ningún texto de la bitácora baja del piso de cuerpo (20)', () => {
    const pantallas = [
      render(<PantallaBitacora {...props({ tipo: 'cargando' })} />),
      render(<PantallaBitacora {...props(SIN_NOTAS)} />),
      render(<PantallaBitacora {...props(CON_NOTAS)} />),
      render(<PantallaBitacora {...props({ tipo: 'error', mensaje: 'sin conexión' })} />),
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
    render(<PantallaBitacora {...props(CON_NOTAS)} />);
    const encabezado = screen.getByText('Mi bitácora');
    const tamaño = numeroDe(
      StyleSheet.flatten(encabezado.props.style as StyleProp<TextStyle>) as Record<string, unknown> | null,
      'fontSize',
    );
    expect(tamaño).not.toBeNull();
    expect(tamaño!).toBeGreaterThanOrEqual(tipografia.pisoTitulo);
  });

  it('los Textos no bloquean el escalado del sistema (allowFontScaling)', () => {
    for (const pantalla of [
      render(<PantallaBitacora {...props({ tipo: 'cargando' })} />),
      render(<PantallaBitacora {...props(SIN_NOTAS)} />),
      render(<PantallaBitacora {...props(CON_NOTAS)} />),
      render(<PantallaBitacora {...props({ tipo: 'error', mensaje: 'sin conexión' })} />),
    ]) {
      for (const texto of textosDe(raizDe(pantalla))) {
        expect(texto.props.allowFontScaling).not.toBe(false);
      }
      pantalla.unmount();
    }
  });
});

describe('táctiles · SN-2: 48×48 con 8 px de separación', () => {
  it('Volver y la salida del error cumplen la altura mínima de un control', () => {
    for (const pantalla of [
      render(<PantallaBitacora {...props(SIN_NOTAS)} />),
      render(<PantallaBitacora {...props({ tipo: 'error', mensaje: 'sin conexión' })} />),
    ]) {
      for (const nombre of ['Volver a tu rutina', 'Probar de vuelta']) {
        const boton = screen.queryByRole('button', { name: nombre });
        if (boton === null) {
          continue;
        }
        const plano = StyleSheet.flatten(boton.props.style as StyleProp<TextStyle>) as
          | Record<string, unknown>
          | null;
        const altura = numeroDe(plano, 'minHeight');
        expect(altura).not.toBeNull();
        expect(altura!).toBeGreaterThanOrEqual(toque.minimo);
      }
      pantalla.unmount();
    }
  });

  it('las notas ya cumplen el tamaño de un control y quedan separadas entre sí', () => {
    render(<PantallaBitacora {...props(CON_NOTAS)} />);

    const notas = screen.getAllByTestId(/^nota-/);
    expect(notas.length).toBeGreaterThanOrEqual(2);
    for (const nota of notas) {
      const plano = StyleSheet.flatten(nota.props.style as StyleProp<TextStyle>) as
        | Record<string, unknown>
        | null;
      const altura = numeroDe(plano, 'minHeight');
      const separación = numeroDe(plano, 'marginBottom');
      expect(altura).not.toBeNull();
      expect(altura!).toBeGreaterThanOrEqual(toque.minimo);
      expect(separación).not.toBeNull();
      expect(separación!).toBeGreaterThanOrEqual(toque.separacion);
    }
  });
});

describe('roles · RG-6: el error se comporta como estado, no como control', () => {
  it('el bloque del error declara role="status" y no es un control', () => {
    const pantalla = render(
      <PantallaBitacora {...props({ tipo: 'error', mensaje: 'sin conexión' })} />,
    );
    const deEstado = anfitrionesDe(raizDe(pantalla)).filter(
      instancia => instancia.props.role === 'status',
    );
    expect(deEstado).toHaveLength(1);
  });
});

describe('contraste · SN-3: los pares que la pantalla usa pasan AA (4,5:1)', () => {
  it('texto normal de la bitácora sobre su fondo real pasa el umbral de texto', () => {
    // Los pares exactos de la pantalla: tinta y tintaSecundaria sobre el
    // fondo y sobre la tarjeta blanca; el botón de salida con su tinta clara.
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.superficie, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.superficie, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.exito, colores.superficie)).toBe(true);
  });
});

describe('color · SN-9: el rojo del SOS no viste otro rol', () => {
  const rojosDelSos = [colores.sos.toUpperCase(), colores.sosProfundo.toUpperCase()];

  it('ningún estado de la pantalla usa el rojo del SOS (con control positivo del barrido)', () => {
    for (const estado of [
      { tipo: 'cargando' } as const,
      SIN_NOTAS,
      CON_NOTAS,
      { tipo: 'error', mensaje: 'sin conexión' } as EstadoBitacora,
    ]) {
      const pantalla = render(<PantallaBitacora {...props(estado)} />);
      const usados = coloresDe(planosDe(raizDe(pantalla).findAll(() => true)));
      for (const rojo of rojosDelSos) {
        expect(usados).not.toContain(rojo);
      }
      pantalla.unmount();
    }
  });

  it('el barrido sí ve los colores: el error pinta su botón de salida', () => {
    const pantalla = render(
      <PantallaBitacora {...props({ tipo: 'error', mensaje: 'sin conexión' })} />,
    );
    expect(coloresDe(planosDe(raizDe(pantalla).findAll(() => true)))).toContain(
      colores.exito.toUpperCase(),
    );
  });
});
