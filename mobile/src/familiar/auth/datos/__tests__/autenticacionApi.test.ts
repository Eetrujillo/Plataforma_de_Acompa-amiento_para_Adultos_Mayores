import { ErrorDelContrato } from '../../../../compartido/http/errores';
import { clienteMemoria } from '../../__tests__/soporte';
import { crearAutenticacion, type PuertoAutenticacion } from '../autenticacionApi';

/**
 * Los contratos de `docs/auth-api.md` son literales: rutas, cuerpos, códigos
 * y sobre `{ error: { code, message, details } }` salen tal cual. El
 * adaptador pregunta la red; los mensajes los escribe el sobre (RG-2).
 */

const USUARIO_201 = {
  id: '665f0f1c2b3d4e5f60717273',
  email: 'ana@x.com',
  fullName: 'Ana María',
};

let memoria: ReturnType<typeof clienteMemoria>;
let aut: PuertoAutenticacion;

beforeEach(() => {
  memoria = clienteMemoria();
  aut = crearAutenticacion(memoria.cliente);
});

describe('registrarme · POST /api/auth/register (S4, S5)', () => {
  it('sólo lleva los cuatro campos del contrato, con acceptedTerms exacto', async () => {
    memoria.responder('POST /api/auth/register', 201, {
      user: { ...USUARIO_201, role: 'CAREGIVER' },
      verificationSent: true,
    });

    await aut.registrarme({
      fullName: 'Ana María',
      email: 'ana@x.com',
      password: 'clave1234',
      acceptedTerms: true,
    });

    const { metodo, url, cuerpo } = memoria.pedidos[0]!;
    expect(metodo).toBe('POST');
    expect(url).toBe('/api/auth/register');
    expect(cuerpo).toEqual({
      fullName: 'Ana María',
      email: 'ana@x.com',
      password: 'clave1234',
      acceptedTerms: true,
    });
    const crudo = cuerpo as Record<string, unknown>;
    // S4: la evidencia de la Ley 1581 la arma el servidor; el cliente no
    // manda términos-versiones ni instantes ni IP.
    expect(crudo.termsVersion).toBeUndefined();
    expect(crudo.acceptedTermsAt).toBeUndefined();
    expect(crudo.ipAddress).toBeUndefined();
  });

  it('el correo normalizado viaja al servidor: Ana@X.com → ana@x.com (S5)', async () => {
    memoria.responder('POST /api/auth/register', 201, {
      user: USUARIO_201,
      verificationSent: true,
    });

    await aut.registrarme({
      fullName: 'Ana   María ',
      email: 'Ana@X.com ',
      password: 'clave1234',
      acceptedTerms: true,
    });

    expect((memoria.pedidos[0]!.cuerpo as Record<string, unknown>).email).toBe('ana@x.com');
    expect((memoria.pedidos[0]!.cuerpo as Record<string, unknown>).fullName).toBe('Ana María');
  });

  it('devuelve el usuario y el booleano verificationSent', async () => {
    memoria.responder('POST /api/auth/register', 201, {
      user: { ...USUARIO_201, role: 'CAREGIVER' },
      verificationSent: false,
    });

    const respuesta = await aut.registrarme({
      fullName: 'Ana María',
      email: 'ana@x.com',
      password: 'clave1234',
      acceptedTerms: true,
    });

    expect(respuesta).toEqual({
      user: { ...USUARIO_201, role: 'CAREGIVER' },
      verificationSent: false,
    });
  });
});

describe('iniciarSesion · POST /api/auth/login (S10, S11)', () => {
  it('envía email y password tal como llegaron (normalizados por el que llama)', async () => {
    memoria.responder('POST /api/auth/login', 200, {
      token: 'jwt-familiar',
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });

    await aut.iniciarSesion('ana@x.com', 'clave1234');

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/auth/login',
      cuerpo: { email: 'ana@x.com', password: 'clave1234' },
    });
    // El login no lleva sesión previa.
    expect(memoria.pedidos[0]!.sesion).toBeNull();
  });

  it('un 401 llega como error del contrato, con el mensaje del sobre (S10)', async () => {
    memoria.responder('POST /api/auth/login', 401, {
      error: { code: 'UNAUTHORIZED', message: 'Credenciales inválidas' },
    });

    await expect(aut.iniciarSesion('ana@x.com', 'otra-clave')).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 401,
      codigo: 'UNAUTHORIZED',
      message: 'Credenciales inválidas',
    });
  });

  it('los dos 429 llegan con su código y su ventana en reintentarEnSegundos (S11)', async () => {
    memoria.responder('POST /api/auth/login', 429, {
      error: {
        code: 'ACCOUNT_LOCKED',
        message: 'Bloqueamos tu cuenta por demasiados intentos fallidos. Esperá unos minutos antes de volver a intentar.',
        details: { retryAfterSeconds: 900 },
      },
    });

    const bloqueo = aut.iniciarSesion('ana@x.com', 'otra-clave');
    await expect(bloqueo).rejects.toBeInstanceOf(ErrorDelContrato);
    const error = (await bloqueo.catch(e => e)) as ErrorDelContrato;
    expect(error.codigo).toBe('ACCOUNT_LOCKED');
    expect(error.reintentarEnSegundos).toBe(900);
  });

  it('un 403 EMAIL_NOT_VERIFIED mantiene su código para que la pantalla ofrezca la salida', async () => {
    memoria.responder('POST /api/auth/login', 403, {
      error: { code: 'EMAIL_NOT_VERIFIED', message: 'Verificá tu correo para entrar.' },
    });

    const fallo = aut.iniciarSesion('ana@x.com', 'clave1234');
    await expect(fallo).rejects.toMatchObject({ estado: 403, codigo: 'EMAIL_NOT_VERIFIED' });
  });
});

