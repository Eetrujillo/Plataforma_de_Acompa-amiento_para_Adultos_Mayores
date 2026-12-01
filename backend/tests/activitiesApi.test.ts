/**
 * HU-013/T4 — crear una actividad por HTTP (S1, S4-S6, S10-S12, S15-S17).
 *
 * `POST /api/seniors/:id/activities` del contrato de `docs/activities-api.md`,
 * contra el servidor Express REAL del arnés (no mocks de `req`/`res`). Los
 * criterios de la HU, uno por test:
 *
 * 1. la zona del perfil decide el instante: el mismo `localDateTime` con un
 *    perfil en `America/Bogota` y otro en `Europe/Madrid` da instantes distintos
 *    y cada actividad guarda el snapshot de SU zona;
 * 4. un perfil ajeno, uno inexistente y un id mal formado devuelven el mismo
 *    cuerpo SERIALIZADO (`res.text`), no sólo el mismo status;
 * 5. la actividad nace `PENDING_APPROVAL` y la rutina del día no la enumera:
 *    `GET /api/seniors/:id/activities` responde `200` con `activities: []`
 *    porque la ocurrencia sigue por aprobar (HU-017/S14), no porque la ruta
 *    falte.
 *
 * Además: los dos extremos del título, la hora inexistente, el campo que la HU
 * no define, la advertencia de fecha pasada con su borde exacto y los dos
 * guards de la ruta.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  INVALID_REPEAT_MESSAGE,
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
  OCCURRENCE_SKIPPED_MESSAGE,
  SCHEDULED_IN_PAST_MESSAGE,
} from '../src/modules/activities/application/activityMessages.ts';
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
/** Un id con forma de ObjectId que no es ningún documento. */
const UNKNOWN_OBJECT_ID = '507f1f77bcf86cd799439099';

