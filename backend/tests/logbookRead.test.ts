/**
 * HU-022/T3 — la LECTURA de la bitácora por HTTP (S1-S7).
 *
 * Los dos `GET` nuevos del contrato de `docs/logbook-api.md`, contra el
 * servidor Express REAL del arnés (`makeHarness`), con el reloj inyectable y
 * los dobles del repositorio. Cada test dice qué `S#` pina y afirma TODOS los
 * efectos observables: el status, el cuerpo completo, el `date`/el rango
 * devueltos y los contadores de lectura de los dobles.
 *
 * - S1 — las notas del día: `GET /api/seniors/:id/logbook?date=`, en orden de
 *   `createdAt` ASCENDENTE (el de la línea de tiempo), con `date` ausente = el
 *   hoy del perfil, `date` inválida = `400 INVALID_DATE` y un perfil sin notas
 *   = `200` con `[]`.
 * - S2 — el avance: `GET /api/seniors/:id/progress?period=day|week|month`,
 *   una sola ruta para los tres alcances, `from`/`to` inclusivos en `YYYY-MM-DD`,
 *   `period` inválido = `400 INVALID_PERIOD` juzgado antes de la autoridad y
 *   `period` ausente = `day`.
 * - S3/S4 — las cuatro cifras derivadas al leer, con el invariante
 *   `completed + expired + pending === total`, la vencida fuera de completadas
 *   y de pendientes, y el día vacío con todas en cero.
 * - S6 — quién lee: las TRES relaciones con `SeniorActorPort` —sobre los
 *   guards `requireSession` + `requireActivityActor`, nunca `requireCaregiver`:
 *   con ese guard el adulto mayor recibiría `403` y no `200`—. Ajeno,
 *   inexistente y mal formado son el `404 SENIOR_NOT_FOUND` uniforme.
 * - S7 — el detalle del día pasado lo sirven `GET …/activities?date=` y
 *   `GET …/omissions?date=` (HU-017/HU-020): acá se pina que el detalle y las
 *   cifras del avance son COHERENTES, sin duplicar la lectura.
 *
 * El dominio puro del rango y de la agregación vive en
 * `backend/src/modules/logbook/domain/progress.ts` y se ejercita por estas
 * rutas; la persistencia real de las notas se pinea contra Mongo en
 * `logEntryReads.mongo.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { INVALID_DATE_MESSAGE } from '../src/modules/logbook/application/logbookMessages.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import type { ActivityStatus } from '../src/modules/activities/domain/activity.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  get,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
/** Sábado 14 de marzo de 2026: su semana ISO es del lunes 09 al domingo 15. */
const SABADO = '2026-03-14';
/** El lunes de esa misma semana, para sembrar otra parte del rango. */
const LUNES = '2026-03-09';
/** Sábado 28 de febrero de 2026: su semana ISO CRUZA el borde de mes. */
const FECHA_EN_BORDE = '2026-02-28';
/** Lo que el registro de S4 de HU-017 guardó cuando esas ocurrencias se decidieron. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');
/** S2: el mensaje del 400, literal: no nombra ningún campo interno del perfil. */
const INVALID_PERIOD_MESSAGE = 'El período del avance no es válido: usá day, week o month';

let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

let activityIdCounter = 0;
function nextActivityId(): string {
  activityIdCounter += 1;
  return `507f1f77bcf86cd79943${String(activityIdCounter).padStart(4, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface CaregiverSession {
  token: string;
  userId: string;
  email: string;
}

/** Registra, verifica y loguea un familiar por HTTP real, con id de ObjectId. */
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

/** Da de alta un perfil por HTTP: quien lo crea queda `OWNER` (el de confianza). */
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

/** Vincula a un familiar `ACTIVE` sin pasar por la invitación (post-aceptación). */
function linkCaregiver(
  harness: Harness,
  seniorId: string,
  caregiverId: string,
  role: 'OWNER' | 'FAMILY',
): void {
  harness.seniorRepo.links.push({
    seniorId,
    caregiverId,
    role,
    status: 'ACTIVE',
    invitedBy: null,
    createdAt: FIXED_NOW,
  });
}

/** Una sesión `SENIOR` sin credenciales (L3): la cuenta se siembra directamente. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function logbookPath(seniorId: string, date?: string): string {
  const base = `${SENIORS}/${seniorId}/logbook`;
  return date === undefined ? base : `${base}?date=${date}`;
}

function logbookQuery(seniorId: string, query: string): string {
  return `${SENIORS}/${seniorId}/logbook?${query}`;
}

interface ProgressQuery {
  period?: string;
  date?: string;
}

function progressPath(seniorId: string, query: ProgressQuery = {}): string {
  const params: string[] = [];
  if (query.period !== undefined) params.push(`period=${query.period}`);
  if (query.date !== undefined) params.push(`date=${query.date}`);
  const base = `${SENIORS}/{seniorId}/progress`.replace('{seniorId}', seniorId);
  return params.length === 0 ? base : `${base}?${params.join('&')}`;
}

/** La query CRUDA de progress, para los casos que Express parsea como arreglo. */
function progressQueryString(seniorId: string, query: string): string {
  return `${SENIORS}/{seniorId}/progress`.replace('{seniorId}', seniorId) + `?${query}`;
}

/** El instante de una hora de pared, sin `!`: si no existe, el test falla acá. */
function instant(day: string, time: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${time}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${time} de ${timezone} debería existir`);
  return resolved;
}

