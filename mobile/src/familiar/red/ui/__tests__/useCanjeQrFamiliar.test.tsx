import { renderHook, act, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRedCuidadores } from '../../datos/redCuidadoresApi';
import { useCanjeQrFamiliar, type PuertosCanjeQr, type VisorQrFamiliar } from '../useCanjeQrFamiliar';

/**
 * El gancho del canje del QR del familiar (S3): el sobre se valida EN el
 * cliente ANTES de cualquier llamada de red — un QR `senior-pairing` o ajeno
 * se rechaza con su frase y el puerto NUNCA se toca (pinneado) —, el
 * consentimiento va ANTES del canje y sin él no hay llamada (Ley 1581), los
 * 409 no queman el QR y reintentar vuelve al consentimiento con el mismo
 * token, y un 401 avisa al navegador (S12).
 */

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789AZ_-az9'; // 43 base64url
const SOBRE_VALIDO = `{"type":"caregiver-network","token":"${TOKEN}"}`;
const QR_SENIOR = `{"type":"senior-pairing","token":"${TOKEN}"}`;
const LINKED_AT = '2026-11-06T22:00:00.000Z';

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let visor: VisorQrFamiliar;
let escaneos: Array<(codigo: string) => void>;
let puertos: PuertosCanjeQr;

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  escaneos = [];
  visor = {
    montar(): ReactElement {
      return <Text>visor-de-prueba</Text>;
    },
    iniciarEscaneo(alEscanear: (codigo: string) => void): void {
      escaneos.push(alEscanear);
    },
  };
  puertos = { red: crearRedCuidadores(memoria.cliente), visor, alSesionVencida };
});

type GanchoCanje = ReturnType<typeof useCanjeQrFamiliar>;

async function montar(): Promise<{ gancho(): GanchoCanje }> {
  const resultado = renderHook(() => useCanjeQrFamiliar(puertos));
  await waitFor(() => expect(escaneos.length).toBeGreaterThan(0));
  // La convención del repo (useArranqueFamiliar): el estado y las acciones se
  // leen SIEMPRE de `result.current` — una captura hecha una vez queda vieja.
  return { gancho: () => resultado.result.current };
}

function escanear(gancho: GanchoCanje, codigo: string): void {
  act(() => {
    escaneos[escaneos.length - 1]?.(codigo);
  });
}

describe('el arranque arma el visor y queda escaneando', () => {
  it('inicia el escaneo al montar, sin ninguna llamada de red', async () => {
    const { gancho } = await montar();

    expect(escaneos).toHaveLength(1);
    expect(gancho().estado).toEqual({ tipo: 'escaneando' });
    expect(memoria.pedidos).toHaveLength(0);
  });
});

describe('el sobre se valida ANTES de la red (pinneado, S3)', () => {
  it('un QR del adulto mayor se rechaza con SU frase y el puerto NO se llama', async () => {
    const { gancho } = await montar();

    escanear(gancho(), QR_SENIOR);

    expect(gancho().estado).toEqual({
      tipo: 'error',
      frase: 'Este código es el del adulto mayor, no el de un familiar. Pedile a tu familiar su QR personal.',
      salida: 'reescanear',
    });
    expect(memoria.pedidos).toHaveLength(0);
  });

  it('un QR ajeno se rechaza con SU frase y el puerto NO se llama', async () => {
    const { gancho } = await montar();

    escanear(gancho(), 'no es json');

    expect(gancho().estado).toEqual({
      tipo: 'error',
      frase: 'Este código no es un QR de familiar. Escaneá el código personal que muestra tu familiar.',
      salida: 'reescanear',
    });
    expect(memoria.pedidos).toHaveLength(0);
  });

  it('un sobre válido llega al consentimiento ANTES de cualquier red', async () => {
    const { gancho } = await montar();

    escanear(gancho(), SOBRE_VALIDO);

    expect(gancho().estado).toEqual({ tipo: 'consentimiento' });
    expect(memoria.pedidos).toHaveLength(0);
  });

  it('sin aceptar no hay llamada: cancelar suelta el token y vuelve al escaneo', async () => {
    const { gancho } = await montar();

    escanear(gancho(), SOBRE_VALIDO);
    act(() => {
      gancho().cancelarConsentimiento();
    });

    expect(gancho().estado).toEqual({ tipo: 'escaneando' });
    expect(escaneos).toHaveLength(2);
    expect(memoria.pedidos).toHaveLength(0);
  });
});

