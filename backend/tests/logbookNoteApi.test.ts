/**
 * HU-021/T3 — registrar una nota en la bitácora por HTTP (S1-S7).
 *
 * `POST /api/seniors/:id/logbook` del contrato de `docs/logbook-api.md`, contra
 * el servidor Express REAL del arnés (no mocks de `req`/`res`). Un criterio por
 * test, uno por S del round:
 *
 * - S2/S3: el `201` con el sobre EXACTO `{ note: {id, seniorId, date, content,
 *   createdBy, createdAt} }`, `createdAt` del reloj del arnés y `createdBy` de
 *   la sesión; el `timezone` NO sale en el JSON;
 * - S3: `createdAt`, `createdBy`, `seniorId` e `id` en el cuerpo son
 *   `400 INVALID_BODY` con `details.field`;
 * - S4: vacío y de 1001 son `400 INVALID_NOTE` con `details.field: 'content'`;
 * - S6: la `date` inválida es `400 INVALID_DATE` ANTES de consultar la
 *   autoridad, y la ausente es el hoy del perfil en su zona;
 * - S5: ajeno, inexistente y mal formado son el MISMO `404` byte a byte; sin
 *   sesión es `401` y con rol `SENIOR` es `403`;
 * - S7: no se toca nada más: el doble de actividades queda en cero y el perfil
 *   sin cambios.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  INVALID_DATE_MESSAGE,
  INVALID_NOTE_MESSAGE,
} from '../src/modules/logbook/application/logbookMessages.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';

/** Ids con forma de ObjectId para los familiares: el contrato habla en 24 hex. */
let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/**
 * Registra, verifica y loguea un familiar por HTTP real, y le da un id con
 * forma de ObjectId para que sea el `createdBy` de la nota.
 */
async function seedCaregiver(
  harness: Harness,
  base: string,
  email: string,
): Promise<{ token: string; userId: string }> {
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
  harness.seniorRepo.caregiverNames.set(stored.id, VALID_BODY.fullName);
  return { token, userId: stored.id };}

/** Da de alta un perfil por HTTP (el que lo crea queda OWNER) y devuelve su id. */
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

function logbookPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/logbook`;
}

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { content: 'Almuerzo completo y caminata de 30 minutos', ...overrides };
}

interface NotePayload {
  id: string;
  seniorId: string;
  date: string;
  content: string;
  createdBy: string;
  createdAt: string;
}

function noteOf(result: Awaited<ReturnType<typeof post>>): NotePayload {
  assert.ok(result.json !== null && typeof result.json === 'object', `cuerpo: ${result.text}`);
  const body = result.json as Record<string, unknown>;
  assert.ok(body['note'] !== null && typeof body['note'] === 'object', `cuerpo: ${result.text}`);
  return body['note'] as NotePayload;
}

/** Los campos exactos del recurso: ni uno más, ni uno menos (S2). */
const NOTE_KEYS = ['id', 'seniorId', 'date', 'content', 'createdBy', 'createdAt'];

// ─── S2/S3: el sobre exacto, el reloj y la sesión ──────────────────────────

test('S2/S3: 201 con el sobre exacto, createdAt del reloj y createdBy de la sesión', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    // El reloj del arnés: el 31 de diciembre de 2025 en UTC (medianoche del 1
    // de enero), que en Bogotá sigue siendo 31 de diciembre a las 19:00.
    harness.clock.now = new Date('2026-01-01T00:00:00.000Z');

    const created = await post(base, logbookPath(seniorId), validBody(), auth(dueña.token));
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);

    // S2: el sobre es EXACTAMENTE { note }.
    assert.deepEqual(
      Object.keys(created.json as Record<string, unknown>).sort(),
      ['note'],
    );
    const note = noteOf(created);
    // S2: los seis campos del contrato, ni uno más (el timezone NO sale).
    assert.deepEqual(Object.keys(note).sort(), [...NOTE_KEYS].sort());
    assert.equal(note.seniorId, seniorId);
    assert.equal(note.content, 'Almuerzo completo y caminata de 30 minutos');
    // S3: la hora la pone el SERVIDOR con el reloj inyectado; el cliente no
    // manda ninguna y el cuerpo no tiene campo para imponerla.
    assert.equal(note.createdAt, harness.clock.now.toISOString());
    // S3: el autor sale de la SESIÓN, nunca del cuerpo.
    assert.equal(note.createdBy, dueña.userId);
    // S6: sin `date`, el hoy del perfil con su timezone: el reloj marca el
    // 1 de enero 00:00Z y el perfil vive en Bogotá, así que su hoy es el
    // 31 de diciembre (S6, el día local manda sobre el UTC del servidor).
    assert.equal(note.date, '2025-12-31');

    // S6: el documento persistido guarda el texto del día y el snapshot de la
    // zona, que el JSON NO expone.
    const persisted = harness.logEntryRepo.entries[0];
    assert.ok(persisted !== undefined);
    assert.equal(persisted.date, '2025-12-31');
    assert.equal(persisted.timezone, 'America/Bogota');
    assert.equal(persisted.createdBy, dueña.userId);
    assert.equal(persisted.seniorId, seniorId);

    // S2: POST y no PUT — repetir el MISMO pedido crea OTRA nota, sin error.
    const repetida = await post(base, logbookPath(seniorId), validBody(), auth(dueña.token));
    assert.equal(repetida.status, 201, `cuerpo: ${repetida.text}`);
    assert.notEqual(noteOf(repetida).id, note.id);
    assert.equal(harness.logEntryRepo.entries.length, 2);
    assert.equal(harness.logEntryRepo.createCalls, 2);
  });
});

// ─── S3: hora, autor, id y perfil en el cuerpo se rechazan ─────────────────

test('S3: createdAt, createdBy, seniorId e id en el cuerpo son 400 INVALID_BODY con details.field', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const casos: Record<string, unknown> = {
      createdAt: '2020-01-01T00:00:00.000Z',
      createdBy: '507f1f77bcf86cd799439012',
      seniorId: '507f1f77bcf86cd799439099',
      id: '507f1f77bcf86cd799439098',
    };
    for (const [field, value] of Object.entries(casos)) {
      const result = await post(
        base,
        logbookPath(seniorId),
        validBody({ [field]: value }),
        auth(dueña.token),
      );
      assert.equal(result.status, 400, `campo: ${field} — cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_BODY', `campo: ${field}`);
      assert.deepEqual(envelope.details, { field }, `campo: ${field}`);
    }

    // S3: silenciarlos haría creer que la nota quedó con la hora o el autor
    // que el panel mandó: nada se escribe.
    assert.equal(harness.logEntryRepo.createCalls, 0);
    assert.equal(harness.logEntryRepo.entries.length, 0);
  });
});

