/**
 * HU-024/T3 — activar y leer el SOS por HTTP (S2-S6, S8).
 *
 * `POST /api/seniors/:id/sos` y `GET /api/seniors/:id/sos` del contrato de
 * `docs/sos-api.md`, contra el servidor Express REAL del arnés (no mocks de
 * `req`/`res`). Un criterio por test, uno por S del round:
 *
 * - S2: el `201` la primera con el sobre EXACTO `{ alert: { id, seniorId,
 *   status, activatedAt, reportedAt } }`, `reportedAt` del reloj del arnés y
 *   `status` `ACTIVE`; el adulto mayor activa el SUYO con su propia sesión y
 *   un campo que la HU no define es `400 INVALID_BODY` con `details.field`;
 * - S3: `activatedAt` fuera de ventana o sin forma es `400
 *   INVALID_ACTIVATED_AT` con `details.field: 'activatedAt'`, los bordes de la
 *   ventana son inclusivos y, sin `activatedAt`, el reloj del servidor fija
 *   los dos instantes;
 * - S4: la segunda presión responde `200` con la MISMA alerta y la misma id;
 *   la hora avanza si la nueva es estrictamente más reciente y NO retrocede si
 *   es más vieja; el empate no reescribe; si la escritura condicional pierde
 *   la carrera, el caso de uso RELEE y responde la del ganador;
 * - S5: `GET` devuelve la alerta abierta o `null`, y las TRES leen (el adulto
 *   mayor y toda la red de cuidadores);
 * - S2/S6: el familiar vinculado —también el OWNER— recibe `403
 *   SOS_SENIOR_ONLY` sin escribir, y ajeno, inexistente y malformado son el
 *   `404 SENIOR_NOT_FOUND` uniforme;
 * - S8: no se toca nada más: contadores de actividades y bitácora en cero,
 *   perfil y vínculos byte a byte iguales.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import {
  INVALID_ACTIVATED_AT_MESSAGE,
  INVALID_BODY_MESSAGE,
  SOS_SENIOR_ONLY_MESSAGE,
} from '../src/modules/sos/application/sosMessages.ts';
import { InMemorySosAlertRepository } from './support/sosFakes.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  makeHarness,
  post,
  get,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';

/** Ids con forma de ObjectId para los familiares: el contrato habla en 24 hex. */
let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7994${String(caregiverIdCounter).padStart(5, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface CaregiverSession {
  token: string;
  userId: string;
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
  return { token, userId };
}

/** Da de alta un perfil por HTTP: quien lo crea queda OWNER (el de confianza). */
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

/** Una sesión `SENIOR` sin credenciales (L3): la cuenta se siembra directamente. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function sosPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/sos`;
}

interface SosAlertPayload {
  id: string;
  seniorId: string;
  status: string;
  activatedAt: string;
  reportedAt: string;
  attendedBy?: string;
  attendedAt?: string;
}

/** El alerta del sobre `{ alert }`, validado como objeto. */
function alertOf(result: Awaited<ReturnType<typeof post>>): SosAlertPayload {
  assert.ok(result.json !== null && typeof result.json === 'object', `cuerpo: ${result.text}`);
  const body = result.json as Record<string, unknown>;
  assert.ok(body['alert'] !== null && typeof body['alert'] === 'object', `cuerpo: ${result.text}`);
  return body['alert'] as SosAlertPayload;
}

/** Los campos EXACTOS del recurso sin «Atendida»: ni uno más, ni uno menos (S6). */
const ALERT_KEYS = ['activatedAt', 'id', 'reportedAt', 'seniorId', 'status'];

// ─── S2/S3: el 201 la primera, el sobre exacto y el reloj del servidor ────

test('S2/S3: 201 la primera, sobre exacto, status ACTIVE y sin activatedAt el reloj fija los dos instantes', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');

    // Cuerpo vacío: la hora la pone el servidor con SU reloj. Y quien activa
    // es el adulto mayor con SU sesión (S2): el familiar no puede.
    const created = await post(base, sosPath(seniorId), {}, auth(tokenAdulto));
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);

    // S2: el sobre es EXACTAMENTE { alert }.
    assert.deepEqual(Object.keys(created.json as Record<string, unknown>).sort(), ['alert']);
    const alert = alertOf(created);
    // S6: los cinco campos del contrato, ni uno más — sin `attendedBy` ni
    // `attendedAt` (HU-026) y sin `location` (HU-027).
    assert.deepEqual(Object.keys(alert).sort(), ALERT_KEYS);
    assert.equal(alert.seniorId, seniorId);
    assert.equal(alert.status, 'ACTIVE');
    // S3: sin activatedAt el servidor usa su reloj, y reportedAt ES del
    // servidor SIEMPRE: los dos con el mismo instante del arnés.
    assert.equal(alert.activatedAt, harness.clock.now.toISOString());
    assert.equal(alert.reportedAt, harness.clock.now.toISOString());

    // S1: una sola fila en la colección, exactamente lo que salió en el sobre.
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    assert.equal(harness.sosAlertRepo.createCalls, 1);
    const persisted = harness.sosAlertRepo.alerts[0];
    assert.ok(persisted !== undefined);
    assert.equal(persisted.id, alert.id);
    assert.equal(persisted.status, 'ACTIVE');
    // La conexión sigue siendo el reloj fijo del arnés (sin segundero real).
    assert.equal(harness.clock.now.toISOString(), FIXED_NOW.toISOString());
  });
});

