/**
 * HU-016/T3 — retirar una actividad por HTTP (S2, S3, S7, S8, S9, S10 y los guards).
 *
 * `DELETE /api/seniors/:id/activities/:activityId` del contrato de
 * `docs/activities-api.md`, contra el servidor Express REAL del arnés
 * (`makeHarness`), con el reloj inyectable y el doble del repositorio. Cada test
 * dice qué `S#` pina y afirma TODOS los efectos observables: el status, el
 * cuerpo, el estado persistido en `harness.activityRepo.activities` y los
 * contadores de escritura. Los criterios del backlog, uno por test:
 *
 * 1. S2 — «la retira de la rutina y cancela los recordatorios futuros»: la
 *    serie retirada deja de estar en la rutina de hoy en adelante (los
 *    recordatorios locales son de HU-018);
 * 2. S3 — «conserva los registros históricos pasados para auditoría»: los
 *    documentos de días anteriores no se tocan y ningún documento se destruye.
 *
 * Y las decisiones del contrato: el retiro suave con `deletedAt` y `deletedBy`
 * (S5/S6: hoy y futuro, con el reloj del servidor leído una sola vez y la sesión
 * como autor), el `204` sin cuerpo y su reintento idempotente (S7), el `404`
 * uniforme de la actividad y la paridad del 404 del perfil (S8), la actividad
 * retirada que ya no se edita (S9) y la ocurrencia retirada que una edición no
 * resucita porque `listSeries` la excluye (S10). Los dos guards de la ruta van
 * en el último test.
 *
 * El caso de uso con dobles vive en `retireActivity.test.ts` —NO se duplica
 * acá— y la persistencia real, en `activityRetirement.mongo.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import type { ActivityStatus } from '../src/modules/activities/domain/activity.ts';
import { ACTIVITY_NOT_FOUND_MESSAGE } from '../src/modules/activities/application/activityMessages.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  del,
  errorEnvelope,
  makeHarness,
  patch,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
/** El `timezone` del perfil de casi todos los casos: es el snapshot del que se lee la serie. */
const BOGOTA = 'America/Bogota';
/** La hora de pared de la serie sembrada: 08:30 en Bogotá son 13:30Z, sin cambio de horario. */
const WALL_CLOCK = '08:30';
/** Un id con forma de ObjectId que no es ningún documento. */
const UNKNOWN_OBJECT_ID = '507f1f77bcf86cd799439099';

/**
 * El «hoy» del retiro: sábado 12 de marzo de 2026, 07:00 en Bogotá. La serie de
 * referencia arranca el 10 a las 08:30, así que sus dos primeros días ya son
 * historia y los tres últimos —hoy incluido— salen de la rutina.
 */
const RETIRE_NOW = new Date('2026-03-12T12:00:00.000Z');
/** Un reloj posterior: lo usa el reintento para probar que no reescribe la marca. */
const LATER = new Date('2026-03-20T12:00:00.000Z');
/** Los cinco días de la serie de referencia (10 al 14 de marzo de 2026). */
const SERIES_DAYS = ['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14'];
/** Dos días futuros para el caso de S10, que siembra su serie por HTTP. */
const FUTURE_DAYS = ['2026-03-14', '2026-03-15'];
/**
 * El estado de cada día de la serie de referencia: dos aprobadas y tres por
 * aprobar. Es el contraste de S5 — el retiro NO toca `status`, que es de HU-017.
 */
const SERIES_STATUSES: readonly ActivityStatus[] = [
  'APPROVED',
  'PENDING_APPROVAL',
  'APPROVED',
  'PENDING_APPROVAL',
  'PENDING_APPROVAL',
];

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
 * forma de ObjectId para que sea el `createdBy` de la actividad y el `deletedBy`
 * del retiro (la sesión, no el cuerpo).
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

/** S4: la ocurrencia como sub-recurso del perfil, la misma ruta de la edición. */
function activityPath(seniorId: string, activityId: string): string {
  return `${activitiesPath(seniorId)}/${activityId}`;
}

function validActivity(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30', ...overrides };
}

/** Una serie sembrada con `seedSeries`: los ids por día y su serie compartida. */
interface SeededSeries {
  seriesId: string;
  ids: string[];
  days: readonly string[];
}

