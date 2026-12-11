/**
 * HU-027/T4 — la LECTURA del día de la ubicación por HTTP (S1-S6).
 *
 * `GET /api/seniors/:id/location` del contrato de `docs/location-api.md`,
 * contra el servidor Express REAL del arnés (`makeHarness`), con el reloj
 * inyectable y los dobles del slice. Es el ESPEJO de `logbookRead.test.ts`:
 * la misma secuencia de pasos — fecha, autoridad, día, lectura — y cada test
 * dice qué `S#` pina y afirma todos los efectos observables.
 *
 * - S1 — el día: `?date=YYYY-MM-DD` con la MISMA `isCalendarDay` de la
 *   rutina y la bitácora y el MISMO `400 INVALID_DATE` (juzgado ANTES de la
 *   autoridad); sin `date` es el HOY del perfil (`todayInZone` sobre su zona,
 *   no el reloj del servidor en UTC) y un día sin puntos es `200` con `[]`.
 * - S2 — los puntos salen con los SIETE campos de la escritura (`accuracy`
 *   ausente cuando no existió, nunca `null`) y `recordedAt` queda intacto.
 * - S3 — quién lee: las TRES relaciones (`SENIOR_SELF`,
 *   `TRUSTED_CAREGIVER`, `CAREGIVER`) por el `SeniorActorPort`, nunca un
 *   guard de cuidador a secas; ajeno, inexistente, mal formado y la sesión
 *   `SENIOR` de otro perfil son el MISMO `404 SENIOR_NOT_FOUND` uniforme.
 * - S4 — la lectura NO escribe nada: ni un `create`, ni una purga, ni una
 *   revocación, ni un toque del consentimiento.
 * - S5 — el consentimiento no se exige para LEER, y tras revocar (que ya
 *   borra los puntos) la lectura devuelve lo que quedó: nada.
 * - S6 — el orden es `capturedAt` ASCENDENTE y el día se filtra con la MISMA
 *   frontera `dayWindow` de la rutina: el día es el del PERFIL, en su zona.
 *
 * La persistencia real — el filtro por la ventana de la zona y el sort
 * explícito sobre el índice `{ seniorId, capturedAt: -1 }` — se pinea contra
 * Mongo en `locationPointReads.mongo.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { INVALID_DATE_MESSAGE } from '../src/modules/location/application/locationMessages.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  del,
  errorEnvelope,
  get,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
/** Miércoles 31 de diciembre de 2025 en Bogotá: es el HOY del perfil con el reloj del arnés. */
const DIA = '2025-12-31';
/** El día anterior en Bogotá, para sembrar puntos que NO pueden entrar. */
const DIA_PREVIO = '2025-12-30';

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
  harness.repo.verifiedAt.set(email, FIXED_NOW);
  const logged = await post(base, '/api/auth/login', { email, password: VALID_BODY.password });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  harness.seniorRepo.caregiverNames.set(stored.id, VALID_BODY.fullName);
  return { token, userId: stored.id, email };
}

/** Da de alta un perfil por HTTP: quien lo crea queda OWNER (el de confianza). */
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
  caregiver: CaregiverSession,
  role: 'OWNER' | 'FAMILY',
): void {
  harness.seniorRepo.links.push({
    seniorId,
    caregiverId: caregiver.userId,
    role,
    status: 'ACTIVE',
    invitedBy: null,
    createdAt: FIXED_NOW,
  });
}

/** Una sesión `SENIOR` sin credenciales (senior-ui-wcag): la cuenta se siembra directo. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function locationPath(seniorId: string, date?: string): string {
  const base = `${SENIORS}/${seniorId}/location`;
  return date === undefined ? base : `${base}?date=${date}`;
}

function locationQuery(seniorId: string, query: string): string {
  return `${SENIORS}/${seniorId}/location?${query}`;
}

/** El instante de una hora de pared en la zona, sin `!`: si no existe, el test falla acá. */
function instant(day: string, time: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${time}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${time} de ${timezone} debería existir`);
  return resolved;
}

interface PointPayload {
  id: string;
  seniorId: string;
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt: string;
  recordedAt: string;
}

interface ReadBody {
  date: string;
  points: PointPayload[];
}

/**
 * S3: siembra UN punto por el camino REAL de la HU-027 (`POST …/location`
 * con el consentimiento ya vigente), con la captura elegida por el test.
 * El reloj del arnés se adelanta al instante de la captura para que el punto
 * quede DENTRO de la ventana de la retención — igual que `seedNote` en la
 * bitácora, cada POST lee su propio reloj.
 */
async function seedPoint(
  harness: Harness,
  base: string,
  options: {
    seniorId: string;
    seniorToken: string;
    capturedAt: Date;
    accuracy?: number;
  },
): Promise<PointPayload> {
  await grantConsent(base, options.seniorId, options.seniorToken);
  harness.clock.now = new Date(options.capturedAt.getTime() + 60_000);
  const created = await post(
    base,
    locationPath(options.seniorId),
    {
      lat: 4.711,
      lng: -74.0721,
      ...(options.accuracy === undefined ? {} : { accuracy: options.accuracy }),
      capturedAt: options.capturedAt.toISOString(),
    },
    auth(options.seniorToken),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { location: PointPayload }).location;
}

/** S4: otorga el consentimiento por la MISMA vía HTTP que usa el teléfono. */
async function grantConsent(base: string, seniorId: string, seniorToken: string): Promise<void> {
  const granted = await post(base, consentPath(seniorId), {}, auth(seniorToken));
  assert.equal(granted.status, 200, `cuerpo: ${granted.text}`);
}

function consentPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/location-consent`;
}

