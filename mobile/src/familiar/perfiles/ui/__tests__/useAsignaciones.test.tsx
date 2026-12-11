import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearRedCuidadores } from '../../../red/datos/redCuidadoresApi';
import type {
  AsignacionCuidador,
  CuidadorVinculado,
  PuertoRedCuidadores,
} from '../../../red/datos/puertoRedCuidadores';
import { useAsignaciones, type PuertosAsignaciones } from '../useAsignaciones';

/**
 * El gancho de las asignaciones de UN adulto mayor (T7 · S4/S5/S6 del
 * `odd/tasks/rol-cuidador.md`): la carga lee las DOS listas del servidor,
 * los candidatos son los vinculados de mi red que NO están asignados, toda
 * acción recarga del SERVIDOR — nada se agrega ni se quita a mano —, el 409
 * ASSIGNMENT_ALREADY_ACTIVE deja el aviso fijo y reintenta la lectura, el
 * NOT_FOUND es el mensaje genérico de «no está en tu red» y un 401 avisa al
 * navegador (S12).
 */

const SENIOR = '507f1f77bcf86cd799439011';
const ID_JUAN = '507f1f77bcf86cd799439012';
const ID_MARIA = '507f1f77bcf86cd799439013';

const JUAN: CuidadorVinculado = {
  caregiverId: ID_JUAN,
  fullName: 'Juan Cuidador',
  linkedAt: '2026-10-01T10:00:00.000Z',
};

const MARIA: CuidadorVinculado = {
  caregiverId: ID_MARIA,
  fullName: 'María Cuidadora',
  linkedAt: '2026-11-05T20:41:00.000Z',
};

/**
 * El cuerpo del CONTRATO llega con `id` — el proyectado a `caregiverId` es
 * cosa del adaptador HTTP (RG-2): los fixtures de las rutas van en su forma.
 */
function vinculadoEnRed(id: string, vinculado: CuidadorVinculado): unknown {
  return { id, fullName: vinculado.fullName, linkedAt: vinculado.linkedAt };
}

function asignacionDe(cuidador: CuidadorVinculado, trusted: boolean): AsignacionCuidador {
  return {
    seniorId: SENIOR,
    caregiverId: cuidador.caregiverId,
    fullName: cuidador.fullName,
    trusted,
    assignedAt: '2026-11-06T08:00:00.000Z',
  };
}

const ASIGN_JUAN = asignacionDe(JUAN, false);

let memoria: ReturnType<typeof clienteMemoria>;
let alSesionVencida: jest.Mock;
let puertos: PuertosAsignaciones;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-familiar' });
  alSesionVencida = jest.fn();
  puertos = {
    seniorId: SENIOR,
    red: crearRedCuidadores(memoria.cliente),
    alSesionVencida,
  };
});

function pasar(metodoYRuta: string, estado: number, cuerpo: unknown): void {
  memoria.responder(metodoYRuta, estado, cuerpo);
}

function pasarListas(asignaciones: AsignacionCuidador[], vinculados: CuidadorVinculado[]): void {
  pasar(`GET /api/seniors/${SENIOR}/assignments`, 200, { assignments: asignaciones });
  pasar('GET /api/network/caregivers', 200, {
    caregivers: vinculados.map(vinculado => vinculadoEnRed(vinculado.caregiverId, vinculado)),
  });
}

async function asentar(): Promise<void> {
  await act(async () => {
    await new Promise(resuelto => setTimeout(() => resuelto(undefined), 0));
  });
}

