import { render, screen, type RenderResult } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { PantallaUbicacion } from '../ui/PantallaUbicacion';
import type { EstadoConsentimiento } from '../ui/useConsentimientoUbicacion';
import { colores, cumpleAA, tipografia, toque } from '../../tema';
import type { EstadoEnvio } from '../dominio/envio';

/**
 * P23 · S7 (SN-1, SN-2, SN-3, SN-9): la pared de accesibilidad de la pantalla
 * nueva, medida igual que la bitácora — el muro del binario senior se mide en
 * cada pantalla que entra.
 */

const ZONA = 'America/Bogota';
const OTORGADO: EstadoConsentimiento = {
  tipo: 'exito',
  consentimiento: { grantedAt: '2026-01-05T14:22:00.000Z', revokedAt: null },
};
const REVOCADO: EstadoConsentimiento = {
  tipo: 'exito',
  consentimiento: {
    grantedAt: '2026-01-05T14:22:00.000Z',
    revokedAt: '2026-02-10T20:31:00.000Z',
  },
};
const ERROR: EstadoConsentimiento = {
  tipo: 'error',
  mensaje: 'El perfil no tiene un consentimiento vigente',
};

const ENVIOS: EstadoEnvio[] = [
  { tipo: 'consultando' },
  { tipo: 'activo' },
  { tipo: 'sinPermiso' },
  { tipo: 'sinMedicion' },
  { tipo: 'sinConsentimiento', frase: 'El perfil no tiene un consentimiento vigente' },
  { tipo: 'sinConsentimiento', frase: null },
  { tipo: 'falla', frase: 'sin conexión' },
];

const CONSENTIMIENTOS: EstadoConsentimiento[] = [
  { tipo: 'inicial' },
  { tipo: 'cambiando' },
  OTORGADO,
  REVOCADO,
  ERROR,
];

function props(consentimiento: EstadoConsentimiento, envio: EstadoEnvio) {
  return {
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

/** Los nodos del árbol se duplican por cada componente: el barrido de estilos
 * y roles mira sólo los anfitriones (mismo criterio de la bitácora). */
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

describe('tipografía · SN-1: cuerpo ≥ 20, título ≥ 28, escalable', () => {
  it('ningún texto de la ubicación baja del piso de cuerpo (20)', () => {
    for (const consentimiento of CONSENTIMIENTOS) {
      for (const envio of ENVIOS) {
        const pantalla = render(<PantallaUbicacion {...props(consentimiento, envio)} />);
        const tamaños = planosDe(textosDe(raizDe(pantalla)))
          .map(plano => numeroDe(plano, 'fontSize'))
          .filter((tamaño): tamaño is number => tamaño !== null);
        expect(tamaños.length).toBeGreaterThan(0);
        for (const tamaño of tamaños) {
          expect(tamaño).toBeGreaterThanOrEqual(tipografia.pisoCuerpo);
        }
        pantalla.unmount();
      }
    }
  });

  it('el título de la pantalla está en el rango de títulos (≥ 28)', () => {
    render(<PantallaUbicacion {...props(OTORGADO, { tipo: 'activo' })} />);
    const encabezado = screen.getByText('Tu ubicación');
    const tamaño = numeroDe(
      StyleSheet.flatten(encabezado.props.style as StyleProp<TextStyle>) as
        | Record<string, unknown>
        | null,
      'fontSize',
    );
    expect(tamaño).not.toBeNull();
    expect(tamaño!).toBeGreaterThanOrEqual(tipografia.pisoTitulo);
  });

  it('los Textos no bloquean el escalado del sistema (allowFontScaling)', () => {
    for (const consentimiento of CONSENTIMIENTOS) {
      for (const envio of ENVIOS) {
        const pantalla = render(<PantallaUbicacion {...props(consentimiento, envio)} />);
        for (const texto of textosDe(raizDe(pantalla))) {
          expect(texto.props.allowFontScaling).not.toBe(false);
        }
        pantalla.unmount();
      }
    }
  });
});

describe('táctiles · SN-2: 48×48 con 8 px de separación, un primario', () => {
  it('los controles de la pantalla cumplen la altura mínima', () => {
    const pantalla = render(<PantallaUbicacion {...props(OTORGADO, { tipo: 'sinPermiso' })} />);
    for (const nombre of [
      'Dar permiso',
      'Quitar permiso',
      'Habilitar ubicación',
      'Volver a tu rutina',
    ]) {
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
  });

  it('entre Dar y Quitar hay la separación mínima de dos controles', () => {
    const pantalla = render(<PantallaUbicacion {...props(OTORGADO, { tipo: 'activo' })} />);
    const quitar = screen.getByRole('button', { name: 'Quitar permiso' });
    const plano = StyleSheet.flatten(quitar.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null;
    const separacion =
      numeroDe(plano, 'marginTop') ?? numeroDe(plano, 'marginBottom') ?? numeroDe(plano, 'margin');
    expect(separacion).not.toBeNull();
    expect(separacion!).toBeGreaterThanOrEqual(toque.separacion);
    pantalla.unmount();
  });

  it('un solo control primario: sólo uno de los dos actos lleva el verde (SN-2)', () => {
    const pantalla = render(<PantallaUbicacion {...props(OTORGADO, { tipo: 'activo' })} />);
    const dar = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Dar permiso' }).props.style as StyleProp<TextStyle>,
    ) as Record<string, unknown>;
    const quitar = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Quitar permiso' }).props.style as StyleProp<TextStyle>,
    ) as Record<string, unknown>;
    expect(dar.backgroundColor).toBe(colores.exito);
    expect(quitar.backgroundColor).not.toBe(colores.exito);
    pantalla.unmount();
  });
});

describe('roles · RG-6: el error es estado, no control', () => {
  it('el bloque del error declara role="status" y sólo uno', () => {
    const pantalla = render(<PantallaUbicacion {...props(ERROR, { tipo: 'activo' })} />);
    const deEstado = anfitrionesDe(raizDe(pantalla)).filter(
      instancia => instancia.props.role === 'status',
    );
    expect(deEstado).toHaveLength(1);
  });
});

describe('contraste · SN-3: los pares que la pantalla usa pasan AA (4,5:1)', () => {
  it('los pares reales de la ubicación pasan el umbral de texto', () => {
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.superficie, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.superficie, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.exito, colores.superficie)).toBe(true);
  });
});

describe('color · SN-9: el rojo del SOS no viste otro rol', () => {
  const rojosDelSos = [colores.sos.toUpperCase(), colores.sosProfundo.toUpperCase()];

  it('ningún estado de la pantalla usa el rojo del SOS (con control positivo)', () => {
    for (const consentimiento of CONSENTIMIENTOS) {
      for (const envio of ENVIOS) {
        const pantalla = render(<PantallaUbicacion {...props(consentimiento, envio)} />);
        const usados = coloresDe(planosDe(raizDe(pantalla).findAll(() => true)));
        for (const rojo of rojosDelSos) {
          expect(usados).not.toContain(rojo);
        }
        pantalla.unmount();
      }
    }
  });

  it('el barrido sí ve colores: el botón primario pinta su verde', () => {
    const pantalla = render(<PantallaUbicacion {...props(OTORGADO, { tipo: 'activo' })} />);
    expect(coloresDe(planosDe(raizDe(pantalla).findAll(() => true)))).toContain(
      colores.exito.toUpperCase(),
    );
  });
});
