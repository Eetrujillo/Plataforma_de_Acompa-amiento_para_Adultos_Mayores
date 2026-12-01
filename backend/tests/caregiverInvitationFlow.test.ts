/**
 * HU-011 / T4 — la red de cuidadores por invitación, por casos de uso.
 *
 * Cubre S1 (un familiar vinculado suma a otro), S3 (el `202` no distingue
 * cuentas), S4 (el enlace se arma con `APP_URL`), S5 (acepta la sesión, nunca
 * la del invitador), S6 (usado/vencido/revocado/ajeno colapsan en un `409`),
 * S7 (el vínculo es aditivo), S9 (cada uno con su cuenta), S12 (queda quién y
 * cuándo) y S22 (reclamo atómico, falla cerrada). S8/S10/S16/S20/S21/S24 se
 * pinean acá en lo que toca a la aplicación; la persistencia tiene sus propios
 * tests con Mongo (`caregiverInvitation.mongo.test.ts`).
 *
 * HU-012 / T4 lo extiende con S11: revocar a un familiar (S7 de HU-012) y
 * volver a invitarlo ya no es un callejón sin salida, porque la aceptación de
 * una invitación del mismo par reactiva el vínculo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AppError } from '../src/shared/errors/AppError.ts';
import { canCaregiverAccessSenior, createFamilyLink, createOwnerLink } from '../src/modules/seniors/domain/seniorLink.ts';
import type { SeniorLinkRecord } from '../src/modules/seniors/domain/seniorLink.ts';
import type { SeniorProfileRecord } from '../src/modules/seniors/domain/seniorProfile.ts';
import {
  INVITATION_TOKEN_PATTERN,
  INVITATION_TOKEN_TTL_MINUTES,
  generateInvitationToken,
} from '../src/modules/seniors/domain/caregiverInvitation.ts';
import { InviteCaregiver } from '../src/modules/seniors/application/InviteCaregiver.ts';
import { AcceptCaregiverInvitation } from '../src/modules/seniors/application/AcceptCaregiverInvitation.ts';
import { RevokeCaregiverInvitation } from '../src/modules/seniors/application/RevokeCaregiverInvitation.ts';
import { RevokeCaregiverLink } from '../src/modules/seniors/application/RevokeCaregiverLink.ts';
import { AssignPrimaryCaregiver } from '../src/modules/seniors/application/AssignPrimaryCaregiver.ts';
// HU-017/S15: la reasignación del principal reabre las decisiones del perfil con
// el adaptador REAL sobre un repositorio de actividades vacío: este archivo no
// pinea la reapertura —vive en `activityApprovalResetApi.test.ts`— y aun así la
// composición tiene que ser la de producción, sin deps opcionales que se salten
// el reset en silencio.
import { createActivityApprovalResetAdapter } from '../src/modules/activities/index.ts';
import { InMemoryActivityRepository } from './support/activityFakes.ts';
import {
  CAREGIVER_NOT_LINKED_MESSAGE,
  INVALID_EMAIL_MESSAGE,
  INVALID_INVITATION_TOKEN_MESSAGE,
  INVITATION_NOT_FOUND_MESSAGE,
  INVITATION_NOT_USABLE_MESSAGE,
  INVITE_IP_LIMIT_MESSAGE,
  INVITE_LIMIT_MESSAGE,
} from '../src/modules/seniors/application/invitationMessages.ts';
import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { ResendThrottle } from '../src/modules/auth/application/ResendThrottle.ts';
import { LoginIpThrottle } from '../src/modules/auth/application/LoginIpThrottle.ts';
import { createEmailSender } from '../src/modules/auth/infrastructure/EmailSender.ts';
import { InMemorySeniorRepository } from './support/seniorFakes.ts';
import {
  InMemoryCaregiverInvitationRepository,
  RecordingInvitationEmailSender,
} from './support/caregiverInvitationFakes.ts';

const NOW = new Date('2026-11-05T20:00:00.000Z');
const APP_URL = 'https://panel.example.com';
const IP = '203.0.113.9';

const SENIOR_ID = '507f1f77bcf86cd799439011';
const INVITER_ID = '507f1f77bcf86cd7994390aa';
const OTHER_FAMILY_ID = '507f1f77bcf86cd7994390bb';
const INVITED_ID = '507f1f77bcf86cd7994390cc';
const STRANGER_ID = '507f1f77bcf86cd7994390dd';
/** Un id de 24 hex que no es ningún vínculo del perfil. */
const UNLINKED_ID = '507f1f77bcf86cd7994390ee';

/** Reloj mutable: la ventana de los límites y el vencimiento del token lo usan. */
class TestClock {
  now = new Date(NOW.getTime());
  readonly port = { now: (): Date => this.now };
}

function seniorRecord(): SeniorProfileRecord {
  return {
    id: SENIOR_ID,
    fullName: 'Rosa Pérez',
    timezone: 'America/Bogota',
    linkStatus: 'PENDING',
    createdAt: NOW,
    bloodType: 'O+',
    allergies: ['penicilina'],
    conditions: ['hipertensión'],
    medications: ['losartán'],
    emergencyContact: { fullName: 'Ana Pérez', phone: '+57 300 1234567' },
  };
}

/**
 * El adulto mayor de la HU con dos familiares vinculados (el invitador y otro).
 * `seedBase` siembra sobre un doble concreto: los tests que necesitan otro
 * comportamiento de escritura traen el suyo, sin dejar de ver los mismos datos.
 */
