/**
 * HU-015/T5 — editar una actividad por HTTP (S1, S2, S3, S5, S6, S13, S14, S15, S17).
 *
 * `PATCH /api/seniors/:id/activities/:activityId` del contrato de
 * `docs/activities-api.md`, contra el servidor Express REAL del arnés. Los
 * criterios del backlog, uno por test:
 *
 * 1. S1 — «actualiza la información para las ocurrencias presentes y futuras»:
 *    la respuesta trae SÓLO las ocurrencias de hoy en adelante, en orden, con
 *    los nueve campos de HU-013 y el sobre `{ activity, occurrences, warnings }`;
 * 2. S2 — «preserva intacto el historial de cumplimiento de días pasados»: los
 *    documentos de días anteriores conservan título, instante, sello y estado;
 * 3. S3 — «mantiene el estado Completada si la tarea de hoy ya estaba marcada»:
 *    la ocurrencia de hoy conserva su `id` y su `status`.
 *
 * Además: el cuerpo parcial y la prelación de sus `400` antes de tocar la base
 * (S5/S6), el `409` de una serie que ya es toda historia (S13), el `404`
 * uniforme de la actividad —y la paridad del 404 del perfil con HU-013— (S14),
 * el pase a `ONCE` (S17) y los dos guards de la ruta (S6).
 *
 * El caso de uso con dobles vive en `updateActivity.test.ts`; la persistencia
 * real, en `activitySeriesEdit.mongo.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import type { ActivityStatus } from '../src/modules/activities/domain/activity.ts';
import {
  ACTIVITY_EDIT_CLOSED_MESSAGE,
  ACTIVITY_NOT_FOUND_MESSAGE,
  INVALID_BODY_MESSAGE,
  INVALID_REPEAT_MESSAGE,
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
} from '../src/modules/activities/application/activityMessages.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  makeHarness,
  patch,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness, PostResult } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
/** El `timezone` del perfil de casi todos los casos: es el snapshot del que se lee la serie. */
const BOGOTA = 'America/Bogota';
/** La hora de pared de la serie sembrada: 08:30 en Bogotá son 13:30Z, sin cambio de horario. */
const WALL_CLOCK = '08:30';
/** Un id con forma de ObjectId que no es ningún documento. */
const UNKNOWN_OBJECT_ID = '507f1f77bcf86cd799439099';

/**
 * El «hoy» de la edición: sábado 12 de marzo de 2026, 07:00 en Bogotá. La serie
 * del escenario arranca el 10 a las 08:30, así que sus dos primeros días ya son
 * historia y los tres últimos —hoy incluido— son editables.
 */
const EDIT_NOW = new Date('2026-03-12T12:00:00.000Z');
/** Los cinco días de la serie de referencia (10 al 14 de marzo de 2026). */
const SERIES_DAYS = ['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'];

/** Ids con forma de ObjectId para los familiares: el contrato habla en 24 hex. */
let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

/** Ids con forma de ObjectId para las ocurrencias sembradas con `seed`. */
let activityIdCounter = 0;
function nextActivityId(): string {
  activityIdCounter += 1;
  return `507f1f77bcf86cd79943${String(activityIdCounter).padStart(4, '0')}`;
}

