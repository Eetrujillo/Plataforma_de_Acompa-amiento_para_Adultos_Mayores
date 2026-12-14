import { clienteMemoria } from '../../../familiar/auth/__tests__/soporte';
import { ErrorDelContrato } from '../../http/errores';
import { crearBitacora } from '../bitacoraApi';
import type { DiaDeBitacora, Nota, SobreDeAvance } from '../puertoBitacora';

/**
 * El contrato `docs/logbook-api.md` es LITERAL: la ruta cuelga del perfil,
 * el `?date` es opcional (sin él el servidor responde el hoy DEL PERFIL), el
 * cuerpo del alta lleva SÓLO `content` y `date` —nunca `createdBy`,
 * `createdAt`, `seniorId` ni `id`— y los sobres suben tal cual (RG-2). Las
 * notas se devuelven en el orden del servidor y el cliente no reordena.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const CUIDADOR = '507f1f77bcf86cd799439012';
const RUTA = `/api/seniors/${SENIOR}/logbook`;
const RUTA_AVANCE = `/api/seniors/${SENIOR}/progress`;

/** Los tres sobres de avance del contrato: las cuatro cifras y el rango del SERVIDOR. */
const SOBRE_AVANCE_DIA: SobreDeAvance = {
  period: 'day',
  from: '2026-03-14',
  to: '2026-03-14',
  summary: { total: 1, completed: 1, expired: 0, pending: 0 },
};
const SOBRE_AVANCE_SEMANA: SobreDeAvance = {
  period: 'week',
  from: '2026-03-09',
  to: '2026-03-15',
  summary: { total: 7, completed: 4, expired: 1, pending: 2 },
};
const SOBRE_AVANCE_MES: SobreDeAvance = {
  period: 'month',
  from: '2026-03-01',
  to: '2026-03-31',
  summary: { total: 20, completed: 12, expired: 3, pending: 5 },
};

function notaDe(id: string, createdAt: string, content: string): Nota {
  return {
    id,
    seniorId: SENIOR,
    date: '2026-03-14',
    content,
    createdBy: CUIDADOR,
    createdAt,
  };
}

const MANANA = notaDe('6710f2a41b2c3d4e5f607182', '2026-03-14T11:00:00.000Z', 'Caminata de la mañana');
const TARDE = notaDe('6710f2a41b2c3d4e5f607183', '2026-03-14T23:00:00.000Z', 'Almuerzo completo');

let memoria: ReturnType<typeof clienteMemoria>;
let bitacora: ReturnType<typeof crearBitacora>;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  bitacora = crearBitacora(memoria.cliente);
});

describe('listarNotas · GET …/logbook', () => {
  it('sin día no manda `?date`: el hoy del perfil lo resuelve el servidor', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [MANANA, TARDE] });

    const sobre = await bitacora.listarNotas(SENIOR);

    expect(memoria.pedidos).toHaveLength(1);
    expect(memoria.pedidos[0]?.metodo).toBe('GET');
    expect(memoria.pedidos[0]?.url).toBe(RUTA);
    expect(memoria.pedidos[0]?.sesion).toEqual({ token: 'jwt-cuidador' });
    expect(sobre.date).toBe('2026-03-14');
  });

  it('con día lo manda como `?date=` y el sobre llega en el orden del servidor', async () => {
    memoria.responder(`GET ${RUTA}?date=2026-03-13`, 200, {
      date: '2026-03-13',
      notes: [TARDE, MANANA],
    });

    const sobre: DiaDeBitacora = await bitacora.listarNotas(SENIOR, '2026-03-13');

    expect(memoria.pedidos[0]?.url).toBe(`${RUTA}?date=2026-03-13`);
    expect(sobre.notes.map(nota => nota.id)).toEqual([TARDE.id, MANANA.id]);
  });

  it('un día sin notas es un 200 con la lista vacía, no un error', async () => {
    memoria.responder(`GET ${RUTA}`, 200, { date: '2026-03-14', notes: [] });

    const sobre = await bitacora.listarNotas(SENIOR);

    expect(sobre.notes).toEqual([]);
  });

  it('el 404 uniforme del slice sube con SU mensaje del sobre (RG-2)', async () => {
    memoria.responder(`GET ${RUTA}`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil.' },
    });

    await expect(bitacora.listarNotas(SENIOR)).rejects.toBeInstanceOf(ErrorDelContrato);
    await expect(bitacora.listarNotas(SENIOR)).rejects.toMatchObject({
      estado: 404,
      codigo: 'SENIOR_NOT_FOUND',
      message: 'No encontramos ese perfil.',
    });
  });
});

