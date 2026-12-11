import { clienteMemoria } from '../../__tests__/soporte';
import { crearAutenticacion, type PuertoAutenticacion } from '../autenticacionApi';

/**
 * T1 (S7): los dos contratos de la recuperación son literales — rutas,
 * cuerpos y sobre `{ error: { code, message } }` tal cual (RG-2). forgot
 * es SIEMPRE `202 { accepted: true }` (exista o no la cuenta); reset es
 * `200 { reset: true }` o UNO `400` para reusado/vencido/desconocido.
 * El adaptador nunca inicia sesión con estos dos pedidos (S2).
 */

let memoria: ReturnType<typeof clienteMemoria>;
let aut: PuertoAutenticacion;

beforeEach(() => {
  memoria = clienteMemoria();
  aut = crearAutenticacion(memoria.cliente);
});

describe('pedirEnlaceClave · POST /api/auth/forgot-password (S7)', () => {
  it('manda sólo el correo normalizado y el 202 resuelve sin sesión', async () => {
    memoria.responder('POST /api/auth/forgot-password', 202, { accepted: true });

    await aut.pedirEnlaceClave('Ana@X.com ');

    const { metodo, url, cuerpo, sesion } = memoria.pedidos[0]!;
    expect(metodo).toBe('POST');
    expect(url).toBe('/api/auth/forgot-password');
    expect(cuerpo).toEqual({ email: 'ana@x.com' });
    // La recuperación no llega con credencial: nunca inicia sesión (S2).
    expect(sesion).toBeNull();
  });

  it('el 202 con cuenta inexistente es la MISMA respuesta: el adaptador no la toca (S1)', async () => {
    memoria.responder('POST /api/auth/forgot-password', 202, { accepted: true });

    await expect(aut.pedirEnlaceClave('nadie@x.com')).resolves.toBeUndefined();
  });

  it('400 INVALID_EMAIL sube como ErrorDelContrato con SU mensaje (S7)', async () => {
    memoria.responder('POST /api/auth/forgot-password', 400, {
      error: { code: 'INVALID_EMAIL', message: 'El correo no cumple el formato' },
    });

    await expect(aut.pedirEnlaceClave('no-es-correo')).rejects.toMatchObject({
      estado: 400,
      codigo: 'INVALID_EMAIL',
      message: 'El correo no cumple el formato',
    });
  });
});

describe('fijarNuevaClave · POST /api/auth/reset-password (S2, S5, S6)', () => {
  it('manda exactamente { token, password } y el 200 resuelve', async () => {
    memoria.responder('POST /api/auth/reset-password', 200, { reset: true });

    await aut.fijarNuevaClave('tok-del-enlace', 'clave1234');

    const { metodo, url, cuerpo, sesion } = memoria.pedidos[0]!;
    expect(metodo).toBe('POST');
    expect(url).toBe('/api/auth/reset-password');
    expect(cuerpo).toEqual({ token: 'tok-del-enlace', password: 'clave1234' });
    expect(sesion).toBeNull();
  });

  it('reusado, vencido y desconocido caen en el MISMO 400 con su mensaje (S6)', async () => {
    memoria.responder('POST /api/auth/reset-password', 400, {
      error: { code: 'INVALID_TOKEN', message: 'El enlace no sirve' },
    });

    await expect(aut.fijarNuevaClave('tok-ya-usado', 'clave1234')).rejects.toMatchObject({
      estado: 400,
      codigo: 'INVALID_TOKEN',
      message: 'El enlace no sirve',
    });
  });
});