function seedBase<T extends InMemorySeniorRepository>(seniors: T): T {
  seniors.profiles.set(SENIOR_ID, seniorRecord());
  seniors.links.push(
    createOwnerLink({ seniorId: SENIOR_ID, caregiverId: INVITER_ID, createdAt: NOW }),
    createFamilyLink({
      seniorId: SENIOR_ID,
      caregiverId: OTHER_FAMILY_ID,
      invitedBy: INVITER_ID,
      createdAt: NOW,
    }),
  );
  return seniors;
}

function seededSeniors(): InMemorySeniorRepository {
  return seedBase(new InMemorySeniorRepository());
}

interface StackOptions {
  readonly seniors?: InMemorySeniorRepository;
  readonly inviterMax?: number;
  readonly inviterWindowMinutes?: number;
  readonly ipMax?: number;
  readonly ipWindowMinutes?: number;
  readonly ttlMinutes?: number;
  readonly appUrl?: string;
}

interface Stack {
  readonly seniors: InMemorySeniorRepository;
  readonly invitations: InMemoryCaregiverInvitationRepository;
  readonly sender: RecordingInvitationEmailSender;
  readonly clock: TestClock;
  readonly invite: InviteCaregiver;
  readonly accept: AcceptCaregiverInvitation;
  readonly revoke: RevokeCaregiverInvitation;
  readonly assign: AssignPrimaryCaregiver;
}

/**
 * Los cuatro casos de uso con dobles en memoria. La config llega por
 * constructor (números), nunca por `process.env`: los límites y el TTL se
 * pueden probar sin tocar el entorno.
 */
function makeStack(options: StackOptions = {}): Stack {
  const seniors = options.seniors ?? seededSeniors();
  const invitations = new InMemoryCaregiverInvitationRepository();
  const sender = new RecordingInvitationEmailSender();
  const clock = new TestClock();
  const inviterThrottle = new ResendThrottle(clock.port, {
    max: options.inviterMax ?? 10,
    windowMs: (options.inviterWindowMinutes ?? 60) * 60_000,
  });
  const ipThrottle = new LoginIpThrottle(clock.port, {
    max: options.ipMax ?? 20,
    windowMs: (options.ipWindowMinutes ?? 15) * 60_000,
  });
  const ttlMinutes = options.ttlMinutes ?? INVITATION_TOKEN_TTL_MINUTES;
  const shared = {
    seniorRepository: seniors,
    invitationRepository: invitations,
    clock: clock.port,
  };
  return {
    seniors,
    invitations,
    sender,
    clock,
    invite: new InviteCaregiver({
      ...shared,
      emailSender: sender,
      appUrl: options.appUrl ?? APP_URL,
      ttlMinutes,
      inviterThrottle,
      ipThrottle,
    }),
    accept: new AcceptCaregiverInvitation(shared),
    revoke: new RevokeCaregiverInvitation(shared),
    assign: new AssignPrimaryCaregiver({
      seniorRepository: seniors,
      activityApprovals: createActivityApprovalResetAdapter(new InMemoryActivityRepository()),
      clock: clock.port,
    }),
  };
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

/** El token en claro que sólo viaja en el enlace del correo (S4/S25). */
function tokenFromLink(link: string): string {
  const token = new URL(link).searchParams.get('token');
  assert.ok(token !== null, 'el enlace del correo debe llevar el token');
  return token;
}

/** Invitación feliz: emite y devuelve el token que recibió el invitado. */
async function inviteAndToken(
  stack: Stack,
  email = 'nuevo@example.com',
  inviterId = INVITER_ID,
): Promise<string> {
  await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: inviterId,
    email,
    ipAddress: IP,
  });
  const sent = stack.sender.invitations.at(-1);
  assert.ok(sent !== undefined, 'la invitación debe enviarse por correo');
  return tokenFromLink(sent.link);
}

// ─── InviteCaregiver: S1/S3/S4/S23/S24 ────────────────────────────────────

test('S3: el 202 es el mismo exista o no una cuenta con ese correo', async () => {
  const stack = makeStack();
  // El caso de uso no recibe ningún almacén de cuentas: no hay rama que
  // consultar, y por eso la respuesta no puede distinguir. Se pina igual.
  const existing = await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'ana@example.com',
    ipAddress: IP,
  });
  const missing = await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'todavia-no-existe@example.com',
    ipAddress: IP,
  });

  assert.deepEqual(Object.keys(existing), ['expiresAt']);
  assert.deepEqual(Object.keys(missing), ['expiresAt']);
  // Byte a byte: el cuerpo que arma el controlador (`{ expiresAt: ISO }`).
  assert.equal(
    JSON.stringify({ expiresAt: existing.expiresAt.toISOString() }),
    JSON.stringify({ expiresAt: missing.expiresAt.toISOString() }),
  );
  // El correo sale igual en los dos casos: el invitado se registra después.
  assert.deepEqual(
    stack.sender.invitations.map((message) => message.to),
    ['ana@example.com', 'todavia-no-existe@example.com'],
  );
  // Y la invitación usa su propio tipo de correo (email-adapter regla 5).
  assert.equal(stack.sender.verifications.length, 0);
  assert.equal(stack.sender.passwordResets.length, 0);
});

test('S1/S11: un familiar sin vínculo activo no puede invitar (404 SENIOR_NOT_FOUND)', async () => {
  const stack = makeStack();
  const error = await captureError(() =>
    stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: STRANGER_ID,
      email: 'ana@example.com',
      ipAddress: IP,
    }),
  );

  assert.equal(error.statusCode, 404);
  assert.equal(error.code, 'SENIOR_NOT_FOUND');
  assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
  assert.equal(error.details, undefined, 'nunca confirma que el perfil exista');
  // Nada escrito y nada enviado antes de saber que el perfil es suyo.
  assert.equal(stack.invitations.issueCalls, 0);
  assert.equal(stack.sender.invitations.length, 0);
});