describe('la carga lee las DOS listas del servidor', () => {
  it('éxito: asignados en su orden y candidatos = vinculados NO asignados', async () => {
    pasarListas([ASIGN_JUAN], [JUAN, MARIA]);

    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      asignados: [ASIGN_JUAN],
      candidatos: [MARIA],
    });
  });

  it('sin asignaciones y red vacía es un éxito con las dos listas vacías', async () => {
    pasarListas([], []);

    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    expect(result.current.estado).toEqual({ tipo: 'exito', asignados: [], candidatos: [] });
  });

  it('un fallo de la lectura de asignaciones: sin conexión y UNA salida, recargar (RG-4)', async () => {
    memoria.cortar(`GET /api/seniors/${SENIOR}/assignments`);
    pasar('GET /api/network/caregivers', 200, { caregivers: [vinculadoEnRed(ID_JUAN, JUAN)] });

    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });

    pasarListas([ASIGN_JUAN], [JUAN]);
    await act(async () => {
      result.current.recargar();
    });
    expect(result.current.estado).toMatchObject({ tipo: 'exito', asignados: [ASIGN_JUAN] });
  });

  it('un 404 SENIOR_NOT_FOUND del listado sube con SU mensaje del sobre (RG-2)', async () => {
    pasar(`GET /api/seniors/${SENIOR}/assignments`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No tenemos ese perfil vinculado a tu cuenta' },
    });
    pasar('GET /api/network/caregivers', 200, { caregivers: [] });

    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'No tenemos ese perfil vinculado a tu cuenta',
    });
  });

  it('un 401 de la carga avisa al navegador y no dibuja éxito (S12)', async () => {
    pasar(`GET /api/seniors/${SENIOR}/assignments`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    pasar('GET /api/network/caregivers', 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('asignar · S4', () => {
  beforeEach(() => {
    pasarListas([ASIGN_JUAN], [JUAN]);
  });

  it('el 201 recarga TODO del servidor: el asignado sale de los candidatos porque el servidor lo dice', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    pasar(`POST /api/seniors/${SENIOR}/assignments`, 201, {
      assignment: asignacionDe(MARIA, false),
    });
    pasarListas([ASIGN_JUAN, asignacionDe(MARIA, false)], [JUAN, MARIA]);

    await act(async () => {
      result.current.asignar(ID_MARIA);
    });

    const alta = memoria.pedidos.find(p => p.metodo === 'POST' && p.url === `/api/seniors/${SENIOR}/assignments`);
    expect(alta?.cuerpo).toEqual({ caregiverId: ID_MARIA });
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      asignados: [ASIGN_JUAN, asignacionDe(MARIA, false)],
      candidatos: [],
    });
  });

  it('el 409 ASSIGNMENT_ALREADY_ACTIVE deja el aviso fijo y REINTENTA la lectura', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    pasar(`POST /api/seniors/${SENIOR}/assignments`, 409, {
      error: { code: 'ASSIGNMENT_ALREADY_ACTIVE', message: 'La asignación ya está activa' },
    });

    await act(async () => {
      result.current.asignar(ID_JUAN);
    });

    expect(result.current.estado).toMatchObject({ tipo: 'exito', aviso: 'yaActivo' });
    // La lectura se reintentó: dos GET de asignaciones (la carga y el reintento).
    const lecturas = memoria.pedidos.filter(
      p => p.metodo === 'GET' && p.url === `/api/seniors/${SENIOR}/assignments`,
    );
    expect(lecturas.length).toBe(2);
  });

  it('el 404 NOT_FOUND (cuidador fuera de mi red) muestra el mensaje genérico del contrato', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    pasar(`POST /api/seniors/${SENIOR}/assignments`, 404, {
      error: { code: 'NOT_FOUND', message: 'El cuidador no está en tu red' },
    });

    await act(async () => {
      result.current.asignar('cuidador-ajeno');
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'El cuidador no está en tu red.',
    });
  });

  it('sin conexión en el POST: mensaje del transporte y las listas NO cambian (RG-4)', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    memoria.cortar(`POST /api/seniors/${SENIOR}/assignments`);

    await act(async () => {
      result.current.asignar(ID_MARIA);
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });

  it('nunca doble envío: mientras vuela la asignación, el segundo toque queda fuera', async () => {
    let soltar: (() => void) | undefined;
    const redFalsa: PuertoRedCuidadores = {
      ...puertos.red,
      asignarCuidador: jest
        .fn()
        .mockImplementationOnce(
          async () =>
            await new Promise<{ clase: 'EXITO'; datos: AsignacionCuidador }>(resolve => {
              soltar = () => resolve({ clase: 'EXITO', datos: asignacionDe(MARIA, false) });
            }),
        ),
    };
    const puertosFalsos: PuertosAsignaciones = { ...puertos, red: redFalsa };

    const { result: doble } = renderHook(() => useAsignaciones(puertosFalsos));
    await asentar();

    await act(async () => {
      doble.current.asignar(ID_MARIA);
      doble.current.asignar(ID_MARIA);
    });
    expect(redFalsa.asignarCuidador).toHaveBeenCalledTimes(1);

    await act(async () => {
      soltar?.();
    });
  });
});