interface CaregiverSession {
  token: string;
  userId: string;
  email: string;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/**
 * Registra, verifica y loguea un familiar por HTTP real, y le da un id con
 * forma de ObjectId para que sea el `createdBy` de la actividad.
 */
async function seedCaregiver(
  harness: Harness,
  base: string,
  email: string,
): Promise<CaregiverSession> {
  const registered = await post(base, '/api/auth/register', { ...VALID_BODY, email });
  assert.equal(registered.status, 201, `cuerpo: ${registered.text}`);
  const stored = harness.repo.users.get(email);
  assert.ok(stored !== undefined);
  const userId = nextCaregiverId();
  stored.id = userId;
  harness.repo.verifiedAt.set(email, FIXED_NOW);
  const logged = await post(base, '/api/auth/login', { email, password: VALID_BODY.password });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  harness.seniorRepo.caregiverNames.set(userId, VALID_BODY.fullName);
  return { token, userId, email };
}

/** Da de alta un perfil por HTTP (el que lo crea queda `OWNER`) y devuelve su id. */
async function createSenior(base: string, token: string, timezone = BOGOTA): Promise<string> {
  const created = await post(
    base,
    SENIORS,
    {
      fullName: 'Rosa Pérez',
      timezone,
      bloodType: 'O+',
      allergies: ['penicilina'],
      conditions: ['hipertensión'],
      medications: ['losartán'],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    },
    auth(token),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { id: string }).id;
}

function activitiesPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/activities`;
}

/** S4: la ocurrencia como sub-recurso del perfil. */
function activityPath(seniorId: string, activityId: string): string {
  return `${activitiesPath(seniorId)}/${activityId}`;
}

function validActivity(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30', ...overrides };
}

interface ActivityPayload {
  id: string;
  seniorId: string;
  title: string;
  scheduledAt: string;
  timezone: string;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** S15: los nueve campos del recurso, ni uno más ni uno menos (el heredado de HU-013). */
const ACTIVITY_KEYS = [
  'id',
  'seniorId',
  'title',
  'scheduledAt',
  'timezone',
  'status',
  'createdBy',
  'createdAt',
  'updatedAt',
];

/** S15: el sobre de la edición es el de la serie, siempre con `occurrences`. */
const EDIT_ENVELOPE_KEYS = ['activity', 'occurrences', 'warnings'];

interface EditPayload {
  activity: ActivityPayload;
  occurrences: ActivityPayload[];
  warnings: { code: string; message: string }[];
}

function editPayloadOf(result: PostResult): EditPayload {
  assert.ok(result.json !== null && typeof result.json === 'object', `cuerpo: ${result.text}`);
  const body = result.json as Record<string, unknown>;
  assert.ok(Array.isArray(body['occurrences']), `la edición trae occurrences: ${result.text}`);
  return {
    activity: body['activity'] as ActivityPayload,
    occurrences: body['occurrences'] as ActivityPayload[],
    warnings: body['warnings'] as { code: string; message: string }[],
  };
}

/** Una serie sembrada con `seed`: los ids por día y los instantes que el contrato serializa. */
interface SeededSeries {
  seriesId: string;
  ids: string[];
  days: readonly string[];
  instants: string[];
}

/**
 * Siembra en el doble del repositorio una serie diaria, igual que la dejaría
 * HU-014: un `seriesId` compartido, la regla normalizada y una ocurrencia por
 * día a las 08:30 de Bogotá. Es el escenario de S2, S3, S5/S6, S13, S14 y S17:
 * documentos cuyo `id` y `status` el test puede afirmar antes y después.
 */
function seedSeries(
  harness: Harness,
  options: {
    seniorId: string;
    createdBy: string;
    days?: readonly string[];
    /** Un estado por día, en el mismo orden; por defecto todas por aprobar. */
    statuses?: readonly ActivityStatus[];
    title?: string;
    timezone?: string;
  },
): SeededSeries {
  const days = options.days ?? SERIES_DAYS;
  const timezone = options.timezone ?? BOGOTA;
  const title = options.title ?? 'Caminata matutina';
  // HU-014: la regla guardada es la normalizada, y el cupo es la cantidad de días.
  const repeat = { type: 'DAILY', maxOccurrences: days.length } as const;
  const seriesId = nextActivityId();
  const ids: string[] = [];
  const instants: string[] = [];

  days.forEach((day, index) => {
    const scheduledAt = resolveScheduledAt(`${day}T${WALL_CLOCK}`, timezone);
    assert.ok(scheduledAt !== null, `la hora de pared ${day}T${WALL_CLOCK} de ${timezone} existe`);
    const id = nextActivityId();
    ids.push(id);
    instants.push(scheduledAt.toISOString());
    harness.activityRepo.seed({
      id,
      seniorId: options.seniorId,
      title,
      scheduledAt,
      timezone,
      status: options.statuses?.[index] ?? 'PENDING_APPROVAL',
      createdBy: options.createdBy,
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
      seriesId,
      repeat,
    });
  });

  return { seriesId, ids, days, instants };
}

/** El estado persistido de una ocurrencia, con las fechas en ISO como las serializa el contrato. */
function persistedSnapshot(harness: Harness, id: string): Record<string, string> {
  const record = harness.activityRepo.activities.find((activity) => activity.id === id);
  assert.ok(record !== undefined, `la ocurrencia ${id} debería seguir en el repositorio`);
  return {
    id: record.id,
    title: record.title,
    scheduledAt: record.scheduledAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    status: record.status,
  };
}

/** Crea por HTTP una serie diaria de cinco días con la primera ocurrencia ya pasada. */
async function createSeriesByHttp(
  base: string,
  seniorId: string,
  token: string,
): Promise<EditPayload> {
  const created = await post(
    base,
    activitiesPath(seniorId),
    {
      title: 'Caminata matutina',
      localDateTime: `${SERIES_DAYS[0]}T${WALL_CLOCK}`,
      repeat: { type: 'DAILY', maxOccurrences: SERIES_DAYS.length },
    },
    auth(token),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return editPayloadOf(created);
}

// ─── Criterio 1/S1/S15: presente y futuro, con el sobre de la serie ───────

test('Criterio 1/S1/S15: la edición devuelve sólo las ocurrencias de hoy en adelante, en orden', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // La serie nace con el reloj del arnés (2026-01-01): sus cinco días son futuro.
    const creada = await createSeriesByHttp(base, seniorId, dueña.token);
    assert.equal(creada.occurrences.length, 5);

    // El reloj avanza al 12: los días 10 y 11 ya pasaron, hoy es el 12.
    harness.clock.now = EDIT_NOW;
    const edited = await patch(
      base,
      activityPath(seniorId, creada.occurrences[0]!.id),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );

    assert.equal(edited.status, 200, `cuerpo: ${edited.text}`);
    const over = editPayloadOf(edited);

    // S15: el sobre es el de la serie, con sus tres claves exactas.
    assert.deepEqual(Object.keys(over).sort(), EDIT_ENVELOPE_KEYS);
    // S16: `warnings` SIEMPRE es arreglo; acá no hay nada que avisar (13:30Z > 12:00Z).
    assert.ok(Array.isArray(over.warnings));
    assert.deepEqual(over.warnings, []);

    // S1: del 12 en adelante, ni una ocurrencia pasada y en orden cronológico.
    assert.deepEqual(
      over.occurrences.map((occurrence) => occurrence.scheduledAt),
      creada.occurrences.slice(2).map((occurrence) => occurrence.scheduledAt),
    );
    assert.deepEqual(
      over.occurrences.map((occurrence) => occurrence.scheduledAt),
      ['2026-03-12T13:30:00.000Z', '2026-03-13T13:30:00.000Z', '2026-03-14T13:30:00.000Z'],
    );
    // S1: el título nuevo alcanza a todas las editables.
    assert.deepEqual(
      over.occurrences.map((occurrence) => occurrence.title),
      ['Caminata con bastón', 'Caminata con bastón', 'Caminata con bastón'],
    );

    // S15: cada ocurrencia se serializa con los nueve campos de HU-013, ni uno más.
    for (const occurrence of over.occurrences) {
      assert.deepEqual(Object.keys(occurrence).sort(), [...ACTIVITY_KEYS].sort());
      assert.equal(occurrence.seniorId, seniorId);
      assert.equal(occurrence.timezone, BOGOTA);
      assert.equal(occurrence.status, 'PENDING_APPROVAL', 'la edición no transita estados');
    }

    // S15: `activity` es la primera de las editables, no la del pedido.
    assert.deepEqual(over.activity, over.occurrences[0]);
    assert.equal(over.activity.id, over.occurrences[0]!.id);
    // S9: el `id` del documento del 12 sobrevivió a la edición.
    assert.equal(over.occurrences[0]!.id, creada.occurrences[2]!.id);
  });
});

// ─── Criterio 2/S2: el historial de días pasados queda intacto ────────────

test('Criterio 2/S2: los documentos de días pasados no cambian ni un campo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const creada = await createSeriesByHttp(base, seniorId, dueña.token);

    // El estado persistido de las dos ocurrencias que ya son historia, ANTES.
    const pasado = creada.occurrences.slice(0, 2).map((occurrence) => occurrence.id);
    const antes = pasado.map((id) => persistedSnapshot(harness, id));

    harness.clock.now = EDIT_NOW;
    const edited = await patch(
      base,
      activityPath(seniorId, creada.occurrences[2]!.id),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );
    assert.equal(edited.status, 200, `cuerpo: ${edited.text}`);
    assert.equal(harness.activityRepo.applyEditCalls, 1);

    // S2: mismos ids, mismo título, mismo instante, mismo sello y mismo estado.
    const despues = pasado.map((id) => persistedSnapshot(harness, id));
    assert.deepEqual(despues, antes);
    assert.deepEqual(
      despues.map((snapshot) => snapshot.status),
      ['PENDING_APPROVAL', 'PENDING_APPROVAL'],
      'el pasado ni siquiera se escribe',
    );
    assert.deepEqual(
      despues.map((snapshot) => snapshot.title),
      ['Caminata matutina', 'Caminata matutina'],
    );
    assert.deepEqual(
      despues.map((snapshot) => snapshot.updatedAt),
      [FIXED_NOW.toISOString(), FIXED_NOW.toISOString()],
    );

    // El contraste: las editables sí cambiaron de título, sin cambiar de id.
    assert.equal(persistedSnapshot(harness, creada.occurrences[2]!.id)['title'], 'Caminata con bastón');
    // Y las pasadas tampoco viajan en la respuesta (S15).
    assert.ok(
      !editPayloadOf(edited).occurrences.some((occurrence) => pasado.includes(occurrence.id)),
      'las ocurrencias de días pasados no se devuelven',
    );
  });
});

// ─── Criterio 3/S3/S10: la tarea de hoy ya marcada sigue marcada ──────────

test('Criterio 3/S3/S10: la ocurrencia de hoy conserva su id y su estado APPROVED', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // El repo no tiene el campo de cumplimiento todavía (es de HU-019), así que
    // el estado es el proxy observable de «la tarea de hoy ya estaba marcada»:
    // una ocurrencia aprobada no puede volver a `PENDING_APPROVAL` al editar.
    const serie = seedSeries(harness, {
      seniorId,
      createdBy: dueña.userId,
      statuses: ['APPROVED', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_APPROVAL', 'PENDING_APPROVAL'],
    });
    const hoy = serie.ids[2]!;
    const antes = persistedSnapshot(harness, hoy);
    assert.equal(antes['status'], 'APPROVED');

    harness.clock.now = EDIT_NOW;
    const edited = await patch(
      base,
      activityPath(seniorId, serie.ids[0]!),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );
    assert.equal(edited.status, 200, `cuerpo: ${edited.text}`);

    // S3: el documento de hoy es el MISMO y sigue aprobado, en la respuesta…
    const over = editPayloadOf(edited);
    const hoyEnLaRespuesta = over.occurrences[0]!;
    assert.equal(hoyEnLaRespuesta.id, hoy);
    assert.equal(hoyEnLaRespuesta.status, 'APPROVED');
    assert.equal(hoyEnLaRespuesta.title, 'Caminata con bastón');

    // …y en el repositorio, donde además el pasado no se movió.
    const despues = persistedSnapshot(harness, hoy);
    assert.equal(despues['id'], antes['id']);
    assert.equal(despues['status'], 'APPROVED');
    assert.equal(despues['title'], 'Caminata con bastón');
    assert.deepEqual(
      serie.ids.slice(0, 2).map((id) => persistedSnapshot(harness, id)['status']),
      ['APPROVED', 'PENDING_APPROVAL'],
      'editar el título no toca el estado de los días pasados',
    );
    // S12: las ocurrencias nuevas nacen `PENDING_APPROVAL`; acá no hubo ninguna.
    assert.equal(
      harness.activityRepo.activities.filter((activity) => activity.id === hoy).length,
      1,
      'el documento de hoy no se duplica',
    );
  });
});

// ─── S14: un solo 404 de actividad ────────────────────────────────────────

test('S14: mal formado, inexistente y de otro perfil son el mismo 404 serializado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // Un SEGUNDO perfil real de la misma dueña: es alcanzable, pero la actividad
    // que cuelga de él no pertenece al perfil del path.
    const otroSeniorId = await createSenior(base, dueña.token, 'Europe/Madrid');
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });
    const ajena = seedSeries(harness, { seniorId: otroSeniorId, createdBy: dueña.userId });
    harness.clock.now = EDIT_NOW;

    const inexistente = await patch(
      base,
      activityPath(seniorId, UNKNOWN_OBJECT_ID),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );
    const malformado = await patch(
      base,
      activityPath(seniorId, 'no-es-un-id'),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );
    const deOtroPerfil = await patch(
      base,
      activityPath(seniorId, ajena.ids[0]!),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );

    for (const [label, result] of Object.entries({ inexistente, malformado, deOtroPerfil })) {
      assert.equal(result.status, 404, `${label}: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'ACTIVITY_NOT_FOUND', label);
      assert.equal(envelope.message, ACTIVITY_NOT_FOUND_MESSAGE, label);
      assert.equal(envelope.details, undefined, `${label}: el 404 no delata cuál fue el caso`);
    }
    // Serializado completo: una clave de más distinguiría «no existe» de «no es
    // de este perfil», que es la filtración que la regla de propiedad evita.
    assert.equal(malformado.text, inexistente.text);
    assert.equal(deOtroPerfil.text, inexistente.text);

    // S14: el perfil ajeno sigue siendo el 404 de HU-013, byte a byte.
    const ajeno = await patch(
      base,
      activityPath(seniorId, serie.ids[0]!),
      { title: 'Caminata con bastón' },
      auth(intrusa.token),
    );
    const ajenoEnElAlta = await post(
      base,
      activitiesPath(seniorId),
      validActivity(),
      auth(intrusa.token),
    );
    for (const result of [ajeno, ajenoEnElAlta]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined);
    }
    assert.equal(ajeno.text, ajenoEnElAlta.text);

    // Nada se escribió: ni un documento, ni un sello, ni un borrado.
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.equal(harness.activityRepo.activities.length, serie.ids.length + ajena.ids.length);
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.updatedAt.toISOString()),
      harness.activityRepo.activities.map(() => FIXED_NOW.toISOString()),
    );
  });
});

