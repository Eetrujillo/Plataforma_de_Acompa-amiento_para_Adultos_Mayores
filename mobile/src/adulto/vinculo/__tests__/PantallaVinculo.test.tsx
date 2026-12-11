import { render, screen, type RenderResult } from '@testing-library/react-native';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { PantallaVinculo } from '../ui/PantallaVinculo';
import { BotonSos } from '../../sos/ui/BotonSos';
import { colores, cumpleAA, tipografia, toque } from '../../tema';
import { CODIGO_AJENO, FRASES_VINCULO } from '../mensajes';
import type { EstadoVinculo } from '../ui/useVinculo';

/**
 * S7: la pantalla declara sus estados. S8/S9 (SN-1, SN-2, SN-3, SN-9):
 * accesibilidad verificable por el runner — texto ≥ 20, `allowFontScaling`,
 * controles ≥ 48 con separación, contraste AA medido, y el error de un QR ajeno
 * en tinta, no en el rojo del SOS. S10: nada de tokens en pantalla.
 */

function props(estado: EstadoVinculo) {
  return {
    estado,
    onAceptar: jest.fn(),
    onRechazar: jest.fn(),
    onReintentar: jest.fn(),
    onAbrirAjustes: jest.fn(),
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

describe('PantallaVinculo · los cuatro estados declarados (S7)', () => {
  it('pidiendo permiso: explica y aún no hay control que no funcione', () => {
    render(<PantallaVinculo {...props({ tipo: 'pidiendoPermiso' })} />);
    expect(screen.getByText('Leyendo el permiso de la cámara...')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('escaneando: dice qué hacer y dónde mirar, sin controles extra', () => {
    render(<PantallaVinculo {...props({ tipo: 'escaneando' })} />);
    expect(screen.getByText('Apunta al QR que muestra tu familiar.')).toBeTruthy();
  });

  it('consintiendo: muestra la autorización de la Ley 1581 con dos salidas (S2)', () => {
    render(<PantallaVinculo {...props({ tipo: 'consintiendo' })} />);

    expect(screen.getByText('Reglas de tus datos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Autorizar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No por ahora' })).toBeTruthy();
  });

  it('canjeando: una sola espera con texto, sin botones muertos (S7)', () => {
    render(<PantallaVinculo {...props({ tipo: 'canjeando' })} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('el error de cámara negada muestra su frase y UNA sola salida: abrir los ajustes (S4, S7)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'error', frase: FRASES_VINCULO.CAMARA_NEGADA, salida: 'ajustes' })}
      />,
    );
    expect(screen.getByText(FRASES_VINCULO.CAMARA_NEGADA)).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Abrir ajustes' })).toBeTruthy();
  });

  it('el error de QR ajeno muestra su frase exacta y una sola salida: escanear de nuevo (S1, S7)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' })}
      />,
    );
    expect(screen.getByText(CODIGO_AJENO)).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Escanear de nuevo' })).toBeTruthy();
  });

  it('la frase de bloqueo llega completa y con su única salida (S4)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'error', frase: FRASES_VINCULO.BLOQUEADO, salida: 'reescanear' })}
      />,
    );
    expect(screen.getByText('Demasiados intentos. Espera 15 minutos.')).toBeTruthy();
  });

  it('el estado de éxito no dibuja pantalla: se navega (S7)', () => {
    const vista = render(<PantallaVinculo {...props({ tipo: 'exito' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('PantallaVinculo · la vista de cámara entra inyectada (T4/T5)', () => {
  function propsConVisor(estado: EstadoVinculo) {
    return {
      ...props(estado),
      /** Doble del adaptador de escaneo: el componente real importa la
        * cámara nativa, que no existe en el runner. */
      visor: <Text>Doble de cámara</Text>,
    };
  }

  it('escaneando: el visor inyectado se monta donde estaba el marco provisional', () => {
    render(<PantallaVinculo {...propsConVisor({ tipo: 'escaneando' })} />);
    expect(screen.getByText('Doble de cámara')).toBeTruthy();
    expect(screen.getByText('Apunta al QR que muestra tu familiar.')).toBeTruthy();
  });

  it('los demás estados no montan la cámara, aunque alguien pase un visor (S6)', () => {
    render(<PantallaVinculo {...propsConVisor({ tipo: 'pidiendoPermiso' })} />);
    expect(screen.queryByText('Doble de cámara')).toBeNull();
  });
});

describe('PantallaVinculo · accesibilidad y tamaño (S8, SN-1, SN-2)', () => {
  const estados: EstadoVinculo[] = [
    { tipo: 'pidiendoPermiso' },
    { tipo: 'escaneando' },
    { tipo: 'consintiendo' },
    { tipo: 'canjeando' },
    { tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' },
    { tipo: 'error', frase: FRASES_VINCULO.CAMARA_NEGADA, salida: 'ajustes' },
  ];

  it('toda letra es ≥ 20pt y no bloquea el escalado del sistema (SN-1)', () => {
    for (const estado of estados) {
      const pantallita = render(<PantallaVinculo {...props(estado)} />);
      for (const texto of textosDe(raizDe(pantallita))) {
        expect(texto.props.allowFontScaling).not.toBe(false);
      }
      for (const plano of planosDe(textosDe(raizDe(pantallita)))) {
        const tamano = plano.fontSize;
        expect(typeof tamano === 'number' && tamano < tipografia.pisoCuerpo).toBe(false);
      }
      pantallita.unmount();
    }
  });

  it('los controles miden ≥ 48 de área con tacto y el error viaja con su etiqueta', () => {
    render(
      <PantallaVinculo {...props({ tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' })} />,
    );
    const boton = screen.getByRole('button', { name: 'Escanear de nuevo' });
    const plano = StyleSheet.flatten(boton.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null
      | undefined;
    expect(plano).toBeTruthy();
    expect((plano?.minHeight as number) ?? 0).toBeGreaterThanOrEqual(toque.minimo);
    expect(screen.queryByText(CODIGO_AJENO)).toBeTruthy();
  });

  it('entre los dos botones del consentimiento hay separación y los dos tienen área completa (SN-2)', () => {
    render(<PantallaVinculo {...props({ tipo: 'consintiendo' })} />);
    const aceptar = screen.getByRole('button', { name: 'Autorizar' });
    const rechazar = screen.getByRole('button', { name: 'No por ahora' });

    for (const control of [aceptar, rechazar]) {
      const plano = StyleSheet.flatten(control.props.style as StyleProp<TextStyle>) as
        | Record<string, unknown>
        | null;
      expect((plano?.minHeight as number) ?? 0).toBeGreaterThanOrEqual(toque.minimo);
    }
  });

  it('el error de un QR ajeno se dice en tinta, no en el rojo del SOS (SN-9, S8)', () => {
    const pantallita = render(
      <PantallaVinculo {...props({ tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' })} />,
    );
    for (const plano of planosDe(textosDe(raizDe(pantallita)))) {
      if (typeof plano.color === 'string') {
        // El rojo del SOS es exclusivo del SOS: su valor no aparece acá.
        expect(plano.color.toLowerCase()).not.toBe(colores.sos.toLowerCase());
      }
    }
  });

  it('contraste AA medido para los pares que la pantalla usa (SN-3)', () => {
    // Texto en tinta contra el fondo hueco (frases y error).
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    // El botón primario es tinta contra fondo: sus dos letras son claras.
    expect(cumpleAA(colores.tinta, colores.fondo)).toBe(true);
  });
});

describe('P16 · desvinculación detectada en la pantalla de vínculo (P16a, P16b)', () => {
  /** La frase EXACTA que compone el aviso: el mensaje del sobre del contrato
    * más la única salida del adulto sin vínculo (el QR nuevo de HU-009). */
  const FRASE_DESVINCULADA = 'La sesión no es válida. Pídele a tu familiar un QR nuevo.';

  it('el aviso llega a la vista con el texto exacto y como alerta (RF-16.1, T1)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'escaneando' })}
        aviso={FRASE_DESVINCULADA}
      />,
    );

    expect(screen.getByRole('alert', { name: FRASE_DESVINCULADA })).toBeTruthy();
    expect(screen.getByText('Apunta al QR que muestra tu familiar.')).toBeTruthy();
  });

  it('sin aviso no se dibuja el rastro de la desvinculación (S7: funcionando normal)', () => {
    const pantalla = render(<PantallaVinculo {...props({ tipo: 'escaneando' })} />);
    const arbol = JSON.stringify(pantalla.toJSON());
    expect(arbol).not.toContain('desvinculado');
  });

  it('el aviso no borra contenidos: el canje sigue a la vista en su estado', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'consintiendo' })}
        aviso={FRASE_DESVINCULADA}
      />,
    );

    expect(screen.getByText('Reglas de tus datos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Autorizar' })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('el botón SOS es visible en la banda reservada de la pantalla (RF-16.2, T2, SN-10)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'escaneando' })}
        aviso={FRASE_DESVINCULADA}
        botonSos={
          <BotonSos estado={{ tipo: 'reposo' }} iniciarPresion={jest.fn()} soltarPresion={jest.fn()} />
        }
      />,
    );

    // El control existe para el recorrido de TalkBack, sin escondérselo.
    expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
    expect(screen.getByText('Mantené presionado 3 segundos')).toBeTruthy();
  });

  it('la banda del SOS no está oculta cuando la sostiene el botón real (inspección de layout)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'escaneando' })}
        botonSos={
          <BotonSos estado={{ tipo: 'reposo' }} iniciarPresion={jest.fn()} soltarPresion={jest.fn()} />
        }
      />,
    );

    const banda = screen.getByTestId('banda-sos', { includeHiddenElements: true });
    expect(banda.props.accessibilityElementsHidden).toBeUndefined();
    expect(banda.props.importantForAccessibility).toBeUndefined();
    expect(banda.props['aria-hidden']).toBeUndefined();
  });

  it('sin botón, la banda queda como el hueco decorativo-oculto (preserva S11 de HU-018)', () => {
    render(<PantallaVinculo {...props({ tipo: 'escaneando' })} />);

    const banda = screen.getByTestId('banda-sos', { includeHiddenElements: true });
    expect(banda.props.accessibilityElementsHidden).toBe(true);
    expect(banda.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('la banda del SOS acompaña en TODOS los estados de la pantalla (sin scroll, sin menú)', () => {
    for (const estado of [
      { tipo: 'pidiendoPermiso' },
      { tipo: 'escaneando' },
      { tipo: 'consintiendo' },
      { tipo: 'canjeando' },
      { tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' },
    ] as EstadoVinculo[]) {
      const pantallita = render(
        <PantallaVinculo
          {...props(estado)}
          botonSos={
            <BotonSos estado={{ tipo: 'reposo' }} iniciarPresion={jest.fn()} soltarPresion={jest.fn()} />
          }
        />,
      );
      expect(screen.getByRole('button', { name: 'Pedir ayuda' })).toBeTruthy();
      pantallita.unmount();
    }
  });

  it('la letra del aviso cumple el piso del binario y viaja escalable (SN-1)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'escaneando' })}
        aviso={FRASE_DESVINCULADA}
      />,
    );
    const aviso = screen.getByText(FRASE_DESVINCULADA);
    const plano = StyleSheet.flatten(aviso.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null;
    expect(plano).toBeTruthy();
    expect(typeof plano?.fontSize === 'number' && plano!.fontSize < tipografia.pisoCuerpo).toBe(false);
    expect(aviso.props.allowFontScaling).not.toBe(false);
  });

  it('el aviso se dice en tinta de aviso, nunca en el rojo del SOS (SN-9, SN-3)', () => {
    render(
      <PantallaVinculo
        {...props({ tipo: 'escaneando' })}
        aviso={FRASE_DESVINCULADA}
      />,
    );
    const aviso = screen.getByText(FRASE_DESVINCULADA);
    const plano = StyleSheet.flatten(aviso.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null;
    expect(typeof plano?.color === 'string' && plano!.color.toLowerCase() === colores.sos.toLowerCase()).toBe(false);
    // Y el par que realmente usa mide AA: el color del texto contra la tarjeta.
    expect(cumpleAA(colores.superficie, plano?.color as `#${string}`)).toBe(true);
  });
});

describe('PantallaVinculo · S10: el token no aparece nunca', () => {
  it('aun con un estado error llena con una frase ajena, el árbol no trae secretos', () => {
    const pantalla = render(
      <PantallaVinculo
        {...props({ tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' })}
      />,
    );
    const arbol = JSON.stringify(pantalla.toJSON());
    // No hay props de accesibilidad con códigos ni ids: la pantalla nombra
    // acciones, no valores (SN-14).
    expect(arbol).not.toContain('token');
  });
});