/** Escribe una nota por el camino REAL de la HU-021 (POST), con reloj elegido. */
async function seedNote(
  harness: Harness,
  base: string,
  options: {
    token: string;
    seniorId: string;
    now: Date;
    date?: string;
    content?: string;
  },
): Promise<void> {
  const before = harness.logEntryRepo.createCalls;
  harness.clock.now = options.now;
  const created = await post(
    base,
    logbookPath(options.seniorId),
    {
      content: options.content ?? 'Almuerzo completo y caminata de 30 minutos',
      ...(options.date === undefined ? {} : { date: options.date }),
    },
    auth(options.token),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  assert.equal(harness.logEntryRepo.createCalls, before + 1);
}

/**
 * Una ocurrencia persistida como la deja su caso de uso de origen: la hora
 * resuelta, el snapshot de la zona y —si ya se decidió o confirmó— sus marcas.
 */
function seedOccurrence(
  harness: Harness,
  options: {
    seniorId: string;
    createdBy: string;
    scheduledAt: Date;
    timezone?: string;
    status?: ActivityStatus;
    deletedAt?: Date;
    title?: string;
    completedAt?: Date;
  },
): string {
  const status = options.status ?? 'PENDING_APPROVAL';
  const decided = status !== 'PENDING_APPROVAL';
  const id = nextActivityId();
  harness.activityRepo.seed({
    id,
    seniorId: options.seniorId,
    title: options.title ?? 'Caminata matutina',
    scheduledAt: options.scheduledAt,
    timezone: options.timezone ?? BOGOTA,
    status,
    createdBy: options.createdBy,
    createdAt: FIXED_NOW,
    updatedAt: decided ? DECIDED_AT : FIXED_NOW,
    ...(decided ? { approvedBy: options.createdBy, approvedAt: DECIDED_AT } : {}),
    ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
    ...(options.completedAt === undefined ? {} : { completedAt: options.completedAt }),
  });
  return id;
}

interface NotePayload {
  id: string;
  seniorId: string;
  date: string;
  content: string;
  createdBy: string;
  createdAt: string;
}

interface LogbookBody {
  date: string;
  notes: NotePayload[];
}

interface ProgressBody {
  period: string;
  from: string;
  to: string;
  summary: { total: number; completed: number; expired: number; pending: number };
}

// ─── S1: las notas del día, en orden de escritura ──────────────────────────

test('S1: las notas del día salen por createdAt ascendente, aunque se escribieran en otro orden', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'lectura@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // Tres notas con el reloj DESCOLCADO a propósito: la de las 06:00 se
    // escribe TERCERA en tiempo de siembra, así que si la lectura devolviera
    // el orden de inserción, este test lo delataría. El orden que la HU pide
    // es el de createdAt — el orden en que el familiar las escribió (S1).
    await seedNote(harness, base, {
      token: dueña.token,
      seniorId,
      now: instant(SABADO, '07:00'),
      date: SABADO,
      content: 'Almuerzo completo',
    });
    await seedNote(harness, base, {
      token: dueña.token,
      seniorId,
      now: instant(SABADO, '06:00'),
      date: SABADO,
      content: 'Caminata de la mañana',
    });
    await seedNote(harness, base, {
      token: dueña.token,
      seniorId,
      now: instant(SABADO, '15:30'),
      date: SABADO,
      content: 'Meriendas',
    });

    const response = await get(base, logbookPath(seniorId, SABADO), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as LogbookBody;
    // S1: el sobre es EXACTAMENTE { date, notes }.
    assert.deepEqual(Object.keys(body).sort(), ['date', 'notes']);
    assert.equal(body.date, SABADO);
    assert.deepEqual(
      body.notes.map((note) => note.content),
      ['Caminata de la mañana', 'Almuerzo completo', 'Meriendas'],
    );
    // S1: cada nota se serializa con los SEIS campos del alta, ni uno más.
    for (const note of body.notes) {
      assert.deepEqual(Object.keys(note).sort(), [
        'content',
        'createdAt',
        'createdBy',
        'date',
        'id',
        'seniorId',
      ]);
      assert.equal(note.date, SABADO);
      assert.equal(note.seniorId, seniorId);
    }
    // El orden lo puso createdAt: los tres instantes, ascendentes.
    const createdAt = body.notes.map((note) => note.createdAt);
    assert.deepEqual([...createdAt].sort(), createdAt);
    assert.deepEqual([...new Set(createdAt)].length, 3);

    // Y la lectura es exactamente UNA: la por día.
    assert.equal(harness.logEntryRepo.createCalls, 3);
    assert.equal(harness.logEntryRepo.byDayCalls, 1);
  });
});

