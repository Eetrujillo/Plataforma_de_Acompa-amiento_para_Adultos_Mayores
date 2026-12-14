import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { colores, cumpleAA, tipografia, toque } from '../../../tema';
import { crearAlmacenEnMemoria } from '../../../../compartido/almacen/almacen';
import type { Almacen } from '../../../../compartido/almacen/almacen';
import { leerColaSos } from '../../datos/colaSos';
import type { PuertoSos } from '../../datos/repositorioSos';
import type { AlertaSos } from '../../dominio/alerta';
import { BotonSos } from '../BotonSos';
import { useSos } from '../useSos';

/** P14 · el control más crítico del producto, verificado por el runner.
 * El cronómetro es falso e inyectado; ninguna prueba duerme (S2, S10). */

const HORA_INICIAL = Date.parse('2026-01-01T00:00:00.000Z');

function relojManual(horaInicial: number): { ahora: () => number; avanzar: (ms: number) => void } {
  let hora = horaInicial;
  return {
    ahora: () => hora,
    avanzar: (ms: number) => {
      hora += ms;
    },
  };
}

/** Puerto que no contesta: para el botón basta la prensa y la cola. */
function puertoConPendientes(): {
  sos: PuertoSos;
  esperas: Array<{ instante: string | undefined; resolver: (alerta: AlertaSos) => void }>;
} {
  const esperas: Array<{ instante: string | undefined; resolver: (alerta: AlertaSos) => void }> = [];
  const sos: PuertoSos = {
    activar: instante =>
      new Promise<AlertaSos>(resolver => {
        esperas.push({ instante, resolver });
      }),
    leerAlerta: () => new Promise<AlertaSos | null>(() => undefined),
  };
  return { sos, esperas };
}

function SosMontado({
  sos,
  reloj,
  almacen,
  sinVinculo,
}: {
  sos: PuertoSos;
  reloj: () => number;
  almacen: Almacen;
  sinVinculo?: boolean;
}): ReactElement {
  const marcha = useSos({
    sos,
    almacen,
    reloj,
    // exactOptionalPropertyTypes: la clave sólo existe cuando la prueba la
    // inyecta; `undefined` es «con vínculo», el comportamiento de siempre.
    ...(sinVinculo !== undefined ? { sinVinculo } : {}),
  });
  return (
    <BotonSos
      estado={marcha.estado}
      iniciarPresion={marcha.iniciarPresion}
      soltarPresion={marcha.soltarPresion}
    />
  );
}

function armar(
  opciones: {
    reloj?: ReturnType<typeof relojManual>;
    puerto?: ReturnType<typeof puertoConPendientes>;
    sinVinculo?: boolean;
  } = {},
) {
  const reloj = opciones.reloj ?? relojManual(HORA_INICIAL);
  const puerto = opciones.puerto ?? puertoConPendientes();
  const almacen = crearAlmacenEnMemoria();
  // exactOptionalPropertyTypes: la opción `sinVinculo` sólo existe cuando la
  // prueba de verdad la inyecta.
  render(
    <SosMontado
      sos={puerto.sos}
      reloj={reloj.ahora}
      almacen={almacen}
      {...(opciones.sinVinculo !== undefined ? { sinVinculo: opciones.sinVinculo } : {})}
    />,
  );
  return { reloj, puerto, almacen };
}

function planoDeTexto(texto: string): Record<string, unknown> {
  return StyleSheet.flatten(
    screen.getByText(texto).props.style as StyleProp<TextStyle>,
  ) as Record<string, unknown>;
}

/** La v13 de la librería de pruebas no trae `fireEvent.pressIn/pressOut`:
 * la prensa va por los eventos responders de RN. `Pressability` de RN
 * pide un evento con `persist()` y `currentTarget`: el doble mínimo que
 * necesita, sin tocar módulos nativos. */
const EVENTO_RESPONDER = {
  persist: () => undefined,
  // Pressability pide medir el responder: el doble mide ceros y el callback
  // de Pressability se retira temprano — nada nativo de verdad sucede.
  currentTarget: { measure: (cb: unknown) => (cb as (...args: number[]) => void)(0, 0, 0, 0, 0, 0) },
  nativeEvent: {},
} as never;

function presionar(): void {
  fireEvent(screen.getByTestId('presion-sos'), 'responderGrant', EVENTO_RESPONDER);
}

