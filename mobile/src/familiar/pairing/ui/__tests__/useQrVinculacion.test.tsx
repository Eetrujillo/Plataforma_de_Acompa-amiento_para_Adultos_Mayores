import { renderHook, act, waitFor } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearPairing } from '../../datos/pairingApi';
import {
  useQrVinculacion,
  type PerfilDeEmision,
  type PuertosQrVinculacion,
} from '../useQrVinculacion';

/**
 * El gancho de la pantalla del QR (P7, tramo C): emite al montar, REEMPLAZA
 * imagen y vigencia al regenerar quitando la anterior de la pantalla y de la
 * memoria (S3, S7), los cuatro errores se traducen por `code` con frases
 * propias (S6) y un 401 avisa al navegador para cerrar la sesión y volver al
 * login (S10). Con la revinculación (S4), un perfil LINKED emite NORMAL:
 * no hay ningún estado especial por «ya vinculado».
 */

const ROSA = { id: '507f1f77bcf86cd799439011', fullName: 'Rosa Pérez', timezone: 'America/Bogota' };

const QR_VIEJO = 'data:image/png;base64,AAAAUGVudGlhbEltYWdl';
const EXPIRA_VIEJA = '2026-11-06T23:10:00.000Z';
const QR_NUEVO = 'data:image/png;base64,Q29kaWdvUmVnZW5lcmFk';
const EXPIRA_NUEVA = '2026-11-07T23:10:00.000Z';

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosQrVinculacion;

beforeEach(() => {
  memoria = clienteMemoria();
  alSesionVencida = jest.fn();
  const pairing = crearPairing(memoria.cliente);
  puertos = { emitir: pairing.emitir, alSesionVencida };
});

async function montar(): Promise<
  ReturnType<typeof renderHook<ReturnType<typeof useQrVinculacion>, [PerfilDeEmision, PuertosQrVinculacion]>>
> {
  const resultado = renderHook(() => useQrVinculacion(ROSA, puertos));
  await waitFor(() => expect(resultado.result.current.estado.tipo).not.toBe('cargando'));
  return resultado;
}

describe('la emisión al montar (S5)', () => {
  it('pide el QR del perfil EXACTAMENTE una vez, con SU id y SU vigencia del servidor (S2)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const { result } = await montar();

    expect(memoria.pedidos).toHaveLength(1);
    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/pairing/qr',
      cuerpo: { seniorId: ROSA.id },
    });
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      qr: { url: QR_VIEJO, vigencia: expect.stringContaining('6 de noviembre de 2026') },
    });
  });
});

describe('regenerar es el mismo POST y reemplaza (S3, S7)', () => {
  it('la segunda emisión muestra el nuevo y NO conserva el viejo en la pantalla ni en el estado', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const { result } = await montar();

    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_NUEVA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_NUEVO,
    });
    await act(async () => {
      await result.current.pedir();
    });

    expect(memoria.pedidos).toHaveLength(2);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      qr: { url: QR_NUEVO, vigencia: expect.stringContaining('7 de noviembre de 2026') },
    });
    // S3/S7: la imagen anterior ya no existe en el estado — ni en memoria ni
    // en nada que el cliente pueda persistir.
    expect(JSON.stringify(result.current.estado)).not.toContain('AAAAUGVudGlhbEltYWdl');
  });
});

describe('el 409 SENIOR_ALREADY_LINKED ya no es un camino propio (S4 · revinculación)', () => {
  // El backend nuevo emite sobre un perfil vinculado: si un 409 con este
  // código llegara igual, es UN error genérico reintentable, como cualquier
  // otro código que la pantalla no nombra. Sin estado especial ni apagado.
  it('el 409 del vínculo hecho cae al error genérico reintentable', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const { result } = await montar();

    memoria.responder('POST /api/pairing/qr', 409, {
      error: { code: 'SENIOR_ALREADY_LINKED', message: 'Este perfil ya tiene un teléfono vinculado' },
    });
    await act(async () => {
      await result.current.pedir();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No pudimos generar el código. Probá de nuevo.',
    });
    // El 409 NO apaga la sesión: no se avisa al navegador.
    expect(alSesionVencida).not.toHaveBeenCalled();
  });
});