describe('verificarCorreo · POST /api/auth/verify-email (S7)', () => {
  it('manda el token y devuelve el usuario SIN JWT', async () => {
    memoria.responder('POST /api/auth/verify-email', 200, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER', emailVerified: true },
    });

    const respuesta = await aut.verificarCorreo('token-en-claro');

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/auth/verify-email',
      cuerpo: { token: 'token-en-claro' },
    });
    expect(respuesta.user).toMatchObject({ id: 'u1', emailVerified: true });
    // S7: el canje no emite sesión; el adaptador no devuelve ningún token.
    expect(JSON.stringify(respuesta)).not.toContain('token');
  });

  it('un enlace vencido o ya usado llega como 400 INVALID_TOKEN sin details (S8)', async () => {
    memoria.responder('POST /api/auth/verify-email', 400, {
      error: {
        code: 'INVALID_TOKEN',
        message: 'El enlace de verificación no es válido o ya venció.',
      },
    });

    const fallo = aut.verificarCorreo('token-vencido');
    const error = await fallo.catch(e => e as ErrorDelContrato);
    // La orden del contrato: una sola frase, sin detalles que distingan.
    expect((error as ErrorDelContrato).codigo).toBe('INVALID_TOKEN');
    expect((error as ErrorDelContrato).campo).toBeUndefined();
    expect((error as ErrorDelContrato).reintentarEnSegundos).toBeUndefined();
  });
});

describe('reenviarVerificacion · POST /api/auth/resend-verification (S8)', () => {
  it('manda el correo normalizado y resuelve con un 202 sin nada', async () => {
    memoria.responder('POST /api/auth/resend-verification', 202, { accepted: true });

    await expect(aut.reenviarVerificacion('Cuidador@Example.com ')).resolves.toBeUndefined();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: '/api/auth/resend-verification',
      cuerpo: { email: 'cuidador@example.com' },
    });
  });

  it('el cuarto intento es un 429 con su ventana de una hora (S8)', async () => {
    memoria.responder('POST /api/auth/resend-verification', 429, {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Pediste demasiados enlaces de verificación. Esperá unos minutos antes de pedir otro.',
        details: { retryAfterSeconds: 3600 },
      },
    });

    const fallo = aut.reenviarVerificacion('cuidador@example.com');
    const error = (await fallo.catch(e => e)) as ErrorDelContrato;
    expect(error).toBeInstanceOf(ErrorDelContrato);
    expect(error.codigo).toBe('TOO_MANY_REQUESTS');
    expect(error.reintentarEnSegundos).toBe(3600);
  });
});

describe('revisarSesion · GET /api/auth/me (S2, S13)', () => {
  it('llama con el Bearer que inyectó la sesión y devuelve el usuario', async () => {
    memoria.usarSesion({ token: 'jwt-familiar' });
    memoria.responder('GET /api/auth/me', 200, {
      user: { id: 'u1', email: 'ana@x.com', fullName: 'Ana María', role: 'CAREGIVER' },
    });

    const usuario = await aut.revisarSesion();

    expect(memoria.pedidos[0]).toMatchObject({ metodo: 'GET', url: '/api/auth/me' });
    expect(usuario.id).toBe('u1');
  });

  it('un token de sesión invalidado llega como 401 y el arranque decide limpiar (S2)', async () => {
    memoria.usarSesion({ token: 'jwt-que-se-pisó-con-reset' });
    memoria.responder('GET /api/auth/me', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const fallo = aut.revisarSesion();
    const error = (await fallo.catch(e => e)) as ErrorDelContrato;
    expect(error).toBeInstanceOf(ErrorDelContrato);
    expect(error.estado).toBe(401);
    expect(error.message).toBe('La sesión no es válida');
  });

  it('sin red no se disfraza de error del contrato (RG-4)', async () => {
    memoria.usarSesion({ token: 'jwt-familiar' });
    memoria.cortar('GET /api/auth/me');

    const fallo = aut.revisarSesion();
    await expect(fallo).rejects.toMatchObject({ name: 'ErrorSinConexion' });
  });
});
