/**
 * HU-026/T3 — el canal realtime autenticado (S5, S6), contra el servidor REAL.
 *
 * El arnés monta la app Express real, envuelta en un `http.Server` real en un
 * puerto efímero, y sobre ése va el servidor Socket.IO: `createSosRealtime`
 * con el verificador de sesión del módulo auth (`buildSessionVerifier`), el
 * lector de sesión del arnés y el adaptador REAL de la audiencia sobre el
 * repositorio de seniors del arnés. El `sosNotifier` del arnés delega en
 * `sosRealtime.notifier`, así que el evento que publica el controlador por
 * HTTP es el mismo que viaja por el socket.
 *
 * Un criterio por test, uno por pin del round:
 * - S5: sin token no hay conexión (`connect_error`), y la audiencia la calcula
 *   el SERVIDOR de los vínculos `ACTIVE` — un familiar de OTRO adulto
 *   conectado a la vez no recibe nada;
 * - S5: el sobre `{ kind, alert }` viaja con la MISMA forma del HTTP
 *   (`toSosAlertResponse`, S6);
 * - S5: desvincular lo saca de la audiencia del SIGUIENTE evento, sin
 *   protocolo de suscripción.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo, Server as HttpServer } from 'node:net';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  get,
  makeHarness,
  post,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';
import { buildSessionVerifier } from '../src/modules/auth/index.ts';
import { createSeniorSosAudienceAdapter } from '../src/modules/seniors/infrastructure/SeniorSosAudienceAdapter.ts';
import { SOS_EVENT, createSosRealtime } from '../src/modules/sos/infrastructure/SosRealtime.ts';
import type { SosNotifierPort } from '../src/modules/sos/application/SosNotifierPort.ts';
import type { SeniorSosAudiencePort } from '../src/modules/sos/application/SeniorSosAudiencePort.ts';
import { createSosAlert } from '../src/modules/sos/domain/sosAlert.ts';
import type { SosAlertResponse } from '../src/modules/sos/infrastructure/SosController.ts';

const SENIORS = '/api/seniors';
const BOGOTA = 'America/Bogota';
const SOCKET_TIMEOUT_MS = 2000;

let caregiverIdCounter = 0;
function nextCaregiverId(): string {
  caregiverIdCounter += 1;
  return `507f1f77bcf86cd7996${String(caregiverIdCounter).padStart(5, '0')}`;
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

interface CaregiverSession {
  token: string;
  userId: string;
}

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

/** Una sesión `SENIOR` sin credenciales (L3): la cuenta se siembra directamente. */
function seniorSessionToken(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, { id: seniorId, email, fullName: 'Rosa Pérez', role: 'SENIOR' });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

function sosPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/sos`;
}

function attendPath(seniorId: string): string {
  return `${SENIORS}/${seniorId}/sos/attend`;
}

interface SosPayload {
  kind: string;
  alert: SosAlertResponse;
}

function listen(server: HttpServer): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

function closeServer(server: HttpServer): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

/** Conecta y resuelve el socket UNA vez conectado; se cae con `connect_error`. */
function connectSocket(base: string, token?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(base, {
      transports: ['websocket'],
      auth: token === undefined ? {} : { token },
    });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (error: Error) => {
      socket.close();
      reject(error);
    });
  });
}

/** S5: espera el PRÓXIMO `sos:alert` del socket con un tope corto. */
function nextSosEvent(socket: Socket, expectedKind: string): Promise<SosPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(SOS_EVENT, listener);
      reject(
        new Error(`no llegó ningún ${SOS_EVENT} (kind=${expectedKind}) en ${SOCKET_TIMEOUT_MS}ms`),
      );
    }, SOCKET_TIMEOUT_MS);
    const listener = (payload: unknown): void => {
      clearTimeout(timer);
      socket.off(SOS_EVENT, listener);
      assert.ok(payload !== null && typeof payload === 'object' && 'kind' in payload);
      assert.equal((payload as { kind: string }).kind, expectedKind);
      resolve(payload as SosPayload);
    };
    socket.on(SOS_EVENT, listener);
  });
}

/**
 * R3-001: la ventana de silencio. Una aserción negativa que sólo espera el
 * evento AJENO puede pasar con un evento indebido todavía en vuelo, así que el
 * «no llega nada» se sostiene con un plazo propio, no con la ausencia de un
 * `await`.
 */
async function expectNoEvent(socket: Socket, kind: string, windowMs = 400): Promise<void> {
  const seen: string[] = [];
  const listener = (payload: unknown): void => {
    seen.push(payload !== null && typeof payload === 'object' && 'kind' in payload ? String((payload as { kind: unknown }).kind) : 'sin-kind');
  };
  socket.on(SOS_EVENT, listener);
  try {
    await new Promise((resolve) => setTimeout(resolve, windowMs));
  } finally {
    socket.off(SOS_EVENT, listener);
  }
  assert.deepEqual(seen, [], `no debería llegar ningún ${SOS_EVENT} (kind=${kind}) en ${windowMs}ms`);
}

interface RealtimeTest {
  harness: Harness;
  base: string;
  server: HttpServer;
  sockets: Socket[];
  cleanup: () => Promise<void>;
}

/**
 * Monte compartido: arnés con el notificador que delega en `sosRealtime.notifier`
 * (S5), HTTP real en un puerto efímero y el servidor Socket.IO encima. El
 * `cleanup` cierra los sockets de test, el io y el http server — SIEMPRE, en
 * `finally`, porque un socket abierto deja la suite colgada.
 */
async function startRealtime(
  audienceFor?: (harness: Harness) => SeniorSosAudiencePort,
): Promise<RealtimeTest> {
  let realtimeNotifier: SosNotifierPort | null = null;
  const delegate: SosNotifierPort = {
    async publish(event) {
      if (realtimeNotifier === null) throw new Error('el realtime del test no está montado');
      await realtimeNotifier.publish(event);
    },
  };
  const harness = makeHarness({ sosNotifier: delegate });
  const realtime = createSosRealtime({
    // El MISMO verificador del guard HTTP (S5): firma y `sv` contra el usuario.
    tokenVerifier: buildSessionVerifier({ jwtSecret: TEST_JWT_SECRET, jwtExpiresIn: '7d' }),
    sessionUserReader: harness.repo,
    audience:
      audienceFor === undefined
        ? createSeniorSosAudienceAdapter(harness.seniorRepo, {
            findActiveAssignment: async () => null,
            listActiveCaregiverIdsOfSenior: async () => [],
          })
        : audienceFor(harness),
    // R3-001: la misma colección de la alerta; la publicación de una activación
    // consulta si sigue abierta antes de entregarla.
    sosAlerts: harness.sosAlertRepo,
    logger: harness.logger,
  });
  realtimeNotifier = realtime.notifier;
  const server = createServer(harness.app);
  const base = await listen(server);
  realtime.attach(server);
  const sockets: Socket[] = [];
  return {
    harness,
    base,
    server,
    sockets,
    cleanup: async () => {
      for (const socket of sockets) socket.close();
      await realtime.close();
      await closeServer(server);
    },
  };
}

test('S5: una conexión sin token válido es rechazada con UNAUTHORIZED', async () => {
  const context = await startRealtime();
  try {
    await assert.rejects(
      () => connectSocket(context.base),
      (error: Error) => {
        assert.equal(error.message, 'UNAUTHORIZED');
        return true;
      },
    );
    // Un token con firma ajena también queda fuera: la misma regla de sesión
    // del guard HTTP, sin duplicarla (S5/D1).
    await assert.rejects(
      () => connectSocket(context.base, 'token-falsificado'),
      (error: Error) => {
        assert.equal(error.message, 'UNAUTHORIZED');
        return true;
      },
    );
  } finally {
    await context.cleanup();
  }
});

test('S5: el familiar vinculado recibe kind activated con la MISMA alerta del GET', async () => {
  const context = await startRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'cuidador-a@example.com');
    const seniorId = await createSenior(context.base, caregiver.token);
    const seniorToken = seniorSessionToken(
      context.harness,
      seniorId,
      'rosa@example.com',
    );
    const linked = await connectSocket(context.base, caregiver.token);
    context.sockets.push(linked);
    // S5: la audiencia la calcula el servidor del vínculo `ACTIVE` del alta
    // (OWNER): el familiar conectado está en ella y el evento sale al publicar.
    const received = nextSosEvent(linked, 'activated');
    const reported = await post(context.base, sosPath(seniorId), {}, auth(seniorToken));
    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    const payload = await received;
    // S6: el sobre del canal es el MISMO mapeo de serialización del HTTP.
    const openResponse = await get(context.base, sosPath(seniorId), auth(caregiver.token));
    assert.equal(openResponse.status, 200);
    const openBody = openResponse.json as { alert: SosAlertResponse };
    assert.equal(payload.kind, 'activated');
    assert.deepEqual(payload.alert, openBody.alert);
    assert.equal(payload.alert.status, 'ACTIVE');
    assert.equal(payload.alert.seniorId, seniorId);
  } finally {
    await context.cleanup();
  }
});

test('S5: un familiar de OTRO adulto conectado a la vez no recibe NADA', async () => {
  const context = await startRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'cuidador-a@example.com');
    const otherCaregiver = await seedCaregiver(
      context.harness,
      context.base,
      'cuidador-b@example.com',
    );
    const seniorId = await createSenior(context.base, caregiver.token);
    // El ajeno es dueño de SU perfil, no de la de Rosa (S5).
    const otherSeniorId = await createSenior(context.base, otherCaregiver.token);
    assert.notEqual(seniorId, otherSeniorId);
    const seniorToken = seniorSessionToken(
      context.harness,
      seniorId,
      'rosa@example.com',
    );
    const linked = await connectSocket(context.base, caregiver.token);
    context.sockets.push(linked);
    const outsider = await connectSocket(context.base, otherCaregiver.token);
    context.sockets.push(outsider);
    const outsiderEvents: unknown[] = [];
    outsider.on(SOS_EVENT, (payload: unknown) => outsiderEvents.push(payload));
    const received = nextSosEvent(linked, 'activated');
    const reported = await post(context.base, sosPath(seniorId), {}, auth(seniorToken));
    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    const payload = await received;
    assert.equal(payload.alert.seniorId, seniorId);
    // S5: ninguna alerta de un adulto llega a un cuidador ajeno (C7). El
    // barrier del evento del vinculado garantiza que la publicación YA ocurrió, y
    // una ventana de silencio propia cubre lo que pudiera venir en vuelo
    // (R3-002 de la revisión del round).
    await expectNoEvent(outsider, 'activated', 200);
    assert.equal(outsiderEvents.length, 0);
  } finally {
    await context.cleanup();
  }
});

test('S5: tras POST …/sos/attend el vinculado recibe kind attended con quién y cuándo', async () => {
  const context = await startRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'cuidador-a@example.com');
    const seniorId = await createSenior(context.base, caregiver.token);
    const seniorToken = seniorSessionToken(
      context.harness,
      seniorId,
      'rosa@example.com',
    );
    const linked = await connectSocket(context.base, caregiver.token);
    context.sockets.push(linked);
    const received = nextSosEvent(linked, 'activated');
    const reported = await post(context.base, sosPath(seniorId), {}, auth(seniorToken));
    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    const activated = await received;
    assert.equal(activated.alert.status, 'ACTIVE');
    const attended = nextSosEvent(linked, 'attended');
    const attendedResponse = await post(
      context.base,
      attendPath(seniorId),
      {},
      auth(caregiver.token),
    );
    assert.equal(attendedResponse.status, 200, `cuerpo: ${attendedResponse.text}`);
    const payload = await attended;
    assert.equal(payload.kind, 'attended');
    assert.equal(payload.alert.status, 'ATTENDED');
    // S2: el quién es de la SESIÓN y el cuándo del reloj del servidor.
    assert.equal(payload.alert.attendedBy, caregiver.userId);
    assert.ok(typeof payload.alert.attendedAt === 'string');
    // S6: la hora del sobre es la MISMA del HTTP.
    const httpAlert = (attendedResponse.json as { alert: SosAlertResponse }).alert;
    assert.equal(payload.alert.attendedAt, httpAlert.attendedAt);
  } finally {
    await context.cleanup();
  }
});

test('S5: desvincular al familiar lo saca de la audiencia del SIGUIENTE evento', async () => {
  const context = await startRealtime();
  try {
    const caregiver = await seedCaregiver(
      context.harness,
      context.base,
      'cuidador-a@example.com',
    );
    const seniorId = await createSenior(context.base, caregiver.token);
    const seniorToken = seniorSessionToken(
      context.harness,
      seniorId,
      'rosa@example.com',
    );
    const linked = await connectSocket(context.base, caregiver.token);
    context.sockets.push(linked);
    // Primero una entrega RECIBIDA: el vinculado sigue en la audiencia.
    const received = nextSosEvent(linked, 'activated');
    const reported = await post(context.base, sosPath(seniorId), {}, auth(seniorToken));
    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    const activated = await received;
    assert.equal(activated.alert.seniorId, seniorId);
    // S5: la revocación es la escritura del vínculo; el socket NI SE ENTERA y
    // no hay protocolo de suscripción que falsificar. (El doble guarda el
    // `SeniorLinkRecord`; se reemplaza por el mismo registro en `REVOKED`.)
    const linkIndex = context.harness.seniorRepo.links.findIndex(
      (link) => link.seniorId === seniorId && link.caregiverId === caregiver.userId,
    );
    assert.ok(linkIndex !== -1);
    const revokedLink = context.harness.seniorRepo.links[linkIndex];
    assert.ok(revokedLink !== undefined);
    context.harness.seniorRepo.links[linkIndex] = { ...revokedLink, status: 'REVOKED' as const };
    // S2: el «Atendida» por la sesión del adulto — el familiar ya no puede.
    const linkedAudit = { received: 0 };
    const observer = (payload: unknown): void => {
      void payload;
      linkedAudit.received += 1;
    };
    linked.on(SOS_EVENT, observer);
    const attendedResponse = await post(
      context.base,
      attendPath(seniorId),
      {},
      auth(seniorToken),
    );
    assert.equal(attendedResponse.status, 200, `cuerpo: ${attendedResponse.text}`);
    assert.equal((attendedResponse.json as { alert: SosAlertResponse | null }).alert !== null, true);
    assert.equal(linkedAudit.received, 0, 'desvinculado no recibe el siguiente evento');
    const outsiderAfter = await post(
      context.base,
      attendPath(seniorId),
      {},
      auth(caregiver.token),
    );
    assert.equal(outsiderAfter.status, 404, 'desvinculado ya no es audiencia ni actor');
  } finally {
    await context.cleanup();
  }
});

/**
 * R3-001: el orden de los eventos se decide al PUBLICAR. `ReportSos` devuelve el
 * registro que escribió y la entrega ocurre después de un `await`, así que un
 * «Atendida» puede cerrar esa misma alerta en el medio: publicar el `activated`
 * viejo DESPUÉS del `attended` volvería a mostrar —y a sonar— una emergencia ya
 * atendida. Este pin reproduce ese orden sin carrera: la alerta ya está cerrada
 * cuando el `activated` llega al canal, y el canal no lo entrega.
 */
test('S5: una activación que ya no es la alerta abierta no se publica (R3-001)', async () => {
  const context = await startRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'r3-001@example.com');
    const seniorId = await createSenior(context.base, caregiver.token);
    const seniorToken = seniorSessionToken(context.harness, seniorId, 'rosa-r3@example.com');
    const linked = await connectSocket(context.base, caregiver.token);
    context.sockets.push(linked);

    // La activación real viaja anunciada (la consume este pin).
    const received = nextSosEvent(linked, 'activated');
    const reported = await post(context.base, sosPath(seniorId), {}, auth(seniorToken));
    assert.equal(reported.status, 201, `cuerpo: ${reported.text}`);
    const activated = await received;
    const stored = context.harness.sosAlertRepo.alerts[0];
    assert.ok(stored !== undefined);
    // El evento recibido es la MISMA alerta que quedó guardada (S6: un mapeo).
    assert.equal(activated.alert.id, stored.id);

    // Un «Atendida» cierra la alerta ANTES de que el `activated` de arriba
    // llegue a publicarse: es la ventana que el hallazgo describe.
    context.harness.sosAlertRepo.alerts[0] = {
      ...stored,
      status: 'ATTENDED',
      attendedBy: caregiver.userId,
      attendedAt: new Date(),
    };
    await context.harness.sosNotifier.publish({
      kind: 'activated',
      alert: { ...stored, status: 'ACTIVE' },
    });

    // Silencio: el `activated` viejo no reabre la pantalla del familiar.
    await expectNoEvent(linked, 'activated');

    // Y el cierre SÍ se publica: la regla es angosta, no «no entregar nada».
    const closing = nextSosEvent(linked, 'attended');
    await context.harness.sosNotifier.publish({
      kind: 'attended',
      alert: context.harness.sosAlertRepo.alerts[0]!,
    });
    const attended = await closing;
    assert.equal(attended.alert.id, stored.id);
    assert.equal(attended.alert.status, 'ATTENDED');
  } finally {
    await context.cleanup();
  }
});

/**
 * R3-001, segunda vuelta: el validador dirigido rechazó la primera corrección
 * porque la comprobación de «sigue abierta» iba ANTES de leer la audiencia, y esa
 * ventana seguía abierta. Este pin reproduce ese orden exacto —la alerta se
 * cierra MIENTRAS el canal resuelve a quién entregar— y exige que el `activated`
 * no se entregue: la comprobación es la ÚLTIMA lectura del camino y no hay
 * ningún `await` entre ella y la emisión síncrona.
 */
test('S5: un cierre durante la lectura de la audiencia deja el activated sin entregar (R3-001)', async () => {
  const control: { release: (() => void) | null; entered: (() => void) | null } = {
    release: null,
    entered: null,
  };
  const gate = new Promise<void>((resolve) => {
    control.release = resolve;
  });
  const entered = new Promise<void>((resolve) => {
    control.entered = resolve;
  });
  const context = await startRealtime((harness) => {
    const inner = createSeniorSosAudienceAdapter(harness.seniorRepo, {
      findActiveAssignment: async () => null,
      listActiveCaregiverIdsOfSenior: async () => [],
    });
    return {
      // La audiencia responde con un retraso controlado por el test: es la
      // ventana en la que un «Atendida» puede cerrar la alerta ya publicada.
      async listAudience(seniorId: string): Promise<string[]> {
        const ids = await inner.listAudience(seniorId);
        control.entered?.();
        await gate;
        return ids;
      },
    };
  });
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'r3-gate@example.com');
    const seniorId = await createSenior(context.base, caregiver.token);
    const linked = await connectSocket(context.base, caregiver.token);
    context.sockets.push(linked);

    // La alerta abierta se siembra en la colección sin pasar por el canal: lo
    // que este pin mide es la ENTREGA, no la escritura.
    const created = await context.harness.sosAlertRepo.create(
      createSosAlert({ seniorId, activatedAt: FIXED_NOW, reportedAt: FIXED_NOW }),
    );
    assert.ok(created !== null);

    const seen: string[] = [];
    let markAttendedSeen: (() => void) | null = null;
    const sawAttended = new Promise<void>((resolve) => {
      markAttendedSeen = resolve;
    });
    linked.on(SOS_EVENT, (payload: unknown) => {
      const kind =
        payload !== null && typeof payload === 'object' && 'kind' in payload
          ? String((payload as { kind: unknown }).kind)
          : 'sin-kind';
      seen.push(kind);
      if (kind === 'attended') markAttendedSeen?.();
    });

    // 1) la activación entra al canal y queda RETENIDA leyendo la audiencia.
    const publishing = context.harness.sosNotifier.publish({ kind: 'activated', alert: created });
    await entered;

    // 2) mientras está retenida, un familiar atiende la alerta y su cierre se
    //    publica también (queda a la espera de la misma audiencia).
    context.harness.sosAlertRepo.alerts[0] = {
      ...created,
      status: 'ATTENDED',
      attendedBy: caregiver.userId,
      attendedAt: new Date(FIXED_NOW.getTime() + 1000),
    };
    const attending = context.harness.sosNotifier.publish({
      kind: 'attended',
      alert: context.harness.sosAlertRepo.alerts[0]!,
    });

    // 3) se libera la audiencia: la activación ya no puede entregarse.
    control.release?.();
    await Promise.all([publishing, attending]);
    await sawAttended;
    // Margen para un `activated` que estuviera en vuelo: no debe existir.
    await new Promise((resolve) => setTimeout(resolve, 200));

    assert.deepEqual(seen, ['attended'], 'la activación de una alerta ya cerrada no se entrega');
  } finally {
    control.release?.();
    await context.cleanup();
  }
});
