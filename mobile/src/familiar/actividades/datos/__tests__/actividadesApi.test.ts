import { clienteMemoria } from '../../../auth/__tests__/soporte';
import type {
  Actividad,
  RutinaDelDia,
  SobreDeActividad,
  SobreDeDecision,
} from '../puertoActividades';
import { crearActividades } from '../actividadesApi';

/**
 * El contrato `docs/activities-api.md` es LITERAL: rutas, cuerpos, sobres y
 * códigos suben tal cual (RG-2 — nada se re-escribe ni se interpreta). El
 * cliente manda hora de PARED sin zona (RG-5: la zona la resuelve el
 * servidor con la del perfil); `warnings` es SIEMPRE un arreglo del sobre;
 * el retiro responde `204` sin cuerpo y el reintento es otro `204`.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const ACTIVIDAD = '6710f2a41b2c3d4e5f607182';

function actividadDe(sigla: string, scheduledAt: string): Actividad {
  return {
    id: sigla,
    seniorId: SENIOR,
    title: 'Caminata matutina',
    scheduledAt,
    timezone: 'America/Bogota',
    status: 'PENDING_APPROVAL',
    createdBy: '507f1f77bcf86cd799439012',
    createdAt: '2026-11-05T20:41:00.000Z',
    updatedAt: '2026-11-05T20:41:00.000Z',
  };
}

const ACT_UNA = actividadDe('6710f2a41b2c3d4e5f607182', '2026-03-14T13:30:00.000Z');
const ACT_DOS = actividadDe('6710f2a41b2c3d4e5f607183', '2026-03-16T13:30:00.000Z');

let memoria: ReturnType<typeof clienteMemoria>;
let actividades: ReturnType<typeof crearActividades>;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  actividades = crearActividades(memoria.cliente);
});

describe('listarRutina · GET /api/seniors/:id/activities (HU-018)', () => {
  it('pide SIN ?date: el hoy del perfil lo dice el servidor; el sobre viaja tal cual', async () => {
    const rutina: RutinaDelDia = { date: '2026-03-14', activities: [ACT_UNA] };
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, rutina);

    const respuesta = await actividades.listarRutina(SENIOR);

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'GET',
      url: `/api/seniors/${SENIOR}/activities`,
      sesion: { token: 'jwt-cuidador' },
    });
    expect(respuesta).toEqual({ date: '2026-03-14', activities: [ACT_UNA] });
  });

  it('un día sin rutina es 200 con activities []; NUNCA un 404 (no hay día malo)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 200, {
      date: '2026-03-14',
      activities: [],
    });

    const respuesta = await actividades.listarRutina(SENIOR);

    expect(respuesta).toEqual({ date: '2026-03-14', activities: [] });
  });

  it('el 404 SENIOR_NOT_FOUND es el UNIFORME del slice, con SU mensaje (RG-2)', async () => {
    memoria.responder(`GET /api/seniors/${SENIOR}/activities`, 404, {
      error: { code: 'SENIOR_NOT_FOUND', message: 'No encontramos ese perfil' },
    });

    await expect(actividades.listarRutina(SENIOR)).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 404,
      codigo: 'SENIOR_NOT_FOUND',
      message: 'No encontramos ese perfil',
    });
  });
});

describe('crear · POST /api/seniors/:id/activities (P17a · HU-013 + HU-014)', () => {
  it('manda la hora de pared SIN zona, tal como la escribió el formulario', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: ACT_UNA,
      warnings: [],
    });

    await actividades.crear(SENIOR, { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30' });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: `/api/seniors/${SENIOR}/activities`,
      cuerpo: { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30' },
    });
  });

  it('el 201 de una sola vez es el sobre { activity, warnings: [] } y sin occurrences', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: ACT_UNA,
      warnings: [],
    });

    async function una(): Promise<SobreDeActividad> {
      return actividades.crear(SENIOR, {
        title: 'Caminata matutina',
        localDateTime: '2026-03-14T08:30',
      });
    }

    const sobre = await una();
    expect(sobre).toEqual({ activity: ACT_UNA, warnings: [] });
    expect('occurrences' in sobre).toBe(false);
  });

  it('la fecha pasada es 201 con SCHEDULED_IN_PAST: aviso tal cual, NADA se re-escribe (RG-2)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: { ...ACT_UNA, scheduledAt: '2025-01-02T13:30:00.000Z' },
      warnings: [{ code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' }],
    });

    const sobre = await actividades.crear(SENIOR, {
      title: 'Caminata matutina',
      localDateTime: '2025-01-02T08:30',
    });

    expect(sobre.warnings).toEqual([
      { code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' },
    ]);
  });

  it('la serie va con repeat tal como lo normalizó el dominio (WEEKLY con tope)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: ACT_UNA,
      occurrences: [ACT_UNA, ACT_DOS],
      warnings: [],
    });

    await actividades.crear(SENIOR, {
      title: 'Caminata matutina',
      localDateTime: '2026-03-16T08:30',
      repeat: { type: 'WEEKLY', daysOfWeek: [1, 3, 5], maxOccurrences: 3 },
    });

    expect(memoria.pedidos[0]).toMatchObject({
      cuerpo: {
        title: 'Caminata matutina',
        localDateTime: '2026-03-16T08:30',
        repeat: { type: 'WEEKLY', daysOfWeek: [1, 3, 5], maxOccurrences: 3 },
      },
    });
  });

  it('DAILY con fecha fin comparte la forma del contrato', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: ACT_UNA,
      occurrences: [ACT_UNA],
      warnings: [],
    });

    await actividades.crear(SENIOR, {
      title: 'Fisioterapia',
      localDateTime: '2026-03-16T09:00',
      repeat: { type: 'DAILY', endsAt: '2026-03-20' },
    });

    expect(memoria.pedidos[0]).toMatchObject({
      cuerpo: { repeat: { type: 'DAILY', endsAt: '2026-03-20' } },
    });
  });

  it('el sobre de serie trae las occurrences en orden, tal como las expandió el servidor', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: ACT_UNA,
      occurrences: [ACT_UNA, { ...ACT_DOS, scheduledAt: '2026-03-18T13:30:00.000Z' }],
      warnings: [],
    });

    const sobre = await actividades.crear(SENIOR, {
      title: 'Caminata matutina',
      localDateTime: '2026-03-16T08:30',
      repeat: { type: 'WEEKLY', daysOfWeek: [1, 3], maxOccurrences: 2 },
    });

    expect(sobre.activity).toEqual(ACT_UNA);
    expect(sobre.occurrences).toHaveLength(2);
  });

  it('los 400 llevan SU código, SU mensaje y SU campo (RG-2, nada reinterpretado)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 400, {
      error: {
        code: 'INVALID_TITLE',
        message: 'El título debe tener entre 1 y 60 caracteres',
        details: { field: 'title' },
      },
    });

    await expect(
      actividades.crear(SENIOR, { title: '   ', localDateTime: '2026-03-14T08:30' }),
    ).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 400,
      codigo: 'INVALID_TITLE',
      message: 'El título debe tener entre 1 y 60 caracteres',
      campo: 'title',
    });
  });

  it('INVALID_REPEAT señala repeat; INVALID_SCHEDULED_AT señala localDateTime', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 400, {
      error: {
        code: 'INVALID_REPEAT',
        message: 'La repetición no es válida: revisá el tipo, los días de la semana y el fin de la serie',
        details: { field: 'repeat' },
      },
    });

    await expect(
      actividades.crear(SENIOR, {
        title: 'Sin fin',
        localDateTime: '2026-03-14T08:30',
        repeat: { type: 'DAILY' },
      }),
    ).rejects.toMatchObject({ codigo: 'INVALID_REPEAT', campo: 'repeat' });

    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 400, {
      error: {
        code: 'INVALID_SCHEDULED_AT',
        message: 'La fecha y hora agendadas no son válidas: usá el formato AAAA-MM-DDTHH:mm',
        details: { field: 'localDateTime' },
      },
    });

    await expect(
      actividades.crear(SENIOR, { title: 'Con zona', localDateTime: '2026-03-14T08:30Z' }),
    ).rejects.toMatchObject({ codigo: 'INVALID_SCHEDULED_AT', campo: 'localDateTime' });
  });

  it('un 401 de sesión vencida sube con SU código (S12 del navegador)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });

    await expect(
      actividades.crear(SENIOR, { title: 'Caminata', localDateTime: '2026-03-14T08:30' }),
    ).rejects.toMatchObject({ estado: 401, codigo: 'UNAUTHORIZED' });
  });
});

describe('editar · PATCH /api/seniors/:id/activities/:activityId (P17b · HU-015)', () => {
  it('manda SÓLO los campos del parche, como cuerpo parcial del contrato', async () => {
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 200, {
      activity: ACT_UNA,
      occurrences: [ACT_UNA],
      warnings: [],
    });

    await actividades.editar(SENIOR, ACTIVIDAD, { title: 'Caminata con bastón' });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'PATCH',
      url: `/api/seniors/${SENIOR}/activities/${ACTIVIDAD}`,
      cuerpo: { title: 'Caminata con bastón' },
    });
  });

  it('el 200 es el sobre de la serie; el 409 ACTIVITY_EDIT_CLOSED sube con SU mensaje', async () => {
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 200, {
      activity: ACT_UNA,
      occurrences: [ACT_UNA, ACT_DOS],
      warnings: [],
    });

    const sobre = await actividades.editar(SENIOR, ACTIVIDAD, {
      localDateTime: '2026-03-16T08:30',
    });
    expect(sobre.occurrences).toHaveLength(2);
    expect(sobre.warnings).toEqual([]);

    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 409, {
      error: {
        code: 'ACTIVITY_EDIT_CLOSED',
        message: 'La actividad no tiene ocurrencias de hoy en adelante que se puedan editar',
      },
    });

    await expect(
      actividades.editar(SENIOR, ACTIVIDAD, { title: 'Cambiar lo pasado' }),
    ).rejects.toMatchObject({
      estado: 409,
      codigo: 'ACTIVITY_EDIT_CLOSED',
      message: 'La actividad no tiene ocurrencias de hoy en adelante que se puedan editar',
    });
  });

  it('404 ACTIVITY_NOT_FOUND: inexistente, ajeno o RETIRADO es el mismo cuerpo (RG-2)', async () => {
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe' },
    });

    await expect(actividades.editar(SENIOR, ACTIVIDAD, { title: 'Nada' })).rejects.toMatchObject({
      estado: 404,
      codigo: 'ACTIVITY_NOT_FOUND',
      message: 'La actividad no existe',
    });
  });
});

describe('retirar · DELETE /api/seniors/:id/activities/:activityId (P18 · HU-016)', () => {
  it('DELETE sin cuerpo; el 204 se vuelve void', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 204, undefined);

    await expect(actividades.retirar(SENIOR, ACTIVIDAD)).resolves.toBeUndefined();

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'DELETE',
      url: `/api/seniors/${SENIOR}/activities/${ACTIVIDAD}`,
    });
  });

  it('el REINTENTO sobre lo ya retirado es OTRO 204 sin efectos nuevos (HU-016)', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 204, undefined);

    await actividades.retirar(SENIOR, ACTIVIDAD);
    await expect(actividades.retirar(SENIOR, ACTIVIDAD)).resolves.toBeUndefined();
    expect(memoria.pedidos).toHaveLength(2);
    expect(memoria.pedidos[1]).toMatchObject({ metodo: 'DELETE' });
  });

  it('404 ACTIVITY_NOT_FOUND sube con SU mensaje (RG-2)', async () => {
    memoria.responder(`DELETE /api/seniors/${SENIOR}/activities/${ACTIVIDAD}`, 404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe' },
    });

    await expect(actividades.retirar(SENIOR, ACTIVIDAD)).rejects.toMatchObject({
      estado: 404,
      codigo: 'ACTIVITY_NOT_FOUND',
      message: 'La actividad no existe',
    });
  });
});

describe('decidir · PUT /api/seniors/:id/activities/:activityId/approval (P19 · HU-017)', () => {
  it('manda SÓLO { decision } al PUT de la ocurrencia: la ruta del cuerpo EXACTO (S1)', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 200, {
      activity: { ...ACT_UNA, status: 'APPROVED', approvedBy: '507f1f77bcf86cd799439012', approvedAt: '2026-11-07T09:12:00.000Z', updatedAt: '2026-11-07T09:12:00.000Z' },
    });

    await actividades.decidir(SENIOR, ACTIVIDAD, 'APPROVED');

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'PUT',
      url: `/api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`,
      // El cuerpo no define OTRO campo: uno de más es 400 INVALID_BODY.
      cuerpo: { decision: 'APPROVED' },
    });
  });

  it('el 200 es el sobre { activity } SIN warnings y SIN occurrences (S1); el signo REJECTED viaja igual', async () => {
    const APROBADA: Actividad = {
      ...ACT_UNA,
      status: 'APPROVED',
      approvedBy: '507f1f77bcf86cd799439012',
      approvedAt: '2026-11-07T09:12:00.000Z',
      updatedAt: '2026-11-07T09:12:00.000Z',
    };
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 200, {
      activity: APROBADA,
    });

    const sobre: SobreDeDecision = await actividades.decidir(SENIOR, ACTIVIDAD, 'APPROVED');

    expect(sobre).toEqual({ activity: APROBADA });
    expect('warnings' in sobre).toBe(false);
    expect('occurrences' in sobre).toBe(false);

    const RECHAZADA: Actividad = { ...ACT_UNA, status: 'REJECTED', approvedBy: '507f1f77bcf86cd799439012', approvedAt: '2026-11-07T09:12:00.000Z', updatedAt: '2026-11-07T09:12:00.000Z' };
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 200, {
      activity: RECHAZADA,
    });

    await expect(actividades.decidir(SENIOR, ACTIVIDAD, 'REJECTED')).resolves.toEqual({
      activity: RECHAZADA,
    });
  });

  it('repetir el MISMO signo no es un error: otro 200 con el mismo cuerpo (S4, el PUT idempotente)', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 200, {
      activity: { ...ACT_UNA, status: 'APPROVED', approvedBy: '507f1f77bcf86cd799439012', approvedAt: '2026-11-07T09:12:00.000Z', updatedAt: '2026-11-07T09:12:00.000Z' },
    });

    await actividades.decidir(SENIOR, ACTIVIDAD, 'APPROVED');
    await expect(actividades.decidir(SENIOR, ACTIVIDAD, 'APPROVED')).resolves.toBeTruthy();

    expect(memoria.pedidos).toHaveLength(2);
    expect(memoria.pedidos[1]).toMatchObject({ metodo: 'PUT', cuerpo: { decision: 'APPROVED' } });
  });

  it('el 409 ACTIVITY_ALREADY_DECIDED sube con SU mensaje del sobre (RG-2, nada reinterpretado)', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 409, {
      error: {
        code: 'ACTIVITY_ALREADY_DECIDED',
        message: 'La actividad ya fue decidida; el camino de vuelta es reasignar al cuidador de confianza',
      },
    });

    await expect(actividades.decidir(SENIOR, ACTIVIDAD, 'REJECTED')).rejects.toMatchObject({
      estado: 409,
      codigo: 'ACTIVITY_ALREADY_DECIDED',
      message: 'La actividad ya fue decidida; el camino de vuelta es reasignar al cuidador de confianza',
    });
  });

  it('el 403 NOT_TRUSTED_CAREGIVER sube con SU código y SU mensaje claro del servidor (RG-2, nada re-escrito)', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 403, {
      error: {
        code: 'NOT_TRUSTED_CAREGIVER',
        message: 'Sólo el cuidador de confianza puede decidir sobre una actividad',
      },
    });

    await expect(actividades.decidir(SENIOR, ACTIVIDAD, 'APPROVED')).rejects.toMatchObject({
      name: 'ErrorDelContrato',
      estado: 403,
      codigo: 'NOT_TRUSTED_CAREGIVER',
      message: 'Sólo el cuidador de confianza puede decidir sobre una actividad',
    });
  });

  it('404 ACTIVITY_NOT_FOUND (inexistente, ajena o retirada) sube con SU mensaje (RG-2)', async () => {
    memoria.responder(`PUT /api/seniors/${SENIOR}/activities/${ACTIVIDAD}/approval`, 404, {
      error: { code: 'ACTIVITY_NOT_FOUND', message: 'La actividad no existe' },
    });

    await expect(actividades.decidir(SENIOR, ACTIVIDAD, 'APPROVED')).rejects.toMatchObject({
      estado: 404,
      codigo: 'ACTIVITY_NOT_FOUND',
      message: 'La actividad no existe',
    });
  });
});
