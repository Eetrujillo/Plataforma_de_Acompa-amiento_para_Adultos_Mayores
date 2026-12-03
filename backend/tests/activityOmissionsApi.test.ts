/**
 * HU-020/T3 — la lectura de omisiones por HTTP (S1-S8).
 *
 * `GET /api/seniors/:id/omissions?date=YYYY-MM-DD` del contrato de
 * `docs/activities-api.md`, contra el servidor Express REAL del arnés
 * (`makeHarness`), con el reloj inyectable y el doble del repositorio. Cada test
 * dice qué `S#` pina y afirma TODOS los efectos observables: el status, el
 * cuerpo completo, los contadores del doble (`routineCalls`, `completionCalls`)
 * y el día devuelto.
 *
 * Las decisiones del round que pina acá:
 *
 * - S1 — la clasificación es DERIVADA al leer y no se guarda: la lectura no
 *   escribe nada y la ocurrencia serializada no gana ninguna clave de estado
 *   nueva — el JSON sigue siendo el mapeo del slice;
 * - S2 — la ruta propia y el sobre `{ date, graceMinutes, omissions }`;
 * - S3 — la regla de los 30 minutos, con el borde INCLUSIVO;
 * - S4 — la unicidad por construcción: repetir la lectura devuelve el mismo
 *   conjunto y ninguna ocurrencia aparece dos veces;
 * - S5 — la confirmación tardía (HU-019) saca la ocurrencia del conjunto;
 * - S6 — quién lee: las tres relaciones, con el `404` uniforme del slice;
 * - S7 — el día es el mismo de la rutina: `date` inválida es `400 INVALID_DATE`
 *   antes de la autoridad y sin `date` es el hoy del perfil;
 * - S8 — un día sin omisiones es `200` con `omissions: []`, nunca un `404`.
 *
 * No hay push, socket ni barrido (D2/D3): el aviso lo emite la entrega de
 * alertas consumiendo ESTA fuente, y el refresco del panel es del cliente (D4).
 * La persistencia real del filtro vive en los pins de Mongo de la rutina —
 * `ListOmissions` reusa `activities.listRoutine(...)`— y el dominio puro
 * (`domain/omission.ts`) se ejercita por estas mismas rutas HTTP.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { OMISSION_GRACE_MINUTES } from '../src/modules/activities/domain/omission.ts';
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
  put,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
/** La ocurrencia del día: 08:30 del sábado 14 de marzo en Bogotá es `13:30Z`. */
const DAY = '2026-03-14';
const INVALID_DATE_MESSAGE = 'La fecha de la rutina no es válida: usá el formato AAAA-MM-DD';
/** Lo que el registro de S4 de HU-017 guardó cuando esas ocurrencias se decidieron. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');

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

function omissionsPath(seniorId: string, date?: string): string {
  const base = `${SENIORS}/${seniorId}/omissions`;
  return date === undefined ? base : `${base}?date=${date}`;
}

/** La query CRUDA, para los casos que Express parsea distinto (`date=` vacío). */
function omissionsQuery(seniorId: string, query: string): string {
  return `${SENIORS}/${seniorId}/omissions?${query}`;
}