/** Ids con forma de ObjectId para los familiares: el contrato habla en 24 hex. */
let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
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
async function createSenior(
  base: string,
  token: string,
  timezone = 'America/Bogota',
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

function activitiesPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/activities`;
}

function validActivity(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30', ...overrides };
}

async function postActivity(
  base: string,
  seniorId: string,
  token: string,
  body: unknown,
): Promise<Awaited<ReturnType<typeof post>>> {
  return post(base, activitiesPath(seniorId), body, auth(token));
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

function payloadOf(result: Awaited<ReturnType<typeof post>>): {
  activity: ActivityPayload;
  warnings: unknown;
} {
  assert.ok(result.json !== null && typeof result.json === 'object', `cuerpo: ${result.text}`);
  return result.json as { activity: ActivityPayload; warnings: unknown };
}

/** Los campos exactos del recurso: ni uno más, ni uno menos (S14/S16). */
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

/** HU-014/S13: el sobre con repetición suma `occurrences`; sin ella no existe. */
const SERIES_ENVELOPE_KEYS = ['activity', 'occurrences', 'warnings'];
const ONCE_ENVELOPE_KEYS = ['activity', 'warnings'];

interface SeriesPayload {
  activity: ActivityPayload;
  occurrences: ActivityPayload[];
  warnings: { code: string; message: string }[];
}

/**
 * HU-014/S13: el sobre de una serie. Falla si `occurrences` no está —es la
 * clave que distingue los dos sobres del contrato—, en vez de leer `undefined`
 * y reportar un error confuso más abajo.
 */
function seriesPayloadOf(result: Awaited<ReturnType<typeof post>>): SeriesPayload {
  assert.ok(result.json !== null && typeof result.json === 'object', `cuerpo: ${result.text}`);
  const body = result.json as Record<string, unknown>;
  assert.ok(Array.isArray(body['occurrences']), `la serie debe traer occurrences: ${result.text}`);
  return {
    activity: body['activity'] as ActivityPayload,
    occurrences: body['occurrences'] as ActivityPayload[],
    warnings: body['warnings'] as { code: string; message: string }[],
  };
}

/** Los instantes de una serie, tal como el contrato los serializa (ISO-8601 UTC). */
function instantsOf(occurrences: ActivityPayload[]): string[] {
  return occurrences.map((occurrence) => occurrence.scheduledAt);
}

// ─── Criterio 1: la zona del perfil decide el instante ─────────────────────

test('Criterio 1/S1: el mismo localDateTime da instantes distintos según la zona del perfil', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const bogota = await createSenior(base, dueña.token, 'America/Bogota');
    const madrid = await createSenior(base, dueña.token, 'Europe/Madrid');
    harness.clock.now = new Date('2026-03-14T13:30:00.000Z');

    // El MISMO texto de hora de pared para los dos perfiles.
    const enBogota = await postActivity(base, bogota, dueña.token, validActivity());
    const enMadrid = await postActivity(base, madrid, dueña.token, validActivity());

    assert.equal(enBogota.status, 201, `cuerpo: ${enBogota.text}`);
    assert.equal(enMadrid.status, 201, `cuerpo: ${enMadrid.text}`);

    const actividadBogota = payloadOf(enBogota).activity;
    const actividadMadrid = payloadOf(enMadrid).activity;

    // La tabla del contrato: 08:30 en Bogotá es 13:30Z; en Madrid, 07:30Z.
    assert.equal(actividadBogota.scheduledAt, '2026-03-14T13:30:00.000Z');
    assert.equal(actividadMadrid.scheduledAt, '2026-03-14T07:30:00.000Z');
    assert.notEqual(actividadBogota.scheduledAt, actividadMadrid.scheduledAt);

    // S7: cada una guarda el snapshot de SU zona, no una zona del pedido.
    assert.equal(actividadBogota.timezone, 'America/Bogota');
    assert.equal(actividadMadrid.timezone, 'Europe/Madrid');
    assert.equal(actividadBogota.seniorId, bogota);
    assert.equal(actividadMadrid.seniorId, madrid);

    // S14: el documento persistido es el mismo que la respuesta describe.
    assert.deepEqual(
      harness.activityRepo.activities.map((activity) => ({
        seniorId: activity.seniorId,
        scheduledAt: activity.scheduledAt.toISOString(),
        timezone: activity.timezone,
      })),
      [
        { seniorId: bogota, scheduledAt: '2026-03-14T13:30:00.000Z', timezone: 'America/Bogota' },
        { seniorId: madrid, scheduledAt: '2026-03-14T07:30:00.000Z', timezone: 'Europe/Madrid' },
      ],
    );
  });
});

// ─── Criterio 4: un solo 404, byte a byte ─────────────────────────────────

test('Criterio 4/S4: ajeno, inexistente y mal formado devuelven el mismo cuerpo serializado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // (a) una cuenta real sin vínculo, (b) un perfil que no existe, (c) un id
    // que no son 24 hex y (d) el id de un `CAREGIVER`: en ningún caso hay perfil
    // que abrir, así que los cuatro son el mismo cuerpo.
    const ajeno = await postActivity(base, seniorId, intrusa.token, validActivity());
    const inexistente = await postActivity(base, UNKNOWN_OBJECT_ID, dueña.token, validActivity());
    const malformado = await postActivity(base, 'no-es-un-id', dueña.token, validActivity());
    const idDeCaregiver = await postActivity(base, dueña.userId, dueña.token, validActivity());

    for (const result of [ajeno, inexistente, malformado, idDeCaregiver]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');
    }
    // Serializado completo, no por status ni por mensaje: una clave de más
    // filtraría la diferencia sin que una aserción más laxa lo note.
    assert.equal(inexistente.text, ajeno.text);
    assert.equal(malformado.text, ajeno.text);
    assert.equal(idDeCaregiver.text, ajeno.text);

    // Nada se creó: el 404 no deja actividades huérfanas.
    assert.equal(harness.activityRepo.createCalls, 0);
    assert.equal(harness.activityRepo.activities.length, 0);
  });
});

// ─── Criterio 5: nace por aprobar y la rutina no la enumera ────────────────

test('Criterio 5/S17: la actividad nace PENDING_APPROVAL y la rutina no la enumera', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const created = await postActivity(base, seniorId, dueña.token, validActivity());
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const { activity, warnings } = payloadOf(created);

    // S13/S17: el estado escrito es siempre el de nacimiento.
    assert.equal(activity.status, 'PENDING_APPROVAL');
    assert.equal(harness.activityRepo.activities[0]?.status, 'PENDING_APPROVAL');
    // S16: el sobre es { activity, warnings } y `warnings` SIEMPRE es arreglo.
    assert.deepEqual(Object.keys(payloadOf(created)).sort(), ['activity', 'warnings']);
    assert.deepEqual(warnings, []);
    // S6: el recurso expone sólo los campos del contrato.
    assert.deepEqual(Object.keys(activity).sort(), [...ACTIVITY_KEYS].sort());
    // S6: nada de `Location` — apuntaría a una ruta que no existe.
    assert.equal(created.headers.get('location'), null);

    // S17: «no aparece en la rutina» ya no se cumple por ausencia de ruta, sino
    // por el filtro que S14 escribe en el repositorio: la ruta de lectura existe
    // y devuelve la rutina REAL del día del reloj del arnés —el 31 de diciembre
    // de 2025 en Bogotá, porque `FIXED_NOW` es la medianoche UTC del 1 de enero—,
    // vacía. La ocurrencia recién creada, por aprobar, no está en ninguna rutina
    // mientras siga `PENDING_APPROVAL`: aprobarla es el único camino a que
    // aparezca (S3).
    const listado = await get(base, activitiesPath(seniorId), auth(dueña.token));
    assert.equal(listado.status, 200, `cuerpo: ${listado.text}`);
    assert.deepEqual(listado.json, { date: '2025-12-31', activities: [] });
  });
});

// ─── S9: el título por HTTP ───────────────────────────────────────────────

test('S9: 60 caracteres entran, 61 no, y el título vuelve normalizado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const largo = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({ title: 'a'.repeat(61) }),
    );
    assert.equal(largo.status, 400, `cuerpo: ${largo.text}`);
    let envelope = errorEnvelope(largo.json);
    assert.equal(envelope.code, 'INVALID_TITLE');
    assert.equal(envelope.message, INVALID_TITLE_MESSAGE);
    assert.deepEqual(envelope.details, { field: 'title' });

    const vacio = await postActivity(base, seniorId, dueña.token, validActivity({ title: '   ' }));
    assert.equal(vacio.status, 400, `cuerpo: ${vacio.text}`);
    envelope = errorEnvelope(vacio.json);
    assert.equal(envelope.code, 'INVALID_TITLE');
    assert.deepEqual(envelope.details, { field: 'title' });

    const sinTitulo = await postActivity(base, seniorId, dueña.token, {
      localDateTime: '2026-03-14T08:30',
    });
    assert.equal(sinTitulo.status, 400, `cuerpo: ${sinTitulo.text}`);
    assert.equal(errorEnvelope(sinTitulo.json).code, 'INVALID_TITLE');

    // Nada de lo rechazado se guardó.
    assert.equal(harness.activityRepo.createCalls, 0);

    // El borde inclusivo: 60 caracteres entran y vuelven tal cual.
    const justo = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({ title: 'b'.repeat(60) }),
    );
    assert.equal(justo.status, 201, `cuerpo: ${justo.text}`);
    assert.equal(payloadOf(justo).activity.title.length, 60);

    // S9: el título se guarda y se devuelve ya normalizado.
    const crudo = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({ title: '  Caminata   matutina  ' }),
    );
    assert.equal(crudo.status, 201, `cuerpo: ${crudo.text}`);
    assert.equal(payloadOf(crudo).activity.title, 'Caminata matutina');
    assert.equal(harness.activityRepo.activities[1]?.title, 'Caminata matutina');
  });
});

// ─── S7/S8: la hora de pared ──────────────────────────────────────────────

test('S7: una hora con Z, offset, segundos o sin hora es INVALID_SCHEDULED_AT', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const casos = [
      '2026-03-14T08:30Z',
      '2026-03-14T08:30:00',
      '2026-03-14T13:30-05:00',
      '2026-03-14',
      '2026-02-30T08:30',
    ];
    for (const localDateTime of casos) {
      const result = await postActivity(
        base,
        seniorId,
        dueña.token,
        validActivity({ localDateTime }),
      );
      assert.equal(result.status, 400, `localDateTime: ${localDateTime}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_SCHEDULED_AT');
      assert.equal(envelope.message, INVALID_SCHEDULED_AT_MESSAGE);
      assert.deepEqual(envelope.details, { field: 'localDateTime' });
    }
    assert.equal(harness.activityRepo.createCalls, 0);
  });
});