test('S14: un correo mal formado es 400 INVALID_EMAIL antes de tocar nada', async () => {
  const stack = makeStack();
  for (const email of ['ana@', 'ana.example.com', 'ana arroba@example.com', '', undefined]) {
    const error = await captureError(() =>
      stack.invite.execute({
        seniorId: SENIOR_ID,
        caregiverId: INVITER_ID,
        email,
        ipAddress: IP,
      }),
    );
    assert.equal(error.statusCode, 400);
    assert.equal(error.code, 'INVALID_EMAIL');
    // El texto exacto que auth ya usa en registro, reenvío y reset.
    assert.equal(error.message, INVALID_EMAIL_MESSAGE);
    assert.equal(error.message, 'El correo no es válido');
    assert.deepEqual(error.details, { field: 'email' });
  }
  assert.equal(stack.invitations.issueCalls, 0);
  assert.equal(stack.sender.invitations.length, 0);
});

test('S24: el correo mal formado no consume cupo del límite', async () => {
  const stack = makeStack({ inviterMax: 1 });
  await captureError(() =>
    stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      email: 'roto@',
      ipAddress: IP,
    }),
  );
  // Con el único cupo intacto, la primera invitación válida pasa…
  await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'ana@example.com',
    ipAddress: IP,
  });
  // …y recién la segunda válida choca con el límite.
  const error = await captureError(() =>
    stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      email: 'otra@example.com',
      ipAddress: IP,
    }),
  );
  assert.equal(error.code, 'TOO_MANY_REQUESTS');
});

test('S24: el límite por cuidador responde 429 con retryAfterSeconds', async () => {
  const stack = makeStack({ inviterMax: 2, inviterWindowMinutes: 60 });
  for (const email of ['ana@example.com', 'bea@example.com']) {
    await stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      email,
      ipAddress: IP,
    });
  }

  const error = await captureError(() =>
    stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      email: 'caro@example.com',
      ipAddress: IP,
    }),
  );
  assert.equal(error.statusCode, 429);
  assert.equal(error.code, 'TOO_MANY_REQUESTS');
  assert.equal(error.message, INVITE_LIMIT_MESSAGE);
  const retryAfterSeconds = error.details?.['retryAfterSeconds'];
  assert.equal(typeof retryAfterSeconds, 'number');
  assert.ok((retryAfterSeconds as number) >= 1);
  assert.equal(stack.invitations.issueCalls, 2, 'el intento bloqueado no escribe');
  assert.equal(stack.sender.invitations.length, 2);

  // Rate-limiting regla 4: la ventana se calcula con el reloj inyectado.
  stack.clock.now = new Date(NOW.getTime() + 61 * 60_000);
  await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'caro@example.com',
    ipAddress: IP,
  });
  assert.equal(stack.invitations.issueCalls, 3);
});

test('R1-002: los 404 de un perfil ajeno no consumen el cupo por IP', async () => {
  // El cupo de la IP es el de la ventana: dos pedidos lo agotan.
  const stack = makeStack({ ipMax: 2 });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const error = await captureError(() =>
      stack.invite.execute({
        seniorId: SENIOR_ID,
        // Autenticado, pero sin vínculo con este perfil: nunca fue autorizado.
        caregiverId: STRANGER_ID,
        email: `intento-${attempt}@example.com`,
        ipAddress: IP,
      }),
    );
    assert.equal(error.statusCode, 404, `intento ${attempt}`);
    assert.equal(error.code, 'SENIOR_NOT_FOUND');
  }

  // La invitación legítima desde la MISMA IP sigue pasando: los pedidos que
  // nunca se autorizaron no pudieron gastar el presupuesto compartido.
  const issued = await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'legitima@example.com',
    ipAddress: IP,
  });
  assert.ok(issued.expiresAt instanceof Date);
  assert.equal(stack.invitations.issueCalls, 1);
  assert.equal(stack.sender.invitations.length, 1);
});

test('R1-002: los 404 de un perfil ajeno tampoco consumen el cupo del invitador', async () => {
  const stack = makeStack({ inviterMax: 1 });
  // El mismo cuidador autorizado apunta a un perfil que no es suyo.
  const error = await captureError(() =>
    stack.invite.execute({
      seniorId: '507f1f77bcf86cd7994390ff',
      caregiverId: INVITER_ID,
      email: 'intento@example.com',
      ipAddress: IP,
    }),
  );
  assert.equal(error.statusCode, 404);

  // Con el único cupo intacto, el mismo cuidador puede invitar a SU perfil.
  await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'legitima@example.com',
    ipAddress: IP,
  });
  assert.equal(stack.invitations.issueCalls, 1);
});

test('S24: el límite por IP frena a otro cuidador sobre la misma conexión', async () => {
  const stack = makeStack({ ipMax: 2, ipWindowMinutes: 15 });
  for (const email of ['ana@example.com', 'bea@example.com']) {
    await stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      email,
      ipAddress: IP,
    });
  }

  const error = await captureError(() =>
    stack.invite.execute({
      seniorId: SENIOR_ID,
      caregiverId: OTHER_FAMILY_ID,
      email: 'caro@example.com',
      ipAddress: IP,
    }),
  );
  assert.equal(error.statusCode, 429);
  assert.equal(error.code, 'TOO_MANY_REQUESTS');
  assert.equal(error.message, INVITE_IP_LIMIT_MESSAGE);
  assert.equal(typeof error.details?.['retryAfterSeconds'], 'number');
  assert.equal(stack.invitations.issueCalls, 2);
});

