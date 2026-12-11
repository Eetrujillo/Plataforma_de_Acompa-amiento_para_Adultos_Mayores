import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRedCuidadores, type PuertoRedCuidadores } from '../redCuidadoresApi';

/**
 * Los contratos de `docs/pairing-api.md` § red de cuidadores y
 * `docs/seniors-api.md` § asignaciones son literales: método y ruta exactos,
 * cuerpos exactos, y el `error.code` se traduce a resultados tipados — la
 * operación NUNCA lanza por un error del servidor. Cada operación se prueba
 * por inyección del cliente, sin red real.
 *
 * OJO: `listarFamiliarsVinculados` es la lista de FAMILIARES del cuidador
 * (Espacio Cuidador / red T1 vista del cuidador). No es la red de
 * familiares de un perfil (`perfiles/datos/redApi.ts`), que es otro concepto.
 */

const FAMILIAR = '507f1f77bcf86cd799439011';
const CUIDADOR = '507f1f77bcf86cd799439012';
const SENIOR = '507f1f77bcf86cd799439013';
const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789AZ_-az9'; // 43
const VENCE = '2026-11-08T20:41:00.000Z';

const CREDENCIAL = {
  familiarId: FAMILIAR,
  expiresAt: VENCE,
  qrCodeDataUrl: 'data:image/png;base64,AAAA',
};

let memoria: ReturnType<typeof clienteMemoria>;
let red: PuertoRedCuidadores;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-sesion' });
  red = crearRedCuidadores(memoria.cliente);
});

describe('emitirQrPropio · POST /api/network/qr', () => {
  it('pide con el Bearer, SIN cuerpo (la emisión no acepta ningún campo) y entrega la credencial', async () => {
    memoria.responder('POST /api/network/qr', 201, CREDENCIAL);

    const resultado = await red.emitirQrPropio();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/network/qr',
      sesion: { token: 'jwt-sesion' },
      cuerpo: undefined,
    });
    expect(resultado).toEqual({ clase: 'EXITO', datos: CREDENCIAL });
  });

  it('un 503 NETWORK_QR_UNAVAILABLE da su resultado tipado, sin lanzar (se puede reintentar)', async () => {
    memoria.responder('POST /api/network/qr', 503, {
      error: { code: 'NETWORK_QR_UNAVAILABLE', message: 'No pudimos generar el código QR' },
    });

    await expect(red.emitirQrPropio()).resolves.toEqual({ clase: 'NETWORK_QR_UNAVAILABLE' });
  });
});

describe('listarCuidadoresVinculados · GET /api/network/caregivers', () => {
  it('pide la lista del familiar y mapea el `id` del sobre a `caregiverId`, con SU orden', async () => {
    memoria.responder('GET /api/network/caregivers', 200, {
      caregivers: [
        { id: CUIDADOR, fullName: 'Juan Cuidador', linkedAt: '2026-10-01T10:00:00.000Z' },
      ],
    });

    const resultado = await red.listarCuidadoresVinculados();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: '/api/network/caregivers',
      sesion: { token: 'jwt-sesion' },
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: [{ caregiverId: CUIDADOR, fullName: 'Juan Cuidador', linkedAt: '2026-10-01T10:00:00.000Z' }],
    });
  });
});

describe('listarFamiliarsVinculados · GET /api/network/familiars', () => {
  it('pide la lista del cuidador y mapea el `id` del sobre a `familiarId`', async () => {
    memoria.responder('GET /api/network/familiars', 200, {
      familiars: [
        { id: FAMILIAR, fullName: 'Ana Familiar', linkedAt: '2026-10-01T10:00:00.000Z' },
      ],
    });

    const resultado = await red.listarFamiliarsVinculados();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: '/api/network/familiars',
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: [{ familiarId: FAMILIAR, fullName: 'Ana Familiar', linkedAt: '2026-10-01T10:00:00.000Z' }],
    });
  });
});

