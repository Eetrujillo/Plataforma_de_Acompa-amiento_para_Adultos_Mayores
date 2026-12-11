/**
 * HU-013/T4 — caso de uso `CreateActivity` (S6, S10-S12, S15-S17).
 *
 * Este archivo pina el caso de uso con dobles, sin Express y sin Mongo:
 *
 * - la traducción de cada defecto del pedido a su código de error —título
 *   (S9), hora de pared (S7/S8) y campo desconocido (S15)— cada uno con su
 *   `details.field`, y que ninguno de los tres escriba nada;
 * - el 404 del slice para un perfil ajeno, inexistente o mal formado, byte a
 *   byte igual en los tres casos (S6/S11) y sin tocar el repositorio;
 * - la advertencia de fecha pasada: se crea igual, la comparación es estricta
 *   y el reloj se lee UNA sola vez por pedido (S10);
 * - el estado de nacimiento y el snapshot de la zona (S13/S14).
 *
 * El pin HTTP está en `activitiesApi.test.ts` y el de persistencia real en
 * `activityRepository.mongo.test.ts` (T3).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AppError } from '../src/shared/errors/AppError.ts';
import { CreateActivity } from '../src/modules/activities/application/CreateActivity.ts';
import {
  INVALID_SCHEDULED_AT_MESSAGE,
  INVALID_TITLE_MESSAGE,
  OCCURRENCE_SKIPPED_MESSAGE,
} from '../src/modules/activities/application/activityMessages.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  caregiverActorFromAccessible,
  InMemoryAccessibleSenior,
  InMemoryActivityRepository,
  ManualClock,
} from './support/activityFakes.ts';

const SENIOR_ID = '507f1f77bcf86cd799439011';
const OWNER_ID = '507f1f77bcf86cd7994390aa';
/** Una sesión de familiar sin vínculo con este perfil. */
const STRANGER_ID = '507f1f77bcf86cd7994390bb';
/** Un id con forma de ObjectId que no es ningún perfil. */
const UNKNOWN_ID = '507f1f77bcf86cd7994390cc';
const MALFORMED_ID = 'no-es-un-id';

/** Un instante lejano posterior a la fecha agendada de casi todos los pins. */
const NOW = new Date('2026-01-01T00:00:00.000Z');

/** El cuerpo válido de referencia: se copia y se rompe un solo campo por pin. */
function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30', ...overrides };
}

function seeded(timezone = 'America/Bogota'): {
  accessibleSeniors: InMemoryAccessibleSenior;
  activities: InMemoryActivityRepository;
  clock: ManualClock;
  useCase: CreateActivity;
} {
  const accessibleSeniors = new InMemoryAccessibleSenior();
  accessibleSeniors.seed(SENIOR_ID, OWNER_ID, timezone);
  const activities = new InMemoryActivityRepository();
  const clock = new ManualClock(NOW);
  const useCase = new CreateActivity({
    activities,
    // T2/S8: la creación pregunta por la RELACIÓN; el doble delega en el
    // mismo doble de vínculos sembrado y responde `CAREGIVER`.
    seniorActors: caregiverActorFromAccessible(accessibleSeniors),
    clock,
    newSeriesId: () => 'x'.repeat(24),
  });
  return { accessibleSeniors, activities, clock, useCase };
}

/** El sobre del error tal como el cliente lo compara: byte a byte. */
function envelope(error: AppError): string {
  return JSON.stringify({
    statusCode: error.statusCode,
    code: error.code,
    message: error.message,
    details: error.details ?? null,
  });
}

async function captureError(operation: () => Promise<unknown>): Promise<AppError> {
  try {
    await operation();
  } catch (error: unknown) {
    assert.ok(error instanceof AppError, 'el caso de uso debe responder un AppError');
    return error;
  }
  assert.fail('se esperaba un error y la operación resolvió');
}

/** Ejecuta el caso de uso con el cuerpo dado y el perfil de la sesión seed. */
async function run(
  deps: ReturnType<typeof seeded>,
  body: unknown,
  ids: { seniorId?: string; caregiverId?: string } = {},
): Promise<unknown> {
  return deps.useCase.execute({
    seniorId: ids.seniorId ?? SENIOR_ID,
    caregiverId: ids.caregiverId ?? OWNER_ID,
    body,
  });
}

// ─── Éxito: estado de nacimiento, zona resuelta y snapshot ─────────────────

