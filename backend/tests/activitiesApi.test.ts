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
 * 5. la actividad nace `PENDING_APPROVAL` y no hay ruta de lectura que la
 *    enumere: `GET /api/seniors/:id/activities` responde `404` porque el
 *    listado es de HU-018.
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
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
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

// ─── Criterio 5: nace por aprobar y no hay ruta de lectura ────────────────

test('Criterio 5/S17: la actividad nace PENDING_APPROVAL y no hay ruta que la enumere', async () => {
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

    // S17: «no aparece en la rutina» se cumple por construcción: el listado es
    // de HU-018, así que la ruta de lectura todavía NO existe y responde el 404
    // genérico del router. Cuando HU-018 la cree, este pin tiene que cambiar.
    const listado = await get(base, activitiesPath(seniorId), auth(dueña.token));
    assert.equal(listado.status, 404, `cuerpo: ${listado.text}`);
    assert.equal(errorEnvelope(listado.json).code, 'NOT_FOUND');
    assert.ok(
      listado.json !== null &&
        typeof listado.json === 'object' &&
        !('activities' in (listado.json as Record<string, unknown>)),
      'la ruta de listado no existe en esta HU: no hay sobre de actividades',
    );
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
