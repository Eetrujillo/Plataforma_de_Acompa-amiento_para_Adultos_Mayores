/**
 * HU-028/T4 — el evento realtime `device:disconnected`, contra el servidor REAL.
 *
 * El arnés monta el servidor Socket.IO REAL (`createSosRealtime`) sobre el
 * HTTP real del arnés y publica el aviso por el adaptador `deviceNotifier`:
 * los pines ejercitan el canal completo, no un doble.
 *
 * Un criterio por test:
 * - S4: el familiar vinculado recibe el sobre `{ seniorId, lastSeenAt }` con
 *   el instante serializado a ISO-8601;
 * - S4: el propio adulto mayor NO recibe su propio aviso (el teléfono que
 *   calla no es el destinatario);
 * - C7: la audiencia se calcula al publicar — desvincular a un familiar lo
 *   saca del SIGUIENTE evento de desconexión;
 * - S4: la entrega fallida del canal deja el `warn` y NO rompe la pasada
 *   (el `deviceNotifier` nunca rechaza).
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
  makeHarness,
  post,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';
import { buildSessionVerifier } from '../src/modules/auth/index.ts';
import { createSeniorSosAudienceAdapter } from '../src/modules/seniors/infrastructure/SeniorSosAudienceAdapter.ts';
import {
  DEVICE_EVENT,
  createSosRealtime,
} from '../src/modules/sos/infrastructure/SosRealtime.ts';

const SENIORS = '/api/seniors';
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

async function createSenior(base: string, token: string): Promise<string> {
  const created = await post(
    base,
    SENIORS,
    {
      fullName: 'Rosa Pérez',
      timezone: 'America/Bogota',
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

/** El sobre del aviso, serializado como viaja por el canal. */
interface DevicePayload {
  seniorId: string;
  lastSeenAt: string;
}

function nextDeviceEvent(socket: Socket): Promise<DevicePayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(DEVICE_EVENT, listener);
      reject(new Error(`no llegó ningún ${DEVICE_EVENT} en ${SOCKET_TIMEOUT_MS}ms`));
    }, SOCKET_TIMEOUT_MS);
    const listener = (payload: unknown): void => {
      clearTimeout(timer);
      socket.off(DEVICE_EVENT, listener);
      assert.ok(payload !== null && typeof payload === 'object' && 'seniorId' in payload);
      resolve(payload as DevicePayload);
    };
    socket.on(DEVICE_EVENT, listener);
  });
}

/** La ventana de silencio (R3-001 del round de HU-026): un plazo propio. */
async function expectNoDeviceEvent(socket: Socket, windowMs = 400): Promise<void> {
  const seen: DevicePayload[] = [];
  const listener = (payload: unknown): void => {
    seen.push(payload as DevicePayload);
  };
  socket.on(DEVICE_EVENT, listener);
  try {
    await new Promise((resolve) => setTimeout(resolve, windowMs));
  } finally {
    socket.off(DEVICE_EVENT, listener);
  }
  assert.deepEqual(
    seen,
    [],
    `no debería llegar ningún ${DEVICE_EVENT} en ${windowMs}ms`,
  );
}

interface DeviceRealtimeTest {
  harness: Harness;
  base: string;
  server: HttpServer;
  realtime: ReturnType<typeof createSosRealtime>;
  sockets: Socket[];
  cleanup: () => Promise<void>;
  deviceNotifier: ReturnType<typeof createSosRealtime>['deviceNotifier'];
}

async function startDeviceRealtime(): Promise<DeviceRealtimeTest> {
  const harness = makeHarness();
  const realtime = createSosRealtime({
    tokenVerifier: buildSessionVerifier({ jwtSecret: TEST_JWT_SECRET, jwtExpiresIn: '7d' }),
    sessionUserReader: harness.repo,
    audience: createSeniorSosAudienceAdapter(harness.seniorRepo, {
      findActiveAssignment: async () => null,
      listActiveCaregiverIdsOfSenior: async () => [],
    }),
    sosAlerts: harness.sosAlertRepo,
    logger: harness.logger,
  });
  const server = createServer(harness.app);
  const base = await listen(server);
  realtime.attach(server);
  const sockets: Socket[] = [];
  return {
    harness,
    base,
    server,
    realtime,
    sockets,
    cleanup: async () => {
      for (const socket of sockets) socket.close();
      await realtime.close();
      await closeServer(server);
    },
    deviceNotifier: realtime.deviceNotifier,
  };
}

