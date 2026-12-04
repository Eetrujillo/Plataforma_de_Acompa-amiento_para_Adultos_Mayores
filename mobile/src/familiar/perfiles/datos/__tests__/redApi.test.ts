import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRed, type PuertoRed } from '../redApi';

/**
 * Los contratos de `docs/seniors-api.md` (HU-005, HU-011, HU-012) son
 * literales: rutas, cuerpos, códigos y sobre `{ error: { code, message } }`
 * suben tal cual. El 202 de la invitación es el mismo con cuenta real o
 * inexistente (RF-8.1); del token nunca se guarda ni se registra nada
 * (RG-3); el correo viaja normalizado; los 204 no traen cuerpo.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const VENCE = '2026-11-08T20:41:00.000Z';

const JUAN = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Juan Gómez',
  role: 'OWNER',
  linkedAt: '2026-10-01T10:00:00.000Z',
};

const MARIA = {
  id: '507f1f77bcf86cd799439013',
  fullName: 'María López',
  role: 'FAMILY',
  linkedAt: '2026-11-05T20:41:00.000Z',
};

const INVITACION = {
  id: '665f0ccccccccccccccccccc',
  email: 'ana@example.com',
  invitedBy: '507f1f77bcf86cd799439012',
  createdAt: '2026-11-05T20:41:00.000Z',
  expiresAt: VENCE,
};

let memoria: ReturnType<typeof clienteMemoria>;
let red: PuertoRed;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  red = crearRed(memoria.cliente);
});

describe('listarCuidadores · GET /api/seniors/:id/caregivers (P8a, HU-005)', () => {
  it('pide con el Bearer y entrega el orden AS-IS: del más antiguo al más nuevo', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });

    const cuidadores = await red.listarCuidadores(SENIOR);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: `/api/seniors/${SENIOR}/caregivers`,
      sesion: { token: 'jwt-cuidador' },
    });
    expect(cuidadores).toEqual([JUAN, MARIA]);
  });

  it('un 404 SENIOR_NOT_FOUND sube tal cual, con el mensaje del contrato (RG-2)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/caregivers`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    await expect(red.listarCuidadores(SENIOR)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'SENIOR_NOT_FOUND',
      message: 'No encontramos ese perfil',
    });
  });
});

describe('invitar · POST /api/seniors/:id/invitations (P8b, RF-8.1)', () => {
  it('manda el cuerpo EXACTO { email } normalizado: recorte y minúsculas', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/invitations`, 202, { expiresAt: VENCE });

    await red.invitar(SENIOR, '  Ana@Example.COM  ');

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: `/api/seniors/${SENIOR}/invitations`,
      cuerpo: { email: 'ana@example.com' },
    });
  });

  it('el 202 es el mismo sobre con cuenta real y con cuenta inexistente (RF-8.1)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/invitations`, 202, { expiresAt: VENCE });

    const conCuenta = await red.invitar(SENIOR, 'real@example.com');
    const conCuentaInexistente = await red.invitar(SENIOR, 'inexistente@example.com');

    expect(conCuenta).toEqual({ expiresAt: VENCE });
    expect(conCuentaInexistente).toEqual(conCuenta);
  });

  it('el 200 del 202 no expone ningún token: el sobre del contrato no lo trae (RG-3)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/invitations`, 202, { expiresAt: VENCE });

    const emitida = await red.invitar(SENIOR, 'ana@example.com');

    expect(JSON.stringify(emitida)).not.toMatch(/token/i);
  });

  it('un 400 INVALID_EMAIL sube con SU mensaje, antes de tocar nada (RF-8.1)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/invitations`, 400, {
      error: { code: 'INVALID_EMAIL', message: 'El correo no tiene un formato válido' },
    });

    await expect(red.invitar(SENIOR, 'no-es-correo')).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 400,
      codigo: 'INVALID_EMAIL',
      message: 'El correo no tiene un formato válido',
    });
  });

  it('un 429 sube con SU mensaje y SU retryAfterSeconds del sobre', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/invitations`, 429, {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Demasiadas invitaciones. Espera antes de volver a intentar',
        details: { retryAfterSeconds: 60 },
      },
    });

    await expect(red.invitar(SENIOR, 'ana@example.com')).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 429,
      codigo: 'TOO_MANY_REQUESTS',
      reintentarEnSegundos: 60,
    });
  });
});

describe('listarInvitaciones · GET /api/seniors/:id/invitations (P8c)', () => {
  it('devuelve SOLO las pendientes del servidor, con SU orden, sin token en el ítem (RG-3)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION] });

    const invitaciones = await red.listarInvitaciones(SENIOR);

    expect(invitaciones).toEqual([INVITACION]);
    expect(JSON.stringify(invitaciones)).not.toMatch(/token/i);
  });

  it('sin pendientes es un 200 con [] y no un 404', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });

    await expect(red.listarInvitaciones(SENIOR)).resolves.toEqual([]);
  });
});

describe('revocarInvitacion · DELETE /api/seniors/:id/invitations/:invitationId (P8c)', () => {
  it('llama la ruta con el id de la invitación y el 204 no espera cuerpo', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/invitations/${INVITACION.id}`, 204, undefined);

    await expect(red.revocarInvitacion(SENIOR, INVITACION.id)).resolves.toBeUndefined();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'DELETE',
      url: `/api/seniors/${SENIOR}/invitations/${INVITACION.id}`,
    });
  });

  it('una invitación ya usada o revocada es el mismo 404 NOT_FOUND del contrato', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/invitations/${INVITACION.id}`, 404, {
      error: { code: 'NOT_FOUND', message: 'No hay ninguna invitación pendiente que revocar' },
    });

    await expect(red.revocarInvitacion(SENIOR, INVITACION.id)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'NOT_FOUND',
    });
  });
});

describe('asignarPrincipal · PUT /api/seniors/:id/primary-caregiver (P8d)', () => {
  it('manda el cuerpo EXACTO { caregiverId } y devuelve la confirmación del contrato', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/primary-caregiver`, 200, {
      primaryCaregiverId: MARIA.id,
    });

    const asignacion = await red.asignarPrincipal(SENIOR, MARIA.id);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'PUT',
      url: `/api/seniors/${SENIOR}/primary-caregiver`,
      cuerpo: { caregiverId: MARIA.id },
    });
    expect(asignacion).toEqual({ primaryCaregiverId: MARIA.id });
  });

  it('un caregiverId sin vínculo activo es el 404 NOT_FOUND del contrato, nunca se inventa otro', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/primary-caregiver`, 404, {
      error: { code: 'NOT_FOUND', message: 'Ese familiar no está vinculado a ese perfil' },
    });

    await expect(red.asignarPrincipal(SENIOR, MARIA.id)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'NOT_FOUND',
    });
  });
});

describe('desvincularCuidador · DELETE /api/seniors/:id/caregivers/:caregiverId (HU-012)', () => {
  it('llama la ruta con el caregiverId y el 204 no espera cuerpo', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 204, undefined);

    await expect(red.desvincularCuidador(SENIOR, MARIA.id)).resolves.toBeUndefined();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'DELETE',
      url: `/api/seniors/${SENIOR}/caregivers/${MARIA.id}`,
    });
  });

  it('el 409 CURRENT_OWNER sube tal cual, con SU mensaje (RF-8.4, RF-8.3)', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 409, {
      error: {
        code: 'CURRENT_OWNER',
        message: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
      },
    });

    await expect(red.desvincularCuidador(SENIOR, MARIA.id)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 409,
      codigo: 'CURRENT_OWNER',
      message: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
    });
  });

  it('un caregiverId sin vínculo con el perfil es el 404 NOT_FOUND', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 404, {
      error: { code: 'NOT_FOUND', message: 'Ese familiar no está vinculado a ese perfil' },
    });

    await expect(red.desvincularCuidador(SENIOR, MARIA.id)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'NOT_FOUND',
    });
  });

  it('sin red no se disfraza de error del contrato (RG-4)', async () => {
    memoria.cortar(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`);

    await expect(red.desvincularCuidador(SENIOR, MARIA.id)).rejects.toMatchObject({
      name: 'ErrorSinConexion',
    });
  });
});

describe('desvincularDispositivo · DELETE /api/seniors/:id/device (P9, HU-012)', () => {
  it('pide con el Bearer a la ruta del contrato; el 204 no espera cuerpo', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/device`, 204, undefined);

    await expect(red.desvincularDispositivo(SENIOR)).resolves.toBeUndefined();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'DELETE',
      url: `/api/seniors/${SENIOR}/device`,
      sesion: { token: 'jwt-cuidador' },
    });
  });

  it('un 404 SENIOR_NOT_FOUND sube tal cual, con SU mensaje del contrato (RG-2)', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/device`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    await expect(red.desvincularDispositivo(SENIOR)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'SENIOR_NOT_FOUND',
      message: 'No encontramos ese perfil',
    });
  });

  it('sin red no se disfraza de error del contrato (RG-4)', async () => {
    memoria.cortar(`DELETE /api/seniors/${SENIOR}/device`);

    await expect(red.desvincularDispositivo(SENIOR)).rejects.toMatchObject({
      name: 'ErrorSinConexion',
    });
  });
});