// ─── S1/S6: el día pedido, la frontera del perfil y el orden ascendente ────

test('S1/S6: los puntos del día pedido salen en orden capturedAt ascendente y la frontera es la del perfil', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'lectura-ubicacion@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-ubicacion@example.com');

    // Cuatro puntos del MISMO día de Bogotá, sembrados en desorden a
    // propósito: si la lectura devolviera el orden de inserción, este test
    // lo delataría. El orden que la HU pide es el de `capturedAt` (S6).
    const ultima = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '23:00'), // Bogotá 23:00 → 05:00Z del 01-01
    });
    const temprana = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '06:00'), // Bogotá 06:00 → 11:00Z del 31-12
    });
    const delMedio = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '08:00'), // Bogotá 08:00 → 13:00Z del 31-12
    });
    // S6: el punto EXACTAMENTE en la frontera `from` de `dayWindow` — las
    // 00:00 de Bogotá del día pedido — ENTRA: la ventana es [from, to).
    const frontera = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '00:00'), // Bogotá 00:00 → 05:00Z del 31-12
    });
    // Un punto del día anterior en Bogotá NO entra: el día es el del perfil.
    await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA_PREVIO, '20:00'), // Bogotá 20:00 → 01:00Z del 31-12
    });
    // Y tampoco el punto EXACTAMENTE en la frontera `to` — es el primer
    // instante del día SIGUIENTE en Bogotá, no el último del pedido.
    await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant('2026-01-01', '00:00'), // Bogotá 00:00 del 01-01 → 05:00Z
    });

    const response = await get(base, locationPath(seniorId, DIA), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as ReadBody;
    // S1: el sobre es EXACTAMENTE { date, points }.
    assert.deepEqual(Object.keys(body).sort(), ['date', 'points']);
    assert.equal(body.date, DIA);
    // S6: el orden es capturedAt ASCENDENTE — frontera, temprana, del medio,
    // última — y ningún punto de otro día se coló.
    assert.deepEqual(
      body.points.map((point) => point.id),
      [frontera.id, temprana.id, delMedio.id, ultima.id],
    );
    // El orden se verifica como tal: ascendente por el instante de captura.
    const capturas = body.points.map((point) => point.capturedAt);
    assert.deepEqual([...capturas].sort(), capturas);
    // S6: y es exactamente UNA consulta de lectura por pedido.
    assert.equal(harness.locationPointRepo.byDayCalls, 1);
  });
});

// ─── S1: el hoy del perfil cuando falta date, y el día vacío ──────────────

