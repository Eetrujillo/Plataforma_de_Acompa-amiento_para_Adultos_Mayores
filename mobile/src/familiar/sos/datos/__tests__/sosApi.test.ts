import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearSos } from '../sosApi';
import type { AlertaSos } from '../../../../compartido/realtime/puertoRealtime';

/**
 * El adaptador HTTP del centro de alertas (P22 · T2) contra las rutas de
 * `docs/sos-api.md`: la lectura del sobre tal cual (RG-2) y el «Atendida»
 * que viaja SIN cuerpo — la ruta no define ni un campo (S4) —.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const RUTA_LEER = `/api/seniors/${SENIOR}/sos`;
const RUTA_ATENDER = `/api/seniors/${SENIOR}/sos/attend`;

const ALERTA: AlertaSos = {
  id: '6710f2a41b2c3d4e5f607182',
  seniorId: SENIOR,
  status: 'ACTIVE',
  activatedAt: '2025-12-31T23:59:58.000Z',
  reportedAt: '2026-01-01T00:00:00.123Z',
};

const ALERTA_ATENDIDA: AlertaSos = {
  ...ALERTA,
  status: 'ATTENDED',
  attendedBy: '507f1f77bcf86cd799570001',
  attendedAt: '2026-01-01T00:02:10.456Z',
};

let memoria: ReturnType<typeof clienteMemoria>;
let sos: ReturnType<typeof crearSos>;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  sos = crearSos(memoria.cliente);
});

describe('sosApi · leerAbierta (S1)', () => {
  it('GET …/sos con la sesión del cuidador, y el sobre sube tal cual', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: ALERTA });

    await expect(sos.leerAbierta(SENIOR)).resolves.toEqual({ alert: ALERTA });

    const pedido = memoria.pedidos[memoria.pedidos.length - 1];
    expect(pedido?.metodo).toBe('GET');
    expect(pedido?.url).toBe(RUTA_LEER);
    expect(pedido?.sesion).toEqual({ token: 'jwt-cuidador' });
  });

  it('`{ alert: null }` es la respuesta SIN emergencia: un estado normal, no un error', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 200, { alert: null });

    await expect(sos.leerAbierta(SENIOR)).resolves.toEqual({ alert: null });
  });

  it('el `404 SENIOR_NOT_FOUND` uniforme sube con SU mensaje del sobre (RG-2, S5)', async () => {
    memoria.responder(`GET ${RUTA_LEER}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });

    await expect(sos.leerAbierta(SENIOR)).rejects.toMatchObject({
      estado: 404,
      message: 'No encontramos ese perfil.',
    });
  });
});

describe('sosApi · atender (S4)', () => {
  it('POST …/sos/attend SIN cuerpo — ni un campo, el servidor pone quién y cuándo', async () => {
    memoria.responder(`POST ${RUTA_ATENDER}`, 200, { alert: ALERTA_ATENDIDA });

    const sobre = await sos.atender(SENIOR);

    expect(sobre.alert?.status).toBe('ATTENDED');
    const pedido = memoria.pedidos[memoria.pedidos.length - 1];
    expect(pedido?.metodo).toBe('POST');
    expect(pedido?.url).toBe(RUTA_ATENDER);
    expect(pedido?.cuerpo).toBeUndefined();
  });

  it('`{ alert: null }` cuando ya no había nada abierto: mismo `200`, sin conflicto (S2)', async () => {
    memoria.responder(`POST ${RUTA_ATENDER}`, 200, { alert: null });

    await expect(sos.atender(SENIOR)).resolves.toEqual({ alert: null });
  });
});