// ─── S2: campo fuera del contrato, rechazado y no ignorado ────────────────

test('S2: un campo que la ruta no define es 400 INVALID_BODY con details.field y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');

    // La ruta define `activatedAt` y, desde HU-027/S1, `location`: un `status`
    // se rechaza en vez de tomarse como pedido de estado (mismo criterio que la
    // decisión de HU-017) y `location` ya no es un campo ajeno (su validación
    // vive en `sosLocation.test.ts`, S1 de HU-027).
    for (const field of ['status', 'reportedAt', 'id']) {
      const result = await post(
        base,
        sosPath(seniorId),
        { activatedAt: '2026-01-01T00:00:00Z', [field]: 'x' },
        auth(tokenAdulto),
      );
      assert.equal(result.status, 400, `campo: ${field} — cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_BODY', `campo: ${field}`);
      assert.equal(envelope.message, INVALID_BODY_MESSAGE, `campo: ${field}`);
      assert.deepEqual(envelope.details, { field }, `campo: ${field}`);
    }

    // Un cuerpo que no es objeto tampoco tiene campo que marcar (un JSON
    // primitivo ni siquiera pasa el parser estricto de Express: INVALID_JSON).
    const arreglo = await post(base, sosPath(seniorId), [], auth(tokenAdulto));
    assert.equal(arreglo.status, 400, `cuerpo: ${arreglo.text}`);
    const envelope = errorEnvelope(arreglo.json);
    assert.equal(envelope.code, 'INVALID_BODY');
    assert.equal(envelope.details, undefined);

    // Nada se escribió en la colección.
    assert.equal(harness.sosAlertRepo.createCalls, 0);
    assert.equal(harness.sosAlertRepo.alerts.length, 0);
  });
});

// ─── S3: la ventana de la hora de activación, con sus bordes ──────────────

test('S3: activatedAt roto o fuera de ventana es 400 INVALID_ACTIVATED_AT con details.field', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');
    // El reloj del arnés es 2026-01-01T00:00:00Z; la ventana es
    // [00:00 menos 24 h, 00:00 más 60 s].
    const casos: Record<string, unknown> = {
      'más de 60 s en el futuro': '2026-01-01T00:01:01Z',
      'más de 24 h en el pasado': '2025-12-30T23:59:59Z',
      'sin zona': '2026-01-01T00:00:00',
      'sólo fecha': '2026-01-01',
      'no es hora': 'no-es-hora',
      'no es texto': 123,
    };
    for (const [nombre, valor] of Object.entries(casos)) {
      const result = await post(base, sosPath(seniorId), { activatedAt: valor }, auth(tokenAdulto));
      assert.equal(result.status, 400, `${nombre} — cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'INVALID_ACTIVATED_AT', nombre);
      assert.equal(envelope.message, INVALID_ACTIVATED_AT_MESSAGE, nombre);
      assert.deepEqual(envelope.details, { field: 'activatedAt' }, nombre);
    }

    // Nada de lo rechazado se escribió.
    assert.equal(harness.sosAlertRepo.createCalls, 0);
    assert.equal(harness.sosAlertRepo.touchCalls, 0);
  });
});

