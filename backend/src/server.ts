import { buildApp } from './app.ts';
import { connectDatabase, disconnectDatabase } from './config/database.ts';
import { loadEnv, globalLoginIpBucketWarning } from './config/env.ts';
import { redactConnectionStrings, redactMongoUrl } from './config/redactMongoUrl.ts';
import {
  BcryptPasswordHasher,
  buildSessionVerifier,
  createEmailSender,
  createMongooseUserRepository,
  describeEmailChannel,
} from './modules/auth/index.ts';
import type { AuthLogger } from './modules/auth/index.ts';
import { createMongooseSeniorRepository } from './modules/seniors/index.ts';
import { createMongooseCaregiverInvitationRepository } from './modules/seniors/index.ts';
import {
  createMongooseNetworkTokenRepository,
  createMongooseCaregiverNetworkRepository,
  createMongooseSeniorAssignmentRepository,
  createNetworkQrEncoder,
  createCaregiverAssignmentLookupAdapter,
} from './modules/network/index.ts';
import { createAccessibleSeniorAdapter } from './modules/seniors/index.ts';
import { createSeniorActorAdapter } from './modules/seniors/index.ts';
import { createSeniorSosAudienceAdapter } from './modules/seniors/index.ts';
import { createMongooseActivityRepository } from './modules/activities/index.ts';
import { createActivityApprovalResetAdapter } from './modules/activities/index.ts';
import { createActivityAuthorshipReassignmentAdapter } from './modules/activities/index.ts';
import { createMongooseLogEntryRepository } from './modules/logbook/index.ts';
import { createMongooseSosAlertRepository } from './modules/sos/index.ts';
import { createSafeSosNotifier, createSosRealtime } from './modules/sos/index.ts';
import {
  createMongooseLocationPointRepository,
  createSeniorLocationConsentAdapter,
} from './modules/location/index.ts';
import {
  createMongooseDeviceHeartbeatAdapter,
  buildDeviceUseCases,
  createConsolePushNotifier,
} from './modules/device/index.ts';
import {
  createMongoosePairingSeniorReader,
  createMongoosePairingTokenRepository,
  createMongoosePairingLockout,
  createMongooseRedeemSeniorWriter,
  createPairingQrEncoder,
} from './modules/pairing/index.ts';

/**
 * Describe un fallo de arranque para el log: el texto se scrubea porque el
 * driver repite la URI de conexión con credenciales, y las líneas del stack se
 * conservan porque son el único diagnóstico de un arranque caído.
 */
function describeStartupError(error: unknown): string {
  if (!(error instanceof Error)) return redactConnectionStrings(String(error));
  const header = `${error.name}: ${redactConnectionStrings(error.message)}`;
  if (error.stack === undefined) return header;
  const [first, ...rest] = error.stack.split('\n');
  // El stack empieza repitiendo `name: message`; se descarta esa línea y se
  // conservan los frames, scrubeados por si alguno nombra la conexión.
  void first;
  return [header, ...rest.map((line) => redactConnectionStrings(line))].join('\n');
}

