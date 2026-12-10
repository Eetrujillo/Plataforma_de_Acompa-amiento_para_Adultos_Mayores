import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearPerfiles } from '../../datos/perfilesApi';
import { crearRed } from '../../datos/redApi';
import type { PerfilSenior } from '../../datos/puertoPerfiles';
import type { CuidadorVinculado } from '../../datos/puertoRed';
import {
  useDesvinculacionDispositivo,
  type PuertosDesvinculacion,
} from '../useDesvinculacionDispositivo';

/**
 * El gancho del P9 (pantallas-front §3 P9, HU-012): la carga inicial lee el
 * perfil y la red DEL SERVIDOR, el DELETE /:id/device sale confirmado (RF-9.1)
 * y, tras el 204, el perfil se RELEE del servidor y se avisa al flujo (RF-9.2);
 * el 409 CURRENT_OWNER muestra SU mensaje y deja listas las alternativas para
 * transferir la etiqueta con el puerto de P8 (RF-9.3). Un 401 avisa al
 * navegador (S12); el mensaje del sobre nunca se re-escribe (RG-2).
 */

const SENIOR = '507f1f77bcf86cd799439011';

const ROSA: PerfilSenior = {
  id: SENIOR,
  fullName: 'Rosa Pérez',
  timezone: 'America/Bogota',
  linkStatus: 'LINKED',
  createdAt: '2026-11-05T20:41:00.000Z',
};

const ROSA_PENDIENTE: PerfilSenior = { ...ROSA, linkStatus: 'PENDING' };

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
let alDesvinculacionExitosa: jest.Mock;
let puertos: PuertosDesvinculacion;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  alDesvinculacionExitosa = jest.fn();
  puertos = {
    seniorId: SENIOR,
    perfiles: crearPerfiles(memoria.cliente),
    red: crearRed(memoria.cliente),
    alSesionVencida,
    alDesvinculacionExitosa,
  };
});

function pasar(metodoYRuta: string, estado: number, cuerpo: unknown): void {
  memoria.responder(metodoYRuta, estado, cuerpo);
}

// Renderiza el gancho contra el doble del transporte y deja pasar la carga inicial.
async function montado(): Promise<{
  result: { current: ReturnType<typeof useDesvinculacionDispositivo> };
}> {
  const hook = renderHook(() => useDesvinculacionDispositivo(puertos));
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
  return { result: hook.result };
}

describe('la carga inicial lee TODO del servidor', () => {
  it('exito con el perfil y la red en el orden de cada listado (S1)', async () => {
    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });

    const { result } = await montado();

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      contexto: { senior: ROSA, cuidadores: [JUAN, MARIA] },
    });
  });

  it('pide con el Bearer de la sesión a las dos rutas del contrato', async () => {
    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });

    await montado();

    expect(memoria.pedidos.every(pedido => pedido.sesion?.token === 'jwt-cuidador')).toBe(true);
    expect(memoria.pedidos.map(pedido => pedido.url)).toEqual([
      `/api/seniors/${SENIOR}`,
      `/api/seniors/${SENIOR}/caregivers`,
    ]);
  });

  it('un 404 SENIOR_NOT_FOUND muestra SU mensaje y UNA sola salida (RG-2, RG-4)', async () => {
    pasar(`GET /api/seniors/${SENIOR}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    const { result } = await montado();

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No encontramos ese perfil',
      origen: 'carga',
    });

    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN] });
    await act(async () => {
      result.current.reintentar();
    });
    expect(result.current.estado).toMatchObject({ tipo: 'exito' });
  });

  it('un 401 de la carga avisa al navegador y no dibuja éxito (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    pasar(`GET /api/seniors/${SENIOR}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { result } = await montado();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('sin conexión: mensaje del transporte, sin disfraz de contrato (RG-4)', async () => {
    memoria.cortar(`GET /api/seniors/${SENIOR}/caregivers`);
    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA);

    const { result } = await montado();

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'sin conexión',
      origen: 'carga',
    });
  });
});

