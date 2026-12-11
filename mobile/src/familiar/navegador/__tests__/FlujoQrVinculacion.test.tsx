import { render, screen, fireEvent, waitFor, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../auth/__tests__/soporte';
import { crearPairing } from '../../pairing/datos/pairingApi';
import type { PerfilSenior } from '../../perfiles/datos/puertoPerfiles';
import {
  FlujoQrVinculacion,
  type PropsFlujoQrVinculacion,
} from '../FlujoQrVinculacion';
import { raizDe, anfitrionesDe, textosDe } from '../../auth/__tests__/soporte';

/**
 * El flujo del QR en el navegador del familiar (T3): entra por un perfil
 * PENDING o — S4 · revinculación — por un perfil LINKED, pide el QR al
 * servidor y los estados del contrato funcionan de punta a punta. Un 401
 * avisa al navegador raíz para cerrar la sesión (S10).
 */

const ROSA: PerfilSenior = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const ROSA_VINCULADA: PerfilSenior = { ...ROSA, linkStatus: 'LINKED' };

const QR_VIEJO = 'data:image/png;base64,AAAAUGVudGlhbEltYWdl';
const EXPIRA_VIEJA = '2026-11-06T23:10:00.000Z';
const QR_NUEVO = 'data:image/png;base64,Q29kaWdvUmVnZW5lcmFk';
const EXPIRA_NUEVA = '2026-11-07T23:10:00.000Z';

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let alRegresar: jest.Mock;

function props(perfil: PerfilSenior = ROSA): PropsFlujoQrVinculacion {
  return { perfil, pairing: crearPairing(memoria.cliente), alSesionVencida, alRegresar };
}

function imagenesDe(vista: { UNSAFE_root?: unknown }): Array<{ props: { source?: { uri?: string } } }> {
  const raiz = raizDe(vista as never);
  return anfitrionesDe(raiz).filter(
    nodo => nodo.type === 'Image',
  ) as unknown as Array<{ props: { source?: { uri?: string } } }>;
}

function textoReunido(vista: { UNSAFE_root?: unknown }): string {
  const raiz = raizDe(vista as never);
  return textosDe(raiz).map(nodo => String(nodo.props.children ?? '')).join(' ');
}

function arbolContexto(): void {
  memoria.usarSesion({ token: 'jwt-cuidador' });
}

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  alRegresar = jest.fn();
});