async function main(): Promise<void> {
  const env = loadEnv();
  // C1: detrás de un proxy con 0 saltos declarados, el límite por IP del login
  // se vuelve una bolsa global compartida por todos los clientes — el arranque
  // lo avisa fuerte en producción; parar el proceso es decisión del humano.
  const ipBucketWarning = globalLoginIpBucketWarning(env.nodeEnv, env.trustProxyHops);
  if (ipBucketWarning !== null) console.warn('[server]', ipBucketWarning);

  await connectDatabase(env.mongoUrl);
  // La URL puede llevar credenciales: sólo se loguea redactada.
  console.log('[server]', `MongoDB conectado (${redactMongoUrl(env.mongoUrl)})`);

  const logger: AuthLogger = {
    info: (message: string) => console.log('[email]', message),
    warn: (message: string) => console.warn('[email]', message),
  };
  // La guía operativa lo busca: docker compose logs backend | grep "email delivery"
  console.log('[server]', `email delivery: ${describeEmailChannel(env.smtp)}`);

  const userRepository = createMongooseUserRepository();
  // HU-005/HU-007: el slice seniors tiene su propio adaptador (D6): perfiles
  // en `users` con la ficha médica y vínculos en `seniorlinks`.
  const seniorRepository = createMongooseSeniorRepository();
  // HU-013: la actividad cuelga del perfil y vive en su propia colección; la
  // autorización reusa el camino canónico de propiedad del slice seniors
  // (`loadAccessibleSenior`), nunca una consulta propia sobre `seniorlinks`.
  const activityRepository = createMongooseActivityRepository();
  const accessibleSenior = createAccessibleSeniorAdapter(seniorRepository);
  // HU-021: la bitácora vive en su propia colección (`logentries`); la
  // autorización reusa la MISMA instancia del camino canónico de propiedad
  // (`accessibleSenior` de arriba), igual que el slice activities.
  const logEntryRepository = createMongooseLogEntryRepository();
  // HU-024: la alerta SOS vive en su propia colección (`sosalerts`); la
  // autoridad por RELACIÓN reusa la MISMA instancia `seniorActor` de abajo —
  // una sola definición de las tres relaciones entre los tres slices.
  const sosAlertRepository = createMongooseSosAlertRepository();
  // HU-027/S2: los puntos de seguimiento viven en su propia colección
  // (`locationpoints`); la autoridad por RELACIÓN reusa la MISMA instancia
  // `seniorActor` de abajo — sólo el adulto mayor envía puntos (S3) — y la
  // purga a 30 días es de la fecha de captura (S5), con los índices del modelo.
  const locationPointRepository = createMongooseLocationPointRepository();
  // HU-027/S4: el consentimiento de ubicación vive EN el documento User del
  // perfil; el adaptador lo toca a través del puerto del slice location.
  const seniorLocationConsents = createSeniorLocationConsentAdapter();
  // HU-028/S1: el latido del dispositivo vive EN el documento User del perfil;
  // el adaptador lo escriben los casos de uso del SOS y del punto de
  // seguimiento cada vez que el teléfono del adulto reporta actividad.
  const deviceHeartbeats = createMongooseDeviceHeartbeatAdapter(logger);
  // T2/S4: la colección de asignaciones cuidador×adulto mayor (slice network).
  // La comparten el router `/api/network` (Espacio Cuidador + desvinculación
  // S9) y el router `/api/seniors` (el sub-recurso `/assignments`).
  const seniorAssignmentRepository = createMongooseSeniorAssignmentRepository();
  // HU-017/S7: decidir una actividad no lo autoriza el vínculo sino la relación
  // con el perfil, así que es un puerto aparte sobre el mismo repositorio: una
  // sola definición de quién es el cuidador de confianza (S6). T2/S8: la
  // RELACIÓN se extiende con el CUIDADOR ASIGNADO (S4) — la cuarta relación,
  // resuelta por el puerto de lectura sobre la colección de arriba.
  const assignmentLookup = createCaregiverAssignmentLookupAdapter(seniorAssignmentRepository);
  const seniorActor = createSeniorActorAdapter(seniorRepository, assignmentLookup);
  // HU-017/S15: el cambio de cuidador de confianza reabre las decisiones del
  // perfil. El puerto lo declara el slice `seniors` (que dispara el cambio) y lo
  // implementa `activities` sobre la misma instancia del repositorio, así que
  // hay un solo camino que mueve `status`.
  const activityApprovals = createActivityApprovalResetAdapter(activityRepository);
  // T2/S5/S9: la regla de transición al desasignar — las pendientes del
  // cuidador saliente quedan a nombre del familiar. El puerto lo declara el
  // slice `network` (que dispara el cambio) y lo implementa `activities` sobre
  // la misma instancia del repositorio: un solo camino que mueve `createdBy`.
  const assignmentActivities = createActivityAuthorshipReassignmentAdapter(activityRepository);
  // HU-026/T3 (S5): el canal realtime autenticado. La verificación de sesión es
  // la MISMA fábrica del módulo auth que el guard HTTP (una sola regla de
  // sesión), el lector de sesión es el MISMO repositorio de User y la audiencia
  // el adaptador REAL del slice seniors sobre los vínculos `ACTIVE` — una sola
  // definición de «quién está vinculado» (C7).
  const sosRealtime = createSosRealtime({
    tokenVerifier: buildSessionVerifier({ jwtSecret: env.jwtSecret, jwtExpiresIn: env.jwtExpiresIn }),
    sessionUserReader: userRepository,
    // T2/S8: la audiencia del canal también incluye a los cuidadores asignados
    // (las lecturas del SOS pasan por asignación).
    audience: createSeniorSosAudienceAdapter(seniorRepository, assignmentLookup),
    // HU-026/R3-001: la misma colección de la que sale el `GET`; el canal la
    // lee al publicar para no entregar una activación que ya fue atendida.
    sosAlerts: sosAlertRepository,
    logger,
  });
  // HU-028/S4 (T4): el detector de silencio, compuesto con la entrega REAL:
  // el evento realtime va por el adaptador del canal de arriba (y la misma
  // sala autenticada, misma audiencia C7) y el push por el canal console
  // (D-pu: el FCM se enchufa cuando exista el proyecto Firebase).
  const deviceUseCases = buildDeviceUseCases({
    heartbeats: deviceHeartbeats,
    push: createConsolePushNotifier(logger),
    realtime: sosRealtime.deviceNotifier,
    clock: { now: () => new Date() },
  });
  // HU-028/S5 (decisión L3 del humano): el barrido corre DENTRO del proceso
  // con una cadencia declarada (`DEVICE_SILENCE_SCAN_MINUTES`, default 5 min)
  // y `0` lo apaga — tests y procesos auxiliares. `unref` en los dos
  // temporizadores para que nunca retengan el apagado: el detector es
  // idempotente por la marca (D4) y una pasada cortada por el cierre no
  // deja el aviso por notificar.
  const scanMinutes = env.deviceSilenceScanMinutes;
  if (scanMinutes > 0) {
    const scan = async (): Promise<void> => {
      try {
        const result = await deviceUseCases.notifySilentDevices.execute({
          thresholdMinutes: env.deviceSilenceAlertMinutes,
        });
        if (result.notified > 0) {
          // Un barrido que avisa queda en el log: es la evidencia del job.
          logger.info(
            'device detector: ' +
              `${result.notified} dispositivo(s) en silencio: ` +
              result.devices.map((device) => device.seniorId).join(', '),
          );
        }
      } catch (error: unknown) {
        // La pasada caída vuelve en el próximo tick: el detector es idem-
        // potente (D4) y el silencio sigue midiendo en el perfil.
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`device detector: la pasada falló: ${message}`);
      }
    };
    const timer = setInterval(() => void scan(), scanMinutes * 60 * 1000);
    timer.unref();
    const firstScan = setTimeout(() => void scan(), 30_000);
    firstScan.unref();
    process.on('SIGTERM', () => {
      clearInterval(timer);
      clearTimeout(firstScan);
    });
    process.on('SIGINT', () => {
      clearInterval(timer);
      clearTimeout(firstScan);
    });
  }
  // HU-011: las invitaciones de otro familiar viven en su propia colección (S2).
  const caregiverInvitationRepository = createMongooseCaregiverInvitationRepository();
  // Red cuidador↔familiar (rol Cuidador T1): el QR personal del familiar y
  // su canje. Colecciones propias; el TTL queda en el default del dominio
  // (24 h) mientras no haya variable de entorno.
  const networkTokenRepository = createMongooseNetworkTokenRepository();
  const caregiverNetworkRepository = createMongooseCaregiverNetworkRepository();
  const networkQrEncoder = createNetworkQrEncoder();
  // HU-008: credenciales de vinculación en su colección propia (D6) y el QR
  // codificado por el puerto propio (D9). El lector de perfiles es la misma
  // instancia del repositorio de seniors (D4): una sola fuente de verdad.
  const pairingTokenRepository = createMongoosePairingTokenRepository();
  const pairingSeniorReader = createMongoosePairingSeniorReader(seniorRepository);
  // HU-009: dos puertos, el mismo documento del senior — el escritor del canje
  // hace la transición LINKED + evidencia (D7) y el del bloqueo administra la
  // racha por perfil (D8), que la emisión del QR también reinicia (D14.1).
  const redeemSeniorWriter = createMongooseRedeemSeniorWriter();
  const pairingLockout = createMongoosePairingLockout();
  const app = buildApp(
    {
      userRepository,
      verificationStore: userRepository,
      passwordHasher: new BcryptPasswordHasher(),
      clock: () => new Date(),
      termsVersion: env.termsVersion,
      emailSender: createEmailSender(env.smtp, logger),
      logger,
      appUrl: env.appUrl,
      emailVerificationTtlHours: env.emailVerificationTtlHours,
      resendThrottleMax: env.resendThrottleMax,
      resendThrottleWindowMinutes: env.resendThrottleWindowMinutes,
      // HU-004: tokens de reset en su colección propia (D1), límite propio (S9).
      passwordResetStore: userRepository,
      passwordResetTtlMinutes: env.passwordResetTtlMinutes,
      forgotThrottleMax: env.forgotThrottleMax,
      forgotThrottleWindowMinutes: env.forgotThrottleWindowMinutes,
      // HU-003: la sesión comparte el repositorio; sin JWT_SECRET el router
      // falla al componerse (fail closed — en producción `loadEnv` ya lo exige).
      loginStore: userRepository,
      sessionUserReader: userRepository,
      jwtSecret: env.jwtSecret,
      jwtExpiresIn: env.jwtExpiresIn,
      lockoutMaxAttempts: env.lockoutMaxAttempts,
      lockoutMinutes: env.lockoutMinutes,
      loginIpMaxAttempts: env.loginIpMaxAttempts,
      loginIpWindowMinutes: env.loginIpWindowMinutes,
      // HU-005/HU-007: los perfiles y sus vínculos comparten el reloj del
      // servidor; la persistencia es el adaptador mongoose del slice.
      seniorRepository,
      // HU-013: crear una actividad. Los dos puertos son OBLIGATORIOS: los
      // adaptadores se instancian acá y el router no arma ninguno por su
      // cuenta, así que un olvido rompe el arranque y no el primer pedido.
      activityRepository,
      accessibleSenior,
      seniorActor,
      // HU-021: escribir una nota de bitácora. Puerto OBLIGATORIO, igual que
      // el de actividades: el adaptador se instancia acá y el router no arma
      // ninguno por su cuenta, así que un olvido rompe el arranque.
      logEntryRepository,
      // HU-024: activar y leer la alerta SOS. Puerto OBLIGATORIO, igual que
      // el de actividades y el de la bitácora: el adaptador se instancia acá
      // y el router no arma ninguno por su cuenta, así que un olvido rompe el
      // arranque, no el primer pedido.
      sosAlertRepository,
      // HU-027/S2: recibir el punto de seguimiento (S3). Puerto OBLIGATORIO,
      // igual que el del SOS: el adaptador se instancia acá y el router no
      // arma ninguno por su cuenta, así que un olvido rompe el arranque.
      locationPointRepository,
      // HU-027/S4: otorgar/revocar el consentimiento y bloquear el punto sin
      // él. Puerto OBLIGATORIO, como el de los puntos: el adaptador se
      // instancia acá y el router no arma ninguno por su cuenta, así que un
      // olvido rompe el arranque, no el primer pedido.
      locationConsents: seniorLocationConsents,
      // HU-028/S1: el latido del dispositivo. Puerto OBLIGATORIO, igual que
      // el del consentimiento: el SOS y el punto completado lo escriben.
      deviceHeartbeats,
      // HU-026/S6: el notificador del canal envuelto en el seguro — un canal
      // caído deja un `warn` y nunca rompe el `201`/`200` de la alerta.
      sosNotifier: createSafeSosNotifier(sosRealtime.notifier, logger),
      // HU-017/S15: reabrir al reasignar el cuidador de confianza. Es el mismo
      // adaptador que se compone una sola vez para el repo de actividades.
      activityApprovals,
      // T2/S4-S6: las asignaciones y su transición, con la MISMA red T1 y la
      // MISMA colección que el router `/api/network` recibe (arriba).
      networkQrEncoder,
      // HU-012/T3: desvincular el dispositivo. Es el MISMO objeto que el
      // escritor del canje (`redeemSeniorWriter`): la plataforma tiene un solo
      // adaptador que escribe `linkStatus` (y el único que sube el
      // `sessionVersion` de un perfil fuera del reset de contraseña).
      seniorDevicePort: redeemSeniorWriter,
      // HU-008: emisión del QR de vinculación (S1-S15). El lector delega la
      // propiedad en el repositorio de seniors y detecta el documento sin
      // `linkStatus` (D12): ese perfil cuenta como ya vinculado.
      pairingSeniorReader,
      pairingTokenRepository,
      qrEncoder: createPairingQrEncoder(),
      pairingTtlMinutes: env.pairingTtlMinutes,
      // HU-009: canje del QR. El lector del canje es la MISMA instancia del
      // lector de perfiles (implementa los dos puertos); la firma de la sesión
      // la arma buildApp con el puerto del módulo auth (D10).
      redeemProfileReader: pairingSeniorReader,
      redeemSeniorWriter,
      pairingLockout,
      redeemMaxAttempts: env.redeemMaxAttempts,
      redeemLockoutMinutes: env.redeemLockoutMinutes,
      redeemIpMaxAttempts: env.redeemIpMaxAttempts,
      redeemIpWindowMinutes: env.redeemIpWindowMinutes,
      redeemRecoveryMinutes: env.redeemRecoveryMinutes,
      // HU-011: red de cuidadores por invitación. Las invitaciones tienen su
      // colección; el correo es el puerto del módulo auth (`emailSender` de
      // arriba) y el enlace sale de `APP_URL` (S4).
      invitationRepository: caregiverInvitationRepository,
      inviteTokenTtlMinutes: env.inviteTokenTtlMinutes,
      inviteThrottleMax: env.inviteThrottleMax,
      inviteThrottleWindowMinutes: env.inviteThrottleWindowMinutes,
      inviteIpMaxAttempts: env.inviteIpMaxAttempts,
      inviteIpWindowMinutes: env.inviteIpWindowMinutes,
      // Rol Cuidador T1: el QR personal del familiar y su red. Puertos
      // OBLIGATORIOS, igual que el resto: un olvido rompe el arranque, no el
      // primer pedido.
      networkTokenRepository,
      caregiverNetworkRepository,
      // T2/S4-S6: la red T1 alimenta las asignaciones; los dos puertos nuevos
      // son OBLIGATORIOS como el resto (un olvido rompe el arranque).
      seniorAssignments: seniorAssignmentRepository,
      assignmentActivities,
    },
    { trustProxyHops: env.trustProxyHops },
  );

  const server = app.listen(env.port, () => {
    console.log('[server]', `backend escuchando en el puerto ${env.port}`);
  });
  // HU-026/S5: el canal cuelga del MISMO http.Server que Express — mismo puerto,
  // mismo TLS que ponga delante el proxy.
  sosRealtime.attach(server);

  const shutdown = async (signal: string): Promise<void> => {
    console.log('[server]', `recibido ${signal}, apagando`);
    server.close();
    // HU-026/S5: el canal se cierra con el proceso — cierra los namespaces y
    // su http.Server interno sin colgar el apagado.
    await sosRealtime.close();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main().catch((error: unknown) => {
  // Los errores del driver repiten la URI de conexión con credenciales: se
  // scrubea el texto, pero se conserva el stack para poder diagnosticar.
  console.error('[server]', 'no se pudo arrancar el backend:', describeStartupError(error));
  process.exit(1);
});