describe('el canje con consentimiento (Ley 1581, S3)', () => {
  it('aceptar hace el POST con el cuerpo EXACTO {token, acceptedTerms: true} y muestra el vínculo', async () => {
    const { gancho } = await montar();
    escanear(gancho(), SOBRE_VALIDO);
    memoria.responder('POST /api/network/redeem', 201, {
      familiar: { id: '507f1f77bcf86cd799439011', fullName: 'Ana Gómez', linkedAt: LINKED_AT },
    });

    await act(async () => {
      await gancho().aceptarConsentimiento();
    });

    expect(memoria.pedidos).toHaveLength(1);
    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/network/redeem',
      cuerpo: { token: TOKEN, acceptedTerms: true },
    });
    expect(gancho().estado).toEqual({
      tipo: 'exito',
      familiar: { familiarId: '507f1f77bcf86cd799439011', fullName: 'Ana Gómez', linkedAt: LINKED_AT },
    });
  });

  it('NETWORK_SELF_LINK: frase propia, el QR no se quemó y reintentar vuelve al consentimiento', async () => {
    const { gancho } = await montar();
    escanear(gancho(), SOBRE_VALIDO);
    memoria.responder('POST /api/network/redeem', 409, {
      error: { code: 'NETWORK_SELF_LINK', message: 'no te vincules a vos mismo.' },
    });

    await act(async () => {
      await gancho().aceptarConsentimiento();
    });
    expect(gancho().estado).toEqual({
      tipo: 'error',
      frase: 'Ese QR es tuyo: lo generaste con tu propia cuenta.',
      salida: 'consentimiento',
    });

    memoria.responder('POST /api/network/redeem', 201, {
      familiar: { id: '507f1f77bcf86cd799439011', fullName: 'Ana Gómez', linkedAt: LINKED_AT },
    });
    act(() => {
      gancho().reintentar();
    });
    expect(gancho().estado).toEqual({ tipo: 'consentimiento' });
    await act(async () => {
      await gancho().aceptarConsentimiento();
    });
    expect(gancho().estado.tipo).toBe('exito');
    expect(memoria.pedidos).toHaveLength(2);
  });

  it('NETWORK_ALREADY_LINKED: frase propia y el QR sigue vivo', async () => {
    const { gancho } = await montar();
    escanear(gancho(), SOBRE_VALIDO);
    memoria.responder('POST /api/network/redeem', 409, {
      error: { code: 'NETWORK_ALREADY_LINKED', message: 'ya están vinculados.' },
    });

    await act(async () => {
      await gancho().aceptarConsentimiento();
    });

    expect(gancho().estado).toEqual({
      tipo: 'error',
      frase: 'Ya están vinculados: la lista de cuidadores de tu familiar ya te tiene.',
      salida: 'consentimiento',
    });
  });

  it('NOT_FOUND: el código ya no sirve, la salida es reescanear y el token se suelta', async () => {
    const { gancho } = await montar();
    escanear(gancho(), SOBRE_VALIDO);
    memoria.responder('POST /api/network/redeem', 404, {
      error: { code: 'NOT_FOUND', message: 'network token not found' },
    });

    await act(async () => {
      await gancho().aceptarConsentimiento();
    });
    expect(gancho().estado).toEqual({
      tipo: 'error',
      frase: 'El código ya no sirve: puede estar vencido o reemplazado. Pedile a tu familiar uno nuevo.',
      salida: 'reescanear',
    });

    act(() => {
      gancho().reintentar();
    });
    expect(gancho().estado).toEqual({ tipo: 'escaneando' });
    expect(escaneos).toHaveLength(2);
  });

  it('un 401 UNAUTHORIZED devuelve sesionVencida y avisa al navegador (S12)', async () => {
    const { gancho } = await montar();
    escanear(gancho(), SOBRE_VALIDO);
    memoria.responder('POST /api/network/redeem', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida.' },
    });

    await act(async () => {
      await gancho().aceptarConsentimiento();
    });

    expect(gancho().estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('un pedido que no llega es «sin conexión» con salida a reescanear', async () => {
    const { gancho } = await montar();
    escanear(gancho(), SOBRE_VALIDO);
    memoria.cortar('POST /api/network/redeem');

    await act(async () => {
      await gancho().aceptarConsentimiento();
    });

    expect(gancho().estado).toEqual({
      tipo: 'error',
      frase: 'sin conexión',
      salida: 'reescanear',
    });
  });
});
