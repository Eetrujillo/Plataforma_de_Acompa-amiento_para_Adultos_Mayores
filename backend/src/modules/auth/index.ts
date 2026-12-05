import { RegisterCaregiver } from './application/RegisterCaregiver.ts';
import { RequestEmailVerification } from './application/RequestEmailVerification.ts';
import { RequestPasswordReset } from './application/RequestPasswordReset.ts';
import { ResetPassword } from './application/ResetPassword.ts';
import { ConfirmEmail } from './application/ConfirmEmail.ts';
import { ResendThrottle } from './application/ResendThrottle.ts';
import { Login } from './application/Login.ts';
import type { LoginStorePort, PasswordComparerPort, SessionTokenPort } from './application/Login.ts';
import { LoginIpThrottle } from './application/LoginIpThrottle.ts';
import { createAuthRoutes } from './infrastructure/authRoutes.ts';
import type { AuthUseCases } from './infrastructure/AuthController.ts';
import type { PasswordHasherPort, UserRepositoryPort, Clock } from './application/RegisterCaregiver.ts';
import type { VerificationStorePort } from './application/RequestEmailVerification.ts';
import type { PasswordResetStorePort } from './application/RequestPasswordReset.ts';
import type { AuthLogger, EmailSenderPort } from './application/EmailSenderPort.ts';
import { JwtTokenService } from './infrastructure/JwtTokenService.ts';
import { authMiddleware } from '../../shared/middlewares/authMiddleware.ts';
import type {
  SessionTokenVerifierPort,
  SessionUserReaderPort,
} from '../../shared/middlewares/authMiddleware.ts';
import type { RequestHandler, Router } from 'express';

export interface AuthDependencies {
  userRepository: UserRepositoryPort;
  /** Puerto del token de verificación; el repositorio real lo satisface junto con userRepository. */
  verificationStore: VerificationStorePort;
  passwordHasher: PasswordHasherPort & PasswordComparerPort;
  /** Reloj del servidor; fija acceptedTermsAt (Ley 1581) y el vencimiento del token (S1). */
  clock: () => Date;
  /** Versión de la política de tratamiento de datos (env TERMS_VERSION). */
  termsVersion: string;
  /** Puerto de correo; canal console o smtp según SMTP_HOST (D4). */
  emailSender: EmailSenderPort;
  logger: AuthLogger;
  /** APP_URL: el enlace se arma de acá, nunca del Host del pedido (S5). */
  appUrl: string;
  /** EMAIL_VERIFICATION_TTL_HOURS. */
  emailVerificationTtlHours: number;
  /** RESEND_THROTTLE_MAX. */
  resendThrottleMax: number;
  /** RESEND_THROTTLE_WINDOW_MINUTES. */
  resendThrottleWindowMinutes: number;
  /** HU-004: el almacén de tokens de reset vive en una colección propia (D1). */
  passwordResetStore: PasswordResetStorePort;
  /** PASSWORD_RESET_TTL_MINUTES (S2). */
  passwordResetTtlMinutes: number;
  /** FORGOT_THROTTLE_MAX / FORGOT_THROTTLE_WINDOW_MINUTES: límite propio de forgot-password (S9/D2). */
  forgotThrottleMax: number;
  forgotThrottleWindowMinutes: number;
  /** HU-003: el almacén de credenciales/bloqueo vive en el mismo repositorio de User. */
  loginStore: LoginStorePort;
  /** Lector de sesión para el authMiddleware (S7). */
  sessionUserReader: SessionUserReaderPort;
  /** JWT_SECRET; `null` en desarrollo sin secreto es fail closed (no hay login). */
  jwtSecret: string | null;
  /** JWT_EXPIRES_IN (default `7d`). */
  jwtExpiresIn: string;
  /** LOCKOUT_MAX_ATTEMPTS / LOCKOUT_MINUTES (S3). */
  lockoutMaxAttempts: number;
  lockoutMinutes: number;
  /** LOGIN_IP_MAX_ATTEMPTS / LOGIN_IP_WINDOW_MINUTES (S9, D2). */
  loginIpMaxAttempts: number;
  loginIpWindowMinutes: number;
}