// ─── S4: el contenido, normalizado y contado en puntos de código ──────────

test('S4: vacío y de 1001 son INVALID_NOTE; 1000 entra y el contenido vuelve normalizado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // Vacío.
    const vacio = await post(base, logbookPath(seniorId), validBody({ content: '' }), auth(dueña.token));
    assert.equal(vacio.status, 400, `cuerpo: ${vacio.text}`);
    let envelope = errorEnvelope(vacio.json);
    assert.equal(envelope.code, 'INVALID_NOTE');
    assert.equal(envelope.message, INVALID_NOTE_MESSAGE);
    assert.deepEqual(envelope.details, { field: 'content' });

    // Sólo espacios: tras normalizar es vacío.
    const espacios = await post(
      base,
      logbookPath(seniorId),
      validBody({ content: '   \n  ' }),
      auth(dueña.token),
    );
    assert.equal(espacios.status, 400);
    envelope = errorEnvelope(espacios.json);
    assert.equal(envelope.code, 'INVALID_NOTE');

    // 1001 — y 1001 EMOJIS también (puntos de código, no UTF-16).
    const largo = await post(
      base,
      logbookPath(seniorId),
      validBody({ content: 'a'.repeat(1001) }),
      auth(dueña.token),
    );
    assert.equal(largo.status, 400);
    assert.equal(errorEnvelope(largo.json).code, 'INVALID_NOTE');
    const emojis = await post(
      base,
      logbookPath(seniorId),
      validBody({ content: '👵'.repeat(1001) }),
      auth(dueña.token),
    );
    assert.equal(emojis.status, 400);
    assert.equal(errorEnvelope(emojis.json).code, 'INVALID_NOTE');

    // Falta el campo: el mismo INVALID_NOTE (un solo código para el cliente).
    const sinContenido = await post(base, logbookPath(seniorId), {}, auth(dueña.token));
    assert.equal(sinContenido.status, 400);
    assert.equal(errorEnvelope(sinContenido.json).code, 'INVALID_NOTE');
    assert.deepEqual(errorEnvelope(sinContenido.json).details, { field: 'content' });

    // Nada de lo rechazado se guardó.
    assert.equal(harness.logEntryRepo.createCalls, 0);
    assert.equal(harness.logEntryRepo.entries.length, 0);

    // El borde inclusivo: 1000 EMOJIS entran (1000 puntos de código, 2000
    // unidades UTF-16) y 1000 caracteres normales también.
    const justo = await post(
      base,
      logbookPath(seniorId),
      validBody({ content: 'a'.repeat(1000) }),
      auth(dueña.token),
    );
    assert.equal(justo.status, 201, `cuerpo: ${justo.text}`);
    assert.equal(noteOf(justo).content.length, 1000);
    const justoEmojis = await post(
      base,
      logbookPath(seniorId),
      validBody({ content: '👵'.repeat(1000) }),
      auth(dueña.token),
    );
    assert.equal(justoEmojis.status, 201, `cuerpo: ${justoEmojis.text}`);
    // Un emoji es UN punto de código para quien escribe.
    assert.equal([...noteOf(justoEmojis).content].length, 1000);

    // S4: el contenido se guarda y se devuelve ya normalizado.
    const crudo = await post(
      base,
      logbookPath(seniorId),
      validBody({ content: '  Almuerzo   completo  ' }),
      auth(dueña.token),
    );
    assert.equal(crudo.status, 201);
    assert.equal(noteOf(crudo).content, 'Almuerzo completo');
    assert.equal(harness.logEntryRepo.entries[2]?.content, 'Almuerzo completo');
  });
});