test('S1: sin date es el hoy del perfil, las notas de otro día no salen, y sin notas es 200 con []', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'hoy-notas@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El reloj del arnés: las 08:30 del 12 de marzo en Bogotá → EL hoy del
    // perfil es el 12, no el del servidor en UTC.
    harness.clock.now = instant('2026-03-12', '08:30');

    // Una nota del día de hoy (sin date en el POST: el hoy del perfil) y otra
    // de la semana pasada: la segunda no puede filtrarse en la lectura.
    await seedNote(harness, base, {
      token: dueña.token,
      seniorId,
      now: instant('2026-03-12', '07:00'),
      content: 'nota de hoy',
    });
    await seedNote(harness, base, {
      token: dueña.token,
      seniorId,
      now: instant('2026-03-05', '09:00'),
      date: '2026-03-05',
      content: 'nota de otro día',
    });
    // El reloj vuelve al hoy del perfil: cada POST ya leyó el suyo, y la
    // LECTURA del `hoy` tiene que hacerse con el reloj de arriba, no con el
    // descolgado del POST anterior.
    harness.clock.now = instant('2026-03-12', '08:30');

    const sinDate = await get(base, logbookPath(seniorId), auth(dueña.token));

    assert.equal(sinDate.status, 200, `cuerpo: ${sinDate.text}`);
    const body = sinDate.json as LogbookBody;
    assert.equal(body.date, '2026-03-12');
    assert.deepEqual(
      body.notes.map((note) => note.content),
      ['nota de hoy'],
    );

    // S1: un perfil sin notas es 200 con [] — no un 404 ni un error.
    const sinNotas = await get(
      base,
      logbookPath(await createSenior(base, dueña.token)),
      auth(dueña.token),
    );
    assert.equal(sinNotas.status, 200, `cuerpo: ${sinNotas.text}`);
    assert.deepEqual(sinNotas.json, { date: '2026-03-12', notes: [] });
    assert.equal(harness.logEntryRepo.byDayCalls, 2);

    // S1: una date inválida es el MISMO INVALID_DATE de la escritura, y se
    // juzga ANTES de la autoridad: una intrusa sin vínculo también recibe el
    // 400 — una validación posterior devolvería el 404 del slice.
    for (const query of ['date=', 'date=2026-02-30', 'date=ayer', 'date=a&date=b']) {
      const invalida = await get(base, logbookQuery(seniorId, query), auth(dueña.token));
      assert.equal(invalida.status, 400, `query "${query}": ${invalida.text}`);
      const envelope = errorEnvelope(invalida.json);
      assert.equal(envelope.code, 'INVALID_DATE', `query "${query}"`);
      assert.equal(envelope.message, INVALID_DATE_MESSAGE, `query "${query}"`);
      assert.deepEqual(envelope.details, { field: 'date' }, `query "${query}"`);
    }
    const intrusa = await seedCaregiver(harness, base, 'intrusa-notas@example.com');
    const ajeno = await get(
      base,
      logbookPath(seniorId, '2026-02-30'),
      auth(intrusa.token),
    );
    assert.equal(ajeno.status, 400, `cuerpo: ${ajeno.text}`);
    assert.equal(errorEnvelope(ajeno.json).code, 'INVALID_DATE');
    // Ningún 400 consume lectura: siguen siendo las dos acumuladas.
    assert.equal(harness.logEntryRepo.byDayCalls, 2);
  });
});