test('S3: los bordes de la ventana son inclusivos y un offset explícito vale', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    // DOS perfiles: la segunda presión sobre el mismo perfil sería el camino
    // del 200 y taparía el 201; los bordes se prueban sobre perfiles sueltos.
    const bogota = await createSenior(base, dueña.token);
    const madrid = await createSenior(base, dueña.token, 'Europe/Madrid');
    const tokenBogota = seniorSession(harness, bogota, 'adulto-bogota@manual.test');
    const tokenMadrid = seniorSession(harness, madrid, 'adulto-madrid@manual.test');

    // Exactamente el borde futuro: 60 s después del reloj del arnés.
    const futuro = await post(
      base,
      sosPath(bogota),
      { activatedAt: '2026-01-01T00:01:00Z' },
      auth(tokenBogota),
    );
    assert.equal(futuro.status, 201, `cuerpo: ${futuro.text}`);
    assert.equal(alertOf(futuro).activatedAt, '2026-01-01T00:01:00.000Z');

    // Exactamente el borde pasado: 24 h antes del reloj del arnés. Y con el
    // offset de Bogotá, que es el MISMO instante expresado por el cliente.
    const pasado = await post(
      base,
      sosPath(madrid),
      { activatedAt: '2025-12-31T00:00:00Z' },
      auth(tokenMadrid),
    );
    assert.equal(pasado.status, 201, `cuerpo: ${pasado.text}`);
    assert.equal(alertOf(pasado).activatedAt, '2025-12-31T00:00:00.000Z');
    // Un offset explícito denota el MISMO instante y se acepta; lo que se
    // conserva es el instante del toque (HU-029), no la forma de escribirlo: la
    // respuesta lo devuelve en UTC `Z`, como todo el contrato.
    const offset = await post(
      base,
      sosPath(madrid),
      { activatedAt: '2025-12-30T19:00:00-05:00' },
      auth(tokenMadrid),
    );
    // Esta segunda presión en el perfil de Madrid viene más vieja que la
    // guardada: es el `200` de S4 y la hora NO se toca.
    assert.equal(offset.status, 200, `cuerpo: ${offset.text}`);
    assert.equal(alertOf(offset).id, alertOf(pasado).id);
    assert.equal(alertOf(offset).activatedAt, '2025-12-31T00:00:00.000Z');
  });
});

// ─── S4: una sola alerta abierta; el reenvío mueve la hora hacia adelante ──

test('S4: la segunda presión responde 200 con la MISMA alerta y la hora avanza sólo hacia la más reciente', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');

    const primera = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:00Z' },
      auth(tokenAdulto),
    );
    assert.equal(primera.status, 201, `cuerpo: ${primera.text}`);
    const alerta = alertOf(primera);

    // Re-activación con hora más reciente: la MISMA alerta, la hora avanza y
    // reportedAt queda del primer pedido — es la hora de LLEGADA, no del toque.
    const nueva = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:30Z' },
      auth(tokenAdulto),
    );
    assert.equal(nueva.status, 200, `cuerpo: ${nueva.text}`);
    const movida = alertOf(nueva);
    assert.equal(movida.id, alerta.id);
    assert.equal(movida.activatedAt, '2026-01-01T00:00:30.000Z');
    assert.equal(movida.reportedAt, alerta.reportedAt);
    assert.equal(harness.sosAlertRepo.alerts.length, 1, 'no se duplica la alerta');
    assert.equal(harness.sosAlertRepo.touchCalls, 1);

    // Un reintento offline que aparece después con la hora original: la
    // alerta NO retrocede.
    const vieja = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:10Z' },
      auth(tokenAdulto),
    );
    assert.equal(vieja.status, 200, `cuerpo: ${vieja.text}`);
    assert.equal(alertOf(vieja).id, alerta.id);
    assert.equal(alertOf(vieja).activatedAt, '2026-01-01T00:00:30.000Z');

    // El empate tampoco reescribe: el plan KEEP no llega a la persistencia.
    const igual = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:30Z' },
      auth(tokenAdulto),
    );
    assert.equal(igual.status, 200, `cuerpo: ${igual.text}`);
    assert.equal(alertOf(igual).id, alerta.id);
    assert.equal(alertOf(igual).activatedAt, '2026-01-01T00:00:30.000Z');
    assert.equal(harness.sosAlertRepo.touchCalls, 1, 'el empate no toca la base');
    assert.deepEqual(
      harness.sosAlertRepo.alerts.map((a) => a.activatedAt.toISOString()),
      ['2026-01-01T00:00:30.000Z'],
    );
  });
});

