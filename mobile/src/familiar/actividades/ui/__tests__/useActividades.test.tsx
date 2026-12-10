import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearActividades } from '../../datos/actividadesApi';
import type { Actividad, PuertoActividades } from '../../datos/puertoActividades';
import { useActividades, type PuertosActividades } from '../useActividades';

/**
 * El gancho del listado del día (P18 + P17): TODO lo que se muestra lo
 * contesta el servidor — la rutina de un día local llega tal cual (`date`
 * del sobre, actividades en SU orden) y ninguna acción agrega ni quita nada
 * a mano. El retiro es la CONFIRMACIÓN del panel (HU-016): 204 y luego
 * recarga DEL SERVIDOR con el aviso del retiro suave; los errores suben con
 * SU mensaje (RG-2) y un 401 avisa al navegador (S12).
 */

const SENIOR = '507f1f77bcf86cd799439011';

function actividad(id: string, scheduledAt: string): Actividad {
  return {
    id,
    seniorId: SENIOR,
    title: 'Caminata matutina',
    scheduledAt,
    timezone: 'America/Bogota',
    status: 'APPROVED',
    createdBy: '507f1f77bcf86cd799439012',
    createdAt: '2026-11-05T20:41:00.000Z',
    updatedAt: '2026-11-07T09:12:00.000Z',
    approvedBy: '507f1f77bcf86cd799439011',
    approvedAt: '2026-11-07T09:12:00.000Z',
  };
}

const UNO = actividad('6710f2a41b2c3d4e5f607182', '2026-03-14T13:30:00.000Z');
const DOS = actividad('6710f2a41b2c3d4e5f607183', '2026-03-14T15:30:00.000Z');

/** La ocurrencia POR APROBAR (P19): los nueve campos, sin marcas de decisión. */
const UNO_POR_APROBAR: Actividad = {
  id: UNO.id,
  seniorId: SENIOR,
  title: UNO.title,
  scheduledAt: UNO.scheduledAt,
  timezone: UNO.timezone,
  status: 'PENDING_APPROVAL',
  createdBy: UNO.createdBy,
  createdAt: UNO.createdAt,
  updatedAt: '2026-11-05T20:41:00.000Z',
};
/** La MISMA ocurrencia decidida: el sobre aditivo suma `approvedBy`/`approvedAt`. */
const UNO_APROBADA: Actividad = {
  ...UNO_POR_APROBAR,
  status: 'APPROVED',
  approvedBy: '507f1f77bcf86cd799439012',
  approvedAt: '2026-11-07T09:12:00.000Z',
  updatedAt: '2026-11-07T09:12:00.000Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosActividades;
let actividades: PuertoActividades;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alSesionVencida = jest.fn();
  actividades = crearActividades(memoria.cliente);
  puertos = { seniorId: SENIOR, actividades, alSesionVencida };
});

async function montar() {
  const { result } = renderHook(() => useActividades(puertos));
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
  return result;
}

function pedidosDe(metodo: string, metodoDeUrl: string): number {
  return memoria.pedidos.filter(pedido => pedido.metodo === metodo && pedido.url === metodoDeUrl).length;
}

describe('la carga inicial lee la rutina DEL SERVIDOR', () => {
  it('éxito con la date y las actividades del sobre, en SU orden', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO, DOS],
    });

    const result = await montar();

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      fecha: '2026-03-14',
      actividades: [UNO, DOS],
    });
    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: `/api/seniors/${SENIOR}/activities`,
      sesion: { token: 'jwt-cuidador' },
    });
  });

  it('un día sin rutina es éxito con []: el buen día no es un error (RG-4)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [],
    });

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'exito', fecha: '2026-03-14', actividades: [] });
  });

  it('un 404 SENIOR_NOT_FOUND muestra SU mensaje y deja UNA salida: recargar (RG-4)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    let result = await montar();
    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No encontramos ese perfil',
    });

    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO],
    });
    await act(async () => {
      result.current.recargar();
    });
    expect(result.current.estado).toMatchObject({ tipo: 'exito', actividades: [UNO] });
  });

  it('un 401 de la carga avisa al navegador y no dibuja éxito (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('sin conexión: felicidad del transporte, sin disfraz (RG-4)', async () => {
    memoria.cortar(`GET /api/seniors/${SENIOR}/activities`);

    const result = await montar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});