describe('desvincular · DELETE /api/seniors/:id/device (P9a, RF-9.1) y P9b (RF-9.2)', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });
  });

  it('confirmado va el DELETE con su id y, tras el 204, el perfil se relee DEL SERVIDOR y avisa al flujo', async () => {
    const { result } = await montado();

    pasar(`DELETE /api/seniors/${SENIOR}/device`, 204, undefined);
    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA_PENDIENTE);

    await act(async () => {
      result.current.desvincular();
    });

    const borra = memoria.pedidos.find(pedido => pedido.metodo === 'DELETE');
    expect(borra).toMatchObject({ metodo: 'DELETE', url: `/api/seniors/${SENIOR}/device` });
    const releido = memoria.pedidos.filter(
      pedido => pedido.metodo === 'GET' && pedido.url === `/api/seniors/${SENIOR}`,
    );
    expect(releido).toHaveLength(2);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      contexto: { senior: ROSA_PENDIENTE, cuidadores: [JUAN, MARIA] },
    });
    expect(alDesvinculacionExitosa).toHaveBeenCalledTimes(1);
  });

  it('un 404 SENIOR_NOT_FOUND del DELETE sube con SU mensaje (RG-2) y NO avisa al flujo', async () => {
    const { result } = await montado();

    pasar(`DELETE /api/seniors/${SENIOR}/device`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    await act(async () => {
      result.current.desvincular();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No encontramos ese perfil',
      origen: 'desv',
    });
    expect(alDesvinculacionExitosa).not.toHaveBeenCalled();
  });

  it('sin red en el DELETE: mensaje del transporte y sin aviso al flujo (RG-4)', async () => {
    const { result } = await montado();

    memoria.cortar(`DELETE /api/seniors/${SENIOR}/device`);

    await act(async () => {
      result.current.desvincular();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'sin conexión',
      origen: 'desv',
    });
    expect(alDesvinculacionExitosa).not.toHaveBeenCalled();
  });

  it('nunca doble DELETE: mientras vuela, el segundo toque queda fuera (RF-9.1)', async () => {
    await montado();

    let soltar: (() => void) | undefined;
    const redFalsa = {
      ...puertos.red,
      desvincularDispositivo: jest.fn().mockImplementationOnce(
        () =>
          new Promise<void>(resolve => {
            soltar = () => resolve();
          }),
      ),
    };
    const puertosFalsos: PuertosDesvinculacion = {
      seniorId: SENIOR,
      perfiles: puertos.perfiles,
      red: redFalsa,
      alSesionVencida,
      alDesvinculacionExitosa,
    };

    const { result: doble } = renderHook(() => useDesvinculacionDispositivo(puertosFalsos));
    await act(async () => {
      await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
    });

    await act(async () => {
      doble.current.desvincular();
      doble.current.desvincular();
    });
    expect(redFalsa.desvincularDispositivo).toHaveBeenCalledTimes(1);

    await act(async () => {
      soltar?.();
    });
  });
});

describe('el 409 CURRENT_OWNER del DELETE (P9c, RF-9.3)', () => {
  beforeEach(() => {
    pasar(`GET /api/seniors/${SENIOR}`, 200, ROSA);
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, { caregivers: [JUAN, MARIA] });
  });

  it('muestra SU mensaje del sobre y deja listas las alternativas (los no OWNER) para transferir', async () => {
    const { result } = await montado();

    pasar(`DELETE /api/seniors/${SENIOR}/device`, 409, {
      error: {
        code: 'CURRENT_OWNER',
        message: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
      },
    });

    await act(async () => {
      result.current.desvincular();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
      origen: 'desv',
      transferencia: {
        mensaje: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
        alternativas: [MARIA],
      },
    });
  });

  it('la transferencia es el PUT del puerto de P8 (RF-8.4/P8d) y deja disponible el reintento', async () => {
    const { result } = await montado();

    pasar(`DELETE /api/seniors/${SENIOR}/device`, 409, {
      error: {
        code: 'CURRENT_OWNER',
        message: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
      },
    });
    await act(async () => {
      result.current.desvincular();
    });

    pasar(`PUT /api/seniors/${SENIOR}/primary-caregiver`, 200, { primaryCaregiverId: MARIA.id });
    pasar(`GET /api/seniors/${SENIOR}/caregivers`, 200, {
      caregivers: [
        { ...MARIA, role: 'OWNER' },
        { ...JUAN, role: 'FAMILY' },
      ],
    });

    await act(async () => {
      result.current.transferirA(MARIA.id);
    });

    const puesto = memoria.pedidos.find(
      pedido => pedido.metodo === 'PUT' && pedido.url === `/api/seniors/${SENIOR}/primary-caregiver`,
    );
    expect(puesto).toMatchObject({ metodo: 'PUT', cuerpo: { caregiverId: MARIA.id } });
    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
      origen: 'desv',
      transferencia: {
        mensaje: 'Ese familiar es el cuidador principal: transfiere la etiqueta antes de desvincular',
        alternativas: [{ ...JUAN, role: 'FAMILY' }],
        transferidaA: MARIA.id,
      },
    });
  });

  it('fuera del bloque del 409 no hay PUT: la transferencia no existe sin etiqueta por mover (RF-9.3)', async () => {
    const { result } = await montado();

    await act(async () => {
      result.current.transferirA(MARIA.id);
    });

    expect(
      memoria.pedidos.some(
        pedido => pedido.metodo === 'PUT' && pedido.url === `/api/seniors/${SENIOR}/primary-caregiver`,
      ),
    ).toBe(false);
  });
});