test('S1/S13/S14: crea en PENDING_APPROVAL con el instante de la zona y su snapshot', async () => {
  const deps = seeded('America/Bogota');

  const result = (await run(
    deps,
    validBody({ title: '  Caminata   matutina  ' }),
  )) as {
    activity: Record<string, unknown>;
    warnings: unknown[];
  };

  const activity = result.activity;
  // S7/S1: la hora de pared 08:30 en Bogotá (UTC-5 fijo) es 13:30Z.
  assert.equal((activity['scheduledAt'] as Date).toISOString(), '2026-03-14T13:30:00.000Z');
  // S7: el snapshot es la zona del PERFIL, no un campo del pedido.
  assert.equal(activity['timezone'], 'America/Bogota');
  // S9: la respuesta devuelve el título ya normalizado.
  assert.equal(activity['title'], 'Caminata matutina');
  // S13: el estado de nacimiento, siempre.
  assert.equal(activity['status'], 'PENDING_APPROVAL');
  // S14: el autor sale de la sesión, no del cuerpo.
  assert.equal(activity['createdBy'], OWNER_ID);
  assert.equal(activity['seniorId'], SENIOR_ID);
  // S10: sin fecha pasada, el arreglo existe y está vacío.
  assert.deepEqual(result.warnings, []);
  assert.equal(deps.activities.createCalls, 1);
  // S13/S15: ningún campo del pedido puede pedir otro estado.
  assert.equal(deps.activities.activities.length, 1);
  assert.equal(deps.activities.activities[0]?.status, 'PENDING_APPROVAL');
});

test('S12: la autorización no mira el estado de vinculación del perfil', async () => {
  // El puerto devuelve el perfil autorizado y su zona, y nada más: no hay
  // `linkStatus` que consultar. Un perfil `PENDING` (el que no reclamó su
  // teléfono todavía) puede tener actividades esperando.
  const deps = seeded('America/Bogota');
  deps.accessibleSeniors.seed(SENIOR_ID, STRANGER_ID, 'Europe/Madrid');

  const result = (await run(deps, validBody(), { caregiverId: STRANGER_ID })) as {
    activity: Record<string, unknown>;
  };

  // El vínculo está sembrado sin `linkStatus`: el caso de uso no exige LINKED.
  assert.equal(result.activity['timezone'], 'Europe/Madrid');
  assert.equal(result.activity['status'], 'PENDING_APPROVAL');
});

// ─── S9: el título, un solo código para los cuatro casos ───────────────────

test('S9: título ausente, no textual, vacío o de 61 es el MISMO INVALID_TITLE', async () => {
  const deps = seeded();

  const casos: unknown[] = [
    { localDateTime: '2026-03-14T08:30' },
    validBody({ title: 42 }),
    validBody({ title: '' }),
    validBody({ title: '   \n\t  ' }),
    validBody({ title: 'a'.repeat(61) }),
  ];
  for (const body of casos) {
    const error = await captureError(() => run(deps, body));
    assert.equal(error.statusCode, 400, `cuerpo: ${JSON.stringify(body)}`);
    assert.equal(error.code, 'INVALID_TITLE');
    assert.equal(error.message, INVALID_TITLE_MESSAGE);
    assert.deepEqual(error.details, { field: 'title' });
  }
  // 60 caracteres se aceptan: el borde del rango es inclusivo.
  const setentais = (await run(deps, validBody({ title: 'b'.repeat(60) }))) as {
    activity: Record<string, unknown>;
  };
  assert.equal((setentais.activity['title'] as string).length, 60);
  // Ningún rechazo escribió: sólo la creación válida llegó al repositorio.
  assert.equal(deps.activities.createCalls, 1);
});

// ─── S7/S8: la hora de pared y la zona del perfil ──────────────────────────

test('S7: una hora con Z, offset, segundos o sin hora es INVALID_SCHEDULED_AT', async () => {
  const deps = seeded();

  const casos: unknown[] = [
    { title: 'Caminata matutina' },
    validBody({ localDateTime: 20260314 }),
    validBody({ localDateTime: '2026-03-14T08:30Z' }),
    validBody({ localDateTime: '2026-03-14T08:30:00' }),
    validBody({ localDateTime: '2026-03-14T13:30-05:00' }),
    validBody({ localDateTime: '2026-03-14' }),
    validBody({ localDateTime: '2026-02-30T08:30' }),
  ];
  for (const body of casos) {
    const error = await captureError(() => run(deps, body));
    assert.equal(error.statusCode, 400, `cuerpo: ${JSON.stringify(body)}`);
    assert.equal(error.code, 'INVALID_SCHEDULED_AT');
    assert.equal(error.message, INVALID_SCHEDULED_AT_MESSAGE);
    assert.deepEqual(error.details, { field: 'localDateTime' });
  }
  assert.equal(deps.activities.createCalls, 0);
});