// ─── S4: la carrera — el perdedor RELEE y responde la del ganador ─────────

test('S4: si la escritura condicional pierde la carrera, relee y responde la alerta del ganador', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');
    const primera = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:00Z' },
      auth(tokenAdulto),
    );
    assert.equal(primera.status, 201, `cuerpo: ${primera.text}`);
    const alerta = alertOf(primera);

    // Un toque concurrente aterriza primero con una hora AÚN más reciente:
    // el perdedor de este pedido pide mover a 00:30, pero ya quedó 00:50.
    harness.sosAlertRepo.raceWinnerActivatedAt = new Date('2026-01-01T00:00:50.000Z');
    const perdedor = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:30Z' },
      auth(tokenAdulto),
    );
    // No hay 409 ni estado a medias: el perdedor RELEE y responde por la
    // alerta que ganó — el mismo criterio de HU-017/HU-019 (no se asume
    // conflicto por un `null`).
    assert.equal(perdedor.status, 200, `cuerpo: ${perdedor.text}`);
    const ganada = alertOf(perdedor);
    assert.equal(ganada.id, alerta.id, 'es la MISMA alerta, no una nueva');
    assert.equal(ganada.activatedAt, '2026-01-01T00:00:50.000Z', 'la hora de la que ganó');
    // La escritura del ganador aterrizó en la colección: una sola fila.
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    assert.equal(harness.sosAlertRepo.touchCalls, 1);
  });
});

test('S4: si el índice rechaza la inserción simultánea, responde la alerta que ganó', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto2@manual.test');

    // Dos primeras pulsaciones a la vez: las dos leyeron «no hay alerta
    // abierta» y las dos intentaron insertar. El índice único parcial deja
    // pasar a una; a la otra el adaptador le devuelve `null` (E11000) y el caso
    // de uso RELEE y responde por la ganadora — sin un segundo documento
    // ACTIVO, que es lo que el índice garantiza (advisory R3-001).
    harness.sosAlertRepo.rejectNextCreateWithOpenAlert = new Date('2026-01-01T00:00:40.000Z');
    const perdedor = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:10Z' },
      auth(tokenAdulto),
    );

    assert.equal(perdedor.status, 200, `cuerpo: ${perdedor.text}`);
    const alerta = alertOf(perdedor);
    assert.equal(alerta.activatedAt, '2026-01-01T00:00:40.000Z', 'la hora de la que ganó');
    // Una sola fila ACTIVA en la colección: la invariante de S4 no se rompió.
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    assert.equal(harness.sosAlertRepo.createCalls, 1);
  });
});

test('S4: la pulsación que pierde la inserción igual mueve la hora si es más reciente', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto3@manual.test');

    // El que gana la inserción activó ANTES; el que pierde (este pedido) activó
    // DESPUÉS. Devolver la del ganador sin aplicar la regla de la hora perdería
    // el toque más reciente: la alerta abierta tiene que avanzar al del perdedor.
    harness.sosAlertRepo.rejectNextCreateWithOpenAlert = new Date('2026-01-01T00:00:05.000Z');
    const perdedor = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:55Z' },
      auth(tokenAdulto),
    );

    assert.equal(perdedor.status, 200, `cuerpo: ${perdedor.text}`);
    const alerta = alertOf(perdedor);
    assert.equal(alerta.activatedAt, '2026-01-01T00:00:55.000Z', 'la hora más reciente manda');
    // Y quedó guardada así: una sola fila, con la hora del toque posterior.
    assert.equal(harness.sosAlertRepo.alerts.length, 1);
    assert.equal(
      harness.sosAlertRepo.alerts[0]?.activatedAt.toISOString(),
      '2026-01-01T00:00:55.000Z',
    );
  });
});