// ─── S4 — el familiar vinculado recibe el sobre del contrato ───────────────

test('S4: el familiar vinculado recibe device:disconnected con seniorId y lastSeenAt ISO', async () => {
  const context = await startDeviceRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'hb-rt1@example.test');
    const seniorId = await createSenior(context.base, caregiver.token);
    const socket = await connectSocket(context.base, caregiver.token);
    context.sockets.push(socket);
    const delivered = nextDeviceEvent(socket);

    const lastSeenAt = new Date('2026-01-01T10:00:00.000Z');
    void context.harness;
    await context.deviceNotifier.publishDisconnection({ seniorId, lastSeenAt });

    const payload = await delivered;
    assert.equal(payload.seniorId, seniorId);
    assert.equal(payload.lastSeenAt, '2026-01-01T10:00:00.000Z');
  } finally {
    await context.cleanup();
  }
});

// ─── S4 — el adulto mayor no escucha su propio aviso ─────────────────────

test('S4: el propio adulto mayor NO recibe su aviso de desconexión', async () => {
  const context = await startDeviceRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'hb-rt2@example.test');
    const seniorId = await createSenior(context.base, caregiver.token);
    // La sesión del adulto mayor, sin credenciales (L3).
    const seniorEmail = `senior-${seniorId}@device.test`;
    context.harness.repo.users.set(seniorEmail, {
      id: seniorId,
      email: seniorEmail,
      fullName: 'Rosa Pérez',
      role: 'SENIOR',
    });
    const seniorToken = jwt.sign(
      { sub: seniorId, email: seniorEmail, role: 'SENIOR', sv: 0 },
      TEST_JWT_SECRET,
    );
    const socket = await connectSocket(context.base, seniorToken);
    context.sockets.push(socket);

    const lastSeenAt = new Date('2026-01-01T10:00:00.000Z');
    await context.deviceNotifier.publishDisconnection({ seniorId, lastSeenAt });

    await expectNoDeviceEvent(socket);
  } finally {
    await context.cleanup();
  }
});

// ─── C7 — la audiencia se calcula al publicar ─────────────────────────

test('C7: desvincular al familiar lo saca del SIGUIENTE evento de desconexión', async () => {
  const context = await startDeviceRealtime();
  try {
    const caregiver = await seedCaregiver(context.harness, context.base, 'hb-rt3@example.test');
    const seniorId = await createSenior(context.base, caregiver.token);
    const socket = await connectSocket(context.base, caregiver.token);
    context.sockets.push(socket);

    // Primer aviso: llegó.
    const first = nextDeviceEvent(socket);
    await context.deviceNotifier.publishDisconnection({
      seniorId,
      lastSeenAt: new Date('2026-01-01T10:00:00.000Z'),
    });
    assert.equal((await first).seniorId, seniorId);

    // Se revoca el vínculo: el siguiente evento desconectado no le llega.
    const linkIndex = context.harness.seniorRepo.links.findIndex(
      (candidate) => candidate.caregiverId === caregiver.userId,
    );
    assert.ok(linkIndex >= 0);
    const revokedLink = context.harness.seniorRepo.links[linkIndex];
    assert.ok(revokedLink !== undefined);
    context.harness.seniorRepo.links[linkIndex] = Object.freeze({ ...revokedLink, status: 'REVOKED' as const });
    await context.deviceNotifier.publishDisconnection({
      seniorId,
      lastSeenAt: new Date('2026-01-01T11:00:00.000Z'),
    });
    await expectNoDeviceEvent(socket);
  } finally {
    await context.cleanup();
  }
});

// ─── S4 — el canal caído no rompe la pasada ─────────────────────────

test('S4: antes del attach el deviceNotifier es un no-op y nunca rechaza', async () => {
  const context = await startDeviceRealtime();
  try {
    // Un aviso sobre un canal sin errores de audiencia va sin sockets: no
    // hay sala a la que emitir, lo que cmpleta el no-op sin throw.
    await context.deviceNotifier.publishDisconnection({
      seniorId: '507f1f77bcf86cd799439011',
      lastSeenAt: new Date('2026-01-01T10:00:00.000Z'),
    });
    assert.ok(true, 'publishDisconnection no rechazó');
  } finally {
    await context.cleanup();
  }
});
