import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearPairing, type PuertoPairing } from '../pairingApi';

/**
 * El adaptador de emisión del QR (tramo C, T1) contra el contrato congelado
 * `docs/pairing-api.md` § POST /api/pairing/qr: rutas, cuerpo y sobre de
 * error salen tal cual. S5: el token no viaja suelto — la única copia en
 * claro queda DENTRO del data URL y el adaptador no la toca, no la decodifica
 * ni la loguea. S6: los cuatro errores suben con SU código y SU estado; la
 * traducción por `code` la hace la pantalla del tramo C, nunca el adaptador.
 */

const ROSA_ID = '507f1f77bcf86cd799439011';

/** Un data URL del contrato, tal como respondería el 201: se usa VERBATIM. */
const QR_DE_ROSA = 'data:image/png;base64,AAAAUGVudGlhbEltYWdl';
/** El QR distinto que responde una segunda emisión (regenerar, RF-7.3). */
const QR_NUEVO = 'data:image/png;base64,Q29kaWdvUmVnZW5lcmFk';
const EXPIRA = '2026-11-06T23:10:00.000Z';

const EMISION_201 = () => ({
  expiresAt: EXPIRA,
  seniorId: ROSA_ID,
  qrCodeDataUrl: QR_DE_ROSA,
});

let memoria: ReturnType<typeof clienteMemoria>;
let pairing: PuertoPairing;

beforeEach(() => {
  memoria = clienteMemoria();
  pairing = crearPairing(memoria.cliente);
});

describe('el puerto es de una sola acción (S5)', () => {
  it('sólo existe emitir: canjear no es del cuidador, es del teléfono del adulto mayor', () => {
    expect(Object.keys(pairing).sort()).toEqual(['emitir']);
  });
});

describe('emitir · POST /api/pairing/qr (S5)', () => {
  it('manda EXACTAMENTE { seniorId } con el Bearer de la sesión y nada más', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, EMISION_201());

    await pairing.emitir(ROSA_ID);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/pairing/qr',
      sesion: { token: 'jwt-cuidador' },
    });
    expect(memoria.pedidos[0]!.cuerpo).toEqual({ seniorId: ROSA_ID });
  });

  it('el 201 sube TAL CUAL: el data URL no se re-codifica ni se toca (S5, RF-7.1)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, EMISION_201());

    const emision = await pairing.emitir(ROSA_ID);

    expect(emision).toEqual({
      expiresAt: EXPIRA,
      seniorId: ROSA_ID,
      qrCodeDataUrl: QR_DE_ROSA,
    });
  });

  it('S5: la respuesta no expon token suelto — no hay campo `token` ni pieza decodificada', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, EMISION_201());

    const emision = await pairing.emitir(ROSA_ID);

    expect((emision as unknown as Record<string, unknown>).token).toBeUndefined();
    expect(Object.keys(emision).sort()).toEqual(['expiresAt', 'qrCodeDataUrl', 'seniorId']);
  });

  it('S5: el flujo no escribe NINGÚN log del cuerpo — el token sólo vive dentro de la imagen', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, EMISION_201());

    const espiaLog = jest.spyOn(console, 'log');
    const espiaInfo = jest.spyOn(console, 'info');
    const espiaError = jest.spyOn(console, 'error');

    await pairing.emitir(ROSA_ID);

    expect(espiaLog).not.toHaveBeenCalled();
    expect(espiaInfo).not.toHaveBeenCalled();
    expect(espiaError).not.toHaveBeenCalled();

    espiaLog.mockRestore();
    espiaInfo.mockRestore();
    espiaError.mockRestore();
  });

  it('S6: los cuatro errores suben con SU código y SU estado, sin traducirlos ni disfrazarlos', async () => {
    const casos: Array<[number, string, string]> = [
      [400, 'SENIOR_ID_REQUIRED', 'El identificador del adulto mayor es obligatorio'],
      [404, 'SENIOR_NOT_FOUND', 'No encontramos ese perfil'],
      [409, 'SENIOR_ALREADY_LINKED', 'Este perfil ya tiene un teléfono vinculado'],
      [503, 'PAIRING_QR_UNAVAILABLE', 'No se pudo codificar la imagen del QR'],
    ];
    for (const [estado, codigo, mensaje] of casos) {
      memoria.responder('POST /api/pairing/qr', estado, { error: { code: codigo, message: mensaje } });
      const fallo = pairing.emitir(ROSA_ID);
      await expect(fallo).rejects.toMatchObject({
        name: 'ErrorDelContrato',
        estado,
        codigo,
        message: mensaje,
      });
    }
  });

  it('un 401 sube como error del contrato (S10 lo maneja la pantalla)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('POST /api/pairing/qr', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    await expect(pairing.emitir(ROSA_ID)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 401,
      codigo: 'UNAUTHORIZED',
    });
  });

  it('sin red no se disfraza de error del contrato (RG-4)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.cortar('POST /api/pairing/qr');

    await expect(pairing.emitir(ROSA_ID)).rejects.toMatchObject({ name: 'ErrorSinConexion' });
  });

  it('el cliente no re-codifica un cuerpo si regenera: cada emisión devuelta es SU respuesta', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/pairing/qr', 201, EMISION_201());

    const primera = await pairing.emitir(ROSA_ID);

    memoria.responder('POST /api/pairing/qr', 201, {
      expiresAt: '2026-11-07T23:10:00.000Z',
      seniorId: ROSA_ID,
      qrCodeDataUrl: QR_NUEVO,
    });

    const segunda = await pairing.emitir(ROSA_ID);

    expect(segunda.qrCodeDataUrl).toBe(QR_NUEVO);
    expect(segunda.qrCodeDataUrl).not.toBe(primera.qrCodeDataUrl);
  });
});