/**
 * Siembra en el doble del repositorio una serie diaria, igual que la dejaría
 * HU-014: un `seriesId` compartido, la regla normalizada y una ocurrencia por
 * día a las 08:30 de Bogotá. Es el escenario de S2, S3, S7, S8 y S9: documentos
 * cuyo `id`, `status` y sello el test puede afirmar antes y después.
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

  days.forEach((day, index) => {
    const scheduledAt = resolveScheduledAt(`${day}T${WALL_CLOCK}`, timezone);
    assert.ok(scheduledAt !== null, `la hora de pared ${day}T${WALL_CLOCK} de ${timezone} existe`);
    const id = nextActivityId();
    ids.push(id);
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

  return { seriesId, ids, days };
}

/**
 * El estado persistido de una ocurrencia, con las fechas en ISO como las
 * serializa el contrato y las dos marcas del retiro como `null` cuando no están:
 * es lo que comparan el antes y el después.
 */
interface PersistedSnapshot {
  id: string;
  title: string;
  status: string;
  scheduledAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
}

function persistedSnapshot(harness: Harness, id: string): PersistedSnapshot {
  const record = harness.activityRepo.activities.find((activity) => activity.id === id);
  assert.ok(record !== undefined, `la ocurrencia ${id} debería seguir en el repositorio`);
  return {
    id: record.id,
    title: record.title,
    status: record.status,
    scheduledAt: record.scheduledAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    deletedAt: record.deletedAt?.toISOString() ?? null,
    deletedBy: record.deletedBy ?? null,
  };
}

// ─── S2/S5/S6: el retiro suave, de hoy en adelante ────────────────────────

test('S2/S5/S6: retirar una ocurrencia futura marca hoy y adelante, no el pasado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, {
      seniorId,
      createdBy: dueña.userId,
      statuses: SERIES_STATUSES,
    });
    const pasado = serie.ids.slice(0, 2);
    const retiradas = serie.ids.slice(2);
    const pasadoAntes = pasado.map((id) => persistedSnapshot(harness, id));
    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id)['deletedAt']),
      [null, null, null, null, null],
      'la serie sembrada está viva',
    );

    // El reloj avanza al 12: los días 10 y 11 ya pasaron, hoy es el 12.
    harness.clock.now = RETIRE_NOW;
    // S4: se pide UNA ocurrencia futura y lo que se retira es la SERIE, así que
    // la de hoy también sale de la rutina.
    const retired = await del(base, activityPath(seniorId, serie.ids[3]!), auth(dueña.token));

    // S7: `204` sin cuerpo.
    assert.equal(retired.status, 204, `cuerpo: ${retired.text}`);
    assert.equal(retired.text, '');
    assert.equal(retired.json, null);

    // S5: de hoy en adelante, con el reloj del arnés y la sesión como autor.
    for (const [index, id] of retiradas.entries()) {
      const after = persistedSnapshot(harness, id);
      assert.equal(after.deletedAt, RETIRE_NOW.toISOString(), `deletedAt de ${id}`);
      assert.equal(after.deletedBy, dueña.userId, `deletedBy de ${id}`);
      assert.equal(after.updatedAt, RETIRE_NOW.toISOString(), `sello del retiro de ${id}`);
      // S5: el retiro no transita estados — eso es de HU-017.
      assert.equal(after.status, SERIES_STATUSES[index + 2], `status de ${id}`);
    }

    // S3: el pasado es historial y no se toca — ni marca, ni sello, ni estado.
    const pasadoDespues = pasado.map((id) => persistedSnapshot(harness, id));
    assert.deepEqual(pasadoDespues, pasadoAntes);
    assert.deepEqual(
      pasadoDespues.map((snapshot) => snapshot.deletedAt),
      [null, null],
      'los días anteriores no se retiran',
    );
    assert.deepEqual(
      pasadoDespues.map((snapshot) => snapshot.updatedAt),
      [FIXED_NOW.toISOString(), FIXED_NOW.toISOString()],
      'el pasado ni siquiera se escribe',
    );

    // Una sola escritura condicional, y las dos lecturas del caso de uso.
    assert.equal(harness.activityRepo.retireCalls, 1);
    assert.equal(harness.activityRepo.findByIdCalls, 1);
    assert.equal(harness.activityRepo.listSeriesCalls, 1);
    assert.equal(harness.activityRepo.applyEditCalls, 0);
  });
});

// ─── S3: nada se destruye ─────────────────────────────────────────────────

