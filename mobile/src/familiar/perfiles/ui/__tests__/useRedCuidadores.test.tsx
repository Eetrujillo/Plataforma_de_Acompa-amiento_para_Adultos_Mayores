import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRed } from '../../datos/redApi';
import type { CuidadorVinculado, InvitacionPendiente, PuertoRed } from '../../datos/puertoRed';
import { useRedCuidadores, type PuertosRedCuidadores } from '../useRedCuidadores';

/**
 * El gancho de la red de cuidadores (P8): carga cuidadores e invitaciones
 * contra el servidor, el 202 de la invitación deja EXACTAMENTE el mismo
 * estado con cuenta real o inexistente (RF-8.1), los errores del sobre suben
 * con SU mensaje (RG-2, incluido el 409 CURRENT_OWNER del desvincular), un
 * 401 avisa al navegador (S12) y toda acción recarga del SERVIDOR — nada se
 * agrega ni se quita a mano.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const VENCE = '2026-11-08T20:41:00.000Z';

const JUAN: CuidadorVinculado = {
  id: '507f1f77bcf86cd799439012',
  fullName: 'Juan Gómez',
  role: 'OWNER',
  linkedAt: '2026-10-01T10:00:00.000Z',
};

const MARIA: CuidadorVinculado = {
  id: '507f1f77bcf86cd799439013',
  fullName: 'María López',
  role: 'FAMILY',
  linkedAt: '2026-11-05T20:41:00.000Z',
};

const INVITACION: InvitacionPendiente = {
  id: '665f0ccccccccccccccccccc',
  email: 'ana@example.com',
  invitedBy: JUAN.id,
  createdAt: '2026-11-05T20:41:00.000Z',
  expiresAt: VENCE,
};

const INVITACION_NUEVA: InvitacionPendiente = {
  id: '765f0ddddddddddddddddddd',
  email: 'sonia@example.com',
  invitedBy: JUAN.id,
  createdAt: '2026-11-06T08:00:00.000Z',
  expiresAt: VENCE,
};

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosRedCuidadores;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  puertos = {
    seniorId: SENIOR,
    red: crearRed(memoria.cliente),
    alSesionVencida,
  };
});

function pasar(metodoYRuta: string, estado: number, cuerpo: unknown): void {
  memoria.responder(metodoYRuta, estado, cuerpo);
}

describe('la carga inicial lee TODO del servidor', () => {
  it('exito con cuidadores e invitaciones en el orden de cada listado', async () => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION] });

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      cuidadores: [JUAN, MARIA],
      invitaciones: [INVITACION],
    });
  });

  it('un 404 del listado muestra SU mensaje y deja UNA salida: recargar (RG-4)', async () => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No encontramos ese perfil',
    });

    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });
    await act(async () => {
      result.current.recargar();
    });
    expect(result.current.estado).toMatchObject({ tipo: 'exito', cuidadores: [JUAN] });
  });

  it('un 401 de la carga avisa al navegador y no dibuja éxito (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('sin conexión: felicidad del transporte, sin disfraz (RG-4)', async () => {
    memoria.cortar(`GET /api/seniors/${SENIOR}/caregivers`);
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});

describe('invitar · P8b (RF-8.1)', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });
  });

  it('el 202 refresca las invitaciones DEL SERVIDOR, deja un aviso fijo y mantiene los cuidadores', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`POST /api/seniors/${SENIOR}/invitations`, 202, { expiresAt: VENCE });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION_NUEVA] });

    await act(async () => {
      result.current.invitar('ana@example.com');
    });

    expect(memoria.pedidos.some(p => p.metodo === 'POST' && p.url === `/api/seniors/${SENIOR}/invitations`)).toBe(true);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      cuidadores: [JUAN],
      invitaciones: [INVITACION_NUEVA],
      aviso: 'invitacionEnviada',
    });
  });

  it('con cuenta real y con cuenta inexistente el estado queda EXACTAMENTE igual (RF-8.1/T1)', async () => {
    const { result: conCuenta } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });
    pasar(`POST /api/seniors/${SENIOR}/invitations`, 202, { expiresAt: VENCE });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION_NUEVA] });
    await act(async () => {
      conCuenta.current.invitar('real@example.com');
    });

    const { result: sinCuenta } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });
    pasar(`POST /api/seniors/${SENIOR}/invitations`, 202, { expiresAt: VENCE });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION_NUEVA] });
    await act(async () => {
      sinCuenta.current.invitar('inexistente@example.com');
    });

    expect(sinCuenta.current.estado).toEqual(conCuenta.current.estado);
    expect(conCuenta.current.estado).toMatchObject({ tipo: 'exito', aviso: 'invitacionEnviada' });
  });

  it('nunca doble envío: mientras vuela, el segundo toque queda fuera', async () => {
    renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    let soltar: (() => void) | undefined;
    const redFalsa: PuertoRed = {
      ...puertos.red,
      invitar: jest.fn().mockImplementationOnce(
        async () =>
          await new Promise<{ expiresAt: string }>(resolve => {
            soltar = () => resolve({ expiresAt: VENCE });
          }),
      ),
      listarInvitaciones: jest.fn().mockResolvedValue([INVITACION_NUEVA]),
    };
    const puertosFalsos: PuertosRedCuidadores = { seniorId: SENIOR, red: redFalsa, alSesionVencida };

    const { result: doble } = renderHook(() => useRedCuidadores(puertosFalsos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    await act(async () => {
      doble.current.invitar('ana@example.com');
      doble.current.invitar('ana@example.com');
    });
    expect(redFalsa.invitar).toHaveBeenCalledTimes(1);

    await act(async () => {
      soltar?.();
    });
    expect((redFalsa.listarInvitaciones as jest.Mock)).toHaveBeenCalledTimes(2);
  });

  it('un 400 INVALID_EMAIL muestra SU mensaje y lista ninguna nueva (RF-8.1)', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`POST /api/seniors/${SENIOR}/invitations`, 400, {
      error: { code: 'INVALID_EMAIL', message: 'El correo no tiene un formato válido' },
    });

    await act(async () => {
      result.current.invitar('no-es-correo');
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El correo no tiene un formato válido',
    });
  });
});

describe('revocar la invitación · P8c', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION] });
  });

  it('el 204 deja la lista que dice el servidor — sin la invitación, sin quitar nada a mano', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`DELETE /api/seniors/${SENIOR}/invitations/${INVITACION.id}`, 204, undefined);
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });

    await act(async () => {
      result.current.revocarInvitacion(INVITACION.id);
    });

    expect(result.current.estado).toEqual({ tipo: 'exito', cuidadores: [JUAN], invitaciones: [] });
  });

  it('un 404 NOT_FOUND (ya usada o ya revocada) muestra SU mensaje (RG-2)', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`DELETE /api/seniors/${SENIOR}/invitations/${INVITACION.id}`, 404, {
      error: { code: 'NOT_FOUND', message: 'No hay ninguna invitación pendiente que revocar' },
    });

    await act(async () => {
      result.current.revocarInvitacion(INVITACION.id);
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No hay ninguna invitación pendiente que revocar',
    });
  });
});

describe('asignar el principal · P8d', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });
  });

  it('el 200 recarga TODO del servidor: la etiqueta nueva es la que él dice', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`PUT /api/seniors/${SENIOR}/primary-caregiver`, 200, { primaryCaregiverId: MARIA.id });
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, {
      caregivers: [
        { ...MARIA, role: 'OWNER' },
        { ...JUAN, role: 'FAMILY' },
      ],
    });

    await act(async () => {
      result.current.asignarPrincipal(MARIA.id);
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      cuidadores: [
        { ...MARIA, role: 'OWNER' },
        { ...JUAN, role: 'FAMILY' },
      ],
      invitaciones: [],
    });
  });

  it('un caregiverId sin vínculo activo: el 404 NOT_FOUND con SU mensaje (RG-2)', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`PUT /api/seniors/${SENIOR}/primary-caregiver`, 404, {
      error: { code: 'NOT_FOUND', message: 'Ese familiar no está vinculado a ese perfil' },
    });

    await act(async () => {
      result.current.asignarPrincipal('sin-vinculo');
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'Ese familiar no está vinculado a ese perfil',
    });
  });
});

describe('desvincular · HU-012', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION] });
  });

  it('el 204 recarga TODO del servidor: el desvinculado desaparece porque el servidor lo dice', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 204, undefined);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [INVITACION] });

    await act(async () => {
      result.current.desvincular(MARIA.id);
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      cuidadores: [JUAN],
      invitaciones: [INVITACION],
    });
  });

  it('el 409 CURRENT_OWNER muestra SU mensaje del contrato (RF-8.4, RF-8.3)', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 409, {
      error: {
        code: 'CURRENT_OWNER',
        message: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
      },
    });

    await act(async () => {
      result.current.desvincular(MARIA.id);
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
    });
  });

  it('sin red en el desvincular: mensaje del transporte y las listas NO cambian (RG-4)', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    memoria.cortar(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`);

    await act(async () => {
      result.current.desvincular(MARIA.id);
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});

describe('un 401 de cualquier acción cierra la sesión (S12)', () => {
  it('el desvincular que se queda sin sesión avisa al navegador', async () => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [MARIA] });
    pasar(`GET /api/seniors/${SENIOR}/invitations`, 200, { invitations: [] });

    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    pasar(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    await act(async () => {
      result.current.desvincular(MARIA.id);
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});