test('S8: una hora de pared que no existe en la zona del perfil es INVALID_SCHEDULED_AT', async () => {
  // 2026-03-29 02:30 en Madrid no existe: el reloj salta de 02:00 a 03:00.
  const deps = seeded('Europe/Madrid');

  const error = await captureError(() => run(deps, validBody({ localDateTime: '2026-03-29T02:30' })));

  assert.equal(error.statusCode, 400);
  assert.equal(error.code, 'INVALID_SCHEDULED_AT');
  assert.deepEqual(error.details, { field: 'localDateTime' });
  assert.equal(deps.activities.createCalls, 0);
});

test('S8: una hora ambigua se resuelve en su primera ocurrencia y no es error', async () => {
  // 2026-10-25 02:30 en Madrid ocurre dos veces (el reloj atrasa a las 03:00).
  const deps = seeded('Europe/Madrid');

  const result = (await run(deps, validBody({ localDateTime: '2026-10-25T02:30' }))) as {
    activity: Record<string, unknown>;
  };

  // La primera ocurrencia es todavía CEST (UTC+2): 00:30Z.
  assert.equal(
    (result.activity['scheduledAt'] as Date).toISOString(),
    '2026-10-25T00:30:00.000Z',
  );
  assert.equal(result.activity['timezone'], 'Europe/Madrid');
});

// ─── S15: lo que la HU no define se rechaza, no se ignora ──────────────────

test('S15: description, status y createdBy son INVALID_BODY; repeat tiene código propio', async () => {
  const deps = seeded();

  const casos: Record<string, unknown> = {
    description: 'con bastón',
    status: 'APPROVED',
    createdBy: '507f1f77bcf86cd799439012',
  };
  for (const [field, value] of Object.entries(casos)) {
    const error = await captureError(() => run(deps, validBody({ [field]: value })));
    assert.equal(error.statusCode, 400, `campo: ${field}`);
    assert.equal(error.code, 'INVALID_BODY');
    assert.deepEqual(error.details, { field });
  }

  // HU-014/S5: `repeat` ya es un campo del contrato, así que una forma que no
  // es objeto no es «campo desconocido» sino una regla inválida.
  const repeatError = await captureError(() => run(deps, validBody({ repeat: 'DAILY' })));
  assert.equal(repeatError.statusCode, 400);
  assert.equal(repeatError.code, 'INVALID_REPEAT');
  assert.deepEqual(repeatError.details, { field: 'repeat' });

  assert.equal(deps.activities.createCalls, 0);
});

test('S15: un cuerpo que no es objeto es INVALID_BODY sin campo', async () => {
  const deps = seeded();

  for (const body of [null, 'texto', ['title'], 42]) {
    const error = await captureError(() => run(deps, body));
    assert.equal(error.statusCode, 400);
    assert.equal(error.code, 'INVALID_BODY');
    assert.equal(error.details, undefined, 'un cuerpo sin forma no tiene campo que marcar');
  }
  assert.equal(deps.activities.createCalls, 0);
});

// ─── S6/S11: propiedad por vínculo, un solo 404 ────────────────────────────

test('S6/S11: ajeno, inexistente y mal formado son el MISMO 404 sin escribir', async () => {
  const deps = seeded();

  const ajeno = await captureError(() =>
    run(deps, validBody(), { caregiverId: STRANGER_ID }),
  );
  const inexistente = await captureError(() =>
    run(deps, validBody(), { seniorId: UNKNOWN_ID }),
  );
  const malformado = await captureError(() =>
    run(deps, validBody(), { seniorId: MALFORMED_ID }),
  );

  for (const error of [ajeno, inexistente, malformado]) {
    assert.equal(error.statusCode, 404);
    assert.equal(error.code, 'SENIOR_NOT_FOUND');
    assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
    assert.equal(error.details, undefined, 'el 404 no delata cuál de los casos fue');
  }
  // Byte a byte: los tres cuerpos son el mismo texto.
  assert.equal(envelope(inexistente), envelope(ajeno));
  assert.equal(envelope(malformado), envelope(ajeno));
  assert.equal(deps.activities.createCalls, 0);
});