// ─── S2/S5: una sola ruta de avance para los tres alcances ─────────────────

test('S2: los tres period con sus from/to: el día, la semana ISO y el mes calendario', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'rangos@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // Ocurrencias repartidas por el rango, con el reloj muy lejos (abril) para
    // que toda sin marca se VENZA y ninguna quede pendiente: así las cifras
    // sólo dependen del rango.
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(LUNES, '08:00'),
      status: 'APPROVED',
      completedAt: instant(LUNES, '09:00'),
      title: 'Desayuno del lunes',
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-10', '08:00'),
      status: 'APPROVED',
      title: 'Caminata del martes',
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '08:00'),
      status: 'APPROVED',
      completedAt: instant(SABADO, '09:30'),
      title: 'Desayuno del sábado',
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '10:00'),
      status: 'APPROVED',
      title: 'Almuerzo del sábado',
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-20', '08:00'),
      status: 'APPROVED',
      completedAt: instant('2026-03-20', '08:30'),
      title: 'De la semana siguiente',
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-04-05', '08:00'),
      status: 'APPROVED',
      completedAt: instant('2026-04-05', '08:30'),
      title: 'Del mes siguiente',
    });
    harness.clock.now = new Date('2026-04-01T12:00:00.000Z');

    // S2: el DÍA.
    const dia = await get(
      base,
      progressPath(seniorId, { period: 'day', date: SABADO }),
      auth(dueña.token),
    );
    assert.equal(dia.status, 200, `cuerpo: ${dia.text}`);
    const cuerpoDia = dia.json as ProgressBody;
    assert.deepEqual(
      Object.keys(cuerpoDia).sort(),
      ['from', 'period', 'summary', 'to'],
    );
    assert.deepEqual(cuerpoDia, {
      period: 'day',
      from: SABADO,
      to: SABADO,
      summary: { total: 2, completed: 1, expired: 1, pending: 0 },
    });

    // S5: la SEMANA del sábado 14 es la ISO del lunes 09 al domingo 15, CONTENIDA
    // en el mes: no empieza el 14 ni termina el 15.
    const semana = await get(
      base,
      progressPath(seniorId, { period: 'week', date: SABADO }),
      auth(dueña.token),
    );
    assert.equal(semana.status, 200, `cuerpo: ${semana.text}`);
    const cuerpoSemana = semana.json as ProgressBody;
    assert.equal(cuerpoSemana.period, 'week');
    assert.equal(cuerpoSemana.from, '2026-03-09');
    assert.equal(cuerpoSemana.to, '2026-03-15');
    // Los cuatro del lunes-martes-sábado entran; la del viernes 20 no.
    assert.deepEqual(cuerpoSemana.summary, { total: 4, completed: 2, expired: 2, pending: 0 });

    // S5: el MES calendario completo, del 01 al 31 de marzo.
    const mes = await get(
      base,
      progressPath(seniorId, { period: 'month', date: SABADO }),
      auth(dueña.token),
    );
    assert.equal(mes.status, 200, `cuerpo: ${mes.text}`);
    const cuerpoMes = mes.json as ProgressBody;
    assert.equal(cuerpoMes.period, 'month');
    assert.equal(cuerpoMes.from, '2026-03-01');
    assert.equal(cuerpoMes.to, '2026-03-31');
    assert.deepEqual(cuerpoMes.summary, { total: 5, completed: 3, expired: 2, pending: 0 });

    // S5: el BORDE DE MES — el sábado 28 de febrero pertenece a una semana que
    // CRUZA: lunes 23 de febrero a domingo 01 de marzo.
    const semanaDelBorde = await get(
      base,
      progressPath(seniorId, { period: 'week', date: FECHA_EN_BORDE }),
      auth(dueña.token),
    );
    assert.equal(semanaDelBorde.status, 200, `cuerpo: ${semanaDelBorde.text}`);
    const cuerpoBorde = semanaDelBorde.json as ProgressBody;
    assert.equal(cuerpoBorde.period, 'week');
    assert.equal(cuerpoBorde.from, '2026-02-23');
    assert.equal(cuerpoBorde.to, '2026-03-01');
    assert.deepEqual(cuerpoBorde.summary, { total: 0, completed: 0, expired: 0, pending: 0 });

    // Y el mes completo de ese mismo borde: febrero tiene 28 días en 2026.
    const mesDelBorde = await get(
      base,
      progressPath(seniorId, { period: 'month', date: FECHA_EN_BORDE }),
      auth(dueña.token),
    );
    assert.equal(mesDelBorde.status, 200, `cuerpo: ${mesDelBorde.text}`);
    assert.deepEqual(mesDelBorde.json, {
      period: 'month',
      from: '2026-02-01',
      to: '2026-02-28',
      summary: { total: 0, completed: 0, expired: 0, pending: 0 },
    });

    // Los cinco GET del avance de arriba hicieron EXACTAMENTE cinco lecturas
    // del rango — una por pedido, no una por relación.
    assert.equal(harness.activityRepo.routineCalls, 5);
  });
});