test('S2/S4/S23: el token viaja sólo en el enlace y en la base queda su hash', async () => {
  const stack = makeStack({ appUrl: 'https://panel.example.com///' });
  await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: '  Ana@Example.COM ',
    ipAddress: IP,
  });

  const issued = stack.invitations.issued[0];
  assert.ok(issued !== undefined);
  // El correo se guarda normalizado y la invitación lleva quién la hizo.
  assert.equal(issued.email, 'ana@example.com');
  assert.equal(issued.invitedBy, INVITER_ID);
  assert.equal(issued.seniorId, SENIOR_ID);
  assert.match(issued.tokenHash, /^[0-9a-f]{64}$/);

  const sent = stack.sender.invitations[0];
  assert.ok(sent !== undefined);
  assert.equal(sent.to, 'ana@example.com');
  assert.equal(sent.seniorFullName, 'Rosa Pérez');
  assert.equal(sent.expiresInMinutes, INVITATION_TOKEN_TTL_MINUTES);
  // APP_URL manda: se recortan las barras finales y no se miran headers.
  const link = new URL(sent.link);
  assert.equal(`${link.origin}${link.pathname}`, 'https://panel.example.com/accept-invitation');
  const token = tokenFromLink(sent.link);
  assert.match(token, INVITATION_TOKEN_PATTERN);
  // Lo que se persiste es el hash del token que salió por el correo, nunca el token.
  assert.equal(stack.invitations.byToken(token)?.id, stack.invitations.all()[0]?.id);
  assert.equal(issued.tokenHash.includes(token), false);
});

test('S23: invitar dos veces al mismo correo deja un solo token vivo', async () => {
  const stack = makeStack();
  const first = await inviteAndToken(stack, 'ana@example.com');
  const second = await inviteAndToken(stack, 'ana@example.com');

  const firstRecord = stack.invitations.byToken(first);
  const secondRecord = stack.invitations.byToken(second);
  assert.ok(firstRecord !== null && secondRecord !== null);
  assert.ok(firstRecord.revokedAt instanceof Date, 'la anterior queda revocada antes de crear');
  assert.equal(secondRecord.usedAt, null);
  assert.equal(secondRecord.revokedAt, null);
  const pending = await stack.invitations.listPendingInvitations(SENIOR_ID, NOW);
  assert.equal(pending.length, 1);
  assert.equal(pending[0]?.id, secondRecord.id);
});

test('S2: el vencimiento sale del TTL inyectado, no de un 72 hardcodeado', async () => {
  const stack = makeStack();
  const result = await stack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'ana@example.com',
    ipAddress: IP,
  });
  assert.equal(result.expiresAt.getTime() - NOW.getTime(), 4320 * 60_000);
  assert.equal(stack.invitations.issued[0]?.expiresAt.getTime(), result.expiresAt.getTime());

  const shortStack = makeStack({ ttlMinutes: 45 });
  const short = await shortStack.invite.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    email: 'ana@example.com',
    ipAddress: IP,
  });
  assert.equal(short.expiresAt.getTime() - NOW.getTime(), 45 * 60_000);
  assert.equal(shortStack.sender.invitations[0]?.expiresInMinutes, 45);
});

test('S4: si el correo no puede salir, la invitación ya quedó creada y el error sube', async () => {
  const stack = makeStack();
  stack.sender.failInvitations = true;

  // El correo falla: el caso de uso no responde un 202 mentiroso. El error
  // sale tal cual y el middleware lo enmascara como 500 INTERNAL_ERROR.
  await assert.rejects(
    () =>
      stack.invite.execute({
        seniorId: SENIOR_ID,
        caregiverId: INVITER_ID,
        email: 'ana@example.com',
        ipAddress: IP,
      }),
    (error: unknown) => !(error instanceof AppError),
  );

  assert.equal(stack.invitations.issueCalls, 1);
  assert.equal(stack.invitations.all().length, 1, 'reintentar invitando vuelve a emitir');
});

test('S25 (canal console): la invitación tiene su propia rama de correo, con copy propio', async () => {
  const infos: string[] = [];
  const sender = createEmailSender(
    {
      host: null,
      port: 587,
      secure: false,
      user: null,
      pass: null,
      from: 'Plataforma <no-reply@example.com>',
    },
    { info: (message: string) => infos.push(message), warn: () => {} },
  );

  const result = await sender.sendCaregiverInvitationEmail({
    to: 'nuevo@example.com',
    seniorFullName: 'Rosa Pérez',
    link: 'https://app.ejemplo.test/accept-invitation?token=abc',
    expiresInMinutes: INVITATION_TOKEN_TTL_MINUTES,
  });

  assert.deepEqual(result, { delivered: true, channel: 'console' });
  const logged = infos.find((line) => line.includes('Invitación de otro familiar'));
  assert.ok(logged !== undefined, `el log incluye la invitación: ${JSON.stringify(infos)}`);
  // El canal console imprime el enlace (excepción declarada de S4) y avisa.
  assert.ok(logged.includes('https://app.ejemplo.test/accept-invitation?token=abc'));
  assert.ok(logged.includes('un solo uso'), `con aviso de un solo uso: ${logged}`);
});

// ─── AcceptCaregiverInvitation: S5/S6/S7/S9/S12/S22 ───────────────────────

test('S18: un token mal formado es 400 VALIDATION_ERROR sin consultar la base', async () => {
  const stack = makeStack();
  const valid = generateInvitationToken();
  for (const token of [valid.slice(0, 42), `${valid}A`, ` ${valid}`, valid.replace(/^./, '+'), '', undefined, 42]) {
    const error = await captureError(() =>
      stack.accept.execute({
        token,
        sessionCaregiverId: INVITED_ID,
        sessionEmail: 'nuevo@example.com',
      }),
    );
    assert.equal(error.statusCode, 400);
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.equal(error.message, INVALID_INVITATION_TOKEN_MESSAGE);
    assert.equal(error.details, undefined);
  }
  assert.equal(stack.invitations.findCalls, 0);
  assert.equal(stack.invitations.claimCalls, 0);
});