test('S3: el retiro no destruye ningún documento y el pasado sigue en su lugar', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });
    const antes = harness.activityRepo.activities.map((activity) => activity.id);

    harness.clock.now = RETIRE_NOW;
    const retired = await del(base, activityPath(seniorId, serie.ids[4]!), auth(dueña.token));
    assert.equal(retired.status, 204, `cuerpo: ${retired.text}`);

    // S3: los mismos documentos, en el mismo orden, ni uno menos.
    assert.equal(harness.activityRepo.activities.length, antes.length);
    assert.equal(harness.activityRepo.activities.length, serie.ids.length);
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.id),
      antes,
    );
    // Los ids del pasado siguen presentes y sin marca: es el historial auditable.
    const pasado = serie.ids.slice(0, 2);
    for (const id of pasado) {
      assert.ok(
        harness.activityRepo.activities.some((activity) => activity.id === id),
        `el documento ${id} debería sobrevivir al retiro`,
      );
      assert.equal(persistedSnapshot(harness, id).deletedAt, null, `${id} no se retira`);
    }
    // El contraste: las de hoy en adelante siguen existiendo, pero marcadas.
    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id).deletedAt),
      [null, null, RETIRE_NOW.toISOString(), RETIRE_NOW.toISOString(), RETIRE_NOW.toISOString()],
    );
  });
});

// ─── S7: el reintento es otro 204 sin efectos nuevos ─────────────────────

test('S7: dos DELETE seguidos dan 204 y el sello del primero sobrevive', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = RETIRE_NOW;
    const primero = await del(base, activityPath(seniorId, serie.ids[2]!), auth(dueña.token));
    assert.equal(primero.status, 204, `cuerpo: ${primero.text}`);
    assert.equal(primero.text, '');
    const despuesDelPrimero = serie.ids.map((id) => persistedSnapshot(harness, id));

    // El reintento llega con el reloj avanzado: si reescribiera la marca, el
    // `deletedAt` persistido sería LATER y el test fallaría.
    harness.clock.now = LATER;
    const segundo = await del(base, activityPath(seniorId, serie.ids[2]!), auth(dueña.token));
    assert.equal(segundo.status, 204, `cuerpo: ${segundo.text}`);
    assert.equal(segundo.text, '');

    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id)),
      despuesDelPrimero,
    );
    assert.deepEqual(
      serie.ids.slice(2).map((id) => persistedSnapshot(harness, id).deletedAt),
      [RETIRE_NOW.toISOString(), RETIRE_NOW.toISOString(), RETIRE_NOW.toISOString()],
      'el reintento no mueve el instante del retiro',
    );
    // Un solo `retire`: el reintento no llega a escribir nada.
    assert.equal(harness.activityRepo.retireCalls, 1);
  });
});

// ─── S8: un solo 404 de actividad ────────────────────────────────────────

test('S8: mal formado, inexistente y de otro perfil son el mismo 404 serializado', async () => {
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
    harness.clock.now = RETIRE_NOW;

    const inexistente = await del(
      base,
      activityPath(seniorId, UNKNOWN_OBJECT_ID),
      auth(dueña.token),
    );
    const malformado = await del(base, activityPath(seniorId, 'no-es-un-id'), auth(dueña.token));
    const deOtroPerfil = await del(
      base,
      activityPath(seniorId, ajena.ids[0]!),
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

    // S8: el perfil ajeno sigue siendo el 404 de HU-013, byte a byte — se compara
    // contra el `POST` que ya respondía ese 404 en la creación.
    const perfilAjeno = await del(base, activityPath(seniorId, serie.ids[0]!), auth(intrusa.token));
    const altaAjena = await post(
      base,
      activitiesPath(seniorId),
      validActivity(),
      auth(intrusa.token),
    );
    for (const result of [perfilAjeno, altaAjena]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined);
    }
    assert.equal(perfilAjeno.text, altaAjena.text);

    // Nada se escribió: ni un documento retirado, ni un sello, ni una baja.
    assert.equal(harness.activityRepo.retireCalls, 0);
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.equal(harness.activityRepo.activities.length, serie.ids.length + ajena.ids.length);
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.updatedAt.toISOString()),
      harness.activityRepo.activities.map(() => FIXED_NOW.toISOString()),
    );
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.deletedAt ?? null),
      harness.activityRepo.activities.map(() => null),
    );
  });
});

// ─── S9: una actividad retirada ya no se edita ────────────────────────────

test('S9: el PATCH de una actividad retirada responde 404 y no cambia nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });

    harness.clock.now = RETIRE_NOW;
    const retired = await del(base, activityPath(seniorId, serie.ids[3]!), auth(dueña.token));
    assert.equal(retired.status, 204, `cuerpo: ${retired.text}`);
    const antes = serie.ids.map((id) => persistedSnapshot(harness, id));

    const edited = await patch(
      base,
      activityPath(seniorId, serie.ids[2]!),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );

    // S9: para la API una retirada no existe: mismo 404, mismo mensaje, sin
    // `details` que diga «estaba retirada».
    assert.equal(edited.status, 404, `cuerpo: ${edited.text}`);
    const envelope = errorEnvelope(edited.json);
    assert.equal(envelope.code, 'ACTIVITY_NOT_FOUND');
    assert.equal(envelope.message, ACTIVITY_NOT_FOUND_MESSAGE);
    assert.equal(envelope.details, undefined);
    // El cuerpo tampoco trae el sobre de la serie.
    const body = edited.json as Record<string, unknown>;
    assert.ok(!('activity' in body), 'un 404 no devuelve la actividad');
    assert.ok(!('occurrences' in body), 'un 404 no devuelve la serie');

    // Y es byte a byte el 404 del resto de los ids de actividad.
    const inexistente = await del(
      base,
      activityPath(seniorId, UNKNOWN_OBJECT_ID),
      auth(dueña.token),
    );
    assert.equal(edited.text, inexistente.text);

    // Nada cambió: ni un documento, ni un título, ni una marca.
    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id)),
      antes,
    );
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.equal(harness.activityRepo.activities.length, serie.ids.length);
  });
});

