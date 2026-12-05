/**
 * HU-017/T3 — la rutina del día por HTTP (S3, S14).
 *
 * `GET /api/seniors/:id/activities?date=YYYY-MM-DD` del contrato de
 * `docs/activities-api.md`, contra el servidor Express REAL del arnés
 * (`makeHarness`), con el reloj inyectable y el doble del repositorio. Cada test
 * dice qué `S#` pina y afirma TODOS los efectos observables: el status, el
 * cuerpo completo, el `date` devuelto y el contador de lecturas del doble.
 *
 * - S3 — «una actividad rechazada no aparece en la rutina del adulto mayor»: es
 *   el criterio 3 del backlog y se vuelve observable acá, con una serie de cinco
 *   ocurrencias del mismo día y estados mezclados.
 * - S14 — la rutina es la de UN día LOCAL, resuelto contra el `timezone` del
 *   perfil: sólo `APPROVED` y no retiradas, en orden de hora, sin `date` = hoy en
 *   la zona del perfil, `date` inválida = `400 INVALID_DATE`, y las tres
 *   relaciones de S7 pueden leerla porque mirar no decide.
 *
 * La persistencia real del filtro y del intervalo vive en
 * `activityRoutine.mongo.test.ts` —NO se duplica el mismo caso acá— y el dominio
 * puro del día local, en `routine.ts` (lo ejercita el pin de Mongo).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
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
/** S14: el mismo instante cae un día antes en Bogotá que en Kiritimati (+14). */
const KIRITIMATI = 'Pacific/Kiritimati';
/** Lo que el registro de S4 guardó cuando esas ocurrencias se decidieron. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');
/** S14: el mensaje del 400, literal: no nombra ningún campo interno del perfil. */
const INVALID_DATE_MESSAGE = 'La fecha de la rutina no es válida: usá el formato AAAA-MM-DD';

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
async function createSenior(
  base: string,
  token: string,
  timezone = BOGOTA,
): Promise<string> {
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

function routinePath(seniorId: string, date?: string): string {
  const base = `${SENIORS}/${seniorId}/activities`;
  return date === undefined ? base : `${base}?date=${date}`;
}

/** La query CRUDA, para los casos que Express parsea como arreglo (`date=a&date=b`). */
function routineQuery(seniorId: string, query: string): string {
  return `${SENIORS}/${seniorId}/activities?${query}`;
}

/** El instante de una hora de pared, sin `!`: si no existe, el test falla acá. */
function instant(day: string, time: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${time}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${time} de ${timezone} debería existir`);
  return resolved;
}

/**
 * Una ocurrencia persistida como la deja su caso de uso de origen: la hora
 * resuelta, el snapshot de la zona y —si ya se decidió— el registro de S4.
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
    /** HU-019/S9: la marca de cumplimiento, si la ocurrencia ya se confirmó. */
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

interface RoutineBody {
  date: string;
  activities: Array<Record<string, unknown>>;
}

function idsOf(body: RoutineBody): unknown[] {
  return body.activities.map((activity) => activity['id']);
}

// ─── S3/S14: sólo lo aprobado y no retirado, en orden de hora ──────────────

test('S3/S14: la rutina devuelve sólo las APPROVED del día, en orden de hora', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'rutina@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // Cinco ocurrencias del MISMO día local con estados mezclados, sembradas en
    // desorden a propósito: el orden de la respuesta es el de la hora, no el de
    // la siembra. Dos aprobadas, dos por aprobar y una rechazada.
    const nueve = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '09:00'),
      status: 'APPROVED',
      title: 'Desayuno',
    });
    const siete = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '07:00'),
      status: 'PENDING_APPROVAL',
      title: 'Tomar la presión',
    });
    const seis = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '06:00'),
      status: 'APPROVED',
      title: 'Caminata matutina',
    });
    const diez = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '10:00'),
      status: 'REJECTED',
      title: 'Yoga',
    });
    const ocho = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '08:00'),
      status: 'PENDING_APPROVAL',
      title: 'Almuerzo',
    });

    const response = await get(base, routinePath(seniorId, '2026-03-14'), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as RoutineBody;
    // S14: el sobre es exactamente `{ date, activities }`.
    assert.deepEqual(Object.keys(body).sort(), ['activities', 'date']);
    assert.equal(body.date, '2026-03-14');
    // S3: ni la rechazada ni las pendientes aparecen; S14: orden de hora.
    assert.deepEqual(idsOf(body), [seis, nueve]);
    assert.ok(!idsOf(body).includes(diez), 'la rechazada no está en la rutina');
    assert.ok(!idsOf(body).includes(siete) && !idsOf(body).includes(ocho));

    // S14: cada ocurrencia se serializa con el mismo mapeo del slice, y las
    // aprobadas llevan su registro de S4.
    const [primera] = body.activities;
    assert.ok(primera !== undefined);
    assert.deepEqual(Object.keys(primera).sort(), [
      'approvedAt',
      'approvedBy',
      'createdAt',
      'createdBy',
      'id',
      'scheduledAt',
      'seniorId',
      'status',
      'timezone',
      'title',
      'updatedAt',
    ]);
    assert.equal(primera['status'], 'APPROVED');
    assert.equal(primera['scheduledAt'], instant('2026-03-14', '06:00').toISOString());
    assert.equal(primera['approvedBy'], dueña.userId);
    assert.equal(primera['approvedAt'], DECIDED_AT.toISOString());

    // Una sola lectura de la rutina, y ningún documento se tocó.
    assert.equal(harness.activityRepo.routineCalls, 1);
    assert.equal(harness.activityRepo.activities.length, 5);
  });
});

test('S14: una ocurrencia aprobada y retirada no aparece en la rutina', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'retirada-rutina@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const retirada = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '08:00'),
      status: 'APPROVED',
      deletedAt: new Date('2026-03-13T18:00:00.000Z'),
      title: 'Caminata retirada',
    });
    const viva = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '09:00'),
      status: 'APPROVED',
      title: 'Desayuno',
    });

    const response = await get(base, routinePath(seniorId, '2026-03-14'), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    assert.deepEqual(idsOf(response.json as RoutineBody), [viva]);
    assert.ok(!idsOf(response.json as RoutineBody).includes(retirada));
    // La retirada sigue siendo el mismo documento: la rutina no la destruye.
    assert.equal(harness.activityRepo.activities.length, 2);
    assert.equal(harness.activityRepo.routineCalls, 1);
  });
});

// ─── S14: el día local es el de la zona del perfil ─────────────────────────

test('S14: el mismo instante cae en el día local de cada perfil, no en el del otro', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'zonas@example.com');
    const seniorBogota = await createSenior(base, dueña.token, BOGOTA);
    const seniorKiritimati = await createSenior(base, dueña.token, KIRITIMATI);

    // UN instante: 21:00 del 14 en Bogotá y 16:00 del 15 en Kiritimati (+14).
    const mismoInstante = new Date('2026-03-15T02:00:00.000Z');
    const enBogota = seedOccurrence(harness, {
      seniorId: seniorBogota,
      createdBy: dueña.userId,
      scheduledAt: mismoInstante,
      timezone: BOGOTA,
      status: 'APPROVED',
      title: 'Cena',
    });
    const enKiritimati = seedOccurrence(harness, {
      seniorId: seniorKiritimati,
      createdBy: dueña.userId,
      scheduledAt: mismoInstante,
      timezone: KIRITIMATI,
      status: 'APPROVED',
      title: 'Desayuno',
    });

    // Cada perfil aparece SÓLO en su día local.
    const bogota14 = await get(base, routinePath(seniorBogota, '2026-03-14'), auth(dueña.token));
    assert.equal(bogota14.status, 200, `cuerpo: ${bogota14.text}`);
    assert.equal((bogota14.json as RoutineBody).date, '2026-03-14');
    assert.deepEqual(idsOf(bogota14.json as RoutineBody), [enBogota]);

    const bogota15 = await get(base, routinePath(seniorBogota, '2026-03-15'), auth(dueña.token));
    assert.equal(bogota15.status, 200, `cuerpo: ${bogota15.text}`);
    assert.deepEqual(idsOf(bogota15.json as RoutineBody), []);

    const kiritimati15 = await get(
      base,
      routinePath(seniorKiritimati, '2026-03-15'),
      auth(dueña.token),
    );
    assert.equal(kiritimati15.status, 200, `cuerpo: ${kiritimati15.text}`);
    assert.equal((kiritimati15.json as RoutineBody).date, '2026-03-15');
    assert.deepEqual(idsOf(kiritimati15.json as RoutineBody), [enKiritimati]);

    const kiritimati14 = await get(
      base,
      routinePath(seniorKiritimati, '2026-03-14'),
      auth(dueña.token),
    );
    assert.equal(kiritimati14.status, 200, `cuerpo: ${kiritimati14.text}`);
    assert.deepEqual(idsOf(kiritimati14.json as RoutineBody), []);
    assert.equal(harness.activityRepo.routineCalls, 4);
  });
});

test('S14: sin date la rutina es el hoy del perfil, y date explícito devuelve ese día', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'hoy@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const hoy = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-12', '10:00'),
      status: 'APPROVED',
      title: 'Caminata',
    });
    const ayer = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-11', '10:00'),
      status: 'APPROVED',
      title: 'Caminata de ayer',
    });

    // El reloj del arnés: las 08:30 del 12 de marzo en Bogotá.
    let clockReads = 0;
    const now = instant('2026-03-12', '08:30');
    Object.defineProperty(harness.clock, 'now', {
      configurable: true,
      get(): Date {
        clockReads += 1;
        return now;
      },
    });

    const sinDate = await get(base, routinePath(seniorId), auth(dueña.token));
    assert.equal(sinDate.status, 200, `cuerpo: ${sinDate.text}`);
    assert.equal((sinDate.json as RoutineBody).date, '2026-03-12');
    assert.deepEqual(idsOf(sinDate.json as RoutineBody), [hoy]);
    // S14: el reloj se lee SÓLO cuando el pedido no trae `date`.
    assert.equal(clockReads, 1);

    const explicito = await get(base, routinePath(seniorId, '2026-03-11'), auth(dueña.token));
    assert.equal(explicito.status, 200, `cuerpo: ${explicito.text}`);
    // El `date` de la respuesta es el pedido, no el del reloj.
    assert.equal((explicito.json as RoutineBody).date, '2026-03-11');
    assert.deepEqual(idsOf(explicito.json as RoutineBody), [ayer]);
    assert.equal(clockReads, 1, 'con date explícito el reloj no se lee');
    assert.equal(harness.activityRepo.routineCalls, 2);
  });
});

// ─── S14: la fecha del pedido ─────────────────────────────────────────────

test('S14: una date inválida es 400 INVALID_DATE y no consulta las ocurrencias', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'fecha@example.com');
    const seniorId = await createSenior(base, dueña.token);
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '08:00'),
      status: 'APPROVED',
    });

    // Las cinco formas inválidas: vacía, fecha que no existe en el calendario,
    // texto, sin cero a la izquierda y parámetro repetido (arreglo).
    for (const query of ['date=', 'date=2026-02-30', 'date=ayer', 'date=2026-3-1', 'date=a&date=b']) {
      const response = await get(base, routineQuery(seniorId, query), auth(dueña.token));
      assert.equal(response.status, 400, `query "${query}": ${response.text}`);
      const envelope = errorEnvelope(response.json);
      assert.equal(envelope.code, 'INVALID_DATE', `query "${query}"`);
      assert.equal(envelope.message, INVALID_DATE_MESSAGE, `query "${query}"`);
      const details = envelope.details as Record<string, unknown> | undefined;
      assert.equal(details?.['field'], 'date', `query "${query}"`);
    }
    // Ni siquiera lee: la forma del pedido se juzga antes de la autoridad.
    assert.equal(harness.activityRepo.routineCalls, 0);
  });
});

// ─── S7/S14: quién puede leer la rutina ───────────────────────────────────

test('S7/S14: el adulto mayor y cualquier vinculado leen la rutina; el resto recibe 404', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-rutina@example.com');
    const cuñada = await seedCaregiver(harness, base, 'cunada-rutina@example.com');
    const ajeno = await seedCaregiver(harness, base, 'ajeno-rutina@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, cuñada.userId, 'FAMILY');
    const activityId = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '08:00'),
      status: 'APPROVED',
    });
    const path = routinePath(seniorId, '2026-03-14');

    // S7: la sesión del propio adulto mayor (sin credenciales, L3).
    const seniorToken = seniorSession(harness, seniorId, 'rosarutina@example.com');
    const propia = await get(base, path, auth(seniorToken));
    assert.equal(propia.status, 200, `cuerpo: ${propia.text}`);
    assert.deepEqual(idsOf(propia.json as RoutineBody), [activityId]);

    // S14: mirar no decide — el familiar vinculado que NO es el de confianza
    // también lee la rutina. El 403 es sólo del acto de decidir (S2).
    const familiar = await get(base, path, auth(cuñada.token));
    assert.equal(familiar.status, 200, `cuerpo: ${familiar.text}`);
    assert.deepEqual(idsOf(familiar.json as RoutineBody), [activityId]);

    // Un perfil ajeno y un id mal formado son el MISMO 404 del slice.
    const bodies: unknown[] = [];
    for (const target of [seniorId, 'no-es-un-object-id']) {
      const response = await get(base, routinePath(target, '2026-03-14'), auth(ajeno.token));
      assert.equal(response.status, 404, `cuerpo: ${response.text}`);
      const envelope = errorEnvelope(response.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      bodies.push(response.json);
    }
    assert.equal(new Set(bodies.map((body) => JSON.stringify(body))).size, 1);

    // Sin token no hay rutina.
    const sinToken = await get(base, path);
    assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
    assert.equal(errorEnvelope(sinToken.json).code, 'UNAUTHORIZED');
  });
});

test('S14: un perfil sin actividades devuelve 200 con la agenda vacía', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'vacia@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const response = await get(base, routinePath(seniorId, '2026-03-14'), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    // S14: la agenda vacía no es un error — es un día sin rutina.
    assert.deepEqual(response.json, { date: '2026-03-14', activities: [] });
    assert.equal(harness.activityRepo.routineCalls, 1);
  });
});

// HU-018/S2 — la agenda del día tiene que poder distinguir «Pendiente» de
// «Completada» sin adivinar y sin una segunda lectura: la marca viaja en la
// rutina por el mismo mapeo aditivo de HU-019/S9. Sin `completedAt` el cliente
// sólo tendría el estado de aprobación, que dice si la actividad está permitida,
// no si se hizo — y esa distinción es el criterio que la tarjeta del adulto mayor
// tiene que mostrar con texto, ícono y forma, no sólo con color.
test('HU-018/S2: la rutina distingue completada de pendiente por completedAt', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'agenda@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const COMPLETED_AT = new Date('2026-03-14T13:35:00.000Z');
    const hecha = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '08:30'),
      status: 'APPROVED',
      title: 'Desayuno',
      completedAt: COMPLETED_AT,
    });
    const pendiente = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant('2026-03-14', '09:30'),
      status: 'APPROVED',
      title: 'Caminata matutina',
    });

    const response = await get(base, routinePath(seniorId, '2026-03-14'), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as RoutineBody;
    // Las dos están aprobadas: lo único que las diferencia es la marca.
    assert.deepEqual(idsOf(body), [hecha, pendiente]);
    const [primera, segunda] = body.activities;
    assert.ok(primera !== undefined && segunda !== undefined);
    assert.equal(primera['completedAt'], COMPLETED_AT.toISOString());
    // S9 aditivo: la pendiente no gana la clave ni con `null`.
    assert.equal('completedAt' in segunda, false);
    assert.equal(primera['status'], 'APPROVED');
    assert.equal(segunda['status'], 'APPROVED');
  });
});