// ─── S13: una serie que ya es toda historia ───────────────────────────────

test('S13: una serie que ya es toda historia responde 409 y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // Tres días de la semana pasada: el reloj del arnés ya los dejó atrás.
    const serie = seedSeries(harness, {
      seniorId,
      createdBy: dueña.userId,
      days: ['2026-03-01', '2026-03-02', '2026-03-03'],
    });
    harness.clock.now = EDIT_NOW;
    const antes = serie.ids.map((id) => persistedSnapshot(harness, id));

    const closed = await patch(
      base,
      activityPath(seniorId, serie.ids[1]!),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );

    assert.equal(closed.status, 409, `cuerpo: ${closed.text}`);
    const envelope = errorEnvelope(closed.json);
    assert.equal(envelope.code, 'ACTIVITY_EDIT_CLOSED');
    assert.equal(envelope.message, ACTIVITY_EDIT_CLOSED_MESSAGE);
    assert.equal(envelope.details, undefined);

    // S13: un 409 no deja rastro — ni plan ejecutado ni documentos tocados.
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id)),
      antes,
    );
  });
});

// ─── S5/S6: el cuerpo parcial y sus 400 antes de la base ──────────────────

test('S5/S6: los 400 del cuerpo parcial, con su campo y sin consultar la base', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });
    harness.clock.now = EDIT_NOW;
    const path = activityPath(seniorId, serie.ids[0]!);

    // S5: un `PATCH` que no pide nada no es una escritura silenciosa.
    const vacio = await patch(base, path, {}, auth(dueña.token));
    assert.equal(vacio.status, 400, `cuerpo: ${vacio.text}`);
    let envelope = errorEnvelope(vacio.json);
    assert.equal(envelope.code, 'INVALID_BODY');
    assert.equal(envelope.message, INVALID_BODY_MESSAGE);
    assert.equal(envelope.details, undefined, 'un cuerpo vacío no tiene campo que marcar');

    // S5: el estado lo decide HU-017, no el cuerpo de esta ruta.
    const desconocido = await patch(base, path, { status: 'APPROVED' }, auth(dueña.token));
    assert.equal(desconocido.status, 400, `cuerpo: ${desconocido.text}`);
    envelope = errorEnvelope(desconocido.json);
    assert.equal(envelope.code, 'INVALID_BODY');
    assert.deepEqual(envelope.details, { field: 'status' });

    // S6: un código por campo, con su `details.field`, en el orden del contrato.
    const casos: [string, Record<string, unknown>, string, string, string][] = [
      ['title vacío', { title: '   ' }, 'INVALID_TITLE', INVALID_TITLE_MESSAGE, 'title'],
      [
        // La hora de pared de HU-013 no lleva `Z`: el cliente no resuelve la zona.
        'localDateTime con Z',
        { localDateTime: '2026-03-14T08:30:00Z' },
        'INVALID_SCHEDULED_AT',
        INVALID_SCHEDULED_AT_MESSAGE,
        'localDateTime',
      ],
      [
        // `WEEKLY` sin fin ni tope: una serie abierta no existe.
        'repeat semanal sin fin',
        { repeat: { type: 'WEEKLY' } },
        'INVALID_REPEAT',
        INVALID_REPEAT_MESSAGE,
        'repeat',
      ],
    ];
    for (const [label, body, code, message, field] of casos) {
      const result = await patch(base, path, body, auth(dueña.token));
      assert.equal(result.status, 400, `${label}: ${result.text}`);
      const parsed = errorEnvelope(result.json);
      assert.equal(parsed.code, code, label);
      assert.equal(parsed.message, message, label);
      assert.deepEqual(parsed.details, { field }, label);
    }

    // S6: ningún 400 consultó la base ni escribió nada.
    assert.equal(harness.activityRepo.findByIdCalls, 0);
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id)['title']),
      serie.ids.map(() => 'Caminata matutina'),
    );
  });
});