// ─── S10: lo retirado no vuelve por una edición ──────────────────────────

test('S10: listSeries no devuelve la serie retirada y el PATCH no la resucita', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // La serie se siembra por HTTP, como la deja HU-014: dos ocurrencias futuras.
    const created = await post(
      base,
      activitiesPath(seniorId),
      {
        title: 'Caminata matutina',
        localDateTime: `${FUTURE_DAYS[0]}T${WALL_CLOCK}`,
        repeat: { type: 'DAILY', maxOccurrences: FUTURE_DAYS.length },
      },
      auth(dueña.token),
    );
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const occurrences = (created.json as { occurrences: { id: string }[] }).occurrences;
    assert.equal(occurrences.length, 2);
    const primera = occurrences[0];
    const segunda = occurrences[1];
    assert.ok(primera !== undefined && segunda !== undefined);
    const seriesId = harness.activityRepo.activities[0]?.seriesId;
    assert.ok(seriesId !== undefined, 'la serie sembrada por HTTP comparte seriesId');

    // Se retira UNA ocurrencia por API y la serie entera sale de la rutina.
    harness.clock.now = RETIRE_NOW;
    const retired = await del(base, activityPath(seniorId, primera.id), auth(dueña.token));
    assert.equal(retired.status, 204, `cuerpo: ${retired.text}`);
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.deletedAt?.toISOString() ?? null),
      [RETIRE_NOW.toISOString(), RETIRE_NOW.toISOString()],
      'retirar una ocurrencia retira la serie',
    );

    // S10: la lectura que la edición reconcilia ya no devuelve la serie, así que
    // no hay forma de que un `PATCH` posterior la empareje y la resucite.
    assert.deepEqual(await harness.activityRepo.listSeries(seniorId, seriesId), []);

    // Y el `PATCH` posterior tampoco puede incluirla: responde 404 sin sobre.
    const edited = await patch(
      base,
      activityPath(seniorId, segunda.id),
      { title: 'Caminata con bastón' },
      auth(dueña.token),
    );
    assert.equal(edited.status, 404, `cuerpo: ${edited.text}`);
    const envelope = errorEnvelope(edited.json);
    assert.equal(envelope.code, 'ACTIVITY_NOT_FOUND');
    assert.equal(envelope.message, ACTIVITY_NOT_FOUND_MESSAGE);
    assert.ok(!('occurrences' in (edited.json as Record<string, unknown>)));

    // La edición no escribió nada y los dos documentos siguen ahí, retirados y
    // con el título original: lo retirado no vuelve.
    assert.equal(harness.activityRepo.applyEditCalls, 0);
    assert.equal(harness.activityRepo.activities.length, 2);
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.title),
      ['Caminata matutina', 'Caminata matutina'],
    );
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => activity.deletedAt?.toISOString() ?? null),
      [RETIRE_NOW.toISOString(), RETIRE_NOW.toISOString()],
    );
  });
});

// ─── S6: los dos guards de la ruta ────────────────────────────────────────

test('S6: sin sesión es 401 y con rol SENIOR es 403, sin retirar nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const serie = seedSeries(harness, { seniorId, createdBy: dueña.userId });
    const path = activityPath(seniorId, serie.ids[0]!);

    const sinSesion = await del(base, path);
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
    const conRolSenior = await del(base, path, auth(seniorToken));
    assert.equal(conRolSenior.status, 403, `cuerpo: ${conRolSenior.text}`);
    assert.equal(errorEnvelope(conRolSenior.json).code, 'FORBIDDEN');

    // El guard va antes del caso de uso: no se retiró nada.
    assert.equal(harness.activityRepo.retireCalls, 0);
    assert.equal(harness.activityRepo.findByIdCalls, 0);
    assert.deepEqual(
      serie.ids.map((id) => persistedSnapshot(harness, id)['deletedAt']),
      serie.ids.map(() => null),
    );
  });
});
