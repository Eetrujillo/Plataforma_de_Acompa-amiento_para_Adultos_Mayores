/**
 * Arnés HTTP del slice network (T1/S3). Composición de prueba con la MISMA
 * forma que la raíz real: el router de auth (registro/verificación/login para
 * tener sesiones de verdad) y el router de network montado con el guard de
 * sesión del módulo auth. Los tests corren contra la interfaz HTTP pública.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Express } from 'express';

import {
  CapturingLogger,
  FakeEmailSender,
  FakePasswordHasher,
  InMemoryUserRepository,
  FIXED_NOW,
  TEST_JWT_SECRET,
  errorEnvelope,
  get,
  post,
  del,
  type Harness,
} from './registerHarness.ts';
import { buildAuthRouter, buildSessionGuard } from '../../src/modules/auth/index.ts';
import { buildNetworkRouter } from '../../src/modules/network/index.ts';
import { NETWORK_QR_TTL_MINUTES } from '../../src/modules/network/domain/networkToken.ts';
import { errorHandler } from '../../src/shared/middlewares/errorHandler.ts';
import {
  CapturingNetworkQrEncoder,
  InMemoryCaregiverNetworkRepository,
  InMemoryNetworkTokenRepository,
  InMemorySeniorAssignmentRepository,
  RecordingPendingActivityReassignment,
} from './networkFakes.ts';

export interface NetworkHarness {
  app: Express;
  repo: InMemoryUserRepository;
  networkTokenRepo: InMemoryNetworkTokenRepository;
  networkRepo: InMemoryCaregiverNetworkRepository;
  qrEncoder: CapturingNetworkQrEncoder;
  /** Reloj mutable de la aplicación: cambiá `.now` para simular el paso del tiempo. */
  clock: { now: Date };
  /** TTL inyectado (NETWORK_QR_TTL_MINUTES); default = la constante del dominio. */
  networkQrTtlMinutes: number;
}

export interface NetworkHarnessOptions {
  networkQrTtlMinutes?: number;
}

/** Los nombres de `users` para la unión que el adaptador real hace en Mongo. */
function nameResolver(repo: InMemoryUserRepository): (id: string) => string | undefined {
  return (id: string) => {
    for (const stored of repo.users.values()) {
      if (stored.id === id) return stored.fullName;
    }
    return undefined;
  };
}

/**
 * Composición de prueba: mismo orden que la raíz real (json → routers → 404 →
 * errorHandler). El router de network comparte el guard de sesión con auth,
 * igual que los routers privados de los demás slices.
 */
export function makeNetworkHarness(options: NetworkHarnessOptions = {}): NetworkHarness {
  const repo = new InMemoryUserRepository();
  const hasher = new FakePasswordHasher();
  const sender = new FakeEmailSender();
  const logger = new CapturingLogger();
  const clock = { now: FIXED_NOW };
  const networkTokenRepo = new InMemoryNetworkTokenRepository();
  const networkRepo = new InMemoryCaregiverNetworkRepository(nameResolver(repo));
  const qrEncoder = new CapturingNetworkQrEncoder();
  const networkQrTtlMinutes = options.networkQrTtlMinutes ?? NETWORK_QR_TTL_MINUTES;

  const authDeps = {
    userRepository: repo,
    verificationStore: repo,
    passwordHasher: hasher,
    clock: () => clock.now,
    termsVersion: '9.9-test',
    emailSender: sender,
    logger,
    appUrl: 'https://app.ejemplo.test',
    emailVerificationTtlHours: 24,
    resendThrottleMax: 3,
    resendThrottleWindowMinutes: 60,
    passwordResetStore: repo,
    passwordResetTtlMinutes: 60,
    forgotThrottleMax: 3,
    forgotThrottleWindowMinutes: 60,
    loginStore: repo,
    sessionUserReader: repo,
    jwtSecret: TEST_JWT_SECRET,
    jwtExpiresIn: '7d',
    lockoutMaxAttempts: 5,
    lockoutMinutes: 15,
    loginIpMaxAttempts: 20,
    loginIpWindowMinutes: 15,
  };

  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/auth', buildAuthRouter(authDeps));
  app.use(
    '/api/network',
    buildNetworkRouter({
      networkTokenRepository: networkTokenRepo,
      caregiverNetworkRepository: networkRepo,
      // T2: la desvinculación (S9) cae asignaciones; en este arnés chico no
      // hay asignaciones ni slice activities, así que los dos puertos nuevos
      // son dobles vacíos que graban lo que les llega.
      seniorAssignments: new InMemorySeniorAssignmentRepository(nameResolver(repo)),
      assignmentActivities: new RecordingPendingActivityReassignment(),
      networkQrEncoder: qrEncoder,
      clock: () => clock.now,
      networkQrTtlMinutes,
      requireSession: buildSessionGuard(authDeps),
    }),
  );
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
  });
  app.use(errorHandler);

  return { app, repo, networkTokenRepo, networkRepo, qrEncoder, clock, networkQrTtlMinutes };
}

export {
  FIXED_NOW,
  TEST_JWT_SECRET,
  errorEnvelope,
  get,
  post,
  del,
};
export type { Harness };

/**
 * El mismo patrón de `registerHarness.withServer`, pero acepta cualquier
 * arnés que exponga la app: el arnés de la red no necesita los dobles de los
 * demás slices.
 */
export async function withServer(
  harness: { app: Express },
  run: (base: string) => Promise<void>,
): Promise<void> {
  const server = createServer(harness.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