test('S8: una hora que no existe en la zona del perfil es INVALID_SCHEDULED_AT', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const madrid = await createSenior(base, dueña.token, 'Europe/Madrid');

    // 2026-03-29 02:30 no existe en Madrid: el reloj salta de 02:00 a 03:00.
    const result = await postActivity(
      base,
      madrid,
      dueña.token,
      validActivity({ localDateTime: '2026-03-29T02:30' }),
    );

    assert.equal(result.status, 400, `cuerpo: ${result.text}`);
    const envelope = errorEnvelope(result.json);
    assert.equal(envelope.code, 'INVALID_SCHEDULED_AT');
    assert.deepEqual(envelope.details, { field: 'localDateTime' });
    assert.equal(harness.activityRepo.createCalls, 0);
  });
});

// ─── S15: el campo que la HU no define se rechaza ─────────────────────────

test('S15: description, status y createdBy son INVALID_BODY; repeat responde INVALID_REPEAT', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const casos: Record<string, unknown> = {
      description: 'con bastón',
      status: 'APPROVED',
      createdBy: '507f1f77bcf86cd799439012',
    };
    for (const [field, value] of Object.entries(casos)) {
      const result = await postActivity(
        base,
        seniorId,
        dueña.token,
        validActivity({ [field]: value }),
      );
      assert.equal(result.status, 400, `campo: ${field}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_BODY');
      assert.deepEqual(envelope.details, { field });
    }

    // HU-014/S5: `repeat` dejó de ser un campo desconocido y tiene su código.
    const repeat = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({ repeat: 'DAILY' }),
    );
    assert.equal(repeat.status, 400);
    assert.equal(errorEnvelope(repeat.json).code, 'INVALID_REPEAT');
    assert.deepEqual(errorEnvelope(repeat.json).details, { field: 'repeat' });

    // Silenciar una regla inválida haría que el panel creyera que la repetición
    // quedó guardada: por eso nada se escribe.
    assert.equal(harness.activityRepo.createCalls, 0);
    assert.equal(harness.activityRepo.activities.length, 0);
  });
});

// ─── S10: la fecha pasada se avisa ────────────────────────────────────────

test('S10: la fecha pasada se crea con advertencia y el borde exacto no advierte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // Futuro: 08:30 en Bogotá (13:30Z) contra un reloj de 2026-01-01.
    const futura = await postActivity(base, seniorId, dueña.token, validActivity());
    assert.equal(futura.status, 201, `cuerpo: ${futura.text}`);
    assert.deepEqual(payloadOf(futura).warnings, [], 'sin nada que avisar es []');

    // El reloj marca exactamente el instante agendado: no es pasado (`<`, no `<=`).
    harness.clock.now = new Date('2026-03-14T13:30:00.000Z');
    const ahora = await postActivity(base, seniorId, dueña.token, validActivity());
    assert.equal(ahora.status, 201, `cuerpo: ${ahora.text}`);
    assert.deepEqual(payloadOf(ahora).warnings, []);

    // Un minuto antes: la actividad se crea igual y el sobre lo dice.
    harness.clock.now = new Date('2026-03-14T13:31:00.000Z');
    const pasada = await postActivity(base, seniorId, dueña.token, validActivity());
    assert.equal(pasada.status, 201, `cuerpo: ${pasada.text}`);
    const cuerpo = payloadOf(pasada);
    assert.deepEqual(cuerpo.warnings, [
      { code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' },
    ]);
    // La advertencia informa, no rechaza ni cambia el estado.
    assert.equal(cuerpo.activity.status, 'PENDING_APPROVAL');
    assert.equal(harness.activityRepo.activities.length, 3);
  });
});

// ─── S6: los dos guards de la ruta ────────────────────────────────────────

test('S6: sin sesión es 401 y con rol SENIOR es 403, sin crear nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const sinSesion = await post(base, activitiesPath(seniorId), validActivity());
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
    const conRolSenior = await post(
      base,
      activitiesPath(seniorId),
      validActivity(),
      auth(seniorToken),
    );
    assert.equal(conRolSenior.status, 403, `cuerpo: ${conRolSenior.text}`);
    assert.equal(errorEnvelope(conRolSenior.json).code, 'FORBIDDEN');

    assert.equal(harness.activityRepo.createCalls, 0);
  });
});

// ─── S12/S14: el perfil PENDING puede recibir actividades ─────────────────

test('S12: un perfil PENDING (sin teléfono vinculado) puede tener actividades', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El alta deja el perfil en PENDING: todavía no reclamó su dispositivo.
    assert.equal(harness.seniorRepo.profiles.get(seniorId)?.linkStatus, 'PENDING');

    const created = await postActivity(base, seniorId, dueña.token, validActivity());
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);

    // S14: crear una actividad no toca el estado de vinculación del perfil.
    assert.equal(harness.seniorRepo.profiles.get(seniorId)?.linkStatus, 'PENDING');
    // S14: ni escribe vínculos nuevos ni revoca los existentes.
    assert.equal(harness.seniorRepo.links.length, 1);
    assert.equal(harness.seniorRepo.links[0]?.status, 'ACTIVE');
    // El autor es la sesión, no el cuerpo.
    assert.equal(payloadOf(created).activity.createdBy, dueña.userId);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// HU-014/T5 — la repetición por HTTP (S1-S16 de `odd/tasks/hu-014-repetir-actividad.md`).
//
// Los siete casos del reparto de T5, uno por test o por tabla: el sobre con
// `occurrences` y sus tres documentos con `seriesId` (S12/S13), `WEEKLY` con los
// días elegidos y la hora de pared (S6/S10/S11), el sobre de siempre cuando no
// hay repetición (S9/S13), `INVALID_REPEAT` una vez por regla (S6-S9), la
// ocurrencia omitida (S15), `SCHEDULED_IN_PAST` sólo de la primera (S14) y el
// `404` uniforme con una serie en el cuerpo (S16).
// ─────────────────────────────────────────────────────────────────────────────

// ─── 1. Serie diaria: sobre con occurrences y tres documentos de la serie ──

test('HU-014/S12/S13: una serie diaria devuelve { activity, occurrences, warnings } y escribe 3 documentos de la misma serie', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const created = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({ repeat: { type: 'DAILY', maxOccurrences: 3 } }),
    );
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);

    // S13: con repetición el sobre tiene EXACTAMENTE estas tres claves.
    assert.deepEqual(
      Object.keys(created.json as Record<string, unknown>).sort(),
      [...SERIES_ENVELOPE_KEYS].sort(),
    );
    const { activity, occurrences, warnings } = seriesPayloadOf(created);

    // S11/S13: tres ocurrencias, en orden cronológico, a la misma hora de pared.
    assert.equal(occurrences.length, 3);
    assert.deepEqual(instantsOf(occurrences), [
      '2026-03-14T13:30:00.000Z',
      '2026-03-15T13:30:00.000Z',
      '2026-03-16T13:30:00.000Z',
    ]);
    const instants = occurrences.map((occurrence) => Date.parse(occurrence.scheduledAt));
    assert.deepEqual(instants, [...instants].sort((a, b) => a - b), 'en orden cronológico');

    for (const occurrence of occurrences) {
      // S12: todas nacen por aprobar, sin excepción.
      assert.equal(occurrence.status, 'PENDING_APPROVAL');
      // S13: el mismo título y el mismo snapshot de la zona.
      assert.equal(occurrence.title, 'Caminata matutina');
      assert.equal(occurrence.timezone, 'America/Bogota');
      assert.equal(occurrence.seniorId, seniorId);
      // S13: el JSON de una ocurrencia NO gana `seriesId` ni `repeat`.
      assert.deepEqual(Object.keys(occurrence).sort(), [...ACTIVITY_KEYS].sort());
    }
    // S12/S13: ids distintos, y `activity` es la primera ocurrencia.
    assert.equal(new Set(occurrences.map((occurrence) => occurrence.id)).size, 3);
    assert.equal(activity.id, occurrences[0]?.id);
    assert.deepEqual(warnings, []);

    // S12: el repositorio del arnés escribió las tres, con UN solo `seriesId`
    // y la regla normalizada en cada documento.
    const stored = harness.activityRepo.activities;
    assert.equal(stored.length, 3);
    assert.equal(harness.activityRepo.createCalls, 3);
    const seriesIds = new Set(stored.map((document) => document.seriesId));
    assert.equal(seriesIds.size, 1, 'toda la serie comparte el mismo seriesId');
    const seriesId = stored[0]?.seriesId;
    assert.equal(typeof seriesId, 'string');
    assert.match(String(seriesId), /^[0-9a-f]{24}$/, 'es un ObjectId, no un índice');
    for (const document of stored) {
      assert.equal(document.seriesId, seriesId);
      assert.deepEqual(document.repeat, { type: 'DAILY', maxOccurrences: 3 });
      assert.equal(document.status, 'PENDING_APPROVAL');
    }
    // S12: los ids de la respuesta son los ids persistidos.
    assert.deepEqual(
      occurrences.map((occurrence) => occurrence.id).sort(),
      stored.map((document) => document.id).sort(),
    );
  });
});

// ─── 2. Serie semanal: los días elegidos, la misma hora de pared ───────────

test('HU-014/S6/S10/S11: WEEKLY con [1,3,5] desde un lunes da lunes, miércoles y viernes a las 07:00', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // 2026-03-16 es lunes; 07:00 en Bogotá (UTC-5 todo el año) son 12:00Z.
    const created = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({
        localDateTime: '2026-03-16T07:00',
        repeat: { type: 'WEEKLY', daysOfWeek: [1, 3, 5], maxOccurrences: 3 },
      }),
    );
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const { occurrences, warnings } = seriesPayloadOf(created);

    // S11: sólo los días elegidos, y el de la primera ocurrencia (lunes = 1)
    // entra UNA vez: no hay una cabecera aparte duplicada.
    assert.deepEqual(instantsOf(occurrences), [
      '2026-03-16T12:00:00.000Z', // lunes
      '2026-03-18T12:00:00.000Z', // miércoles
      '2026-03-20T12:00:00.000Z', // viernes
    ]);
    assert.equal(occurrences.length, 3);
    assert.equal(new Set(occurrences.map((occurrence) => occurrence.id)).size, 3);
    for (const occurrence of occurrences) {
      assert.equal(occurrence.timezone, 'America/Bogota');
      assert.equal(occurrence.status, 'PENDING_APPROVAL');
    }
    assert.deepEqual(warnings, []);

    // La regla persistida es la normalizada, y los tres documentos son la serie.
    const stored = harness.activityRepo.activities;
    assert.equal(stored.length, 3);
    assert.equal(new Set(stored.map((document) => document.scheduledAt.toISOString())).size, 3);
    for (const document of stored) {
      assert.deepEqual(document.repeat, {
        type: 'WEEKLY',
        daysOfWeek: [1, 3, 5],
        maxOccurrences: 3,
      });
    }
  });
});

// ─── 3. Una sola vez: sin repeat y con ONCE explícito ─────────────────────

test('HU-014/S9/S13: sin repeat y con repeat ONCE el sobre es el de HU-013 y el documento no gana claves de serie', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    for (const body of [
      validActivity(),
      validActivity({ repeat: { type: 'ONCE' } }),
    ]) {
      const created = await postActivity(base, seniorId, dueña.token, body);
      assert.equal(created.status, 201, `cuerpo: ${created.text}`);
      const json = created.json as Record<string, unknown>;

      // S13: el sobre de HU-013, byte a byte: ni una clave de más.
      assert.deepEqual(Object.keys(json).sort(), [...ONCE_ENVELOPE_KEYS].sort());
      assert.equal('occurrences' in json, false, 'sin repetición no hay arreglo de ocurrencias');
      assert.deepEqual(payloadOf(created).warnings, []);
      // S13: el recurso sigue teniendo los nueve campos del contrato.
      assert.deepEqual(Object.keys(payloadOf(created).activity).sort(), [...ACTIVITY_KEYS].sort());
    }

    // S17: el documento persistido NO tiene `seriesId` ni `repeat`, así que se
    // lee como `ONCE` — sin migración y sin campo obligatorio nuevo.
    assert.equal(harness.activityRepo.activities.length, 2);
    for (const document of harness.activityRepo.activities) {
      assert.equal('seriesId' in document, false);
      assert.equal('repeat' in document, false);
      assert.equal(document.status, 'PENDING_APPROVAL');
    }
  });
});

// ─── 4. INVALID_REPEAT: una regla rota por caso, y nada escrito ───────────

test('HU-014/S6-S9: cada regla de repetición inválida es 400 INVALID_REPEAT con details.field repeat', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // Un caso por regla del contrato, con la primera ocurrencia del pedido
    // válido: 2026-03-14T08:30 en Bogotá.
    const casos: { etiqueta: string; repeat: unknown }[] = [
      {
        etiqueta: 'S6 WEEKLY con daysOfWeek vacío',
        repeat: { type: 'WEEKLY', daysOfWeek: [], maxOccurrences: 3 },
      },
      {
        etiqueta: 'S6 WEEKLY sin daysOfWeek',
        repeat: { type: 'WEEKLY', maxOccurrences: 3 },
      },
      { etiqueta: 'S7 DAILY sin fin', repeat: { type: 'DAILY' } },
      {
        etiqueta: 'S7 DAILY con endsAt y maxOccurrences juntos',
        repeat: { type: 'DAILY', endsAt: '2026-03-20', maxOccurrences: 3 },
      },
      {
        etiqueta: 'S9 ONCE con daysOfWeek',
        repeat: { type: 'ONCE', daysOfWeek: [1] },
      },
      {
        etiqueta: 'S8 endsAt anterior a la primera fecha',
        repeat: { type: 'DAILY', endsAt: '2026-03-13' },
      },
      {
        etiqueta: 'S8 maxOccurrences 367',
        repeat: { type: 'DAILY', maxOccurrences: 367 },
      },
    ];

    for (const caso of casos) {
      const result = await postActivity(
        base,
        seniorId,
        dueña.token,
        validActivity({ repeat: caso.repeat }),
      );
      assert.equal(result.status, 400, `${caso.etiqueta} — cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_REPEAT', caso.etiqueta);
      assert.equal(envelope.message, INVALID_REPEAT_MESSAGE, caso.etiqueta);
      assert.deepEqual(envelope.details, { field: 'repeat' }, caso.etiqueta);
    }

    // S5-S9: una regla inválida no escribe NADA — ni la primera ocurrencia.
    assert.equal(harness.activityRepo.createCalls, 0);
    assert.equal(harness.activityRepo.activities.length, 0);
  });
});