// ─── S6: la fecha inválida se juzga ANTES de la autoridad ────────────────

test('S6: date inválida es INVALID_DATE con details.field date y sin consultar la autoridad', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const casos = [
      '2026-02-30', // fecha que no existe
      '2026-03-14 ', // con espacio
      '2026-3-14', // sin cero
      '14-03-2026', // reversado
      '2026-03-14T08:30', // datetime de la rutina, no un día
      'no-es-fecha',
    ];
    for (const date of casos) {
      const result = await post(
        base,
        logbookPath(seniorId),
        validBody({ date }),
        auth(dueña.token),
      );
      assert.equal(result.status, 400, `date: ${date}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_DATE', `date: ${date}`);
      assert.equal(envelope.message, INVALID_DATE_MESSAGE);
      assert.deepEqual(envelope.details, { field: 'date' }, `date: ${date}`);
    }

    // Un perfil AGENO con una date inválida: el 400 sale igual. Esto es lo que
    // prueba que la fecha se juzga ANTES de la autoridad, y no sólo que no se
    // escribió nada: la intrusa NO tiene vínculo con el perfil, así que una
    // validación que corriera después de resolver la autoridad devolvería el
    // `404 SENIOR_NOT_FOUND` del slice en vez de este 400.
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const ajeno = await post(
      base,
      logbookPath(seniorId),
      validBody({ date: '2026-02-30' }),
      auth(intrusa.token),
    );
    assert.equal(ajeno.status, 400, `cuerpo: ${ajeno.text}`);
    assert.equal(errorEnvelope(ajeno.json).code, 'INVALID_DATE');

    // Y por si acaso: ninguna nota entró a la colección.
    assert.equal(harness.logEntryRepo.createCalls, 0);
  });
});

// ─── S6: date explícita y date ausente con el hoy del perfil ─────────────

test('S6: date explícita se guarda tal cual; la ausente es el hoy del perfil en su zona', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    // El perfil vive en Madrid: en 2026-01-01T00:00Z su hoy es el 1 de enero
    // (01:00 locales), NO el 31 de diciembre.
    const madrid = await createSenior(base, dueña.token, 'Europe/Madrid');
    const bogota = await createSenior(base, dueña.token, 'America/Bogota');

    const explicita = await post(
      base,
      logbookPath(madrid),
      validBody({ date: '2025-12-20' }),
      auth(dueña.token),
    );
    assert.equal(explicita.status, 201, `cuerpo: ${explicita.text}`);
    // S6: el texto del pedido se guarda tal cual (unidad de la bitácora).
    assert.equal(noteOf(explicita).date, '2025-12-20');
    assert.equal(harness.logEntryRepo.entries[0]?.date, '2025-12-20');
    // Y el snapshot de zona es de la NOTA, no del pedido.
    assert.equal(harness.logEntryRepo.entries[0]?.timezone, 'Europe/Madrid');

    // Sin date en Madrid: hoy del perfil = 2026-01-01 (01:00 locales).
    const sinDateMadrid = await post(
      base,
      logbookPath(madrid),
      validBody(),
      auth(dueña.token),
    );
    assert.equal(sinDateMadrid.status, 201);
    assert.equal(noteOf(sinDateMadrid).date, '2026-01-01');

    // Sin date en Bogotá: hoy del perfil = 2025-12-31 (19:00 locales).
    const sinDateBogota = await post(base, logbookPath(bogota), validBody(), auth(dueña.token));
    assert.equal(sinDateBogota.status, 201);
    assert.equal(noteOf(sinDateBogota).date, '2025-12-31');
    assert.equal(harness.logEntryRepo.entries[2]?.timezone, 'America/Bogota');
  });
});

// ─── S5: sólo un familiar vinculado escribe ───────────────────────────────

test('S5: ajeno, inexistente y mal formado devuelven el mismo cuerpo serializado', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // (a) una cuenta real sin vínculo, (b) un perfil que no existe, (c) un id
    // que no son 24 hex y (d) el id de un CAREGIVER: en ningún caso hay
    // perfil que abra, así que los cuatro son el mismo cuerpo.
    const ajeno = await post(base, logbookPath(seniorId), validBody(), auth(intrusa.token));
    const inexistente = await post(
      base,
      logbookPath('507f1f77bcf86cd799439099'),
      validBody(),
      auth(dueña.token),
    );
    const malformado = await post(base, logbookPath('no-es-un-id'), validBody(), auth(dueña.token));
    const idDeCaregiver = await post(
      base,
      logbookPath(dueña.userId),
      validBody(),
      auth(dueña.token),
    );

    for (const result of [ajeno, inexistente, malformado, idDeCaregiver]) {
      assert.equal(result.status, 404, `cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      assert.equal(envelope.details, undefined, 'el 404 no delata cuál de los casos fue');
    }
    // Serializado completo: ninguno distingue «no existe» de «no es tuyo».
    assert.equal(inexistente.text, ajeno.text);
    assert.equal(malformado.text, ajeno.text);
    assert.equal(idDeCaregiver.text, ajeno.text);

    // Nada se creó: el 404 no deja notas huérfanas.
    assert.equal(harness.logEntryRepo.createCalls, 0);
    assert.equal(harness.logEntryRepo.entries.length, 0);
  });
});