test('S6/S18: usado, vencido, revocado, desconocido y ajeno dan el mismo 409', async () => {
  // Se arma un stack por caso: la comparación es entre respuestas, no entre
  // estados, así que cada uno parte de la misma invitación pendiente.
  const envelopes: string[] = [];
  const kinds = ['usado', 'vencido', 'revocado', 'desconocido', 'ajeno'] as const;
  for (const kind of kinds) {
    const stack = makeStack();
    const token = generateInvitationToken();
    if (kind !== 'desconocido') {
      stack.invitations.seed({
        token,
        seniorId: SENIOR_ID,
        invitedBy: INVITER_ID,
        email: 'nuevo@example.com',
        createdAt: NOW,
        expiresAt:
          kind === 'vencido'
            ? new Date(NOW.getTime() - 1)
            : new Date(NOW.getTime() + 60 * 60_000),
        usedAt: kind === 'usado' ? NOW : null,
        revokedAt: kind === 'revocado' ? NOW : null,
      });
    }
    const error = await captureError(() =>
      stack.accept.execute({
        token,
        sessionCaregiverId: INVITED_ID,
        sessionEmail: kind === 'ajeno' ? 'otra@example.com' : 'nuevo@example.com',
      }),
    );
    assert.equal(error.statusCode, 409, `el caso ${kind} no respondió 409`);
    assert.equal(error.details, undefined, 'nunca distingue el motivo');
    envelopes.push(envelope(error));
    // Ningún caso escribió un vínculo.
    assert.equal(stack.seniors.links.length, 2);
  }

  assert.equal(new Set(envelopes).size, 1, 'las cinco respuestas deben ser idénticas');
  assert.equal(
    envelopes[0],
    JSON.stringify({
      statusCode: 409,
      code: 'INVITATION_NOT_USABLE',
      message: INVITATION_NOT_USABLE_MESSAGE,
      details: null,
    }),
  );
});

test('S5/S22: la sesión ajena NO quema la invitación (el reclamo va después)', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  const before = stack.invitations.byToken(token);
  assert.ok(before !== null);

  const error = await captureError(() =>
    stack.accept.execute({
      token,
      sessionCaregiverId: STRANGER_ID,
      sessionEmail: 'otra@example.com',
    }),
  );

  assert.equal(error.code, 'INVITATION_NOT_USABLE');
  assert.equal(stack.invitations.claimCalls, 0, 'reclamar primero permitiría quemarla');
  const after = stack.invitations.byToken(token);
  assert.equal(after?.usedAt, null);
  assert.equal(after?.revokedAt, null);
  assert.equal(stack.seniors.links.length, 2);
});

test('S12/S7: la aceptación suma un vínculo FAMILY con quién la hizo y cuándo', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  const ownerLink = stack.seniors.links[0];
  const familyLink = stack.seniors.links[1];
  // Un instante después: el `createdAt` del vínculo es el reloj de la aceptación.
  const acceptedAt = new Date(NOW.getTime() + 90 * 60_000);
  stack.clock.now = acceptedAt;

  const result = await stack.accept.execute({
    token,
    sessionCaregiverId: INVITED_ID,
    // El correo de la sesión se compara normalizado (S17).
    sessionEmail: '  Nuevo@Example.COM ',
  });

  // Vínculo aditivo: el nuevo y los previos intactos, uno por uno.
  assert.equal(stack.seniors.links.length, 3);
  assert.deepEqual(stack.seniors.links[0], ownerLink);
  assert.deepEqual(stack.seniors.links[1], familyLink);
  const created = stack.seniors.links[2];
  assert.ok(created !== undefined);
  assert.deepEqual(created, {
    seniorId: SENIOR_ID,
    caregiverId: INVITED_ID,
    role: 'FAMILY',
    status: 'ACTIVE',
    invitedBy: INVITER_ID,
    createdAt: acceptedAt,
  });
  assert.deepEqual(result.link, created);
  // La proyección pública: sin ficha médica (S19).
  assert.deepEqual(Object.keys(result.senior).sort(), [
    'createdAt',
    'fullName',
    'id',
    'linkStatus',
    'timezone',
  ]);
  assert.equal(result.senior.id, SENIOR_ID);
  assert.equal(result.senior.fullName, 'Rosa Pérez');
  // La invitación quedó usada y el perfil ya es accesible para el nuevo familiar.
  assert.deepEqual(stack.invitations.byToken(token)?.usedAt, acceptedAt);
  assert.notEqual(await stack.seniors.findSeniorForCaregiver(SENIOR_ID, INVITED_ID), null);
});

// ─── HU-012/T4 — S11: la invitación de un par revocado lo reactiva ────────

/**
 * Cambiado por S11 de HU-012. Hasta HU-011 este pin afirmaba lo contrario —
 * aceptar NUNCA reactivaba un vínculo `REVOKED`, y la respuesta era el mismo
 * `409`—, y esa regla tenía un costo que el humano no aceptó: revocar a un
 * familiar lo bloqueaba para siempre, porque ninguna ruta crea un vínculo desde
 * cero. HU-012 decide que la aceptación de una invitación de ESE mismo par es
 * el único acto que reactiva; el `409` de falla cerrada sigue vigente para el
 * caso que lo justifica: un vínculo que, después de escribir, no quedó `ACTIVE`
 * (el pin de acá abajo).
 */