// ─── 5. OCCURRENCE_SKIPPED: el hueco del cambio de horario ────────────────

test('HU-014/S15: un día sin hora de pared se omite, se avisa y no consume el cupo', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const newYork = await createSenior(base, dueña.token, 'America/New_York');

    // 2026-03-08 02:30 no existe en Nueva York: el reloj salta de 02:00 a 03:00.
    const created = await postActivity(
      base,
      newYork,
      dueña.token,
      validActivity({
        localDateTime: '2026-03-07T02:30',
        repeat: { type: 'DAILY', maxOccurrences: 3 },
      }),
    );

    // S15: no es un 400 — una serie larga no se rechaza entera por un día raro.
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const json = created.json as Record<string, unknown>;
    assert.deepEqual(Object.keys(json).sort(), [...SERIES_ENVELOPE_KEYS].sort());
    assert.deepEqual(json['warnings'], [
      { code: 'OCCURRENCE_SKIPPED', message: OCCURRENCE_SKIPPED_MESSAGE },
    ]);

    // S15: la ocurrencia omitida NO consume el cupo —que cuenta ocurrencias
    // creadas—, así que la serie cumple sus tres ocurrencias y salta el 8.
    const { occurrences } = seriesPayloadOf(created);
    assert.equal(occurrences.length, 3);
    assert.deepEqual(instantsOf(occurrences), [
      '2026-03-07T07:30:00.000Z', // sábado, EST (UTC-5)
      '2026-03-09T06:30:00.000Z', // lunes, EDT (UTC-4): la hora de pared es la misma
      '2026-03-10T06:30:00.000Z',
    ]);
    // La hora de pared 02:30 se conserva a través del cambio de horario.
    for (const occurrence of occurrences) {
      assert.equal(occurrence.timezone, 'America/New_York');
      assert.match(occurrence.scheduledAt, /T(07:30|06:30):00\.000Z$/);
    }

    // S15: el día omitido no queda como una fila sin instante.
    const stored = harness.activityRepo.activities;
    assert.equal(stored.length, 3);
    assert.equal(
      stored.some((document) => document.scheduledAt.toISOString().startsWith('2026-03-08')),
      false,
      'el 8 de marzo a las 02:30 no existe en la zona: no se escribe',
    );
  });
});

