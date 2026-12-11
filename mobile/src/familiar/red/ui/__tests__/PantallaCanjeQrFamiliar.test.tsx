import { render, screen, fireEvent } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { PantallaCanjeQrFamiliar, type PropsPantallaCanjeQr } from '../PantallaCanjeQrFamiliar';
import type { EstadoCanjeQr, VisorQrFamiliar } from '../useCanjeQrFamiliar';

/**
 * La pantalla del canje del QR del familiar (S3): monta el visor inyectado
 * sólo en `escaneando`, pide el consentimiento ANTES del canje con el texto
 * de aceptación y el botón «Aceptar y vincular», muestra la frase de cada
 * fallo con UNA sola salida y jamás un token.
 */

const LINKED_AT = '2026-11-06T22:00:00.000Z';
/** La frase EXACTA del texto de consentimiento (Ley 1581). */
const TEXTO_CONSENTIMIENTO =
  'Para vincularte a la red de cuidadores de tu familiar, aceptás compartir con esa cuenta la información que esta app maneja, según la Ley 1581 de protección de datos personales. Podés desvincularte cuando quieras.';

let alAceptarConsentimiento: jest.Mock;
let alCancelarConsentimiento: jest.Mock;
let alReintentar: jest.Mock;
let alRegresar: jest.Mock;

function visorFalso(): VisorQrFamiliar {
  return {
    montar(): ReactElement {
      return <Text>visor-de-prueba</Text>;
    },
    iniciarEscaneo(): void {
      // El escaneo lo arma el gancho; la pantalla sólo monta la vista.
    },
  };
}

function propsDe(estado: EstadoCanjeQr): PropsPantallaCanjeQr {
  return {
    estado,
    visor: visorFalso(),
    alAceptarConsentimiento,
    alCancelarConsentimiento,
    alReintentar,
    alRegresar,
  };
}

beforeEach(() => {
  alAceptarConsentimiento = jest.fn();
  alCancelarConsentimiento = jest.fn();
  alReintentar = jest.fn();
  alRegresar = jest.fn();
});

describe('escaneando', () => {
  it('monta el visor inyectado dentro del marco y no dibuja nada más de red', () => {
    render(<PantallaCanjeQrFamiliar {...propsDe({ tipo: 'escaneando' })} />);

    expect(screen.getByText('visor-de-prueba')).toBeTruthy();
    expect(screen.getByText('Apuntá al QR personal que muestra tu familiar.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aceptar y vincular' })).toBeNull();
  });

  it('el encabezado dice qué se escanea', () => {
    render(<PantallaCanjeQrFamiliar {...propsDe({ tipo: 'escaneando' })} />);

    expect(
      screen.getByRole('header', { name: 'Escanear el QR de tu familiar' }),
    ).toBeTruthy();
  });
});

describe('el consentimiento va ANTES del canje (Ley 1581)', () => {
  it('muestra el texto de aceptación con «Aceptar y vincular» y «Cancelar»', () => {
    render(<PantallaCanjeQrFamiliar {...propsDe({ tipo: 'consentimiento' })} />);

    expect(screen.getByText(TEXTO_CONSENTIMIENTO)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aceptar y vincular' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Aceptar y vincular' }));
    expect(alAceptarConsentimiento).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alCancelarConsentimiento).toHaveBeenCalledTimes(1);
  });
});

describe('los estados restantes', () => {
  it('canjeando: en vuelo, sin aceptar de nuevo', () => {
    render(<PantallaCanjeQrFamiliar {...propsDe({ tipo: 'canjeando' })} />);

    expect(screen.getByText('Vinculando tu cuenta...')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aceptar y vincular' })).toBeNull();
  });

  it('exito: nombra al familiar y una sola salida para regresar', () => {
    render(
      <PantallaCanjeQrFamiliar
        {...propsDe({
          tipo: 'exito',
          familiar: {
            familiarId: '507f1f77bcf86cd799439011',
            fullName: 'Ana Gómez',
            linkedAt: LINKED_AT,
          },
        })}
      />,
    );

    expect(screen.getByText(/Ana Gómez/)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Volver a mi cuenta' }));
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });

  it('error con SU frase y UNA sola salida (RG-4)', () => {
    render(
      <PantallaCanjeQrFamiliar
        {...propsDe({
          tipo: 'error',
          frase: 'Ese QR es tuyo: lo generaste con tu propia cuenta.',
          salida: 'consentimiento',
        })}
      />,
    );

    expect(screen.getByText('Ese QR es tuyo: lo generaste con tu propia cuenta.')).toBeTruthy();
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(alReintentar).toHaveBeenCalledTimes(1);
  });

  it('un 401 deja el árbol NULO: la voz la toma el navegador del login (S12)', () => {
    const vista = render(<PantallaCanjeQrFamiliar {...propsDe({ tipo: 'sesionVencida' })} />);
    expect(vista.toJSON()).toBeNull();
  });
});