test('S1: sin date es el hoy del perfil en su zona, y un día sin puntos es 200 con []', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'hoy-ubicacion@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-hoy@example.com');
    // El reloj del arnés: 2026-01-01T00:00Z son las 19:00 del 31-12 en
    // Bogotá — el HOY del perfil es el 31-12, no el 01-01 del UTC del
    // servidor (S1: nunca el reloj del servidor en UTC).
    assert.equal(harness.clock.now.getTime(), FIXED_NOW.getTime());

    // Un punto del hoy de Bogotá (19:00 menos un minuto, dentro de la
    // ventana) y otro del día anterior: el segundo no puede filtrarse.
    const deHoy = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: new Date(FIXED_NOW.getTime() - 60_000), // Bogotá 18:59 del 31-12
    });
    await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA_PREVIO, '10:00'),
    });
    // El reloj vuelve al hoy del perfil: cada POST ya leyó el suyo, y la
    // LECTURA del `hoy` tiene que hacerse con el reloj de arriba, no con el
    // descolgado del POST anterior.
    harness.clock.now = new Date(FIXED_NOW.getTime());

    const sinDate = await get(base, locationPath(seniorId), auth(dueña.token));

    assert.equal(sinDate.status, 200, `cuerpo: ${sinDate.text}`);
    const body = sinDate.json as ReadBody;
    // S1: el `date` devuelto es el hoy del perfil, no el día del servidor.
    assert.equal(body.date, DIA);
    assert.deepEqual(body.points.map((point) => point.id), [deHoy.id]);

    // S1: el día pedido explícitamente trae SOLO lo suyo.
    const pedido = await get(base, locationPath(seniorId, DIA_PREVIO), auth(dueña.token));
    assert.equal(pedido.status, 200, `cuerpo: ${pedido.text}`);
    assert.equal((pedido.json as ReadBody).date, DIA_PREVIO);
    assert.equal((pedido.json as ReadBody).points.length, 1);

    // S1: un perfil sin puntos es 200 con [] — no un 404 ni un error.
    const vacio = await get(
      base,
      locationPath(await createSenior(base, dueña.token)),
      auth(dueña.token),
    );
    assert.equal(vacio.status, 200, `cuerpo: ${vacio.text}`);
    assert.deepEqual(vacio.json, { date: DIA, points: [] });

    // S1: la lectura es UNA por pedido — tres pedidos, tres lecturas.
    assert.equal(harness.locationPointRepo.byDayCalls, 3);
  });
});

// ─── S1: la date inválida, el MISMO INVALID_DATE, antes de la autoridad ───

test('S1: una date inválida es 400 INVALID_DATE juzgado antes de la autoridad y no consulta nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'fecha-ubicacion@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // S1: `?date=` vacío, un día que no existe en el calendario, texto suelto
    // o un parámetro repetido (que Express entrega como arreglo) caen acá.
    for (const query of ['date=', 'date=2026-02-30', 'date=ayer', 'date=a&date=b']) {
      const invalida = await get(base, locationQuery(seniorId, query), auth(dueña.token));
      assert.equal(invalida.status, 400, `query "${query}": ${invalida.text}`);
      const envelope = errorEnvelope(invalida.json);
      assert.equal(envelope.code, 'INVALID_DATE', `query "${query}"`);
      assert.equal(envelope.message, INVALID_DATE_MESSAGE, `query "${query}"`);
      assert.deepEqual(envelope.details, { field: 'date' }, `query "${query}"`);
    }

    // S1: ANTES de la autoridad — una intrusa sin vínculo recibe el MISMO
    // 400 (una validación posterior devolvería el 404 del slice) y ninguna
    // consulta llegó a la colección.
    const intrusa = await seedCaregiver(harness, base, 'intrusa-ubicacion@example.com');
    const ajeno = await get(base, locationPath(seniorId, '2026-02-30'), auth(intrusa.token));
    assert.equal(ajeno.status, 400, `cuerpo: ${ajeno.text}`);
    assert.equal(errorEnvelope(ajeno.json).code, 'INVALID_DATE');
    assert.equal(harness.locationPointRepo.byDayCalls, 0);
  });
});

// ─── S2: los siete campos de la escritura, `accuracy` opcional ────────────

test('S2: cada punto sale con los siete campos de la escritura, accuracy ausente cuando no existió, y recordedAt intacto', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'campos-ubicacion@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-campos@example.com');

    // Un punto CON precisión y otro SIN ella: el JSON no inventa claves que
    // la base no tiene — la clave ausente, nunca `null` (S2).
    const conPrecision = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '06:00'),
      accuracy: 8,
    });
    const sinPrecision = await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '07:00'),
    });

    const response = await get(base, locationPath(seniorId, DIA), auth(dueña.token));

    assert.equal(response.status, 200, `cuerpo: ${response.text}`);
    const body = response.json as ReadBody;
    assert.equal(body.points.length, 2);
    const trajo = body.points[0];
    const solto = body.points[1];
    assert.ok(trajo !== undefined && solto !== undefined);
    for (const point of [trajo, solto]) {
      // S2: el seniorId sale del perfil leído, no del que el punto traiga.
      assert.equal(point.seniorId, seniorId);
    }
    // S2: los SIETE campos del contrato en el punto que la trae…
    assert.deepEqual(Object.keys(trajo).sort(), [
      'accuracy',
      'capturedAt',
      'id',
      'lat',
      'lng',
      'recordedAt',
      'seniorId',
    ]);
    assert.equal(trajo.accuracy, conPrecision.accuracy);
    // …y SEIS en el que no: la clave no existe, no es `null`.
    assert.deepEqual(Object.keys(solto).sort(), [
      'capturedAt',
      'id',
      'lat',
      'lng',
      'recordedAt',
      'seniorId',
    ]);
    assert.equal('accuracy' in solto, false);
    assert.equal(solto.capturedAt, sinPrecision.capturedAt);

    // S2: `recordedAt` es el instante del SERVIDOR que fijó la escritura —
    // la lectura no lo toca: sale igual que lo devolvió el POST.
    assert.equal(trajo.recordedAt, conPrecision.recordedAt);
    assert.equal(solto.recordedAt, sinPrecision.recordedAt);
    const guardado = harness.locationPointRepo.points.find(
      (point) => point.id === conPrecision.id,
    );
    assert.ok(guardado !== undefined);
    assert.equal(guardado.recordedAt.toISOString(), conPrecision.recordedAt);
    assert.equal(guardado.accuracy, 8);
  });
});