describe('los cuatro errores se traducen por code con SU frase (S6)', () => {
  it('400 SENIOR_ID_REQUIRED: frase propia, no el mensaje del servidor', async () => {
    memoria.responder('POST /api/pairing/qr', 400, {
      error: {
        code: 'SENIOR_ID_REQUIRED',
        message: 'mensaje del servidor que NUNCA se muestra',
      },
    });

    const { result } = await montar();

    expect(result.current.estado).toMatchObject({
      tipo: 'error',
      mensaje: 'No pudimos generar el código: el pedido quedó incompleto.',
    });
  });

  it('404 SENIOR_NOT_FOUND: frase propia, y sin imagen previa colgada', async () => {
    memoria.responder('POST /api/pairing/qr', 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'otro mensaje del contrato que no se muestra' },
    });

    const { result } = await montar();

    expect(result.current.estado).toMatchObject({
      tipo: 'error',
      mensaje: 'No encontramos este perfil del adulto mayor.',
    });
    // Sin imagen previa colgada: la clave no existe ni en el estado.
    expect(result.current.estado).not.toHaveProperty('anterior');
  });

  it('503 PAIRING_QR_UNAVAILABLE: la frase DICE que se puede reintentar', async () => {
    memoria.responder('POST /api/pairing/qr', 503, {
      error: { code: 'PAIRING_QR_UNAVAILABLE', message: 'mensaje del codificador que no se muestra' },
    });

    const { result } = await montar();

    expect(result.current.estado).toMatchObject({
      tipo: 'error',
      mensaje:
        'El servidor no pudo dibujar la imagen del QR. Podés volver a intentarlo: el código anterior no se tocó.',
    });
  });

  it('503 después de una emisión: el QR anterior SIGUE visible (RF-7.5)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const { result } = await montar();

    memoria.responder('POST /api/pairing/qr', 503, {
      error: { code: 'PAIRING_QR_UNAVAILABLE', message: 'cualquier mensaje' },
    });
    await act(async () => {
      await result.current.pedir();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El servidor no pudo dibujar la imagen del QR. Podés volver a intentarlo: el código anterior no se tocó.',
      anterior: {
        url: QR_VIEJO,
        vigencia: expect.stringContaining('6 de noviembre de 2026'),
      },
    });
  });

  it('la traducción sale del CODE, incluso si el servidor manda mensajes intercambiados (S6)', async () => {
    // Un 404 con el mensaje del 503 y un 503 con el del 404: las frases no se
    // mezclan, porque vienen del código y nunca del texto.
    memoria.responder('POST /api/pairing/qr', 404, {
      error: {
        code: 'SENIOR_NOT_FOUND',
        message: 'El servidor no pudo dibujar la imagen del QR. Podés volver a intentarlo.',
      },
    });

    const { result } = await montar();

    expect(result.current.estado).toMatchObject({
      tipo: 'error',
      mensaje: 'No encontramos este perfil del adulto mayor.',
    });
  });

  it('sin conexión es SU frase, y un error sin sobre no se disfraza de contrato (RG-4)', async () => {
    memoria.cortar('POST /api/pairing/qr');

    const { result } = await montar();

    expect(result.current.estado).toMatchObject({ tipo: 'error', mensaje: 'sin conexión' });
  });
});

describe('la sesión del cuidador (S10)', () => {
  it('un 401 avisa al navegador para cerrar la sesión y volver al login', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('POST /api/pairing/qr', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { result } = await montar();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('una sola emisión en vuelo (RG-4)', () => {
  it('dos pedidos seguidos comparten el vuelo: no se generan dos QR', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: EXPIRA_VIEJA,
      seniorId: ROSA.id,
      qrCodeDataUrl: QR_VIEJO,
    });

    const { result } = renderHook(() => useQrVinculacion(ROSA, puertos));
    const primerVuelo = result.current.pedir();
    await act(async () => {
      await result.current.pedir();
    });
    await act(async () => {
      await primerVuelo;
    });

    expect(memoria.pedidos).toHaveLength(1);
  });
});