test('S2/S5: period ausente es day con el hoy del perfil, y period inválido es INVALID_PERIOD antes de la autoridad', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'periodo@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa-periodo@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const hoy = '2026-03-12';
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(hoy, '07:00'),
      status: 'APPROVED',
      completedAt: instant(hoy, '07:40'),
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(hoy, '18:00'),
      status: 'APPROVED',
    });
    harness.clock.now = instant(hoy, '09:05');

    // S2: sin period, el default es DAY; sin date, el hoy del perfil.
    const ausente = await get(base, progressPath(seniorId), auth(dueña.token));
    assert.equal(ausente.status, 200, `cuerpo: ${ausente.text}`);
    assert.deepEqual(ausente.json, {
      period: 'day',
      from: hoy,
      to: hoy,
      summary: { total: 2, completed: 1, expired: 0, pending: 1 },
    });

    // S2: period inválido → 400 INVALID_PERIOD con details.field 'period',
    // ANTES de la autoridad: una intrusa sin vínculo también recibe el 400 —
    // y nada se leyó.
    for (const query of [
      'period=year',
      'period=',
      'period=dia',
      'period=DAY',
      'period=day&period=week',
      'period=2026-03-12',
    ]) {
      const invalida = await get(
        base,
        progressQueryString(seniorId, query),
        auth(dueña.token),
      );
      assert.equal(invalida.status, 400, `query "${query}": ${invalida.text}`);
      const envelope = errorEnvelope(invalida.json);
      assert.equal(envelope.code, 'INVALID_PERIOD', `query "${query}"`);
      assert.equal(envelope.message, INVALID_PERIOD_MESSAGE, `query "${query}"`);
      assert.deepEqual(envelope.details, { field: 'period' }, `query "${query}"`);
    }
    const ajeno = await get(
      base,
      progressQueryString(seniorId, 'period=year'),
      auth(intrusa.token),
    );
    assert.equal(ajeno.status, 400, `cuerpo: ${ajeno.text}`);
    assert.equal(errorEnvelope(ajeno.json).code, 'INVALID_PERIOD');
    // Un 400 de forma no consume ninguna lectura.
    assert.equal(harness.activityRepo.routineCalls, 1);

    // S2: la date inválida comparte la suerte del avance: el MISMO
    // INVALID_DATE de la rutina, también antes de la autoridad.
    const fechaMala = await get(
      base,
      progressPath(seniorId, { period: 'week', date: '2026-02-30' }),
      auth(intrusa.token),
    );
    assert.equal(fechaMala.status, 400, `cuerpo: ${fechaMala.text}`);
    assert.equal(errorEnvelope(fechaMala.json).code, 'INVALID_DATE');
    assert.deepEqual(errorEnvelope(fechaMala.json).details, { field: 'date' });
    // Un 400 de forma no consume ninguna lectura extra.
    assert.equal(harness.activityRepo.routineCalls, 1);
  });
});

// ─── S3/S4: las cuatro cifras derivadas, con el invariante ─────────────────