/** El instante de una hora de pared, sin `!`: si no existe, el test falla acá. */
function instant(day: string, time: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${time}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${time} de ${timezone} debería existir`);
  return resolved;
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

interface OmissionsBody {
  date: string;
  graceMinutes: number;
  omissions: Array<Record<string, unknown>>;
}

function idsOf(body: OmissionsBody): unknown[] {
  return body.omissions.map((omission) => omission['id']);
}

// ─── S3: la regla de los 30 minutos ────────────────────────────────────────

test('S3: el borde de los 30 minutos es inclusivo: con 29 minutos pendiente, con 30 vencida', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'borde-omision@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // 08:30 de pared en Bogotá: la ventana de gracia cierra a las 09:00.
    const activityId = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '08:30'),
      status: 'APPROVED',
      title: 'Desayuno',
    });
    const path = omissionsPath(seniorId, DAY);

    // S3: a los 29 minutos el plazo no venció.
    harness.clock.now = instant(DAY, '08:59');
    const antes = await get(base, path, auth(dueña.token));
    assert.equal(antes.status, 200, `cuerpo: ${antes.text}`);
    const cuerpoAntes = antes.json as OmissionsBody;
    assert.deepEqual(cuerpoAntes, {
      date: DAY,
      graceMinutes: OMISSION_GRACE_MINUTES,
      omissions: [],
    });

    // S3: a los 30 minutos EXACTOS ya venció — el borde es inclusivo.
    harness.clock.now = instant(DAY, '09:00');
    const después = await get(base, path, auth(dueña.token));
    assert.equal(después.status, 200, `cuerpo: ${después.text}`);
    const cuerpoDespués = después.json as OmissionsBody;
    assert.equal(cuerpoDespués.date, DAY);
    assert.equal(cuerpoDespués.graceMinutes, OMISSION_GRACE_MINUTES);
    assert.deepEqual(idsOf(cuerpoDespués), [activityId]);

    // Dos lecturas y ningún documento escrito ni tocado.
    assert.equal(harness.activityRepo.routineCalls, 2);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S1: derivada al leer, sin estado nuevo ───────────────────────────────

test('S1: la lectura no escribe nada y la ocurrencia no gana ninguna clave de estado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'sin-estado@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const vencida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '06:00'),
      status: 'APPROVED',
      title: 'Caminata',
    });
    const aTiempo = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '18:00'),
      status: 'APPROVED',
      title: 'Cena',
    });
    const porAprobar = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '17:00'),
      status: 'PENDING_APPROVAL',
      title: 'Yoga',
    });
    harness.clock.now = instant(DAY, '09:00');

    const response = await get(base, omissionsPath(seniorId, DAY), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as OmissionsBody;
    // Sólo la vencida: la de las 18:00 todavía no lleva 30 minutos y la por
    // aprobar no participa aunque ya hubieran pasado.
    assert.deepEqual(idsOf(body), [vencida]);

    // S1: ningún documento escribió nada ni cambió. La lectura es exactamente
    // eso: la misma colección de siempre sobre `PUT …/completion` y el casco
    // del slice queda intacto.
    assert.equal(harness.activityRepo.completionCalls, 0);
    assert.equal(harness.activityRepo.decideCalls, 0);
    assert.equal(harness.activityRepo.retireCalls, 0);
    assert.equal(harness.activityRepo.activities.length, 3);
    for (const record of harness.activityRepo.activities) {
      // S1: el documento en el depósito tampoco ganó ninguna clave de estado
      // — ni `omitted`, ni un campo que dependa del reloj, ni un `completedAt`
      // inventado por la lectura. El único campo opcional que existe es el
      // registro de la decisión de HU-017.
      assert.ok(!('omitted' in record));
      assert.ok(!('vencida' in record));
      assert.ok(!('completedAt' in record));
      const claves = Object.keys(record).sort();
      if (record.id === porAprobar) {
        // Una por aprobar sigue con los nueve campos de HU-013.
        assert.deepEqual(claves, [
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
      } else {
        // Las aprobadas conservan la forma de una ocurrencia decidida: sin
        // marca, sin campo nuevo, igual que antes de que existiera este
        // endpoint.
        assert.deepEqual(claves, [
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
      }
    }

    // S1: la ocurrencia serializada es el MISMO mapeo del slice — los nueve
    // campos de HU-013 más su registro de decisión, y NADA más. Una clave de
    // estado nueva en el JSON rompería los contratos pineados, entonces
    // afirmamos el conjunto completo, nunca un `includes`.
    const [serializada] = body.omissions;
    assert.ok(serializada !== undefined);
    assert.deepEqual(Object.keys(serializada).sort(), [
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
    // S1: la rutina (HU-017) ve lo mismo — sin estado nuevo en ningún sobre.
    const rutina = await get(base, `${SENIORS}/${seniorId}/activities?date=${DAY}`, auth(dueña.token));
    assert.equal(rutina.status, 200, `cuerpo: ${rutina.text}`);
    const actividades = (rutina.json as { activities: Array<Record<string, unknown>> }).activities;
    // Las dos aprobadas están en la rutina (la 06:00 y la 18:00); la por
    // aprobar no. En ninguna gana una clave nueva.
    assert.deepEqual(
      actividades.map((item) => item['id']),
      [vencida, aTiempo],
    );
    for (const ocurrence of actividades) {
      assert.deepEqual(Object.keys(ocurrence).sort(), [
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
    }
  });
});

// ─── S4: unicidad por construcción ────────────────────────────────────────

test('S4: dos lecturas seguidas devuelven el mismo conjunto, y cada ocurrencia aparece una sola vez', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'unicidad@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const desayuno = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '07:00'),
      status: 'APPROVED',
      title: 'Desayuno',
    });
    // Dos ocurrencias del MISMO minuto: si la unicidad fuera un contador, la
    // segunda lectura corría el riesgo de duplicarlas o desyncronizarlas.
    const dilven = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '06:30'),
      status: 'APPROVED',
      title: 'Insulina',
    });
    const mismaHora = instant(DAY, '06:30');
    const comida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: mismaHora,
      status: 'APPROVED',
      title: 'Comida',
    });
    assert.notEqual(dilven, comida, 'dos ids distintos para la misma hora de pared');
    harness.clock.now = instant(DAY, '09:00');

    const primera = await get(base, omissionsPath(seniorId, DAY), auth(dueña.token));
    const segunda = await get(base, omissionsPath(seniorId, DAY), auth(dueña.token));

    assert.equal(primera.status, 200, `cuerpo: ${primera.text}`);
    assert.equal(segunda.status, 200, `cuerpo: ${segunda.text}`);
    const bodyUno = primera.json as OmissionsBody;
    const bodyDos = segunda.json as OmissionsBody;
    assert.equal(JSON.stringify(bodyUno), JSON.stringify(bodyDos));
    // S4: tres ocurrencias, ningún duplicado aunque dos comparten hora.
    assert.deepEqual(idsOf(bodyUno).sort(), [comida, desayuno, dilven].sort());
    assert.equal(new Set(idsOf(bodyUno)).size, 3);
    assert.equal(harness.activityRepo.routineCalls, 2);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S5: la confirmación tardía anula el aviso ────────────────────────────

test('S5: confirmar la omitida por PUT …/completion la saca del conjunto en la lectura siguiente', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'anulacion@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tarde = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '08:00'),
      status: 'APPROVED',
      title: 'Caminata tardía',
    });
    const otra = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '06:00'),
      status: 'APPROVED',
      title: 'Insulina',
    });
    harness.clock.now = instant(DAY, '09:00');

    const path = omissionsPath(seniorId, DAY);
    const antes = await get(base, path, auth(dueña.token));
    assert.equal(antes.status, 200, `cuerpo: ${antes.text}`);
    // Las dos vencieron: `tarde` al confirmarse, `otra` sigue.
    assert.deepEqual(idsOf(antes.json as OmissionsBody).sort(), [otra, tarde].sort());

    // HU-019: la confirmación tardía del adulto mayor. La regla del aviso no
    // cambia: la ocurrencia deja de cumplir (d) y desaparece de la lectura.
    const confirmada = await put(
      base,
      `${SENIORS}/${seniorId}/activities/${tarde}/completion`,
      {},
      auth(dueña.token),
    );
    assert.equal(confirmada.status, 200, `cuerpo: ${confirmada.text}`);
    assert.equal(
      (confirmada.json as { activity: { id: string } }).activity.id,
      tarde,
    );
    assert.equal(harness.activityRepo.completionCalls, 1);

    // La confirmación no borró a las demás: el conjunto era el derivado.
    const después = await get(base, path, auth(dueña.token));
    assert.equal(después.status, 200, `cuerpo: ${después.text}`);
    assert.deepEqual(idsOf(después.json as OmissionsBody), [otra]);
    // S5: no hay endpoint de cancelación; el hecho que la saca es confirmar.
    assert.equal(harness.activityRepo.activities.length, 2);
    assert.equal(harness.activityRepo.routineCalls, 2);
    assert.equal(harness.activityRepo.completionCalls, 1);
  });
});

// ─── S3/S1: lo que no entra al conjunto ───────────────────────────────────

test('S3/S1: la completada, la por aprobar y la rechazada no están; la vencida sin marca sí', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'estados@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // Vencida pero confirmada tarde: cumple HU-019/S9 y deja de cumplir la (d).
    const confirmada = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '06:00'),
      status: 'APPROVED',
      title: 'Cena confirmada tarde',
      completedAt: instant(DAY, '20:00'),
    });
    const vencida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '07:00'),
      status: 'APPROVED',
      title: 'Desayuno',
    });
    const pendiente = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '05:00'),
      status: 'PENDING_APPROVAL',
      title: 'Yoga por aprobar',
    });
    const rechazada = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '05:30'),
      status: 'REJECTED',
      title: 'Yoga rechazada',
    });
    harness.clock.now = instant(DAY, '09:00');

    const response = await get(base, omissionsPath(seniorId, DAY), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as OmissionsBody;
    const enElConjunto = idsOf(body);
    assert.deepEqual(enElConjunto, [vencida]);
    for (const fuera of [confirmada, pendiente, rechazada]) {
      assert.ok(!enElConjunto.includes(fuera), `${fuera} no debería estar en el conjunto`);
    }
    assert.equal(harness.activityRepo.routineCalls, 1);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});

// ─── S7: el día es el mismo de la rutina ──────────────────────────────────

test('S7: date inválida es 400 INVALID_DATE y no consulta la colección; sin date es el hoy del perfil', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'penal-date@example.com');
    const seniorId = await createSenior(base, dueña.token);
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '07:00'),
      status: 'APPROVED',
    });

    // Las formas inválidas: vacía, con hora, fecha que no existe y texto. Las
    // mismas de HU-017: comparten validador y mensaje, no dos formas de fallar.
    for (const query of [
      'date=',
      'date=2026-03-14T09:00',
      'date=2026-02-30',
      'date=ayer',
      'date=2026-3-1',
    ]) {
      const response = await get(base, omissionsQuery(seniorId, query), auth(dueña.token));
      assert.equal(response.status, 400, `query "${query}": ${response.text}`);
      const envelope = errorEnvelope(response.json);
      assert.equal(envelope.code, 'INVALID_DATE', `query "${query}"`);
      assert.equal(envelope.message, INVALID_DATE_MESSAGE, `query "${query}"`);
      const details = envelope.details as Record<string, unknown> | undefined;
      assert.equal(details?.['field'], 'date', `query "${query}"`);
    }
    // Ni siquiera consulta: la forma del pedido se juzga ANTES de la autoridad.
    assert.equal(harness.activityRepo.routineCalls, 0);

    // Sin `date` es el HOY del perfil, con el reloj del arnés: es la única
    // lectura del reloj del pedido.
    const hoy = '2026-03-12';
    const hoyVencida = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(hoy, '07:00'),
      status: 'APPROVED',
      title: 'Caminata de hoy',
    });
    const hoyPendiente = seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(hoy, '11:00'),
      status: 'APPROVED',
      title: 'Almuerzo de hoy',
    });
    harness.clock.now = instant(hoy, '09:00');

    const sinDate = await get(base, omissionsPath(seniorId), auth(dueña.token));
    assert.equal(sinDate.status, 200, `cuerpo: ${sinDate.text}`);
    const body = sinDate.json as OmissionsBody;
    // El `date` de la respuesta es el hoy del perfil, resuelto contra su zona.
    assert.equal(body.date, hoy);
    assert.equal(body.graceMinutes, OMISSION_GRACE_MINUTES);
    // La de las 07:00 lleva 2 horas sin confirmarse; la de las 11:00
    // todavía no existe.
    assert.deepEqual(idsOf(body), [hoyVencida]);
    assert.ok(!idsOf(body).includes(hoyPendiente));

    // Lo que la fecha explícita y el hoy del perfil comparten: un día pedido.
    const leída = await get(base, omissionsPath(seniorId, hoy), auth(dueña.token));
    assert.equal(leída.status, 200, `cuerpo: ${leída.text}`);
    assert.equal((leída.json as OmissionsBody).date, hoy);
    assert.equal(harness.activityRepo.routineCalls, 2);
  });
});

// ─── S6: quién lee las omisiones ──────────────────────────────────────────

test('S6: el adulto mayor y un familiar vinculado leen; un perfil ajeno 404; sin sesión 401', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-omision@example.com');
    const cuñada = await seedCaregiver(harness, base, 'cunada-omision@example.com');
    const ajeno = await seedCaregiver(harness, base, 'ajeno-omision@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, cuñada.userId, 'FAMILY');
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '07:00'),
      status: 'APPROVED',
    });
    harness.clock.now = instant(DAY, '09:00');
    const path = omissionsPath(seniorId, DAY);

    // S6: la sesión del propio adulto mayor (sin credenciales, L3).
    const seniorToken = seniorSession(harness, seniorId, 'rosaomision@example.com');
    const propia = await get(base, path, auth(seniorToken));
    assert.equal(propia.status, 200, `cuerpo: ${propia.text}`);
    // El sobre es el mismo para los tres lectores.
    const cuerpoPropia = propia.json as OmissionsBody;
    assert.equal(cuerpoPropia.date, DAY);

    // S6: mirar no decide — un familiar vinculado `FAMILY` SIN la etiqueta
    // también lee las omisiones. Es información para TODA la red de cuidadores.
    const familiar = await get(base, path, auth(cuñada.token));
    assert.equal(familiar.status, 200, `cuerpo: ${familiar.text}`);
    assert.equal(
      JSON.stringify((familiar.json as OmissionsBody).omissions[0]?.['id']),
      JSON.stringify((cuerpoPropia.omissions[0] ?? {})['id']),
    );

    // Un perfil ajeno y un id mal formado son el MISMO `404` del slice.
    const bodies: unknown[] = [];
    for (const target of [seniorId, 'no-es-un-object-id']) {
      const response = await get(base, omissionsPath(target, DAY), auth(ajeno.token));
      assert.equal(response.status, 404, `cuerpo: ${response.text}`);
      const envelope = errorEnvelope(response.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      bodies.push(response.json);
    }
    // El pin del `404` compara el cuerpo serializado completo, no el status.
    assert.equal(new Set(bodies.map((body) => JSON.stringify(body))).size, 1);

    // Sin token no hay lectura.
    const sinToken = await get(base, path);
    assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
    assert.equal(errorEnvelope(sinToken.json).code, 'UNAUTHORIZED');
  });
});

// ─── S8: el día sin omisiones no es un error ──────────────────────────────

test('S8: un día sin omisiones es 200 con omissions [] y graceMinutes 30', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'buen-dia@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El día cumplió TUDO: las dos confirmadas, la tercera futura.
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '06:00'),
      status: 'APPROVED',
      title: 'Caminata',
      completedAt: instant(DAY, '06:40'),
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '09:00'),
      status: 'APPROVED',
      title: 'Desayuno',
      completedAt: instant(DAY, '09:20'),
    });
    seedOccurrence(harness, {
      seniorId,
      createdBy: dueña.userId,
      scheduledAt: instant(DAY, '18:00'),
      status: 'APPROVED',
      title: 'Cena',
    });
    harness.clock.now = instant(DAY, '09:00');

    const response = await get(base, omissionsPath(seniorId, DAY), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    // El sobre completo, con `graceMinutes` presente aunque no haya nada qué
    // avisar: es la regla del servidor, no un anexo del conjunto.
    assert.deepEqual(response.json, {
      date: DAY,
      graceMinutes: OMISSION_GRACE_MINUTES,
      omissions: [],
    });
    assert.equal(harness.activityRepo.routineCalls, 1);
    assert.equal(harness.activityRepo.completionCalls, 0);
  });
});
