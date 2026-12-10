import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { colores, cumpleAA, tipografia, toque } from '../../../tema';
import type { FichaMedica } from '../../dominio/fichaMedica';
import type { EstadoFicha } from '../useFichaMedica';
import { PantallaFichaMedica } from '../PantallaFichaMedica';

/**
 * P15 S1/S2/S4/S5 y P13 S6/S7/S8/S9 — pantalla de la tarjeta. Acá se pinna el
 * texto de cada campo, el intent del marcador, la ausencia del botón sin
 * contacto y la única salida de error por estado.
 */

const FICHA_LLENA = {
  bloodType: 'O+',
  allergies: ['penicilina', 'sulfas'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

const FICHA_VACIA = {
  bloodType: 'A-',
  allergies: [],
  conditions: [],
  medications: [],
  emergencyContact: null,
};

function fichaMostrada(archivo: FichaMedica, guardada = false): EstadoFicha {
  return { tipo: 'ficha', ficha: archivo, guardada };
}

function armar(
  estado: EstadoFicha,
  acciones: { reintentar?: () => void; volver?: () => void; abrir?: (url: string) => void } = {},
) {
  return render(
    <PantallaFichaMedica
      estado={estado}
      reintentar={acciones.reintentar ?? jest.fn()}
      volver={acciones.volver ?? jest.fn()}
      abrirMarcador={acciones.abrir ?? jest.fn()}
    />,
  );
}

interface Instancia {
  type: unknown;
  props: { style?: unknown } & Record<string, unknown>;
  findAll: (predicado: (hija: Instancia) => boolean) => Instancia[];
}

function raizDe(renderizado: ReturnType<typeof render>): Instancia {
  const raiz = (renderizado as unknown as { UNSAFE_root?: Instancia }).UNSAFE_root;
  if (raiz === undefined) {
    throw new Error('el runner no expone el árbol para las pruebas de estilos');
  }
  return raiz;
}

function anfitrionesDe(raiz: Instancia): Instancia[] {
  return raiz.findAll(instancia => typeof instancia.type === 'string');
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

describe('PantallaFichaMedica · la vuelta del encabezado EXISTE siempre (P15, T4 de navegación)', () => {
  it('en carga hay texto y la vuelta munida: un solo control y apunta a la rutina', () => {
    const volver = jest.fn();
    armar({ tipo: 'cargando' }, { volver });

    expect(screen.getByText('Cargando tu tarjeta…')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);

    fireEvent.press(screen.getByRole('button', { name: 'Volver a tu rutina' }));
    expect(volver).toHaveBeenCalledTimes(1);
  });

  it('la vuelta del encabezado no se despide en la ficha ni en el error', () => {
    const volver = jest.fn();
    const conFicha = armar(fichaMostrada(FICHA_LLENA), { volver });
    expect(screen.getByRole('button', { name: 'Volver a tu rutina' })).toBeTruthy();
    conFicha.unmount();

    armar({ tipo: 'error', frase: 'Sin conexión.', salida: 'reintentar' }, { volver });
    expect(screen.getByRole('button', { name: 'Volver a tu rutina' })).toBeTruthy();
  });

  it('la vuelta tiene su rol y su pista, con tamaño de toque de 48 (S9)', () => {
    armar(fichaMostrada(FICHA_LLENA));

    const boton = screen.getByRole('button', { name: 'Volver a tu rutina' });
    expect(screen.getByA11yHint('Regresa a tu rutina del día')).toBeTruthy();
    const plano = StyleSheet.flatten(boton.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null;
    expect(plano?.minHeight).toBeGreaterThanOrEqual(toque.minimo);
  });
});

describe('PantallaFichaMedica · los cinco campos del contrato, tal como llegan (S1, S2)', () => {
  it('los cinco campos están, con su rótulo y su valor', () => {
    armar(fichaMostrada(FICHA_LLENA));

    expect(screen.getByText('Tarjeta de auxilio')).toBeTruthy();
    expect(screen.getByText('Tipo de sangre')).toBeTruthy();
    expect(screen.getByText('O+')).toBeTruthy();
    expect(screen.getByText('Alergias')).toBeTruthy();
    expect(screen.getByText('penicilina, sulfas')).toBeTruthy();
    expect(screen.getByText('Condiciones')).toBeTruthy();
    expect(screen.getByText('hipertensión')).toBeTruthy();
    expect(screen.getByText('Medicación')).toBeTruthy();
    expect(screen.getByText('losartán')).toBeTruthy();
    expect(screen.getByText('Contacto de emergencia')).toBeTruthy();
    expect(screen.getByText('Ana Pérez')).toBeTruthy();
  });

  it('el número del contacto se lee EN LA PANTALLA, bajo el nombre (S1/F4)', () => {
    armar(fichaMostrada(FICHA_LLENA));

    // Un desconocido frente a un teléfono bloqueado lee el número de la tarjeta,
    // no sólo el nombre: lo que se ve, alguien lo puede dictar.
    expect(screen.getByText('+573001234567')).toBeTruthy();
  });

  it('sin nada registrado NO se omiten campos: se dice que no hay (S2: ni omite ni inventa)', () => {
    armar(fichaMostrada(FICHA_VACIA, true));

    for (const campo of [
      'Tipo de sangre',
      'Alergias',
      'Condiciones',
      'Medicación',
      'Contacto de emergencia',
    ]) {
      expect(screen.getByText(campo)).toBeTruthy();
    }
    expect(screen.getAllByText('Ninguna registrada')).toHaveLength(3);
    expect(screen.getAllByText('Ninguno registrado')).toHaveLength(1);
  });

  it('lo guardado se dice: la etiqueta aparece sólo cuando la ficha viene de la bóveda (S4)', () => {
    const primera = armar(fichaMostrada(FICHA_LLENA, true));
    expect(screen.getByText('Guardada')).toBeTruthy();
    primera.unmount();

    const segunda = armar(fichaMostrada(FICHA_LLENA, false));
    expect(screen.queryByText('Guardada')).toBeNull();
    segunda.unmount();
  });
});

describe('PantallaFichaMedica · el 404 y el 401 nunca son «sin datos» (S5)', () => {
  it('un 404 dice la frase del contrato y su única salida es Volver', () => {
    armar({ tipo: 'error', frase: 'No encontramos ese perfil', salida: 'volver' });

    expect(screen.getByText('No encontramos ese perfil')).toBeTruthy();
    // La única salida que corresponde revocación: la vuelta del encabezado.
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('un 401 con el texto EXACTO del contrato (S5, skill §4: sin credenciales por medio)', () => {
    armar({ tipo: 'error', frase: 'La sesión no es válida', salida: 'volver' });

    expect(screen.getByText('La sesión no es válida')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('el error de red ofrece reintentar: la UNICA acción que cabe en un error de red', () => {
    const reintentar = jest.fn();
    armar(
      { tipo: 'error', frase: 'Sin conexión.', salida: 'reintentar' },
      { reintentar },
    );

    expect(screen.getByRole('button', { name: 'Probar de vuelta' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Probar de vuelta' }));
    expect(reintentar).toHaveBeenCalledTimes(1);
  });

  it('junto al del contrato el error NO pinta secciones vacías: los cinco campos están AUSENTES (S5)', () => {
    armar({ tipo: 'error', frase: 'No encontramos ese perfil', salida: 'volver' });

    // Los rótulos y los «Ninguna registrada» de la tarjeta vacía no existen
    // junto al error: una tarjeta vacía abslfuera de la ficha parece que el
    // adulto no tiene nada registrado (S5).
    for (const campo of [
      'Tipo de sangre',
      'Alergias',
      'Condiciones',
      'Medicación',
      'Contacto de emergencia',
    ]) {
      expect(screen.queryByText(campo)).toBeNull();
    }
    expect(screen.queryByText('Ninguna registrada')).toBeNull();
    expect(screen.queryByText('Ninguno registrado')).toBeNull();
  });
});

describe('Botón Llamar · P13 (S6, S7, S8, S9)', () => {
  it('con contacto existe el control con texto: rol, etiqueta y pista nombran acción y destinatario', () => {
    armar(fichaMostrada(FICHA_LLENA));

    expect(screen.getByRole('button', { name: 'Llamar a Ana Pérez' })).toBeTruthy();
    expect(screen.getByA11yHint('Abre el teléfono con su número')).toBeTruthy();
    // S6: botón con texto, no sólo ícono; lo que TalkBack anuncia es lo que se lee.
    expect(screen.getByText('Llamar a Ana Pérez')).toBeTruthy();
  });

  it('el intent lleva el número DEL CONTRATO, sin tocarlo (S6, S8 — P13 T2)', () => {
    const abrir = jest.fn();
    armar(fichaMostrada(FICHA_LLENA), { abrir });

    fireEvent.press(screen.getByRole('button', { name: 'Llamar a Ana Pérez' }));
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledWith('tel:+573001234567');
  });

  it('el número con espacios y guiones viaja tal cual: ni normalizado ni corregido (S8)', () => {
    const abrir = jest.fn();
    armar(
      fichaMostrada({
        ...FICHA_LLENA,
        emergencyContact: { fullName: 'Ana Pérez', phone: '+57 300-123-4567' },
      }),
      { abrir },
    );

    fireEvent.press(screen.getByRole('button', { name: 'Llamar a Ana Pérez' }));
    expect(abrir).toHaveBeenCalledWith('tel:+57 300-123-4567');
  });

  it('sin contacto el control NO EXISTE en el árbol: ni deshabilitado, ni fungible, ni al tocar (S7 — P13 T1)', () => {
    const abrir = jest.fn();
    armar(fichaMostrada(FICHA_VACIA), { abrir });

    expect(screen.queryByRole('button', { name: 'Llamar a Ana Pérez' })).toBeNull();
    expect(screen.queryByA11yHint('Abre el teléfono con su número')).toBeNull();
    expect(screen.queryByTestId('boton-llamar')).toBeNull();
    expect(abrir).not.toHaveBeenCalled();
  });
});

describe('accesibilidad de la tarjeta · P15 S9 (skill senior-ui-wcag)', () => {
  it('todo texto escala con el sistema: allowFontScaling activo', () => {
    const renderizado = armar(fichaMostrada(FICHA_LLENA));

    const textos = raizDe(renderizado).findAll(instancia => instancia.type === 'Text');
    expect(textos.length).toBeGreaterThan(0);
    for (const texto of textos) {
      expect(texto.props.allowFontScaling).toBe(true);
    }
  });

  it('ningún texto baja de 20 pt (SN-1: el piso del anteproyecto)', () => {
    const renderizado = armar(fichaMostrada(FICHA_LLENA));

    const medidos: number[] = [];
    for (const plano of planosDe(anfitrionesDe(raizDe(renderizado)))) {
      if (typeof plano.fontSize === 'number') {
        medidos.push(plano.fontSize);
      }
    }
    expect(medidos.length).toBeGreaterThan(0);
    for (const tamanio of medidos) {
      expect(tamanio).toBeGreaterThanOrEqual(tipografia.pisoCuerpo);
    }
  });

  it('los controles pasan el tamaño de toque de 48 (SN-2)', () => {
    armar(fichaMostrada(FICHA_LLENA));

    const salidas = screen.getAllByRole('button');
    expect(salidas.length).toBeGreaterThanOrEqual(2);
    for (const salida of salidas) {
      const plano = StyleSheet.flatten(salida.props.style as StyleProp<TextStyle>) as
        | Record<string, unknown>
        | null;
      expect(plano?.minHeight).toBeGreaterThanOrEqual(toque.minimo);
    }
  });

  it('los pares de color elegidos miden AA (contraste medido, no a ojo)', () => {
    // Texto sobre superficie y fondo de la tarjeta.
    expect(cumpleAA(colores.superficie, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    // Botón de llamar: azul de la paleta con texto claro.
    expect(cumpleAA(colores.info, colores.superficie)).toBe(true);
    // Etiqueta «Guardada»: el fondo calmo de la paleta con tinta del sistema.
    expect(cumpleAA(colores.exitoFondo, colores.tinta)).toBe(true);
    // El rojo del SOS no viste ningún rol de esta pantalla.
    expect([colores.sos, colores.sosProfundo]).not.toContain(colores.info);
  });
});