test('S3/S4: el invariante completed + expired + pending = total, con la vencida fuera de los dos conjuntos', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'cifras@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El reloj DENTRO del día: 09:05 del sábado. Con ese instante:
    // - la de las 06:00 sin marca lleva 3 horas: VENCIDA;
    // - la de las 07:00 se confirmó: COMPLETADA;
    // - la de las 09:00 lleva 5 minutos: PENDIENTE (el plazo de 30 corre);
    // - la de las 05:00 se confirmó A LAS 20:00 (tarde): COMPLETADA — una
    //   confirmación tardía saca la ocurrencia del conjunto vencido.
    const vencida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '06:00'),
      status: 'APPROVED',
      title: 'Caminata vencida',
    });
    const completada = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '07:00'),
      status: 'APPROVED',
      completedAt: instant(SABADO, '07:40'),
      title: 'Desayuno',
    });
    const pendiente = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '09:00'),
      status: 'APPROVED',
      title: 'Almuerzo por venir',
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '05:00'),
      status: 'APPROVED',
      completedAt: instant(SABADO, '20:00'),
      title: 'Insulina confirmada tarde',
    });
    harness.clock.now = instant(SABADO, '09:05');

    const response = await get(
      base,
      progressPath(seniorId, { period: 'day', date: SABADO }),
      auth(dueña.token),
    );

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const resumen = (response.json as ProgressBody).summary;
    // S3: las cifras derivadas, el invariante EXACTO.
    assert.deepEqual(resumen, { total: 4, completed: 2, expired: 1, pending: 1 });
    assert.equal(resumen.completed + resumen.expired + resumen.pending, resumen.total);
    // S4: por construcción con isOmitted (la marca ausente no venció), los dos
    // conjuntos son disjuntos: nada se cuenta en los dos lugares ni fuera.
    assert.equal(resumen.completed + resumen.expired <= resumen.total, true);
    assert.ok(
      !('vencida' in resumen) && !('completada' in resumen),
      'ninguna clave de estado nueva en el resumen',
    );
    assert.deepEqual(Object.keys(resumen).sort(), ['completed', 'expired', 'pending', 'total']);
    assert.ok(vencida !== undefined && completada !== undefined && pendiente !== undefined);

    // S3: NADA se escribió: la agregación es derivada al leer.
    assert.equal(harness.activityRepo.completionCalls, 0);
    assert.equal(harness.activityRepo.decideCalls, 0);
    assert.equal(harness.activityRepo.retireCalls, 0);
    assert.equal(harness.logEntryRepo.createCalls, 0);

    // S3/S4: un día sin ocurrencias del perfil es el resumen en CERO, no un
    // error — la invariante también tiene que sostenerse con total = 0.
    const vacio = await get(
      base,
      progressPath(await createSenior(base, dueña.token), { period: 'day', date: SABADO }),
      auth(dueña.token),
    );
    assert.equal(vacio.status, 200, `cuerpo: ${vacio.text}`);
    assert.deepEqual(vacio.json, {
      period: 'day',
      from: SABADO,
      to: SABADO,
      summary: { total: 0, completed: 0, expired: 0, pending: 0 },
    });
  });
});

// ─── S6: quién lee la bitácora y el avance ─────────────────────────────────