test('S11/S15: revocar y volver a invitar reactiva el vínculo del par y devuelve el acceso', async () => {
  const seniors = seededSeniors();
  // El invitado ya estaba vinculado desde hace una semana: ése es el vínculo
  // que HU-012 revoca con `DELETE /api/seniors/:id/caregivers/:caregiverId`.
  const originalLinkedAt = new Date(NOW.getTime() - 7 * 24 * 60 * 60_000);
  seniors.links.push(
    createFamilyLink({
      seniorId: SENIOR_ID,
      caregiverId: INVITED_ID,
      invitedBy: INVITER_ID,
      createdAt: originalLinkedAt,
    }),
  );
  const stack = makeStack({ seniors });
  const revokeLink = new RevokeCaregiverLink({ seniorRepository: seniors });

  // Paso 1 de la reasignación: revocar es desactivar, nunca borrar (S7/S10).
  // El caso de uso es el que responde `204` sin cuerpo por HTTP.
  await revokeLink.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    targetCaregiverId: INVITED_ID,
  });
  const revoked = stack.seniors.links.find((link) => link.caregiverId === INVITED_ID);
  assert.equal(revoked?.status, 'REVOKED');
  assert.equal(stack.seniors.links.length, 3, 'revocar no borra el documento del vínculo');
  assert.equal(await stack.seniors.findSeniorForCaregiver(SENIOR_ID, INVITED_ID), null);

  // Paso 2: el nuevo familiar (otro invitador vinculado) lo vuelve a invitar y
  // el invitado acepta con su propia sesión. Sólo `ACTIVE` autoriza.
  const token = await inviteAndToken(stack, 'nuevo@example.com', OTHER_FAMILY_ID);
  const acceptedAt = new Date(NOW.getTime() + 5 * 60_000);
  stack.clock.now = acceptedAt;
  const result = await stack.accept.execute({
    token,
    sessionCaregiverId: INVITED_ID,
    sessionEmail: 'nuevo@example.com',
  });

  // Es el `201` del contrato: la proyección pública y el vínculo reactivado.
  assert.equal(result.link.status, 'ACTIVE');
  assert.equal(result.link.role, 'FAMILY');
  assert.equal(
    result.link.invitedBy,
    OTHER_FAMILY_ID,
    'la reactivación toma el invitador de la invitación nueva',
  );
  assert.equal(
    result.link.createdAt.toISOString(),
    originalLinkedAt.toISOString(),
    'la fecha del alta original no se reescribe',
  );
  assert.deepEqual(Object.keys(result.senior).sort(), [
    'createdAt',
    'fullName',
    'id',
    'linkStatus',
    'timezone',
  ]);
  assert.equal(result.senior.id, SENIOR_ID);

  // Un solo documento para el par: se reactivó, no se duplicó.
  assert.equal(stack.seniors.links.length, 3);
  assert.equal(
    stack.seniors.links.filter((link) => link.caregiverId === INVITED_ID).length,
    1,
  );
  // La invitación quedó usada y el familiar vuelve a ver el perfil.
  assert.deepEqual(stack.invitations.byToken(token)?.usedAt, acceptedAt);
  assert.notEqual(await stack.seniors.findSeniorForCaregiver(SENIOR_ID, INVITED_ID), null);
  const reactivated = stack.seniors.links.find((link) => link.caregiverId === INVITED_ID);
  assert.ok(reactivated !== undefined);
  assert.equal(canCaregiverAccessSenior([reactivated], INVITED_ID), true);
  // Y nadie más se tocó: los otros dos vínculos siguen activos y con su rol.
  assert.deepEqual(
    stack.seniors.links.map((link) => [link.caregiverId, link.role, link.status]),
    [
      [INVITER_ID, 'OWNER', 'ACTIVE'],
      [OTHER_FAMILY_ID, 'FAMILY', 'ACTIVE'],
      [INVITED_ID, 'FAMILY', 'ACTIVE'],
    ],
  );
});

/**
 * El doble que NO reactiva: simula la única escritura que mantiene el `409` de
 * falla cerrada (R1-001), porque devuelve el vínculo sin dejarlo `ACTIVE`.
 */
class LinkThatStaysRevoked extends InMemorySeniorRepository {
  override async addCaregiverLink(link: SeniorLinkRecord): Promise<SeniorLinkRecord> {
    return Object.freeze({ ...link, status: 'REVOKED' as const });
  }
}

// Reemplaza al pin de HU-011 que afirmaba «un vínculo REVOKED previo responde
// 409»: la decisión cambió (S11 de HU-012), pero la falla cerrada que ese pin
// protegía no. Si la escritura no deja el vínculo `ACTIVE`, la respuesta sigue
// siendo el MISMO 409 de los otros cinco casos, byte a byte.
test('R1-001/R4-003: si el vínculo no queda ACTIVE, la respuesta sigue siendo el mismo 409', async () => {
  const seniors = seedBase(new LinkThatStaysRevoked());
  const stack = makeStack({ seniors });
  const token = await inviteAndToken(stack, 'nuevo@example.com');

  const error = await captureError(() =>
    stack.accept.execute({
      token,
      sessionCaregiverId: INVITED_ID,
      sessionEmail: 'nuevo@example.com',
    }),
  );

  assert.equal(
    envelope(error),
    JSON.stringify({
      statusCode: 409,
      code: 'INVITATION_NOT_USABLE',
      message: INVITATION_NOT_USABLE_MESSAGE,
      details: null,
    }),
  );
  // Ni un dato del adulto mayor en la respuesta.
  assert.equal(error.details, undefined);

  // No se escribió ningún vínculo y el perfil no se leyó con el vínculo ajeno.
  assert.equal(stack.seniors.links.length, 2);
  // Falla cerrada documentada: la invitación quedó consumida (S22).
  assert.ok(stack.invitations.byToken(token)?.usedAt instanceof Date);
  // Y no autoriza: un vínculo inactivo no da acceso.
  assert.equal(await stack.seniors.findSeniorForCaregiver(SENIOR_ID, INVITED_ID), null);
});

