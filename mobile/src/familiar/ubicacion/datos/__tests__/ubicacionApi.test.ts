import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearUbicacion } from '../ubicacionApi';
import type { DiaDeUbicacion, PuntoDeUbicacion } from '../puertoUbicacion';

/**
 * El contrato `docs/location-api.md` (HU-027, lectura en producción) es
 * LITERAL: la ruta cuelga del perfil, el `?date` es OPCIONAL (sin él el
 * servidor responde el hoy DEL PERFIL, su zona) y el sobre `{ date, points }`
 * sube TAL CUAL (RG-2). Los puntos llegan ASCENDENTES por `capturedAt` y el
 * cliente no reordena: el orden lo decide el servidor, y la pantalla toma el
 * ÚLTIMO del arreglo tal como vino.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const RUTA = `/api/seniors/${SENIOR}/location`;

function puntoDe(id: string, capturedAt: string, lat: number, lng: number): PuntoDeUbicacion {
  return {
    id,
    seniorId: SENIOR,
    lat,
    lng,
    capturedAt,
    recordedAt: '2026-03-14T13:00:07.456Z',
  };
}

const MANANA = puntoDe('6710f2a41b2c3d4e5f607182', '2026-03-14T13:00:00.000Z', 4.711, -74.0721);
const TARDE = puntoDe('6710f2a41b2c3d4e5f607183', '2026-03-14T15:00:00.000Z', 4.712, -74.0731);
const CON_PRECISION: PuntoDeUbicacion = { ...MANANA, accuracy: 8 };

let memoria: ReturnType<typeof clienteMemoria>;
let ubicacion: ReturnType<typeof crearUbicacion>;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  ubicacion = crearUbicacion(memoria.cliente);
});

describe('leerPuntos · GET …/location', () => {
  it('sin día no manda `?date`: el hoy del perfil lo resuelve el servidor', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', points: [MANANA, TARDE] });

    const sobre = await ubicacion.leerPuntos(SENIOR);

    expect(memoria.pedidos).toHaveLength(1);
    expect(memoria.pedidos[0]?.metodo).toBe('GET');
    expect(memoria.pedidos[0]?.url).toBe(RUTA);
    expect(memoria.pedidos[0]?.sesion).toEqual({ token: 'jwt-cuidador' });
    expect(sobre.date).toBe('2026-03-14');
  });

  it('con día lo manda como `?date=YYYY-MM-DD` y nada más', async () => {
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, { date: '2026-03-13', points: [] });

    const sobre = await ubicacion.leerPuntos(SENIOR, '2026-03-13');

    expect(memoria.pedidos[0]?.url).toBe(`${RUTA}?date=2026-03-13`);
    expect(sobre).toEqual({ date: '2026-03-13', points: [] });
  });

  it('el sobre sube TAL CUAL: los siete campos y la `accuracy` que existió (RG-2)', async () => {
    memoria.responder(`GET ${RUTA}`, 200, {
      date: '2026-03-14',
      points: [CON_PRECISION, { ...TARDE, accuracy: undefined }],
    });

    const sobre = await ubicacion.leerPuntos(SENIOR);

    expect(sobre.points).toHaveLength(2);
    expect(sobre.points[0]).toEqual(CON_PRECISION);
    expect(sobre.points[1]).toEqual({ ...TARDE, accuracy: undefined });
  });

  it('el cliente NO reordena: los puntos vuelven en el orden del servidor', async () => {
    // El contrato promete ASCENDENTE por `capturedAt`; el cliente no lo
    // verifica ni lo corrige. Si el servidor mandara el último primero, la
    // pantalla vería eso: el cliente no recalcula (RG-2).
    const sobreDelServidor: DiaDeUbicacion = { date: '2026-03-14', points: [TARDE, MANANA] };
    memoria.responder(`GET ${RUTA}`, 200, sobreDelServidor);

    const sobre = await ubicacion.leerPuntos(SENIOR);

    expect(sobre.points).toEqual([TARDE, MANANA]);
  });

  it('un 404 del sobre llega como ErrorDelContrato con SU mensaje y SU código', async () => {
    memoria.responder(`GET ${RUTA}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });

    const fallo = ubicacion.leerPuntos(SENIOR);

    await expect(fallo).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'SENIOR_NOT_FOUND',
      message: 'No encontramos ese perfil.',
    });
  });

  it('sin red el rechazo es ErrorSinConexion, no un texto inventado', async () => {
    memoria.cortar(`GET ${RUTA}`);

    const fallo = ubicacion.leerPuntos(SENIOR);

    await expect(fallo).rejects.toMatchObject({ name: 'ErrorSinConexion' });
  });
});
