import { render, screen, fireEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PantallaQrPropio, type PropsPantallaQrPropio } from '../PantallaQrPropio';
import type { EstadoQrPropio } from '../useQrPropio';

/**
 * La pantalla del QR personal del familiar (S3/S8): la imagen es EXACTAMENTE
 * el data URL del contrato, la vigencia se lee como texto, el aviso de que
 * la lista NO da acceso a un adulto mayor está explícito, el token nunca se
 * muestra y el error tiene UNA sola salida (RG-4).
 */

const QR = 'data:image/png;base64,AAAAUGVudGlhbEltYWdl';
const VIGENCIA = '6 de noviembre de 2026, 6:10 p. m.';
/** La frase EXACTA del aviso S3/S8. */
const AVISO_S3 =
  'Estar en tu lista de cuidadores no les da acceso a ningún adulto mayor: el acceso llega cuando los asignás a un perfil.';
/** La frase EXACTA del 503. */
const FRASE_503 =
  'El servidor no pudo generar la imagen del QR. Podés volver a intentarlo: no se invalidó nada.';

let alRegenerar: jest.Mock;
let alRegresar: jest.Mock;

function propsDe(estado: EstadoQrPropio): PropsPantallaQrPropio {
  return { estado, alRegenerar, alRegresar };
}

beforeEach(() => {
  alRegenerar = jest.fn();
  alRegresar = jest.fn();
});

describe('el éxito muestra el QR tal cual el contrato lo mandó (S3)', () => {
  function exito(): EstadoQrPropio {
    return {
      tipo: 'exito',
      credencial: { url: QR, vigencia: VIGENCIA },
    };
  }

  it('la imagen renderizada es EXACTAMENTE el data URL del contrato, sin re-codificar', () => {
    const vista = render(<PantallaQrPropio {...propsDe(exito())} />);

    const imagenes = vista.root.findAll(
      nodo => String(nodo.type) === 'Image',
    );
    expect(imagenes).toHaveLength(1);
    expect((imagenes[0]!.props.source as { uri?: string }).uri).toBe(QR);
  });

  it('la vigencia se lee como TEXTO y el aviso S3/S8 está a la vista', () => {
    render(<PantallaQrPropio {...propsDe(exito())} />);

    expect(screen.getByText(`Vigente hasta el ${VIGENCIA}`)).toBeTruthy();
    expect(screen.getByText(AVISO_S3)).toBeTruthy();
  });

  it('el token no aparece como texto en ninguna parte de la pantalla (S3)', () => {
    const vista = render(<PantallaQrPropio {...propsDe(exito())} />);

    const reunidos = vista.root
      .findAll(nodo => String(nodo.type) === 'Text')
      .map(nodo => String(nodo.props.children ?? ''))
      .join(' ');
    expect(reunidos).not.toContain('base64');
    expect(reunidos).not.toContain('AAAAUGVudGlhbEltYWdl');
  });

  it('regenerar es el mismo POST y volver regresa: las dos salidas del éxito', () => {
    render(<PantallaQrPropio {...propsDe(exito())} />);

    expect(screen.getByRole('button', { name: 'Regenerar el código' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Regenerar el código' }));
    expect(alRegenerar).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });

  it('todo control lleva rol, etiqueta y pista, y el botón cumple el mínimo táctil', () => {
    render(<PantallaQrPropio {...propsDe(exito())} />);

    const boton = screen.getByRole('button', { name: 'Regenerar el código' });
    expect(boton.props.accessibilityHint).toBeTruthy();
    const plano = StyleSheet.flatten(boton.props.style) as Record<string, unknown>;
    expect(Number(plano.minHeight)).toBeGreaterThanOrEqual(48);
  });
});

describe('los estados (RG-4, RG-6)', () => {
  it('cargando con texto, no con un spinner desnudo', () => {
    render(<PantallaQrPropio {...propsDe({ tipo: 'cargando' })} />);

    expect(screen.getByText('Generando tu código QR...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Tu código QR personal' })).toBeTruthy();
  });

  it('error con SU mensaje y UNA sola salida: volver a pedir (RG-4)', () => {
    render(<PantallaQrPropio {...propsDe({ tipo: 'error', mensaje: 'sin conexión' })} />);

    expect(screen.getByText('sin conexión')).toBeTruthy();
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(alRegenerar).toHaveBeenCalledTimes(1);
  });

  it('un 503 después de una emisión: el QR anterior sigue visible junto al aviso', () => {
    render(
      <PantallaQrPropio
        {...propsDe({
          tipo: 'error',
          mensaje: FRASE_503,
          anterior: { url: QR, vigencia: VIGENCIA },
        })}
      />,
    );

    expect(screen.getByText(FRASE_503)).toBeTruthy();
    const imagenes = screen.root.findAll(nodo => String(nodo.type) === 'Image');
    expect(imagenes).toHaveLength(1);
    expect((imagenes[0]!.props.source as { uri?: string }).uri).toBe(QR);
  });

  it('un 401 deja el árbol NULO: la voz la toma el navegador del login (S12)', () => {
    const vista = render(<PantallaQrPropio {...propsDe({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});