describe('el interruptor de confianza · S6', () => {
  beforeEach(() => {
    pasarListas([ASIGN_JUAN], [JUAN]);
  });

  it('encender manda el PUT por (cuidador × adulto mayor) y recarga DEL SERVIDOR', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    pasar(`PUT /api/seniors/${SENIOR}/assignments/${ID_JUAN}`, 200, {
      assignment: asignacionDe(JUAN, true),
    });
    pasarListas([asignacionDe(JUAN, true)], [JUAN]);

    await act(async () => {
      result.current.cambiarConfianza(ID_JUAN, true);
    });

    const cambio = memoria.pedidos.find(
      p => p.metodo === 'PUT' && p.url === `/api/seniors/${SENIOR}/assignments/${ID_JUAN}`,
    );
    expect(cambio?.cuerpo).toEqual({ trusted: true });
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      asignados: [asignacionDe(JUAN, true)],
      candidatos: [],
    });
  });

  it('apagar manda el PUT con false: el servidor decide, nada se desaprueba desde acá', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    pasar(`PUT /api/seniors/${SENIOR}/assignments/${ID_JUAN}`, 200, {
      assignment: asignacionDe(JUAN, false),
    });
    pasarListas([asignacionDe(JUAN, false)], [JUAN]);

    await act(async () => {
      result.current.cambiarConfianza(ID_JUAN, false);
    });

    const cambio = memoria.pedidos.find(
      p => p.metodo === 'PUT' && p.url === `/api/seniors/${SENIOR}/assignments/${ID_JUAN}`,
    );
    expect(cambio?.cuerpo).toEqual({ trusted: false });
    expect(result.current.estado).toMatchObject({ tipo: 'exito', asignados: [asignacionDe(JUAN, false)] });
  });

  it('un 401 del interruptor avisa al navegador (S12)', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    pasar(`PUT /api/seniors/${SENIOR}/assignments/${ID_JUAN}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    await act(async () => {
      result.current.cambiarConfianza(ID_JUAN, true);
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});

describe('desasignar · S5', () => {
  beforeEach(() => {
    pasarListas([ASIGN_JUAN, asignacionDe(MARIA, true)], [JUAN, MARIA]);
  });

  it('el 204 recarga TODO del servidor: el desasignado vuelve a estar disponible para asignar', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    pasar(`DELETE /api/seniors/${SENIOR}/assignments/${ID_MARIA}`, 204, undefined);
    pasarListas([ASIGN_JUAN], [JUAN, MARIA]);

    await act(async () => {
      result.current.desasignar(ID_MARIA);
    });

    expect(
      memoria.pedidos.some(p => p.metodo === 'DELETE' && p.url === `/api/seniors/${SENIOR}/assignments/${ID_MARIA}`),
    ).toBe(true);
    expect(result.current.estado).toEqual({
      tipo: 'exito',
      asignados: [ASIGN_JUAN],
      candidatos: [MARIA],
    });
  });

  it('sin conexión en el DELETE: mensaje del transporte y las listas NO cambian (RG-4)', async () => {
    const { result } = renderHook(() => useAsignaciones(puertos));
    await asentar();

    memoria.cortar(`DELETE /api/seniors/${SENIOR}/assignments/${ID_MARIA}`);

    await act(async () => {
      result.current.desasignar(ID_MARIA);
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión' });
  });
});