// ─── S5: los dos guards de la ruta ────────────────────────────────────────

test('S5: sin sesión es 401 y con rol SENIOR es 403, sin crear nada', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const sinSesion = await post(base, logbookPath(seniorId), validBody());
    assert.equal(sinSesion.status, 401, `cuerpo: ${sinSesion.text}`);
    assert.equal(errorEnvelope(sinSesion.json).code, 'UNAUTHORIZED');

    // Una sesión SENIOR no escribe la bitácora de nadie (S5, ni la propia).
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
      logbookPath(seniorId),
      validBody(),
      auth(seniorToken),
    );
    assert.equal(conRolSenior.status, 403, `cuerpo: ${conRolSenior.text}`);
    assert.equal(errorEnvelope(conRolSenior.json).code, 'FORBIDDEN');

    assert.equal(harness.logEntryRepo.createCalls, 0);
  });
});

// ─── S7: escribir una nota no toca NADA más ──────────────────────────────

test('S7: la nota no toca el perfil, ni seniorlinks, ni actividades, ni el consentimiento', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    // Foto ANTES de escribir la nota: CLON PROFUNDO, no la referencia, porque
    // una mutación en sitio del perfil o de un vínculo dejaría las dos fotos
    // iguales y el `deepEqual` pasaría sin probar nada (advisory R3-002).
    const perfilAntes = structuredClone(harness.seniorRepo.profiles.get(seniorId));
    const linksAntes = structuredClone(harness.seniorRepo.links);
    const activitiesAntes = harness.activityRepo.activities.length;
    const createCallsAntes = harness.activityRepo.createCalls;

    const created = await post(base, logbookPath(seniorId), validBody(), auth(dueña.token));
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);

    // S7: el perfil quedó igual (linkStatus, consentimiento, zona).
    const perfilDespués = harness.seniorRepo.profiles.get(seniorId);
    assert.deepEqual(perfilDespués, perfilAntes);
    // S7: los vínculos también.
    assert.deepEqual([...harness.seniorRepo.links], linksAntes);
    // S7: el doble de actividades sigue en cero escrituras y en cero lecturas.
    assert.equal(harness.activityRepo.createCalls, createCallsAntes);
    assert.equal(harness.activityRepo.activities.length, activitiesAntes);
    assert.equal(harness.activityRepo.routineCalls, 0);
    assert.equal(harness.activityRepo.decideCalls, 0);
    // La única escritura de todo el pedido fue de la bitácora.
    assert.equal(harness.logEntryRepo.createCalls, 1);
  });
});