describe('canjearQrDelFamiliar · POST /api/network/redeem', () => {
  it('manda el cuerpo EXACTO { token, acceptedTerms: true } y mapea familiar.id a familiarId', async () => {
    memoria.responder('POST /api/network/redeem', 201, {
      familiar: { id: FAMILIAR, fullName: 'Ana Familiar', linkedAt: '2026-10-01T10:00:00.000Z' },
    });

    const resultado = await red.canjearQrDelFamiliar(TOKEN, { acceptedTerms: true });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/network/redeem',
      sesion: { token: 'jwt-sesion' },
      cuerpo: { token: TOKEN, acceptedTerms: true },
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: { familiarId: FAMILIAR, fullName: 'Ana Familiar', linkedAt: '2026-10-01T10:00:00.000Z' },
    });
  });

  it.each([
    ['TERMS_NOT_ACCEPTED', 400],
    ['VALIDATION_ERROR', 400],
    ['NOT_FOUND', 404],
    ['NETWORK_SELF_LINK', 409],
    ['NETWORK_ALREADY_LINKED', 409],
  ])('el código %s del canje da su resultado tipado, sin lanzar', async (codigo, estado) => {
    memoria.responder('POST /api/network/redeem', estado, {
      error: { code: codigo, message: 'mensaje del contrato' },
    });

    await expect(red.canjearQrDelFamiliar(TOKEN, { acceptedTerms: true })).resolves.toEqual({
      clase: codigo,
    });
  });
});

describe('desvincularCuidador · DELETE /api/network/caregivers/:caregiverId', () => {
  it('llama la ruta con el caregiverId y el 204 da EXITO sin datos', async () => {
    memoria.responder(`DELETE /api/network/caregivers/${CUIDADOR}`, 204, undefined);

    await expect(red.desvincularCuidador(CUIDADOR)).resolves.toEqual({
      clase: 'EXITO',
      datos: undefined,
    });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'DELETE',
      url: `/api/network/caregivers/${CUIDADOR}`,
    });
  });

  it('el 404 NOT_FOUND uniforme (id mal formado, nunca estuvo, o no es su lista) da su resultado tipado', async () => {
    memoria.responder(`DELETE /api/network/caregivers/${CUIDADOR}`, 404, {
      error: { code: 'NOT_FOUND', message: 'El cuidador no está en tu red' },
    });

    await expect(red.desvincularCuidador(CUIDADOR)).resolves.toEqual({ clase: 'NOT_FOUND' });
  });

  it('sin conexión da SIN_CONEXION, sin lanzar (RG-4)', async () => {
    memoria.cortar(`DELETE /api/network/caregivers/${CUIDADOR}`);

    await expect(red.desvincularCuidador(CUIDADOR)).resolves.toEqual({ clase: 'SIN_CONEXION' });
  });
});