test('S6: el adulto mayor y cualquier familiar vinculado LEEN logbook y progress; el resto 404; sin sesión 401', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-lectura@example.com');
    const cuñada = await seedCaregiver(harness, base, 'cunada-lectura@example.com');
    const ajeno = await seedCaregiver(harness, base, 'ajeno-lectura@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, cuñada.userId, 'FAMILY');
    await seedNote(harness, base, {
      token: dueña.token,
      seniorId,
      now: instant(SABADO, '07:00'),
      date: SABADO,
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '08:00'),
      status: 'APPROVED',
      completedAt: instant(SABADO, '09:00'),
    });
    harness.clock.now = instant(SABADO, '09:05');

    // S6: la sesión del PROPIO adulto mayor, SIN credenciales (L3). Con el
    // requireCaregiver de la escritura esto daría 403: acá pina que lee (R2).
    const seniorToken = seniorSession(harness, seniorId, 'rosa-lectura@example.com');
    const logbookPropia = await get(base, logbookPath(seniorId, SABADO), auth(seniorToken));
    assert.equal(logbookPropia.status, 200, `cuerpo: ${logbookPropia.text}`);
    assert.equal((logbookPropia.json as LogbookBody).date, SABADO);
    const progressPropia = await get(
      base,
      progressPath(seniorId, { date: SABADO }),
      auth(seniorToken),
    );
    assert.equal(progressPropia.status, 200, `cuerpo: ${progressPropia.text}`);
    assert.equal((progressPropia.json as ProgressBody).summary.total, 1);

    // S6: un familiar vinculado SIN la etiqueta de confianza también lee —
    // mirar no decide (el 403 es sólo del acto de aprobar, no del de ver).
    for (const [label, ejecutor] of [
      ['logbook', cuñada.token],
      ['progress', cuñada.token],
    ] as const) {
      const response =
        label === 'logbook'
          ? await get(base, logbookPath(seniorId, SABADO), auth(ejecutor))
          : await get(base, progressPath(seniorId, { date: SABADO }), auth(ejecutor));
      assert.equal(response.status, 200, `cuñada ${label}: ${response.text}`);
    }

    // S6: un perfil ajeno y un id mal formado son el MISMO 404 del slice —
    // byte a byte, sin details que digan cuál fue.
    const bodies: unknown[] = [];
    for (const target of [seniorId, 'no-es-un-object-id']) {
      const logbookAjeno = await get(base, logbookPath(target, SABADO), auth(ajeno.token));
      assert.equal(logbookAjeno.status, 404, `cuerpo: ${logbookAjeno.text}`);
      const progressAjeno = await get(
        base,
        progressPath(target, { date: SABADO }),
        auth(ajeno.token),
      );
      assert.equal(progressAjeno.status, 404, `cuerpo: ${progressAjeno.text}`);
      const envelope = errorEnvelope(logbookAjeno.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');
      bodies.push(logbookAjeno.json, progressAjeno.json);
    }
    assert.equal(new Set(bodies.map((body) => JSON.stringify(body))).size, 1);

    // S6: una sesión SENIOR sobre un perfil que NO es la suya es el mismo 404:
    // nunca confirma que otro perfil exista.
    const otroSenior = await createSenior(base, dueña.token);
    const ladrónToken = seniorSession(harness, otroSenior, 'ladron@example.com');
    for (const target of [seniorId, 'no-es-un-object-id']) {
      const ajenoSenior = await get(base, logbookPath(target, SABADO), auth(ladrónToken));
      assert.equal(ajenoSenior.status, 404, `cuerpo: ${ajenoSenior.text}`);
      assert.equal(errorEnvelope(ajenoSenior.json).code, 'SENIOR_NOT_FOUND');
    }

    // S6: sin token no hay lectura — las dos rutas, con el 401 del guard de
    // sesión. Nada de 403: el guard de la lectura admite los dos roles, y el
    // 403 sólo puede venir de un guard de rol que aquí no existe.
    for (const path of [logbookPath(seniorId, SABADO), progressPath(seniorId, { date: SABADO })]) {
      const sinToken = await get(base, path);
      assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
      assert.equal(errorEnvelope(sinToken.json).code, 'UNAUTHORIZED');
    }
  });
});

// ─── S7: el detalle del día pasado, coherente con el avance ───────────────

