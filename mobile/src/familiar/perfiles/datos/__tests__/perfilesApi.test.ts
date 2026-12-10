import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearPerfiles, type PuertoPerfiles } from '../perfilesApi';

/**
 * Los contratos de `docs/seniors-api.md` son literales (T1): rutas, cuerpos,
 * códigos y sobre `{ error: { code, message, details } }` salen tal cual. El
 * cliente no interpreta ni reescribe: el orden del listado es del servidor
 * (S1), el 404 del detalle sube con su mensaje del contrato (S2), el alta
 * manda exactamente los campos del contrato (S5/S7) y la zona elegida viaja
 * tal cual (S8).
 */

const ROSA = {
  id: '507f1f77bcf86cd799439011',
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'PENDING',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const PEDRO = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Pedro Gómez',
  timezone: 'America/Lima',
  linkStatus: 'LINKED',
  createdAt: '2026-10-01T10:00:00.000Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let perfiles: PuertoPerfiles;

beforeEach(() => {
  memoria = clienteMemoria();
  perfiles = crearPerfiles(memoria.cliente);
});

describe('el puerto es alta-solo (S9)', () => {
  it('sólo existen listar, obtener y crear: el contrato no tiene PUT/PATCH y nada lo simula', () => {
    // S9: la edición del perfil y su ficha médica NO se implementa — queda
    // como cambio de contrato pendiente, declarado en el archivo del tramo.
    expect(Object.keys(perfiles).sort()).toEqual(['crear', 'listar', 'obtener']);
  });
});

describe('listar · GET /api/seniors (S1)', () => {
  it('llama con el Bearer de la sesión y devuelve el orden AS-IS del servidor', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    // El servidor manda del más reciente al más antiguo; acá llega al revés
    // a propósito: es SU orden y el cliente no lo toca.
    memoria.responder('GET /api/seniors', 200, { seniors: [ROSA, PEDRO] });

    const seniors = await perfiles.listar();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: '/api/seniors',
      sesion: { token: 'jwt-cuidador' },
    });
    expect(seniors).toEqual([ROSA, PEDRO]);
  });

  it('una lista vacía es un 200 con [], no un error (S1)', async () => {
    memoria.responder('GET /api/seniors', 200, { seniors: [] });

    await expect(perfiles.listar()).resolves.toEqual([]);
  });

  it('un 401 sube como error del contrato (S12 lo maneja el navegador)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder('GET /api/seniors', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const fallo = perfiles.listar();
    await expect(fallo).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 401,
      codigo: 'UNAUTHORIZED',
    });
  });

  it('sin red no se disfraza de error del contrato (RG-4)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.cortar('GET /api/seniors');

    await expect(perfiles.listar()).rejects.toMatchObject({ name: 'ErrorSinConexion' });
  });
});

describe('obtener · GET /api/seniors/:id (S2)', () => {
  it('devuelve el mismo objeto público del alta', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('GET /api/seniors/507f1f77bcf86cd799439011', 200, ROSA);

    const perfil = await perfiles.obtener('507f1f77bcf86cd799439011');

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: '/api/seniors/507f1f77bcf86cd799439011',
    });
    expect(perfil).toEqual(ROSA);
  });

  it('el 404 SENIOR_NOT_FOUND sube tal cual, con el mensaje del contrato', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('GET /api/seniors/507f1f77bcf86cd799439099', 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    const fallo = perfiles.obtener('507f1f77bcf86cd799439099');
    await expect(fallo).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'SENIOR_NOT_FOUND',
      message: 'No encontramos ese perfil',
    });
  });
});

describe('crear · POST /api/seniors (S5, S7, S8)', () => {
  it('manda exactamente los campos del contrato y NADA de credenciales ni caregiverId (S5, S7)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/seniors', 201, ROSA);

    await perfiles.crear({
      fullName: '  Rosa   María  ',
      timezone: 'America/Lima',
      bloodType: 'O+',
      allergies: ['  penicilina  '],
      conditions: ['hipertensión'],
      medications: ['losartán'],
      emergencyContact: { fullName: '  Ana   Pérez ', phone: '+57 300 123 4567' },
    });

    const cuerpo = memoria.pedidos[0]!.cuerpo as Record<string, unknown>;
    expect(memoria.pedidos[0]).toMatchObject({ metodo: 'POST', url: '/api/seniors' });
    expect(cuerpo).toEqual({
      fullName: 'Rosa María',
      timezone: 'America/Lima',
      bloodType: 'O+',
      allergies: ['  penicilina  '],
      conditions: ['hipertensión'],
      medications: ['losartán'],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+57 300 123 4567' },
    });
    // S5: el caregiverId lo pone el servidor desde la sesión. S7: no hay
    // PIN, clave ni credencial del adulto mayor en el alta del contrato.
    expect(cuerpo.caregiverId).toBeUndefined();
    expect(cuerpo.pin).toBeUndefined();
    expect(cuerpo.password).toBeUndefined();
    expect(cuerpo.passwordHash).toBeUndefined();
  });

  it('sin grupo elegido NO inventa ninguno: el campo no viaja y el servidor decide (S6)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/seniors', 201, ROSA);

    await perfiles.crear({
      fullName: 'Rosa María',
      timezone: 'America/Bogota',
      allergies: [],
      conditions: [],
      medications: [],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    });

    expect((memoria.pedidos[0]!.cuerpo as Record<string, unknown>).bloodType).toBeUndefined();
  });

  it('la zona elegida viaja EXACTAMENTE como se eligió, sin reescrituras (S8)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/seniors', 201, ROSA);

    await perfiles.crear({
      fullName: 'Rosa María',
      timezone: 'Europe/Madrid',
      bloodType: 'AB-',
      allergies: [],
      conditions: [],
      medications: [],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    });

    expect((memoria.pedidos[0]!.cuerpo as Record<string, unknown>).timezone).toBe('Europe/Madrid');
  });

  it('el 201 devuelve la proyección pública, que nace PENDING (S5)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/seniors', 201, ROSA);

    const perfil = await perfiles.crear({
      fullName: 'Rosa María',
      timezone: 'America/Bogota',
      bloodType: 'O+',
      allergies: [],
      conditions: [],
      medications: [],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    });

    expect(perfil).toEqual(ROSA);
    expect(perfil.linkStatus).toBe('PENDING');
  });

  it('un 400 del contrato sube con su código, su campo del sobre y SU mensaje (S6, S8)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/seniors', 400, {
      error: {
        code: 'INVALID_NAME',
        message: 'El nombre debe tener entre 3 y 120 caracteres',
      },
    });

    const fallo = perfiles.crear({
      fullName: 'Ro',
      timezone: 'America/Bogota',
      bloodType: 'O+',
      allergies: [],
      conditions: [],
      medications: [],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    });

    await expect(fallo).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 400,
      codigo: 'INVALID_NAME',
      message: 'El nombre debe tener entre 3 y 120 caracteres',
    });
  });

  it('un 400 INVALID_BODY señala el campo del sobre (S6)', async () => {
    memoria.usarSesion({ token: 'jwt-cuidador' });
    memoria.responder('POST /api/seniors', 400, {
      error: {
        code: 'INVALID_BODY',
        message: 'El cuerpo del pedido no tiene el formato esperado',
        details: { field: 'bloodType' },
      },
    });

    const fallo = perfiles.crear({
      fullName: 'Rosa María',
      timezone: 'America/Bogota',
      allergies: [],
      conditions: [],
      medications: [],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    });

    const error = (await fallo.catch(e => e)) as { campo?: string };
    expect(error.campo).toBe('bloodType');
  });
});