test('S6/S15: un cuerpo inválido no consulta la propiedad ni escribe', async () => {
  const deps = seeded();

  const error = await captureError(() =>
    run(deps, validBody({ title: '' }), { caregiverId: STRANGER_ID }),
  );

  // El 400 de forma no revela nada del perfil y no llega al puerto autorizado.
  assert.equal(error.code, 'INVALID_TITLE');
  assert.equal(deps.accessibleSeniors.lookups, 0);
  assert.equal(deps.activities.createCalls, 0);
});

// ─── S10: la fecha pasada se avisa ─────────────────────────────────────────

test('S10: una fecha pasada se crea igual y trae SCHEDULED_IN_PAST', async () => {
  const deps = seeded();

  const result = (await run(deps, validBody({ localDateTime: '2025-12-31T20:00' }))) as {
    activity: Record<string, unknown>;
    warnings: { code: string; message: string }[];
  };

  // 2025-12-31 20:00 en Bogotá es 2026-01-01T01:00Z: posterior al reloj (NOW).
  assert.equal(
    (result.activity['scheduledAt'] as Date).toISOString(),
    '2026-01-01T01:00:00.000Z',
  );
  assert.deepEqual(result.warnings, []);
  assert.equal(result.activity['status'], 'PENDING_APPROVAL');

  // Ahora sí, un instante anterior al reloj: se crea y se avisa.
  deps.clock.advanceTo(new Date('2026-01-02T00:00:00.000Z'));
  const pasada = (await run(deps, validBody({ localDateTime: '2025-12-31T20:00' }))) as {
    activity: Record<string, unknown>;
    warnings: { code: string; message: string }[];
  };
  assert.equal(pasada.activity['status'], 'PENDING_APPROVAL', 'la advertencia no cambia el estado');
  assert.deepEqual(pasada.warnings, [
    { code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' },
  ]);
  assert.equal(deps.activities.createCalls, 2, 'las dos se guardan');
});

test('S10: agendado exactamente ahora no es pasado y el reloj se lee una sola vez', async () => {
  const deps = seeded();
  // 08:30 en Bogotá es 13:30Z; el reloj marca ese mismo instante.
  deps.clock.advanceTo(new Date('2026-03-14T13:30:00.000Z'));

  const result = (await run(deps, validBody())) as {
    activity: Record<string, unknown>;
    warnings: unknown[];
  };

  assert.equal(
    (result.activity['scheduledAt'] as Date).toISOString(),
    '2026-03-14T13:30:00.000Z',
  );
  // La comparación es `<`, no `<=`: exactamente ahora no advierte.
  assert.deepEqual(result.warnings, []);
  // Una sola lectura por pedido: crear y advertir no pueden usar dos relojes.
  assert.equal(deps.clock.reads, 1);
});

// ─────────────────────────────────────────────────────────────────────────────
// HU-014/T5 — la serie en el caso de uso (S12, S14, S15).
//
// El pin HTTP de la serie vive en `activitiesApi.test.ts`; acá se pina lo que
// sólo se ve desde adentro del caso de uso: que el `seriesId` se genere UNA vez
// por pedido y nunca para una sola vez, que el reloj se lea una sola vez por
// serie y que la ocurrencia omitida salga como `OCCURRENCE_SKIPPED` con el cupo
// intacto.
// ─────────────────────────────────────────────────────────────────────────────

/** El caso de uso con un `newSeriesId` observable, sobre los mismos dobles. */
function seededWithSeriesId(newSeriesId: () => string): ReturnType<typeof seeded> {
  const deps = seeded();
  return {
    ...deps,
    useCase: new CreateActivity({
      activities: deps.activities,
      seniorActors: caregiverActorFromAccessible(deps.accessibleSeniors),
      clock: deps.clock,
      newSeriesId,
    }),
  };
}

test('HU-014/S12: la serie usa un solo seriesId, lee el reloj una vez y no genera id para una sola vez', async () => {
  let seriesIdCalls = 0;
  const deps = seededWithSeriesId(() => {
    seriesIdCalls += 1;
    return 'a'.repeat(24);
  });

  const serie = (await run(
    deps,
    validBody({ repeat: { type: 'DAILY', maxOccurrences: 2 } }),
  )) as { activity: Record<string, unknown>; occurrences: { id: string }[]; warnings: unknown[] };

  // S12: un único id para la serie, generado UNA vez, aunque la serie sea corta.
  assert.equal(seriesIdCalls, 1);
  assert.equal(serie.occurrences.length, 2);
  assert.deepEqual(serie.warnings, []);
  assert.equal(deps.activities.activities.length, 2);
  for (const document of deps.activities.activities) {
    assert.equal(document.seriesId, 'a'.repeat(24));
    assert.deepEqual(document.repeat, { type: 'DAILY', maxOccurrences: 2 });
  }
  // S10/S14: un solo reloj para toda la serie — el sello y la advertencia.
  assert.equal(deps.clock.reads, 1);

  // S13: una sola vez no crea serie y no pide un `seriesId` que no va a usar.
  const unaVez = (await run(deps, validBody())) as { activity: Record<string, unknown> };
  assert.equal(seriesIdCalls, 1, 'una actividad suelta no genera seriesId');
  assert.equal(unaVez.activity['status'], 'PENDING_APPROVAL');
  const [suelta] = deps.activities.activities.slice(-1);
  assert.equal(suelta === undefined ? 'x' : 'seriesId' in suelta, false);
});

test('HU-014/S15: la ocurrencia que no existe se omite, se avisa y no consume el cupo', async () => {
  const deps = seeded('America/New_York');

  // 2026-03-08 02:30 no existe en Nueva York: el reloj salta de 02:00 a 03:00.
  const result = (await run(
    deps,
    validBody({
      localDateTime: '2026-03-07T02:30',
      repeat: { type: 'DAILY', maxOccurrences: 3 },
    }),
  )) as {
    activity: Record<string, unknown>;
    occurrences: { scheduledAt: Date }[];
    warnings: { code: string; message: string }[];
  };

  // S15: la serie se crea igual, y el cupo de 3 cuenta ocurrencias CREADAS.
  assert.equal(result.occurrences.length, 3);
  assert.deepEqual(
    result.occurrences.map((occurrence) => occurrence.scheduledAt.toISOString()),
    ['2026-03-07T07:30:00.000Z', '2026-03-09T06:30:00.000Z', '2026-03-10T06:30:00.000Z'],
  );
  assert.equal(result.occurrences[0]?.scheduledAt.toISOString(), '2026-03-07T07:30:00.000Z');
  assert.equal(result.activity['status'], 'PENDING_APPROVAL');
  // S15: una sola advertencia, y el día omitido no dejó fila.
  assert.deepEqual(result.warnings, [
    { code: 'OCCURRENCE_SKIPPED', message: OCCURRENCE_SKIPPED_MESSAGE },
  ]);
  assert.deepEqual(
    deps.activities.activities.map((document) => document.scheduledAt.toISOString()),
    ['2026-03-07T07:30:00.000Z', '2026-03-09T06:30:00.000Z', '2026-03-10T06:30:00.000Z'],
  );
});

// R1-001/R3-002/R4-001: el tope de la serie es una regla validada, no un corte.
test('S8: una serie que abarca más de 3660 días de calendario es INVALID_REPEAT', async () => {
  const deps = seeded();
  const error = await captureError(() =>
    run(deps, validBody({ repeat: { type: 'DAILY', endsAt: '2040-12-31' } })),
  );

  assert.equal(error.statusCode, 400);
  assert.equal(error.code, 'INVALID_REPEAT');
  assert.deepEqual(error.details, { field: 'repeat' });
  assert.equal(deps.activities.createCalls, 0);
});

// S15: si el hueco se comió TODOS los días elegidos, la regla no genera nada.
test('S15: una serie cuyos días elegidos caen todos en el hueco es INVALID_REPEAT', async () => {
  const deps = seeded('America/New_York');
  const error = await captureError(() =>
    run(
      deps,
      validBody({
        localDateTime: '2026-03-06T02:30',
        repeat: { type: 'WEEKLY', daysOfWeek: [7], endsAt: '2026-03-08' },
      }),
    ),
  );

  assert.equal(error.statusCode, 400);
  assert.equal(error.code, 'INVALID_REPEAT');
  assert.equal(deps.activities.createCalls, 0);
});