test('R1-001/R4-003: si el perfil no se lee con el vínculo propio, es el mismo 409, nunca 500', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  // El perfil desapareció entre la emisión y la aceptación: nadie puede leerlo,
  // tampoco el invitador. La aceptación no inventa otro camino de lectura.
  stack.seniors.profiles.delete(SENIOR_ID);

  const error = await captureError(() =>
    stack.accept.execute({
      token,
      sessionCaregiverId: INVITED_ID,
      sessionEmail: 'nuevo@example.com',
    }),
  );

  assert.equal(error.statusCode, 409);
  assert.equal(error.code, 'INVITATION_NOT_USABLE');
  assert.equal(error.message, INVITATION_NOT_USABLE_MESSAGE);
  assert.equal(error.details, undefined);
  assert.ok(stack.invitations.byToken(token)?.usedAt instanceof Date);
});

test('R4-004: una invitación que vence durante la lectura no se reclama con la hora vieja', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  const invitation = stack.invitations.byToken(token);
  assert.ok(invitation !== null);

  // Primera lectura: un milisegundo ANTES del vencimiento. Las siguientes, uno
  // después: el reloj avanza mientras el caso de uso espera la lectura del
  // almacén, así que en el instante del reclamo la invitación ya venció.
  const beforeExpiry = new Date(invitation.expiresAt.getTime() - 1);
  const afterExpiry = new Date(invitation.expiresAt.getTime() + 1);
  let readings = 0;
  const accept = new AcceptCaregiverInvitation({
    seniorRepository: stack.seniors,
    invitationRepository: stack.invitations,
    clock: {
      now: (): Date => {
        readings += 1;
        return readings === 1 ? beforeExpiry : afterExpiry;
      },
    },
  });

  const error = await captureError(() =>
    accept.execute({
      token,
      sessionCaregiverId: INVITED_ID,
      sessionEmail: 'nuevo@example.com',
    }),
  );

  // El mismo 409 uniforme: el veredicto y el reclamo leen cada uno su hora.
  assert.equal(
    envelope(error),
    JSON.stringify({
      statusCode: 409,
      code: 'INVITATION_NOT_USABLE',
      message: INVITATION_NOT_USABLE_MESSAGE,
      details: null,
    }),
  );
  assert.ok(readings >= 2, 'el reclamo no puede reusar la hora de la lectura previa');
  // Ni la invitación usada ni el vínculo escrito.
  assert.equal(stack.invitations.byToken(token)?.usedAt, null);
  assert.equal(stack.seniors.links.length, 2);
});

test('S22: si el reclamo pierde la carrera, la respuesta es el mismo 409', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  stack.invitations.claimReturnsNull = true;

  const lostRace = await captureError(() =>
    stack.accept.execute({
      token,
      sessionCaregiverId: INVITED_ID,
      sessionEmail: 'nuevo@example.com',
    }),
  );

  assert.equal(lostRace.statusCode, 409);
  assert.equal(lostRace.code, 'INVITATION_NOT_USABLE');
  assert.equal(lostRace.message, INVITATION_NOT_USABLE_MESSAGE);
  assert.equal(lostRace.details, undefined);
  assert.equal(stack.seniors.links.length, 2, 'el perdedor no escribe el vínculo');
});

test('S22: si el vínculo falla después del reclamo, la invitación queda usada', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  const linkError = new Error('la escritura del vínculo falló');
  stack.seniors.linkError = linkError;

  await assert.rejects(
    () =>
      stack.accept.execute({
        token,
        sessionCaregiverId: INVITED_ID,
        sessionEmail: 'nuevo@example.com',
      }),
    (error: unknown) => error === linkError,
  );

  // Falla cerrada: el reclamo ya ocurrió y no se revierte (S22).
  assert.equal(stack.invitations.claimCalls, 1);
  assert.ok(stack.invitations.byToken(token)?.usedAt instanceof Date);
  assert.equal(stack.seniors.links.length, 2);

  // Recuperarse es volver a invitar: el mismo token ya no sirve.
  stack.seniors.linkError = null;
  const reused = await captureError(() =>
    stack.accept.execute({
      token,
      sessionCaregiverId: INVITED_ID,
      sessionEmail: 'nuevo@example.com',
    }),
  );
  assert.equal(reused.code, 'INVITATION_NOT_USABLE');
  assert.equal(stack.invitations.claimCalls, 1, 'el 409 de la lectura previa no reclama');
});

// ─── RevokeCaregiverInvitation: S8/S16 ────────────────────────────────────

test('S16: revocar una pendiente fija revokedAt y la deja sin uso', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  const record = stack.invitations.byToken(token);
  assert.ok(record !== null);

  const later = new Date(NOW.getTime() + 5 * 60_000);
  stack.clock.now = later;
  await stack.revoke.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    invitationId: record.id,
  });

  const revoked = stack.invitations.byToken(token);
  assert.deepEqual(revoked?.revokedAt, later);
  assert.equal(revoked?.usedAt, null, 'revocar no es usar');
  const error = await captureError(() =>
    stack.accept.execute({
      token,
      sessionCaregiverId: INVITED_ID,
      sessionEmail: 'nuevo@example.com',
    }),
  );
  assert.equal(error.code, 'INVITATION_NOT_USABLE');
});