// ─── S5: la lectura de la alerta abierta ──────────────────────────────────

test('S5: GET devuelve la alerta abierta o null; el adulto y toda la red de cuidadores leen', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const otro = await seedCaregiver(harness, base, 'otro@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, otro, 'FAMILY');
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');

    // Sin emergencia: 200 con `alert: null` — es un estado normal, no un error.
    const vacia = await get(base, sosPath(seniorId), auth(dueña.token));
    assert.equal(vacia.status, 200, `cuerpo: ${vacia.text}`);
    assert.deepEqual(vacia.json, { alert: null });

    // El adulto mayor activa el SOS.
    const activada = await post(
      base,
      sosPath(seniorId),
      { activatedAt: '2026-01-01T00:00:00Z' },
      auth(tokenAdulto),
    );
    assert.equal(activada.status, 201, `cuerpo: ${activada.text}`);

    // Las TRES relaciones leen: el adulto mayor, el cuidador de confianza y
    // cualquier otro vinculado.
    for (const [nombre, quien] of [
      ['el cuidador de confianza', dueña],
      ['otro familiar vinculado', otro],
    ] as const) {
      const leida = await get(base, sosPath(seniorId), auth(quien.token));
      assert.equal(leida.status, 200, `${nombre} — cuerpo: ${leida.text}`);
      const alerta = alertOf(leida);
      assert.equal(alerta.id, alertOf(activada).id, nombre);
      // S6: los cinco campos del contrato, sin los attendidos.
      assert.deepEqual(Object.keys(alerta).sort(), ALERT_KEYS);
    }
    const leidaAdulto = await get(base, sosPath(seniorId), auth(tokenAdulto));
    assert.equal(leidaAdulto.status, 200, `cuerpo: ${leidaAdulto.text}`);
    assert.equal(alertOf(leidaAdulto).id, alertOf(activada).id);

    // Ajeno: el 404 uniforme, como en la escritura.
    const ajeno = await seedCaregiver(harness, base, 'ajeno@example.com');
    const ajenoGet = await get(base, sosPath(seniorId), auth(ajeno.token));
    assert.equal(ajenoGet.status, 404, `cuerpo: ${ajenoGet.text}`);
    assert.equal(errorEnvelope(ajenoGet.json).code, 'SENIOR_NOT_FOUND');
  });
});

// ─── S2: quién puede activar el SOS ───────────────────────────────────────

test('S2: el adulto activa el SOS sobre su perfil con su propia sesión', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');

    const created = await post(base, sosPath(seniorId), {}, auth(tokenAdulto));
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    assert.equal(alertOf(created).seniorId, seniorId);
    assert.equal(harness.sosAlertRepo.createCalls, 1);
  });
});