/**
 * Guard de sesión del módulo: los routers privados de los demás slices lo
 * reusan en vez de armar el authMiddleware a mano, para que la sesión tenga
 * una sola implementación (S7). Sin JWT_SECRET el guard no se compone —
 * fail closed igual que el login.
 */
export function buildSessionGuard(deps: AuthDependencies): RequestHandler {
  if (deps.jwtSecret === null) {
    throw new Error(
      'JWT_SECRET es obligatorio para emitir sesiones: el login no queda disponible sin él.',
    );
  }
  return authMiddleware({
    verifier: new JwtTokenService(deps.jwtSecret, deps.jwtExpiresIn),
    reader: deps.sessionUserReader,
  });
}

/**
 * HU-026/T3 (S5): el verificador de tokens de sesión para el handshake del
 * canal realtime. Entra por el MISMO fail-closed que `buildSessionTokenPort`:
 * sin `JWT_SECRET` no se compone — el arranque se cae, en cambio de regalar
 * conexiones socket sin secreto —, y es la MISMA instancia de firmar/verificar
 * que el resto del repo: una sola implementación de la sesión (D4).
 */
export function buildSessionVerifier(
  deps: Pick<AuthDependencies, 'jwtSecret' | 'jwtExpiresIn'>,
): SessionTokenVerifierPort {
  if (deps.jwtSecret === null) {
    throw new Error(
      'JWT_SECRET es obligatorio para emitir sesiones: el login no queda disponible sin él.',
    );
  }
  return new JwtTokenService(deps.jwtSecret, deps.jwtExpiresIn);
}

export function buildSessionTokenPort(
  deps: Pick<AuthDependencies, 'jwtSecret' | 'jwtExpiresIn'>,
): SessionTokenPort {
  if (deps.jwtSecret === null) {
    throw new Error(
      'JWT_SECRET es obligatorio para emitir sesiones: el login no queda disponible sin él.',
    );
  }
  return new JwtTokenService(deps.jwtSecret, deps.jwtExpiresIn);
}

/** Punto de montaje del módulo auth: compone los casos de uso y devuelve el router. */
export function buildAuthRouter(deps: AuthDependencies): Router {
  const clock: Clock = { now: deps.clock };
  const requireSession = buildSessionGuard(deps);
  const throttle = new ResendThrottle(clock, {
    max: deps.resendThrottleMax,
    windowMs: deps.resendThrottleWindowMinutes * 60_000,
  });
  const requestEmailVerification = new RequestEmailVerification({
    store: deps.verificationStore,
    emailSender: deps.emailSender,
    clock,
    appUrl: deps.appUrl,
    ttlHours: deps.emailVerificationTtlHours,
    logger: deps.logger,
    // Sólo el reenvío consume cupo: el registro pasa por `issue`, no por el throttle (S4/S7).
    resendThrottle: throttle,
  });
  // S9/D2: instancia PROPIA del limitador, separada de la del reenvío.
  const forgotThrottle = new ResendThrottle(clock, {
    max: deps.forgotThrottleMax,
    windowMs: deps.forgotThrottleWindowMinutes * 60_000,
  });
  const requestPasswordReset = new RequestPasswordReset({
    store: deps.passwordResetStore,
    emailSender: deps.emailSender,
    clock,
    appUrl: deps.appUrl,
    ttlMinutes: deps.passwordResetTtlMinutes,
    logger: deps.logger,
    forgotThrottle,
  });
  const resetPassword = new ResetPassword({
    store: deps.passwordResetStore,
    passwordHasher: deps.passwordHasher,
    clock,
  });
  const registerCaregiver = new RegisterCaregiver({
    userRepository: deps.userRepository,
    passwordHasher: deps.passwordHasher,
    clock,
    termsVersion: deps.termsVersion,
    emailVerification: requestEmailVerification,
  });
  // D4: un único JwtTokenService firma y verifica; el caso de uso sólo pide sign.
  if (deps.jwtSecret === null) {
    throw new Error(
      'JWT_SECRET es obligatorio para emitir sesiones: el login no queda disponible sin él.',
    );
  }
  const sessionToken = new JwtTokenService(deps.jwtSecret, deps.jwtExpiresIn);
  const login = new Login({
    store: deps.loginStore,
    passwordHasher: deps.passwordHasher,
    sessionToken,
    clock,
    ipThrottle: new LoginIpThrottle(clock, {
      max: deps.loginIpMaxAttempts,
      windowMs: deps.loginIpWindowMinutes * 60_000,
    }),
    lockout: {
      maxAttempts: deps.lockoutMaxAttempts,
      lockMs: deps.lockoutMinutes * 60_000,
    },
  });
  const useCases: AuthUseCases = {
    registerCaregiver,
    requestEmailVerification,
    confirmEmail: new ConfirmEmail({ store: deps.verificationStore, clock }),
    login,
    requestPasswordReset,
    resetPassword,
  };
  return createAuthRoutes(useCases, requireSession);
}

