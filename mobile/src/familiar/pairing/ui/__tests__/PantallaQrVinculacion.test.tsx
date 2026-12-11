import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaQrVinculacion, type PropsPantallaQr } from '../PantallaQrVinculacion';
import type { EstadoQr } from '../useQrVinculacion';
import { raizDe, anfitrionesDe, textosDe, type Instancia } from '../../../auth/__tests__/soporte';
import { colores, cumpleAA } from '../../../tema';

/**
 * La pantalla del QR (P7, tramo C): lo que se ve es EXACTAMENTE el data URL
 * del contrato (S1), el anuncio de la imagen dice qué hacer y no es un
 * identificador técnico (S9), la vigencia se lee como texto (S9), cada
 * control lleva rol, etiqueta y pista (RG-6) y el error tiene UNA salida
 * (RG-4).
 */

const QR = 'data:image/png;base64,AAAAUGVudGlhbEltYWdl';
const VIGENCIA = '6 de noviembre de 2026, 6:10 p. m.';
/** La frase exacta del aviso que S4 exige en un perfil ya vinculado. */
const AVISO_REEMPLAZO =
  'El teléfono actual de Rosa Pérez deja de funcionar en cuanto el teléfono nuevo termine de vincularse. Hasta que eso pase, el teléfono actual sigue funcionando: si te arrepentís, no pasa nada.';

let alReintentar: jest.Mock;
let alRegresar: jest.Mock;

function propsDe(estado: EstadoQr, vinculado?: boolean): PropsPantallaQr {
  // exactOptionalPropertyTypes: la clave sólo existe cuando el test la pide.
  return vinculado === undefined
    ? { estado, nombre: 'Rosa Pérez', alReintentar, alRegresar }
    : { estado, nombre: 'Rosa Pérez', alReintentar, alRegresar, vinculado };
}

beforeEach(() => {
  alReintentar = jest.fn();
  alRegresar = jest.fn();
});