test('S2: un familiar vinculado —también el OWNER— recibe 403 SOS_SENIOR_ONLY y no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const otro = await seedCaregiver(harness, base, 'otro@example.com');
    const seniorId = await createSenior(base, dueña.token);
    linkCaregiver(harness, seniorId, otro, 'FAMILY');

    // El dueño (TRUSTED_CAREGIVER / OWNER con vínculo ACTIVE) y el vinculado
    // suelto reciben el mismo 403: la presión sostenida es del adulto, y un
    // cuidador no puede disparar una alarma en un teléfono ajeno.
    for (const [nombre, quien] of [
      ['el OWNER', dueña],
      ['otro vinculado', otro],
    ] as const) {
      const result = await post(base, sosPath(seniorId), {}, auth(quien.token));
      assert.equal(result.status, 403, `${nombre} — cuerpo: ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SOS_SENIOR_ONLY', nombre);
      assert.equal(envelope.message, SOS_SENIOR_ONLY_MESSAGE, nombre);
      assert.equal(envelope.details, undefined, nombre);
    }

    // Y nada se escribió: el 403 llega ANTES de tocar la colección.
    assert.equal(harness.sosAlertRepo.createCalls, 0);
    assert.equal(harness.sosAlertRepo.touchCalls, 0);
    assert.equal(harness.sosAlertRepo.alerts.length, 0);
  });
});

test('S2: ajeno, inexistente y mal formado son el MISMO 404 SENIOR_NOT_FOUND, sin detalles', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const intrusa = await seedCaregiver(harness, base, 'intrusa@example.com');
    const seniorId = await createSenior(base, dueña.token);

    const casos: Array<[string, string]> = [
      ['ajeno', sosPath(seniorId)],
      ['inexistente', sosPath('507f1f77bcf86cd799439991')],
      ['mal formado', sosPath('no-es-hex')],
    ];
    const pedidos = await Promise.all(
      casos.map(([, path]) => post(base, path, {}, auth(intrusa.token))),
    );
    // La intrusa no tiene vínculo: los tres son el mismo cuerpo byte a byte.
    assert.equal(pedidos[0]?.status, 404);
    assert.equal(pedidos[1]?.status, 404);
    assert.equal(pedidos[2]?.status, 404);
    assert.equal(pedidos[1]?.text, pedidos[0]?.text);
    assert.equal(pedidos[2]?.text, pedidos[0]?.text);
    const envelope = errorEnvelope(pedidos[0]?.json);
    assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);

    // Responder idéntico jamás: la intrusa no recibe el 200 del perfil ajeno.
    assert.equal(harness.sosAlertRepo.createCalls, 0);
  });
});

test('S2: sin sesión → 401 UNAUTHORIZED', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const sinToken = await post(base, `${SENIORS}/507f1f77bcf86cd799439011/sos`, {});
    assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
    assert.equal(errorEnvelope(sinToken.json).code, 'UNAUTHORIZED');
    const sinTokenGet = await get(base, `${SENIORS}/507f1f77bcf86cd799439011/sos`);
    assert.equal(sinTokenGet.status, 401);
    assert.equal(errorEnvelope(sinTokenGet.json).code, 'UNAUTHORIZED');
  });
});

// ─── S8: no se toca nada más ──────────────────────────────────────────────

test('S8: activar el SOS no toca el perfil, los vínculos, las actividades ni la bitácora', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');

    // Foto ANTES de escribir: CLON PROFUNDO, no la referencia (advisory R3-002).
    const perfilAntes = structuredClone(harness.seniorRepo.profiles.get(seniorId));
    const linksAntes = structuredClone(harness.seniorRepo.links);
    const createCallsAntes = harness.activityRepo.createCalls;
    const routineCallsAntes = harness.activityRepo.routineCalls;
    const logbookCreateCallsAntes = harness.logEntryRepo.createCalls;

    const created = await post(base, sosPath(seniorId), {}, auth(tokenAdulto));
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);

    // S8: el perfil quedó igual (linkStatus, consentimiento, zona).
    const perfilDespués = harness.seniorRepo.profiles.get(seniorId);
    assert.deepEqual(perfilDespués, perfilAntes);
    // S8: los vínculos también.
    assert.deepEqual([...harness.seniorRepo.links], linksAntes);
    // S8: el doble de actividades sigue en cero escrituras y en cero lecturas.
    assert.equal(harness.activityRepo.createCalls, createCallsAntes);
    assert.equal(harness.activityRepo.routineCalls, routineCallsAntes);
    assert.equal(harness.activityRepo.decideCalls, 0);
    // S8: la bitácora no recibió ninguna nota.
    assert.equal(harness.logEntryRepo.createCalls, logbookCreateCallsAntes);
    assert.equal(harness.logEntryRepo.entries.length, 0);
    // La única escritura de todo el pedido fue la de la alerta.
    assert.equal(harness.sosAlertRepo.createCalls, 1);
  });
});

// El doble de esta prueba es el que el arnés monta por default; el propio
// repositorio inyectado se ejercita al montar una carrera (S4, arriba).
test('S1/T2: el arnés acepta inyectar el doble del repositorio, y el default es el mismo objeto del app', async () => {
  const doble = new InMemorySosAlertRepository();
  const harness = makeHarness({ sosAlertRepository: doble });
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const tokenAdulto = seniorSession(harness, seniorId, 'adulto@manual.test');
    const created = await post(base, sosPath(seniorId), {}, auth(tokenAdulto));
    assert.equal(created.status, 201, `cuerpo: ${created.text}`);
    assert.equal(doble.createCalls, 1, 'el doble inyectado es el MISMO objeto que usa la app');
    assert.equal(doble.alerts.length, 1);
  });
});