// ─── S3: las tres relaciones leen; el 404 uniforme ────────────────────────

test('S3: las tres relaciones leen; ajeno, mal formado y la sesión SENIOR de otro perfil son el mismo 404 byte a byte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'duena-lectura-ubicacion@example.com');
    const cuñada = await seedCaregiver(harness, base, 'cunada-lectura-ubicacion@example.com');
    const ajeno = await seedCaregiver(harness, base, 'ajeno-lectura-ubicacion@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, dueña, 'OWNER');
    linkCaregiver(harness, seniorId, cuñada, 'FAMILY');
    const seniorToken = seniorSession(harness, seniorId, 'rosa-lee@example.com');
    await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '06:00'),
    });

    // S3: el adulto mayor LEE lo suyo con su propia sesión (nunca un guard
    // de cuidador a secas: con ese guard esto sería 403 y no 200).
    const propia = await get(base, locationPath(seniorId, DIA), auth(seniorToken));
    assert.equal(propia.status, 200, `cuerpo: ${propia.text}`);
    // S3: el cuidador de confianza (OWNER) y el familiar vinculado sin la
    // etiqueta leen igual — mirar no decide.
    const delConfianza = await get(base, locationPath(seniorId, DIA), auth(dueña.token));
    assert.equal(delConfianza.status, 200, `cuerpo: ${delConfianza.text}`);
    const delVinculado = await get(base, locationPath(seniorId, DIA), auth(cuñada.token));
    assert.equal(delVinculado.status, 200, `cuerpo: ${delVinculado.text}`);

    // S3: ajeno, inexistente y mal formado son el MISMO 404 del slice —
    // byte a byte, sin details que digan cuál de los casos fue.
    const bodies: unknown[] = [];
    for (const target of [seniorId, 'no-es-un-object-id']) {
      const respuestaAjena = await get(base, locationPath(target, DIA), auth(ajeno.token));
      assert.equal(respuestaAjena.status, 404, `cuerpo: ${respuestaAjena.text}`);
      const envelope = errorEnvelope(respuestaAjena.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');
      bodies.push(respuestaAjena.json);
    }
    // S3: una sesión SENIOR sobre un perfil que NO es la suya es el mismo
    // 404: nunca confirma que otro perfil exista.
    const otroSenior = await createSenior(base, dueña.token);
    const ladrónToken = seniorSession(harness, otroSenior, 'ladron-ubicacion@example.com');
    const ajenoSenior = await get(base, locationPath(seniorId, DIA), auth(ladrónToken));
    assert.equal(ajenoSenior.status, 404, `cuerpo: ${ajenoSenior.text}`);
    assert.equal(errorEnvelope(ajenoSenior.json).code, 'SENIOR_NOT_FOUND');
    assert.equal(errorEnvelope(ajenoSenior.json).details, undefined);
    bodies.push(ajenoSenior.json);
    // Y el cuerpo serializado es el MISMO en los tres casos.
    assert.equal(new Set(bodies.map((body) => JSON.stringify(body))).size, 1);

    // S3: sin token no hay lectura — el 401 del guard de sesión, no un 403.
    const sinToken = await get(base, locationPath(seniorId, DIA));
    assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
    assert.equal(errorEnvelope(sinToken.json).code, 'UNAUTHORIZED');
  });
});

// ─── S4: la lectura no escribe nada ──────────────────────────────────────