// ─── S17: pasar a una sola vez ────────────────────────────────────────────

test('S17: repeat ONCE deja una ocurrencia y le quita seriesId y repeat', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });
    harness.clock.now = EDIT_NOW;

    const edited = await patch(
      base,
      activityPath(seniorId, serie.ids[2]!),
      { repeat: { type: 'ONCE' } },
      auth(dueña.token),
    );

    assert.equal(edited.status, 200, `cuerpo: ${edited.text}`);
    const over = editPayloadOf(edited);
    assert.equal(over.occurrences.length, 1, 'una sola vez es una sola ocurrencia');
    // La conservada es la primera editable —hoy—, no la primera de la serie.
    assert.equal(over.occurrences[0]!.id, serie.ids[2]);
    assert.deepEqual(Object.keys(over.activity).sort(), [...ACTIVITY_KEYS].sort());
    assert.deepEqual(Object.keys(over).sort(), EDIT_ENVELOPE_KEYS);

    // S17: el documento conservado vuelve a tener la forma de un documento de HU-013…
    const conservada = harness.activityRepo.activities.find(
      (activity) => activity.id === serie.ids[2],
    );
    assert.ok(conservada !== undefined);
    assert.equal(conservada.seriesId, undefined);
    assert.equal(conservada.repeat, undefined);
    // …y el excedente editable se borró, sin tocar los días pasados.
    assert.deepEqual(
      harness.activityRepo.activities
        .map((activity) => activity.id)
        .sort(),
      [...serie.ids.slice(0, 3)].sort(),
    );
  });
});