describe('retirar · 204 idempotente (P18 · HU-016)', () => {
  beforeEach(() => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO],
    });
  });

  it('el 204 recarga la rutina DEL SERVIDOR y deja el aviso del retiro suave', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${UNO.id}`, 204, undefined);
    // La rutina recargada ya no trae la retirada: la verdad es del servidor.
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [],
    });

    const result = await montar();
    await act(async () => {
      result.current.retirar(UNO.id);
    });

    expect(pedidosDe('DELETE', `/api/seniors/${SENIOR}/activities/${UNO.id}`)).toBe(1);
    expect(pedidosDe('GET', `/api/seniors/${SENIOR}/activities`)).toBe(2);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      fecha: '2026-03-14',
      actividades: [],
      aviso: 'actividadRetirada',
    });
  });

  it('un 404 ACTIVITY_NOT_FOUND muestra SU mensaje y NO cambia la lista', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${UNO.id}`, 404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe' },
    });

    const result = await montar();
    await act(async () => {
      result.current.retirar(UNO.id);
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La actividad no existe',
    });
  });

  it('un 401 del retiro avisa al navegador (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${UNO.id}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const result = await montar();
    await act(async () => {
      result.current.retirar(UNO.id);
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('mientras el retiro vuela, un segundo toque queda fuera', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${UNO.id}`, 204, undefined);
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [],
    });

    let result = await montar();
    const primera = act(async () => {
      result.current.retirar(UNO.id);
    });
    await act(async () => {
      result.current.retirar(UNO.id);
    });
    await primera;

    expect(pedidosDe('DELETE', `/api/seniors/${SENIOR}/activities/${UNO.id}`)).toBe(1);
  });
});

describe('decidir · una ocurrencia y el estado DEL SERVIDOR (P19 · HU-017)', () => {
  it('tras el 200 la rutina se RELEE del servidor: sólo esa ocurrencia cambió de chip (S3)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO_POR_APROBAR, DOS],
    });
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${UNO.id}/approval`, 200, {
      activity: UNO_APROBADA,
    });
    // La verdad NUEVA es la del servidor: el cliente no parchea la fila.
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO_APROBADA, DOS],
    });

    const result = await montar();
    await act(async () => {
      result.current.decidir(UNO.id, 'APPROVED');
    });

    expect(pedidosDe('PUT', `/api/seniors/${SENIOR}/activities/${UNO.id}/approval`)).toBe(1);
    const put = memoria.pedidos.find(pedido => pedido.metodo === 'PUT');
    expect(put?.cuerpo).toEqual({ decision: 'APPROVED' });
    expect(pedidosDe('GET', `/api/seniors/${SENIOR}/activities`)).toBe(2);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      fecha: '2026-03-14',
      actividades: [UNO_APROBADA, DOS],
    });
  });

  it('el 409 ACTIVITY_ALREADY_DECIDED llega con SU mensaje del sobre y NO relee (S5 · RG-2)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO_POR_APROBAR, DOS],
    });
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${UNO.id}/approval`, 409, {
      error: {
        code: 'ACTIVITY_ALREADY_DECIDED',
        message: 'La actividad ya fue decidida; el camino de vuelta es reasignar al cuidador de confianza',
      },
    });

    const result = await montar();
    await act(async () => {
      result.current.decidir(UNO.id, 'REJECTED');
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La actividad ya fue decidida; el camino de vuelta es reasignar al cuidador de confianza',
    });
    expect(pedidosDe('GET', `/api/seniors/${SENIOR}/activities`)).toBe(1);
  });

  it('el 404 ACTIVITY_NOT_FOUND llega con SU mensaje del sobre (S6 · RG-2)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [UNO_POR_APROBAR, DOS],
    });
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${UNO.id}/approval`, 404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe' },
    });

    const result = await montar();
    await act(async () => {
      result.current.decidir(UNO.id, 'APPROVED');
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La actividad no existe',
    });
  });
});