describe('listarEspacioCuidador · GET /api/network/assignments', () => {
  it('pide las asignaciones del cuidador de la sesión, sin caregiverId en el sobre', async () => {
    memoria.responder('GET /api/network/assignments', 200, {
      assignments: [
        {
          seniorId: SENIOR,
          fullName: 'Beatriz Adulto',
          trusted: false,
          assignedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });

    const resultado = await red.listarEspacioCuidador();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: '/api/network/assignments',
      sesion: { token: 'jwt-sesion' },
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: [
        {
          seniorId: SENIOR,
          fullName: 'Beatriz Adulto',
          trusted: false,
          assignedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });
  });

  it('sin asignaciones es un 200 con [] y no un error', async () => {
    memoria.responder('GET /api/network/assignments', 200, { assignments: [] });

    await expect(red.listarEspacioCuidador()).resolves.toEqual({ clase: 'EXITO', datos: [] });
  });
});

describe('listarAsignacionesDelPerfil · GET /api/seniors/:id/assignments', () => {
  it('pide el sub-recurso del perfil con el id en la ruta', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/assignments`, 200, {
      assignments: [
        {
          seniorId: SENIOR,
          caregiverId: CUIDADOR,
          fullName: 'Juan Cuidador',
          trusted: true,
          assignedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });

    const resultado = await red.listarAsignacionesDelPerfil(SENIOR);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: `/api/seniors/${SENIOR}/assignments`,
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: [
        {
          seniorId: SENIOR,
          caregiverId: CUIDADOR,
          fullName: 'Juan Cuidador',
          trusted: true,
          assignedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });
  });
});

describe('asignarCuidador · POST /api/seniors/:id/assignments', () => {
  it('manda el cuerpo EXACTO { caregiverId } y lee el sobre { assignment }', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/assignments`, 201, {
      assignment: {
        seniorId: SENIOR,
        caregiverId: CUIDADOR,
        fullName: 'Juan Cuidador',
        trusted: false,
        assignedAt: '2026-11-01T00:00:00.000Z',
      },
    });

    const resultado = await red.asignarCuidador(SENIOR, CUIDADOR);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: `/api/seniors/${SENIOR}/assignments`,
      cuerpo: { caregiverId: CUIDADOR },
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: {
        seniorId: SENIOR,
        caregiverId: CUIDADOR,
        fullName: 'Juan Cuidador',
        trusted: false,
        assignedAt: '2026-11-01T00:00:00.000Z',
      },
    });
  });

  it('el 409 ASSIGNMENT_ALREADY_ACTIVE da su resultado tipado, sin lanzar', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/assignments`, 409, {
      error: { code: 'ASSIGNMENT_ALREADY_ACTIVE', message: 'El cuidador ya está asignado a este perfil' },
    });

    await expect(red.asignarCuidador(SENIOR, CUIDADOR)).resolves.toEqual({
      clase: 'ASSIGNMENT_ALREADY_ACTIVE',
    });
  });
});

describe('cambiarConfianza · PUT /api/seniors/:id/assignments/:caregiverId', () => {
  it('manda el cuerpo EXACTO { trusted } y lee el sobre { assignment } actualizado', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/assignments/${CUIDADOR}`, 200, {
      assignment: {
        seniorId: SENIOR,
        caregiverId: CUIDADOR,
        fullName: 'Juan Cuidador',
        trusted: true,
        assignedAt: '2026-11-01T00:00:00.000Z',
      },
    });

    const resultado = await red.cambiarConfianza(SENIOR, CUIDADOR, true);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'PUT',
      url: `/api/seniors/${SENIOR}/assignments/${CUIDADOR}`,
      cuerpo: { trusted: true },
    });
    expect(resultado).toEqual({
      clase: 'EXITO',
      datos: {
        seniorId: SENIOR,
        caregiverId: CUIDADOR,
        fullName: 'Juan Cuidador',
        trusted: true,
        assignedAt: '2026-11-01T00:00:00.000Z',
      },
    });
  });

  it('el 404 NOT_FOUND uniforme de la asignación inexistente da su resultado tipado', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/assignments/${CUIDADOR}`, 404, {
      error: { code: 'NOT_FOUND', message: 'El cuidador no está asignado a este perfil' },
    });

    await expect(red.cambiarConfianza(SENIOR, CUIDADOR, false)).resolves.toEqual({
      clase: 'NOT_FOUND',
    });
  });
});

describe('desasignarCuidador · DELETE /api/seniors/:id/assignments/:caregiverId', () => {
  it('llama la ruta con los dos ids y el 204 da EXITO sin datos (idempotente, S5)', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/assignments/${CUIDADOR}`, 204, undefined);

    await expect(red.desasignarCuidador(SENIOR, CUIDADOR)).resolves.toEqual({
      clase: 'EXITO',
      datos: undefined,
    });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'DELETE',
      url: `/api/seniors/${SENIOR}/assignments/${CUIDADOR}`,
    });
  });
});