test('S7: el detalle de la agenda del día y las cifras del avance cuentan lo mismo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'detalle@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // Reloj DENTRO del día: 09:05 del sábado. A esa hora del mismo día hay una
    // completada, una vencida y una pendiente (5 minutos, dentro de la gracia).
    const vencida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '06:00'),
      status: 'APPROVED',
      title: 'Caminata',
    });
    const completada = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '07:00'),
      status: 'APPROVED',
      completedAt: instant(SABADO, '07:40'),
      title: 'Desayuno',
    });
    const pendiente = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(SABADO, '09:00'),
      status: 'APPROVED',
      title: 'Almuerzo',
    });
    harness.clock.now = instant(SABADO, '09:05');

    // S7: el detalle del día ya lo sirve la RUTINA de HU-017 — con una sola
    // lectura y sin ruta nueva.
    const agenda = await get(
      base,
      `${SENIORS}/{seniorId}/activities?date=${SABADO}`.replace('{seniorId}', seniorId),
      auth(dueña.token),
    );
    assert.equal(agenda.status, 200, `cuerpo: ${agenda.text}`);
    const cuerpoAgenda = agenda.json as { date: string; activities: Array<Record<string, unknown>> };
    assert.equal(cuerpoAgenda.date, SABADO);
    assert.deepEqual(cuerpoAgenda.activities.map((item) => item['id']), [
      vencida,
      completada,
      pendiente,
    ]);
    // El detalle distingue lo cumplido: la marca de HU-019 viaja por el mismo
    // mapeo aditivo, y sin confirmar no hay clave ni con null.
    const hecha = cuerpoAgenda.activities[1] as Record<string, unknown>;
    assert.equal(hecha['completedAt'], instant(SABADO, '07:40').toISOString());
    assert.equal('completedAt' in (cuerpoAgenda.activities[0] as Record<string, unknown>), false);
    assert.equal('completedAt' in (cuerpoAgenda.activities[2] as Record<string, unknown>), false);

    // Y las cifras del avance cuentan lo MISMO: un completado (con marca), una
    // vencida (sin marca, ya pasó la gracia) y un pendiente (sin marca, dentro).
    const avance = await get(
      base,
      progressPath(seniorId, { date: SABADO }),
      auth(dueña.token),
    );
    assert.equal(avance.status, 200, `cuerpo: ${avance.text}`);
    const resumen = (avance.json as ProgressBody).summary;
    assert.deepEqual(resumen, { total: 3, completed: 1, expired: 1, pending: 1 });
    // Coherencia exacta entre las dos lecturas: los con marca del detalle son
    // el completado del resumen.
    const conMarca = cuerpoAgenda.activities.filter((item) => 'completedAt' in item);
    assert.equal(conMarca.length, resumen.completed);

    // S7: UN DÍA PASADO de verdad — el reloj dos días después: la que era
    // pendiente queda vencida, el pendiente cae a cero y las cifras del
    // pasado se derivan igual.
    harness.clock.now = instant('2026-03-16', '10:00');
    const pasada = await get(
      base,
      progressPath(seniorId, { date: SABADO }),
      auth(dueña.token),
    );
    assert.equal(pasada.status, 200, `cuerpo: ${pasada.text}`);
    assert.deepEqual((pasada.json as ProgressBody).summary, {
      total: 3,
      completed: 1,
      expired: 2,
      pending: 0,
    });
    const agendaPasada = await get(
      base,
      `${SENIORS}/{seniorId}/activities?date=${SABADO}`.replace('{seniorId}', seniorId),
      auth(dueña.token),
    );
    assert.equal(agendaPasada.status, 200, `cuerpo: ${agendaPasada.text}`);
    assert.deepEqual(
      (agendaPasada.json as { date: string }).date,
      SABADO,
    );
    assert.equal((agendaPasada.json as { activities: unknown[] }).activities.length, 3);
    assert.equal(harness.logEntryRepo.createCalls, 0);
  });
});

// S5 — la frontera de día tolera el cambio de horario que se come las 00:00.
// `dayWindow` resuelve ese hueco al primer instante del día (`fromZonedTime`), así
// que un rango que empieza o termina en un día así tiene que responder `200` y no
// el `400 INVALID_DATE` de la guarda defensiva (`review-82f68689595d7b27`,
// R3-001: se afirma que la suposición «el perfil validado nunca da `null`» es
// falsa; este pin la ejercita contra las zonas reales donde el reloj salta a
// medianoche y documenta que la guarda nunca se alcanza por esa vía).
test('S5: un día con cambio de horario a medianoche no rompe el rango', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'santiago@example.com');
    // América/Santiago: el 2026-09-06 el reloj salta de 00:00 a 01:00.
    const seniorId = await createSenior(base, dueña.token, 'America/Santiago');

    // Las tres fronteras que puede tocar un día así. El 2026-09-06 es domingo,
    // así que su semana ISO EMPIEZA el lunes 08-31 y TERMINA en el día del
    // salto: la frontera de cierre se resuelve con el día siguiente (09-07).
    const semana = await get(
      base,
      progressPath(seniorId, { period: 'week', date: '2026-09-06' }),
      auth(dueña.token),
    );
    assert.equal(semana.status, 200, `cuerpo: ${semana.text}`);
    const semanaBody = semana.json as ProgressBody;
    assert.equal(semanaBody.from, '2026-08-31');
    assert.equal(semanaBody.to, '2026-09-06');

    const mes = await get(
      base,
      progressPath(seniorId, { period: 'month', date: '2026-09-06' }),
      auth(dueña.token),
    );
    assert.equal(mes.status, 200, `cuerpo: ${mes.text}`);
    assert.equal((mes.json as ProgressBody).from, '2026-09-01');
    assert.equal((mes.json as ProgressBody).to, '2026-09-30');

    // Y el día suelto del salto: acá la frontera `from` ES el día sin 00:00,
    // que es exactamente lo que `dayWindow` resuelve al primer instante del día.
    const dia = await get(
      base,
      progressPath(seniorId, { period: 'day', date: '2026-09-06' }),
      auth(dueña.token),
    );
    assert.equal(dia.status, 200, `cuerpo: ${dia.text}`);
    assert.equal((dia.json as ProgressBody).from, '2026-09-06');
    assert.equal((dia.json as ProgressBody).to, '2026-09-06');
  });
});