// ─── S6: los dos guards de la ruta ────────────────────────────────────────

test('S6: sin sesión es 401 y con rol SENIOR es 403, sin editar nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });
    const path = activityPath(seniorId, serie.ids[0]!);

    const sinSesion = await patch(base, path, { title: 'Caminata con bastón' });
    assert.equal(sinSesion.status, 401, `cuerpo: ${sinSesion.text}`);
    assert.equal(errorEnvelope(sinSesion.json).code, 'UNAUTHORIZED');

    const seniorEmail = 'senior-de-prueba@example.com';
    harness.repo.users.set(seniorEmail, {
      id: 'senior-0000000000000001',
      email: seniorEmail,
      fullName: 'Rosa Pérez',
      role: 'SENIOR',
    });
    const seniorToken = jwt.sign(
      { sub: 'senior-0000000000000001', email: seniorEmail, role: 'SENIOR', sv: 0 },
      TEST_JWT_SECRET,
    );
    const conRolSenior = await patch(
      base,
      path,
      { title: 'Caminata con bastón' },
      auth(seniorToken),
    );
    assert.equal(conRolSenior.status, 403, `cuerpo: ${conRolSenior.text}`);
    assert.equal(errorEnvelope(conRolSenior.json).code, 'FORBIDDEN');

    // El guard va antes del caso de uso: no se leyó ni se escribió nada.
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.equal(harness.activityRepo.findByIdCalls, 0);
  });
});