test('S16: sin vínculo con el perfil, revocar responde 404 SENIOR_NOT_FOUND', async () => {
  const stack = makeStack();
  const token = await inviteAndToken(stack, 'nuevo@example.com');
  const record = stack.invitations.byToken(token);
  assert.ok(record !== null);

  const error = await captureError(() =>
    stack.revoke.execute({
      seniorId: SENIOR_ID,
      caregiverId: STRANGER_ID,
      invitationId: record.id,
    }),
  );

  assert.equal(error.statusCode, 404);
  assert.equal(error.code, 'SENIOR_NOT_FOUND');
  assert.equal(error.message, SENIOR_NOT_FOUND_MESSAGE);
  assert.equal(stack.invitations.revokeCalls, 0);
  assert.equal(stack.invitations.byToken(token)?.revokedAt, null);
});

test('S16: una invitación inexistente, ya usada, ya revocada o vencida da 404 NOT_FOUND', async () => {
  const scenarios = ['inexistente', 'usada', 'revocada', 'vencida'] as const;
  for (const scenario of scenarios) {
    const stack = makeStack();
    const token = generateInvitationToken();
    const malformedInvitationId = 'no-es-un-object-id';
    const record = stack.invitations.seed({
      token,
      seniorId: SENIOR_ID,
      invitedBy: INVITER_ID,
      email: 'nuevo@example.com',
      createdAt: NOW,
      expiresAt:
        scenario === 'vencida' ? new Date(NOW.getTime() - 1) : new Date(NOW.getTime() + 60_000),
      usedAt: scenario === 'usada' ? NOW : null,
      revokedAt: scenario === 'revocada' ? NOW : null,
    });
    const invitationId =
      scenario === 'inexistente' ? '507f1f77bcf86cd7994390ff' : record.id;

    const error = await captureError(() =>
      stack.revoke.execute({ seniorId: SENIOR_ID, caregiverId: INVITER_ID, invitationId }),
    );
    assert.equal(error.statusCode, 404, `${scenario} debe ser 404`);
    assert.equal(error.code, 'NOT_FOUND', `${scenario} debe ser NOT_FOUND`);
    assert.equal(error.message, INVITATION_NOT_FOUND_MESSAGE);
    assert.equal(error.details, undefined);

    // Un id que no tiene forma de ObjectId tampoco puede llegar al driver.
    const malformed = await captureError(() =>
      stack.revoke.execute({
        seniorId: SENIOR_ID,
        caregiverId: INVITER_ID,
        invitationId: malformedInvitationId,
      }),
    );
    assert.equal(malformed.statusCode, 404);
    assert.equal(malformed.code, 'NOT_FOUND');
  }
});

// ─── AssignPrimaryCaregiver: S10/S20/S21 ──────────────────────────────────

test('S20/S21: asignar principal cambia una etiqueta, no un permiso', async () => {
  const stack = makeStack();
  const before = [...stack.seniors.links];

  const result = await stack.assign.execute({
    seniorId: SENIOR_ID,
    caregiverId: INVITER_ID,
    targetCaregiverId: OTHER_FAMILY_ID,
  });

  assert.deepEqual(result, { primaryCaregiverId: OTHER_FAMILY_ID });
  const target = stack.seniors.links.find((link) => link.caregiverId === OTHER_FAMILY_ID);
  const previous = stack.seniors.links.find((link) => link.caregiverId === INVITER_ID);
  assert.equal(target?.role, 'OWNER');
  assert.equal(previous?.role, 'FAMILY');
  // S21: ambos siguen ACTIVE, con los mismos hechos y el mismo acceso.
  assert.deepEqual(
    stack.seniors.links.map((link) => link.status),
    ['ACTIVE', 'ACTIVE'],
  );
  assert.equal(target?.createdAt.getTime(), before[1]?.createdAt.getTime());
  assert.equal(target?.invitedBy, INVITER_ID);
  assert.equal(canCaregiverAccessSenior(stack.seniors.links, INVITER_ID), true);
  assert.equal(canCaregiverAccessSenior(stack.seniors.links, OTHER_FAMILY_ID), true);
});

test('S11/S20: asignar principal responde 404 cuando el objetivo no es de la red', async () => {
  const stack = makeStack();

  // Un familiar sin vínculo con el perfil no puede asignar: 404 SENIOR_NOT_FOUND.
  const stranger = await captureError(() =>
    stack.assign.execute({
      seniorId: SENIOR_ID,
      caregiverId: STRANGER_ID,
      targetCaregiverId: OTHER_FAMILY_ID,
    }),
  );
  assert.equal(stranger.statusCode, 404);
  assert.equal(stranger.code, 'SENIOR_NOT_FOUND');
  assert.equal(stranger.message, SENIOR_NOT_FOUND_MESSAGE);

  // Un caregiverId sin vínculo activo con ese perfil: 404 NOT_FOUND, nunca 403.
  const unlinked = await captureError(() =>
    stack.assign.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      targetCaregiverId: UNLINKED_ID,
    }),
  );
  assert.equal(unlinked.statusCode, 404);
  assert.equal(unlinked.code, 'NOT_FOUND');
  assert.equal(unlinked.message, CAREGIVER_NOT_LINKED_MESSAGE);
  assert.equal(unlinked.details, undefined);

  // Un id que no tiene forma de ObjectId tampoco llega al driver.
  const malformed = await captureError(() =>
    stack.assign.execute({
      seniorId: SENIOR_ID,
      caregiverId: INVITER_ID,
      targetCaregiverId: 'no-es-un-id',
    }),
  );
  assert.equal(malformed.statusCode, 404);
  assert.equal(malformed.code, 'NOT_FOUND');

  // Ninguna de las tres tocó los roles.
  assert.deepEqual(
    stack.seniors.links.map((link: SeniorLinkRecord) => link.role),
    ['OWNER', 'FAMILY'],
  );
});