function soltar(): void {
  fireEvent(screen.getByTestId('presion-sos'), 'responderRelease', EVENTO_RESPONDER);
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('BotonSos · lo que dice el control (S2, S10)', () => {
  it('S2: la instrucción se ve ANTES de tocar, no recién al presionar', () => {
    armar();

    expect(screen.getByText('Mantené presionado 3 segundos')).toBeTruthy();
    expect(screen.queryByTestId('sos-progreso')).toBeNull();
    expect(screen.queryByTestId('sos-progreso-barra')).toBeNull();
  });

  it('S10: es un botón con etiqueta y pista que dicen qué hace Y cómo', () => {
    armar();

    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
    expect(screen.getByA11yHint('Mantener presionado para pedir ayuda')).toBeTruthy();
  });
});

describe('BotonSos · el progreso de la presión (S3, S10)', () => {
  it('la presión muestra el avance en TEXTO y en FORMA, no sólo en color', () => {
    const { reloj } = armar();

    presionar();
    expect(screen.getByText('Pidiendo ayuda en 3 segundos')).toBeTruthy();
    expect(screen.getByTestId('sos-progreso')).toBeTruthy();

    act(() => {
      reloj.avanzar(1000);
      jest.advanceTimersByTime(1000);
    });
    // El texto corre y la barra crece: 1 s de 3 s es 33 %.
    expect(screen.getByText('Pidiendo ayuda en 2 segundos')).toBeTruthy();
    const barra = screen.getByTestId('sos-progreso-barra');
    const anchoBarra = StyleSheet.flatten(
      barra.props.style as StyleProp<TextStyle>,
    ) as Record<string, unknown>;
    expect(anchoBarra.width).toBe('33%');
  });

  it('S3: soltar antes deshace el progreso silenciosamente: sin alerta, sin error', () => {
    const { reloj, puerto, almacen } = armar();

    presionar();
    act(() => {
      reloj.avanzar(2999);
      jest.advanceTimersByTime(2999);
    });
    soltar();

    expect(screen.getByText('Mantené presionado 3 segundos')).toBeTruthy();
    expect(screen.queryByTestId('sos-progreso')).toBeNull();
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toHaveLength(0);

    // El timer de la ignición quedó cancelado: avanzar el reloj no enciende nada.
    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(puerto.esperas).toHaveLength(0);
    expect(leerColaSos(almacen)).toHaveLength(0);
  });

  it('al completarse la prensa la pantalla pasa al estado pendiente (S5)', () => {
    const { reloj, almacen } = armar();

    presionar();
    act(() => {
      reloj.avanzar(3000);
      jest.advanceTimersByTime(3000);
    });

    expect(screen.getByText('Tu alerta está pendiente.')).toBeTruthy();
    expect(screen.queryByTestId('sos-progreso')).toBeNull();
    expect(leerColaSos(almacen)).toHaveLength(1);
  });

  it('sin vínculo la prensa completa dice la frase del producto y el botón sigue en pie (SN-10)', () => {
    const { reloj, almacen } = armar({ sinVinculo: true });

    presionar();
    act(() => {
      reloj.avanzar(3000);
      jest.advanceTimersByTime(3000);
    });

    // La frase visible, sin códigos ni ids; la promesa de «pendiente» no se
    // dijo porque nada entró en la cola.
    expect(screen.getByText('Todavía no estás vinculado.')).toBeTruthy();
    expect(screen.queryByText('Tu alerta está pendiente.')).toBeNull();
    expect(leerColaSos(almacen)).toHaveLength(0);
    // SN-10: el control sigue siendo un botón vivo, nunca deshabilitado.
    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
  });
});

describe('BotonSos · accesibilidad verificable (S10, senior-ui-wcag)', () => {
  it('S10: el control es mucho más grande que 48×48', () => {
    armar();
    const boton = screen.getByTestId('presion-sos');
    const estilo = StyleSheet.flatten(
      boton.props.style as StyleProp<TextStyle>,
    ) as Record<string, unknown>;
    expect(estilo.minHeight).toBeGreaterThanOrEqual(toque.sos);
    expect(estilo.minHeight).toBeGreaterThanOrEqual(toque.minimo);
  });

  it('S10: todo texto muestra el piso de 20 pt, escala con el sistema y con 1,5 de interlineado', () => {
    armar();
    for (const texto of ['SOS', 'Mantené presionado 3 segundos']) {
      const estilo = planoDeTexto(texto);
      expect(estilo.fontSize).toBeGreaterThanOrEqual(tipografia.pisoCuerpo);
      expect(estilo.allowFontScaling).not.toBe(false);
      expect(estilo.lineHeight).toBeGreaterThanOrEqual(
        Number(estilo.fontSize) * tipografia.interlineado,
      );
    }
  });

  it('el texto que corre durante la presión también cumple el piso (S10)', () => {
    const { reloj } = armar();

    presionar();
    const estilo = planoDeTexto('Pidiendo ayuda en 3 segundos');
    expect(estilo.fontSize).toBeGreaterThanOrEqual(tipografia.pisoCuerpo);
    expect(estilo.allowFontScaling).not.toBe(false);

    act(() => {
      reloj.avanzar(7000);
      jest.advanceTimersByTime(7000);
    });
  });

  it('SN-3: los pares del control cumplen AA medidos, no a ojo', () => {
    // 'SOS' va a 30 pt: texto grande, el umbral es 3:1.
    expect(cumpleAA(colores.sos, colores.sobreSos, true)).toBe(true);
    // El texto del estado va a 20 pt sobre el fondo de la pantalla: 4,5:1.
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
  });
});