export { RegisterCaregiver } from './application/RegisterCaregiver.ts';
export type {
  PasswordHasherPort,
  StoredUser,
  UserRepositoryPort,
} from './application/RegisterCaregiver.ts';
export { RequestEmailVerification } from './application/RequestEmailVerification.ts';
export type { VerificationStorePort } from './application/RequestEmailVerification.ts';
export { RequestPasswordReset, FORGOT_LIMIT_MESSAGE } from './application/RequestPasswordReset.ts';
export type { PasswordResetStorePort } from './application/RequestPasswordReset.ts';
export { ResetPassword, RESET_INVALID_TOKEN_MESSAGE } from './application/ResetPassword.ts';
export { ConfirmEmail, INVALID_TOKEN_MESSAGE } from './application/ConfirmEmail.ts';
export { ResendThrottle } from './application/ResendThrottle.ts';
export { createEmailSender, describeEmailChannel, smtpTransportOptions } from './infrastructure/EmailSender.ts';
export type { SmtpConfig } from './infrastructure/EmailSender.ts';
export type { AuthLogger, EmailSenderPort } from './application/EmailSenderPort.ts';
export { BcryptPasswordHasher } from './infrastructure/BcryptPasswordHasher.ts';
export { createMongooseUserRepository } from './infrastructure/MongooseUserRepository.ts';
export { Login } from './application/Login.ts';
export {
  INVALID_CREDENTIALS_MESSAGE,
  ACCOUNT_LOCKED_MESSAGE,
  EMAIL_NOT_VERIFIED_MESSAGE,
  LOGIN_IP_LIMIT_MESSAGE,
} from './application/Login.ts';
export type {
  LoginStorePort,
  LoginCredentials,
  RegisterFailedLoginConfig,
  PasswordComparerPort,
  SessionTokenPort,
  LoginIpLimitPort,
} from './application/Login.ts';
export { LoginIpThrottle } from './application/LoginIpThrottle.ts';
export type { IpThrottleConfig } from './application/LoginIpThrottle.ts';
export { JwtTokenService } from './infrastructure/JwtTokenService.ts';
export type { VerifiedSessionClaims } from './infrastructure/JwtTokenService.ts';
export { authMiddleware, MISSING_TOKEN_MESSAGE, INVALID_SESSION_MESSAGE } from '../../shared/middlewares/authMiddleware.ts';
export type {
  SessionUser,
  SessionUserReaderPort,
  SessionTokenVerifierPort,
} from '../../shared/middlewares/authMiddleware.ts';
export { sessionClaims } from './domain/sessionClaims.ts';
export type { SessionClaims, SessionUserSnapshot } from './domain/sessionClaims.ts';
export {
  evaluateLockout,
  registerFailure,
  clearedLockoutState,
  lockoutRetrySeconds,
} from './domain/loginLockout.ts';
export type {
  LockoutConfig,
  LockoutState,
  LockoutVerdict,
  NextLockoutState,
} from './domain/loginLockout.ts';