// ─── 6. SCHEDULED_IN_PAST: sólo la primera ocurrencia ─────────────────────

test('HU-014/S14: una serie con la primera fecha pasada avisa una sola vez, no una por ocurrencia', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El reloj queda muy por delante de las tres ocurrencias de marzo.
    harness.clock.now = new Date('2026-06-01T00:00:00.000Z');

    const created = await postActivity(
      base,
      seniorId,
      dueña.token,
      validActivity({ repeat: { type: 'DAILY', maxOccurrences: 3 } }),
    );
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    const { occurrences, warnings } = seriesPayloadOf(created);

    // S14: la advertencia se evalúa sobre la PRIMERA ocurrencia y se emite una
    // sola vez, aunque las tres ya hayan pasado.
    assert.deepEqual(warnings, [
      { code: 'SCHEDULED_IN_PAST', message: SCHEDULED_IN_PAST_MESSAGE },
    ]);
    // S13/S14: la serie se crea igual y no hay un `OCCURRENCE_SKIPPED` de más.
    assert.equal(occurrences.length, 3);
    assert.equal(harness.activityRepo.activities.length, 3);
    for (const occurrence of occurrences) assert.equal(occurrence.status, 'PENDING_APPROVAL');
  });
});

// ─── 7. El 404 uniforme también con una serie en el cuerpo ────────────────

test('HU-014/S16: un perfil ajeno con repeat responde el mismo 404 byte a byte que sin repeat', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // El mismo perfil ajeno, con una serie en el cuerpo y con una sola vez.
    const conSerie = await postActivity(
      base,
      seniorId,
      intrusa.token,
      validActivity({ repeat: { type: 'DAILY', maxOccurrences: 3 } }),
    );
    const sinSerie = await postActivity(base, seniorId, intrusa.token, validActivity());

    for (const result of [conSerie, sinSerie]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');
    }
    // Serializado completo: la repetición no reimplementa ni relaja la
    // autorización, así que el cuerpo es el mismo texto.
    assert.equal(conSerie.text, sinSerie.text);

    // S16: el 404 no deja ninguna ocurrencia huérfana.
    assert.equal(harness.activityRepo.createCalls, 0);
    assert.equal(harness.activityRepo.activities.length, 0);
  });
});