describe('la emisión dentro del flujo del cuidador', () => {
  it('al entrar pide el QR al servidor con el id del perfil y lo muestra (S1)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const vista = render(<FlujoQrVinculacion {...props()} />);

    await waitFor(() => expect(screen.getByText(`Código QR de Rosa Pérez`)).toBeTruthy());
    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/pairing/qr',
      cuerpo: { seniorId: ROSA.id },
    });
    // S1: exactamente la imagen del payload.
    expect((imagenesDe(vista)[0]?.props.source as { uri?: string } | undefined)?.uri).toBe(QR_VIEJO);
    // S2: la vigencia del servidor, leída como texto.
    expect(screen.getByText(/Vence el 6 de noviembre de 2026/)).toBeTruthy();
    // S5/S9: el token jamás sale de la imagen como texto (el SOURCE de la
    // imagen es él mismo; portadora legítima).
    expect(textoReunido(vista)).not.toContain('AAAAUGVudGlhbEltYWdl');
  });

  it('regenerar reemplaza imagen y vigencia, sin rastro del QR anterior (S3)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const vista = render(<FlujoQrVinculacion {...props()} />);
    await waitFor(() => expect(screen.getByText(`Código QR de Rosa Pérez`)).toBeTruthy());

    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_NUEVA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_NUEVO,
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Regenerar el código' }));
    });

    await waitFor(() => expect(screen.getByText(/Vence el 7 de noviembre de 2026/)).toBeTruthy());
    expect(memoria.pedidos).toHaveLength(2);
    expect((imagenesDe(vista)[0]?.props.source as { uri?: string } | undefined)?.uri).toBe(QR_NUEVO);
    expect(textoReunido(vista)).not.toContain('AAAAUGVudGlhbEltYWdl');
  });

  it('un 409 cae al error genérico reintentable: ya no es un camino propio (S4 · revinculación)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 409, {
      error: { code: 'SENIOR_ALREADY_LINKED', message: 'Este perfil ya tiene un teléfono vinculado' },
    });

    const vista = render(<FlujoQrVinculacion {...props()} />);

    await waitFor(() =>
      expect(screen.getByText('No pudimos generar el código. Probá de nuevo.')).toBeTruthy(),
    );
    expect(imagenesDe(vista)).toHaveLength(0);
    expect(textoReunido(vista)).not.toContain('base64');
    expect(screen.queryByRole('button', { name: 'Volver' })).toBeNull();
    // RG-4: el error reintentable tiene SU única salida.
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeTruthy();
  });

  it('un perfil LINKED emite el QR NORMAL y muestra el aviso del teléfono actual (S4 · revinculación)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const vista = render(<FlujoQrVinculacion {...props(ROSA_VINCULADA)} />);

    await waitFor(() => expect(screen.getByText('Código QR de Rosa Pérez')).toBeTruthy());
    // La emisión no discrimina: exactamente la imagen del contrato (S1).
    expect((imagenesDe(vista)[0]?.props.source as { uri?: string } | undefined)?.uri).toBe(QR_VIEJO);
    expect(screen.getByText(/Vence el 6 de noviembre de 2026/)).toBeTruthy();
    // S4: el aviso se lee ANTES de que alguien escanee.
    expect(
      screen.getByText(
        'El teléfono actual de Rosa Pérez deja de funcionar en cuanto el teléfono nuevo termine de vincularse. Hasta que eso pase, el teléfono actual sigue funcionando: si te arrepentís, no pasa nada.',
      ),
    ).toBeTruthy();
  });

  it('un 503 sobre una emisión viva mantiene el QR anterior junto al aviso (RF-7.5, S6)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const vista = render(<FlujoQrVinculacion {...props()} />);
    await waitFor(() => expect(screen.getByText(/Vence el 6 de noviembre de 2026/)).toBeTruthy());

    memoria.responder('POST /api/pairing/qr', 503, {
      error: { code: 'PAIRING_QR_UNAVAILABLE', message: 'no se pudo codificar' },
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Regenerar el código' }));
    });

    await waitFor(() =>
      expect(
        screen.getByText(
          'El servidor no pudo dibujar la imagen del QR. Podés volver a intentarlo: el código anterior no se tocó.',
        ),
      ).toBeTruthy(),
    );
    expect((imagenesDe(vista)[0]?.props.source as { uri?: string } | undefined)?.uri).toBe(QR_VIEJO);
    expect(screen.getByRole('button', { name: 'Volver a intentar' })).toBeTruthy();
  });

  it('sin conexión: un solo error con una sola salida (RG-4)', async () => {
    arbolContexto();
    memoria.cortar('POST /api/pairing/qr');

    render(<FlujoQrVinculacion {...props()} />);

    await waitFor(() => expect(screen.getByText('sin conexión')).toBeTruthy());
    const botones = screen.root.findAll(
      nodo => typeof nodo.type === 'string' && nodo.props.accessibilityRole === 'button',
    );
    expect(botones).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Volver a intentar' }));
  });

  it('un 401 apaga el flujo y avisa al navegador raíz para volver al login (S10)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const vista = render(<FlujoQrVinculacion {...props()} />);

    await waitFor(() => expect(vista.toJSON()).toBeNull());
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('«Volver» desde el QR del éxito regresa al panel por el navegador (T3)', async () => {
    arbolContexto();
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    render(<FlujoQrVinculacion {...props()} />);
    await waitFor(() => expect(screen.getByText(`Código QR de Rosa Pérez`)).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    });
    expect(alRegresar).toHaveBeenCalledTimes(1);
  });
});