describe('leerAvance · GET …/progress (S8)', () => {
  /** El mensaje REAL del contrato para un `period` fuera del enumerado. */
  const MENSAJE_PERIODO = 'El período del avance no es válido: usá day, week o month';

  it('los tres alcances piden `?period=` con el valor del enumerado, nada más', async () => {
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 200, SOBRE_AVANCE_DIA);
    memoria.responder(`GET ${RUTA_AVANCE}?period=week`, 200, SOBRE_AVANCE_SEMANA);
    memoria.responder(`GET ${RUTA_AVANCE}?period=month`, 200, SOBRE_AVANCE_MES);

    await bitacora.leerAvance(SENIOR, 'day');
    await bitacora.leerAvance(SENIOR, 'week');
    await bitacora.leerAvance(SENIOR, 'month');

    expect(memoria.pedidos.map(pedido => pedido.url)).toEqual([
      `${RUTA_AVANCE}?period=day`,
      `${RUTA_AVANCE}?period=week`,
      `${RUTA_AVANCE}?period=month`,
    ]);
  });

  it('con día agrega `&date=` al `period`: el rango lo sigue decidiendo el servidor', async () => {
    memoria.responder(`GET ${RUTA_AVANCE}?period=week&date=2026-03-14`, 200, SOBRE_AVANCE_SEMANA);

    await bitacora.leerAvance(SENIOR, 'week', '2026-03-14');

    expect(memoria.pedidos[0]?.url).toBe(`${RUTA_AVANCE}?period=week&date=2026-03-14`);
  });

  it('sin día NO manda `date`: el hoy del perfil lo resuelve el servidor', async () => {
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 200, SOBRE_AVANCE_DIA);

    await bitacora.leerAvance(SENIOR, 'day');

    expect(memoria.pedidos[0]?.url).toBe(`${RUTA_AVANCE}?period=day`);
    expect(memoria.pedidos[0]?.url).not.toContain('date=');
  });

  it('el sobre sube TAL CUAL: el cliente no recalcula ninguna cifra ni el rango', async () => {
    // Cifras deliberadamente «inconsistentes» con el invariante: si el
    // cliente derivara `pending`, este sobre llegaría distinto y el test
    // lo vería. Muestra que lo que vuelve del servidor es lo que se usa.
    const raro: SobreDeAvance = {
      period: 'day',
      from: '2026-03-14',
      to: '2026-03-14',
      summary: { total: 10, completed: 4, expired: 1, pending: 2 },
    };
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 200, raro);

    const sobre = await bitacora.leerAvance(SENIOR, 'day');

    expect(sobre).toEqual(raro);
    expect(sobre.summary).toEqual({ total: 10, completed: 4, expired: 1, pending: 2 });
  });

  it('el 400 INVALID_PERIOD sube como ErrorDelContrato con SU mensaje y su campo (RG-2)', async () => {
    memoria.responder(`GET ${RUTA_AVANCE}?period=day`, 400, {
      error: {
        code: 'INVALID_PERIOD',
        message: MENSAJE_PERIODO,
        details: { field: 'period' },
      },
    });

    await expect(bitacora.leerAvance(SENIOR, 'day')).rejects.toBeInstanceOf(ErrorDelContrato);
    await expect(bitacora.leerAvance(SENIOR, 'day')).rejects.toMatchObject({
      estado: 400,
      codigo: 'INVALID_PERIOD',
      campo: 'period',
      message: MENSAJE_PERIODO,
    });
  });
});

describe('crearNota · POST …/logbook', () => {
  it('manda SÓLO el contenido: el autor y la hora los pone el servidor', async () => {
    memoria.responder(`POST ${RUTA}`, 201, { note: MANANA });

    await bitacora.crearNota(SENIOR, { content: 'Caminata de la mañana' });

    expect(memoria.pedidos[0]?.metodo).toBe('POST');
    expect(memoria.pedidos[0]?.url).toBe(RUTA);
    expect(memoria.pedidos[0]?.cuerpo).toEqual({ content: 'Caminata de la mañana' });
  });

  it('con día, el cuerpo lleva `content` y `date` y nada más', async () => {
    memoria.responder(`POST ${RUTA}`, 201, { note: { ...MANANA, date: '2026-03-13' } });

    const sobre = await bitacora.crearNota(SENIOR, { content: 'Ayer caminó', date: '2026-03-13' });

    expect(memoria.pedidos[0]?.cuerpo).toEqual({ content: 'Ayer caminó', date: '2026-03-13' });
    expect(sobre.note.date).toBe('2026-03-13');
  });

  it('el 400 del contenido sube con su código y su campo', async () => {
    memoria.responder(`POST ${RUTA}`, 400, {
      error: {
        code: 'INVALID_NOTE',
        message: 'La nota tiene que tener entre 1 y 1000 caracteres.',
        details: { field: 'content' },
      },
    });

    await expect(bitacora.crearNota(SENIOR, { content: 'x' })).rejects.toMatchObject({
      estado: 400,
      codigo: 'INVALID_NOTE',
      campo: 'content',
      message: 'La nota tiene que tener entre 1 y 1000 caracteres.',
    });
  });

  it('dos envíos iguales son dos notas: no hay deduplicación en el cliente', async () => {
    memoria.responder(`POST ${RUTA}`, 201, { note: MANANA });

    await bitacora.crearNota(SENIOR, { content: 'Caminata de la mañana' });
    await bitacora.crearNota(SENIOR, { content: 'Caminata de la mañana' });

    expect(memoria.pedidos).toHaveLength(2);
  });
});
