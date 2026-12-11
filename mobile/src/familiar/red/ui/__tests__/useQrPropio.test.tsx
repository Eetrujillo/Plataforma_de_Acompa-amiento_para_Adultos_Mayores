import { renderHook, act, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRedCuidadores } from '../../datos/redCuidadoresApi';
import { useQrPropio, type PuertosQrPropio } from '../useQrPropio';

/**
 * El gancho del QR personal del familiar (S3): emite al montar, REgenerar es
 * el MISMO POST sin cuerpo con UNA sola emisión en vuelo (RG-4), un 503
 * `NETWORK_QR_UNAVAILABLE` conserva el QR anterior junto a SU frase (el
 * servidor no invalidó nada) y un 401 avisa al navegador (S12).
 */

const QR = 'data:image/png;base64,AAAAUGVudGlhbEltYWdl';
const QR_NUEVO = 'data:image/png;base64,Q29kaWdvUmVnZW5lcmFk';
const EXPIRA = '2026-11-06T23:10:00.000Z';
const EXPIRA_NUEVA = '2026-11-07T23:10:00.000Z';
/** La frase EXACTA del 503: el servidor no invalidó nada. */
const FRASE_503 =
  'El servidor no pudo generar la imagen del QR. Podés volver a intentarlo: no se invalidó nada.';
/** La frase EXACTA del error genérico reintentable. */
const FRASE_GENERICA = 'No pudimos generar el código. Probá de nuevo.';

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosQrPropio;

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  puertos = { red: crearRedCuidadores(memoria.cliente), alSesionVencida };
});

async function montar(): Promise<{ gancho(): ReturnType<typeof useQrPropio> }> {
  const resultado = renderHook(() => useQrPropio(puertos));
  await waitFor(() => expect(resultado.result.current.estado.tipo).not.toBe('cargando'));
  // La convención del repo (useArranqueFamiliar): el estado y las acciones se
  // leen SIEMPRE de `result.current` — una captura hecha una vez queda vieja.
  return { gancho: () => resultado.result.current };
}

describe('la emisión al montar (S3)', () => {
  it('pide el QR EXACTAMENTE una vez, con el POST sin cuerpo del contrato', async () => {
    memoria.responder('POST /api/network/qr', 201, {
      familiarId: '507f1f77bcf86cd799439011',
      expiresAt: EXPIRA,
      qrCodeDataUrl: QR,
    });

    const { gancho } = await montar();

    expect(memoria.pedidos).toHaveLength(1);
    expect(memoria.pedidos[0]).toMatchObject({ metodo: 'POST', url: '/api/network/qr' });
    expect(gancho().estado).toEqual({
      tipo: 'exito',
      credencial: { url: QR, vigencia: expect.stringContaining('de noviembre de 2026') },
    });
  });
});

describe('regenerar es el mismo POST y una sola emisión en vuelo (S3, RG-4)', () => {
  it('la segunda emisión reemplaza la credencial y picar dos veces genera UN solo pedido', async () => {
    memoria.responder('POST /api/network/qr', 201, {
      familiarId: '507f1f77bcf86cd799439011',
      expiresAt: EXPIRA,
      qrCodeDataUrl: QR,
    });

    const { gancho } = await montar();

    memoria.responder('POST /api/network/qr', 201, {
      familiarId: '507f1f77bcf86cd799439011',
      expiresAt: EXPIRA_NUEVA,
      qrCodeDataUrl: QR_NUEVO,
    });
    await act(async () => {
      const primera = gancho().emitir();
      const segunda = gancho().emitir();
      await Promise.allSettled([primera, segunda]);
    });

    expect(memoria.pedidos).toHaveLength(2);
    expect(gancho().estado).toEqual({
      tipo: 'exito',
      credencial: { url: QR_NUEVO, vigencia: expect.stringContaining('de noviembre de 2026') },
    });
  });
});

describe('los errores con SU frase por código (S3, RG-2)', () => {
  it('un 503 NETWORK_QR_UNAVAILABLE conserva el QR anterior junto a su frase: nada se invalidó', async () => {
    memoria.responder('POST /api/network/qr', 201, {
      familiarId: '507f1f77bcf86cd799439011',
      expiresAt: EXPIRA,
      qrCodeDataUrl: QR,
    });

    const { gancho } = await montar();

    memoria.responder('POST /api/network/qr', 503, {
      error: { code: 'NETWORK_QR_UNAVAILABLE', message: 'No se pudo codificar la imagen.' },
    });
    await act(async () => {
      await gancho().emitir();
    });

    expect(gancho().estado).toEqual({
      tipo: 'error',
      mensaje: FRASE_503,
      anterior: { url: QR, vigencia: expect.any(String) },
    });
  });

  it('un 401 UNAUTHORIZED devuelve sesionVencida y avisa al navegador (S12)', async () => {
    memoria.responder('POST /api/network/qr', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida.' },
    });

    const { gancho } = await montar();

    expect(gancho().estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('un código sin frase propia cae al genérico reintentable', async () => {
    memoria.responder('POST /api/network/qr', 500, {
      error: { code: 'INTERNAL', message: 'falla cerrada' },
    });

    const { gancho } = await montar();

    expect(gancho().estado).toEqual({ tipo: 'error', mensaje: FRASE_GENERICA });
  });

  it('un pedido que no llega es «sin conexión»', async () => {
    memoria.cortar('POST /api/network/qr');

    const { gancho } = await montar();

    expect(gancho().estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});