test('S4: la lectura no escribe nada: ni un create, ni una purga, ni un toque del consentimiento', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'solo-lectura@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seniorToken = seniorSession(harness, seniorId, 'rosa-solo@example.com');
    await seedPoint(harness, base, {
      seniorId,
      seniorToken,
      capturedAt: instant(DIA, '06:00'),
    });

    // Contadores ANTES de las lecturas: dos POST de consentimiento (uno por
    // envío reotorgado idempotente… `grantConsent` se llama en cada siembra
    // y es idempotente: conserva el grantedAt) fijan la línea base.
    const creates = harness.locationPointRepo.createCalls;
    const deletes = harness.locationPointRepo.deleteCalls;
    const deletesSenior = harness.locationPointRepo.deleteSeniorCalls;
    const grants = harness.locationConsents.grantCalls;
    const revokes = harness.locationConsents.revokeCalls;
    const consentsSnapshot = JSON.stringify([...harness.locationConsents.consents]);

    await get(base, locationPath(seniorId, DIA), auth(dueña.token));
    await get(base, locationPath(seniorId), auth(dueña.token));

    // S4: ni la escritura ni los dos borrados se movieron — la lectura de
    // este contrato no purga ni revoca, aunque el día ya esté vencido.
    assert.equal(harness.locationPointRepo.createCalls, creates);
    assert.equal(harness.locationPointRepo.deleteCalls, deletes);
    assert.equal(harness.locationPointRepo.deleteSeniorCalls, deletesSenior);
    // S4: y el consentimiento no se leyó ni se movió — el consentimiento
    // gobierna la CAPTURA, no esta ruta.
    assert.equal(harness.locationConsents.grantCalls, grants);
    assert.equal(harness.locationConsents.revokeCalls, revokes);
    assert.equal(JSON.stringify([...harness.locationConsents.consents]), consentsSnapshot);
  });
});

// ─── S5: el consentimiento no se exige para LEER; revocar borra ──────────

test('S5: se lee sin consentimiento vigente, y tras revocar la lectura devuelve lo que quedó: nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'consentimiento-lectura@example.com');
    const conRevocación = await createSenior(base, dueña.token);
    const nuncaConsentido = await createSenior(base, dueña.token);
    const tokenRevocado = seniorSession(harness, conRevocación, 'rosa-revocada@example.com');

    // Perfil 1: consentimiento otorgado, dos puntos capturados, REVOCADO.
    // La revocación borra los puntos del perfil en el mismo acto (S4 de T3),
    // así que la lectura posterior devuelve lo que quedó: nada.
    await grantConsent(base, conRevocación, tokenRevocado);
    await seedPoint(harness, base, {
      seniorId: conRevocación,
      seniorToken: tokenRevocado,
      capturedAt: instant(DIA, '06:00'),
    });
    await seedPoint(harness, base, {
      seniorId: conRevocación,
      seniorToken: tokenRevocado,
      capturedAt: instant(DIA, '07:00'),
    });
    assert.equal(harness.locationPointRepo.points.length, 2);
    const revocado = await del(base, consentPath(conRevocación), auth(tokenRevocado));
    assert.equal(revocado.status, 200, `cuerpo: ${revocado.text}`);
    assert.equal(harness.locationPointRepo.points.length, 0);
    const trasRevocar = await get(
      base,
      locationPath(conRevocación, DIA),
      auth(dueña.token),
    );
    assert.equal(trasRevocar.status, 200, `cuerpo: ${trasRevocar.text}`);
    assert.deepEqual(trasRevocar.json, { date: DIA, points: [] });

    // Perfil 2: NUNCA otorgó consentimiento, pero tiene un punto persistido
    // (sembrado directo en el doble, porque la CAPTURA por HTTP exige el
    // consentimiento — y ése es exactamente el punto de S5: el
    // consentimiento gobierna la captura, no la lectura).
    harness.locationPointRepo.points.push({
      id: '507f1f77bcf86cd7994390aa',
      seniorId: nuncaConsentido,
      lat: 4.711,
      lng: -74.0721,
      capturedAt: instant(DIA, '08:00'),
      recordedAt: FIXED_NOW,
    });
    const sinConsentimiento = await get(
      base,
      locationPath(nuncaConsentido, DIA),
      auth(dueña.token),
    );
    assert.equal(sinConsentimiento.status, 200, `cuerpo: ${sinConsentimiento.text}`);
    const cuerpo = sinConsentimiento.json as ReadBody;
    assert.equal(cuerpo.points.length, 1);
    assert.equal(cuerpo.points[0]?.seniorId, nuncaConsentido);
  });
});