describe('el éxito renderiza el QR tal cual el contrato lo mandó (S1)', () => {
  function exito(): EstadoQr {
    return {
      tipo: 'exito',
      qr: { url: QR, vigencia: VIGENCIA },
    };
  }

  it('la imagen renderizada es EXACTAMENTE el data URL del payload, sin re-codificar (S1)', () => {
    const vista = render(<PantallaQrVinculacion {...propsDe(exito())} />);

    const imagenes = anfitrionesDe(raizDe(vista)).filter(nodo => nodo.type === 'Image');
    expect(imagenes).toHaveLength(1);
    expect((imagenes[0]!.props.source as { uri?: string }).uri).toBe(QR);
  });

  it('la imagen se anuncia con una acción para la persona, no con un identificador técnico (S9)', () => {
    const vista = render(<PantallaQrVinculacion {...propsDe(exito())} />);

    const imagenes = anfitrionesDe(raizDe(vista)).filter(nodo => nodo.type === 'Image');
    const etiqueta = String(imagenes[0]!.props.accessibilityLabel);
    expect(etiqueta).toContain('Mostrale');
    expect(etiqueta).toContain('Rosa Pérez');
    // S5/S9: ni el token ni un rastro del data URL salen del canvas.
    expect(etiqueta).not.toContain('base64');
    expect(etiqueta).not.toContain('AAAAUGVudGlhbEltYWdl');
  });

  it('la vigencia se lee como TEXTO y nunca es la única portadora (S9, S2)', () => {
    render(<PantallaQrVinculacion {...propsDe(exito())} />);

    expect(screen.getByText(`Vence el ${VIGENCIA} (hora del perfil)`)).toBeTruthy();
  });

  it('el token no aparece como texto en ninguna parte de la pantalla (RF-7.6, S5)', () => {
    const vista = render(<PantallaQrVinculacion {...propsDe(exito())} />);

    const reunidos = textosDe(raizDe(vista))
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    expect(reunidos).not.toContain('base64');
    expect(reunidos).not.toContain('AAAAUGVudGlhbEltYWdl');
  });

  it('regenerar y volver: regenerar pide el mismo POST otra vez (RF-7.3)', () => {
    render(<PantallaQrVinculacion {...propsDe(exito())} />);

    expect(screen.getByRole('button', { name: 'Regenerar el código' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Regenerar el código' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });
});

describe('los cuatro estados accesibles (RG-4, RG-6, S8)', () => {
  function frases(qr?: { url: string; vigencia: string }): EstadoQr {
    if (qr === undefined) {
      return { tipo: 'error', mensaje: 'sin conexión' };
    }
    return { tipo: 'error', mensaje: 'sin conexión', anterior: qr };
  }

  it('cargando con texto, no con un spinner desnudo', () => {
    render(<PantallaQrVinculacion {...propsDe({ tipo: 'cargando' })} />);

    expect(screen.getByText('Generando el código QR...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Código QR de Rosa Pérez' })).toBeTruthy();
  });

  it('error con SU mensaje y UNA sola salida (RG-4)', () => {
    const props = propsDe(frases());
    render(<PantallaQrVinculacion {...props} />);

    expect(screen.getByText('sin conexión')).toBeTruthy();
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    // RG-4: una sola salida — volver a pedir el código al servidor.
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('error con 503 después de una emisión: el QR anterior sigue visible junto al aviso (RF-7.5)', () => {
    render(
      <PantallaQrVinculacion {...propsDe(frases({ url: QR, vigencia: VIGENCIA }))} />,
    );

    expect(screen.getByText('sin conexión')).toBeTruthy();
    const imagenes = anfitrionesDe(screen.root as unknown as Instancia).filter(
      nodo => nodo.type === 'Image',
    );
    expect(imagenes).toHaveLength(1);
    expect((imagenes[0]!.props.source as { uri?: string }).uri).toBe(QR);
  });

  it('el aviso del teléfono reemplazado va ANTES de la imagen: se lee antes de que alguien escanee (S4 · revinculación)', () => {
    const vista = render(
      <PantallaQrVinculacion
        {...propsDe({ tipo: 'exito', qr: { url: QR, vigencia: VIGENCIA } }, true)}
      />,
    );

    expect(screen.getByText(AVISO_REEMPLAZO)).toBeTruthy();
    // S1: el QR se emite IGUAL para un perfil vinculado — exactamente la
    // imagen del contrato.
    const anfitriones = anfitrionesDe(raizDe(vista));
    const imagenes = anfitriones.filter(nodo => nodo.type === 'Image');
    expect(imagenes).toHaveLength(1);
    expect((imagenes[0]!.props.source as { uri?: string }).uri).toBe(QR);
    // El aviso se lee ANTES de que alguien escanee: aparece antes de la imagen.
    const aviso = anfitriones.findIndex(nodo =>
      String(nodo.props.children ?? '').includes('deja de funcionar'),
    );
    const imagen = anfitriones.findIndex(nodo => nodo.type === 'Image');
    expect(aviso).toBeGreaterThan(-1);
    expect(imagen).toBeGreaterThan(-1);
    expect(aviso).toBeLessThan(imagen);
  });

  it('un perfil vinculado mantiene las dos salidas del éxito: regenerar y volver', () => {
    render(
      <PantallaQrVinculacion
        {...propsDe({ tipo: 'exito', qr: { url: QR, vigencia: VIGENCIA } }, true)}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Regenerar el código' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });

  it('un perfil pendiente NO menciona el teléfono actual (S4 · revinculación)', () => {
    render(
      <PantallaQrVinculacion
        {...propsDe({ tipo: 'exito', qr: { url: QR, vigencia: VIGENCIA } })}
      />,
    );

    expect(screen.queryByText(/deja de funcionar/)).toBeNull();
  });

  it('un 401 deja el árbol NULO: la voz la toma el navegador del login (S10)', () => {
    const vista = render(<PantallaQrVinculacion {...propsDe({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});

describe('accesibilidad y controles táctiles (RG-6, SN-2, SN-3)', () => {
  function revisarControles(estado: EstadoQr): void {
    const vista = render(<PantallaQrVinculacion {...propsDe(estado)} />);
    // Un control es lo que la persona puede operar (botón, imagen
    // relevante, encabezado): los textos con `alert` no lo son.
    const CONTROLES = ['button', 'image', 'header'];
    const controles = anfitrionesDe(raizDe(vista)).filter(nodo =>
      CONTROLES.includes(String(nodo.props.accessibilityRole)),
    );
    expect(controles.length).toBeGreaterThan(0);
    for (const control of controles) {
      expect(control.props.accessibilityLabel).toBeTruthy();
      expect(control.props.accessibilityHint).toBeTruthy();
    }
    vista.unmount();
  }

  it('todo control lleva rol, etiqueta y pista, en los tres estados con controles', () => {
    revisarControles({
      tipo: 'exito',
      qr: { url: QR, vigencia: VIGENCIA },
    });
    revisarControles({ tipo: 'error', mensaje: 'sin conexión' });
    revisarControles({ tipo: 'exito', qr: { url: QR, vigencia: VIGENCIA }, vinculado: true } as never);
  });

  it('los controles cumplen el mínimo táctil de 48 (SN-2)', () => {
    render(
      <PantallaQrVinculacion
        {...propsDe({ tipo: 'exito', qr: { url: QR, vigencia: VIGENCIA } })}
      />,
    );

    const boton = screen.getByRole('button', { name: 'Regenerar el código' });
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
  });

  it('los colores de la pantalla pasan AA (SN-3)', () => {
    expect(cumpleAA(colores.fondo, colores.tinta)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.tintaSecundaria)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.aviso)).toBe(true);
    expect(cumpleAA(colores.fondo, colores.exito)).toBe(true);
    expect(cumpleAA(colores.tinta, colores.fondo)).toBe(true);
  });
});
