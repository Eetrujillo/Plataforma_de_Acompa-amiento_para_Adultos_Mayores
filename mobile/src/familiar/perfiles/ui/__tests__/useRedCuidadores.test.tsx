import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRed } from '../../datos/redApi';
import type { CuidadorVinculado } from '../../datos/puertoRed';
import { useRedCuidadores, type PuertosRedCuidadores } from '../useRedCuidadores';

/**
 * El gancho de la red de cuidadores (P8), tras S2 de rol-cuidador (T9): la
 * UI ya no ofrece invitar familiares secundarios, así que el gancho ya no
 * carga ni lista invitaciones y no expone invitar ni revocarInvitacion.
 * Carga la lista de acceso contra el servidor, los errores del sobre suben
 * con SU mensaje (RG-2, incluido el 409 CURRENT_OWNER del desvincular), un
 * 401 avisa al navegador (S12) y toda acción recarga del SERVIDOR — nada se
 * agrega ni se quita a mano. El puerto (PuertoRed) y sus rutas quedan
 * completos: lo que desaparece es la superficie visible, no el contrato.
 */

const SENIOR = '507f1f77bcf86cd799439011';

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
  it('exito con los vinculados en SU orden', async () => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      cuidadores: [JUAN, MARIA],
    });
  });

  it('ya no pide invitaciones al servidor (S2): la carga no hace ningún GET de /invitations', async () => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({ tipo: 'exito', cuidadores: [JUAN] });
    expect(
      memoria.pedidos.some(pedido => pedido.metodo === 'GET' && pedido.url.includes('/invitations')),
    ).toBe(false);
  });

  it('el gancho ya no expone invitar ni revocarInvitacion (S2)', () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));

    const expuestas = result.current as unknown as Record<string, unknown>;
    expect(expuestas.invitar).toBeUndefined();
    expect(expuestas.revocarInvitacion).toBeUndefined();
    expect(typeof result.current.recargar).toBe('function');
    expect(typeof result.current.asignarPrincipal).toBe('function');
    expect(typeof result.current.desvincular).toBe('function');
  });

  it('un 404 del listado muestra SU mensaje y deja UNA salida: recargar (RG-4)', async () => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 404, {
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

    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });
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

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('sin conexión: felicidad del transporte, sin disfraz (RG-4)', async () => {
    memoria.cortar(`GET /api/seniors/${SENIOR}/caregivers`);

    const { result } = renderHook(() => useRedCuidadores(puertos));

    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});

describe('asignar el principal · P8d', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });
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
  });

  it('el 204 recarga TODO del servidor: el desvinculado desaparece porque el servidor lo dice', async () => {
    const { result } = renderHook(() => useRedCuidadores(puertos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    pasar(`DELETE /api/seniors/${SENIOR}/caregivers/${MARIA.id}`, 204, undefined);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });

    await act(async () => {
      result.current.desvincular(MARIA.id);
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      cuidadores: [JUAN],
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
