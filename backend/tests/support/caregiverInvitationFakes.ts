/**
 * HU-011 / T4 — dobles del flujo de invitación de otro familiar: el puerto de
 * persistencia de la invitación en memoria (con la semántica exacta del
 * adaptador Mongoose: emitir revoca la pendiente del mismo par, reclamar y
 * revocar son escrituras condicionales) y un remitente de correo que acumula
 * los tres tipos de mensaje por separado.
 */
import { randomUUID } from 'node:crypto';

import { hashInvitationToken } from '../../src/modules/seniors/domain/caregiverInvitation.ts';
import type {
  CaregiverInvitationRecord,
  CaregiverInvitationRepositoryPort,
  IssueInvitationInput,
  PendingInvitationSummary,
} from '../../src/modules/seniors/application/CaregiverInvitationRepositoryPort.ts';
import type {
  CaregiverInvitationEmailMessage,
  EmailDeliveryResult,
  EmailSenderPort,
  PasswordResetEmailMessage,
  VerificationEmailMessage,
} from '../../src/modules/auth/application/EmailSenderPort.ts';

/** Id con la forma de los ObjectId de Mongo: 24 hexadecimales. */
function fakeObjectIdHex(): string {
  return randomUUID().replace(/-/g, '').slice(0, 24);
}

/** Una invitación sembrada a mano: el token en claro sólo existe en el test. */
export interface SeedInvitationInput {
  readonly token: string;
  readonly seniorId: string;
  readonly invitedBy: string;
  readonly email: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly usedAt?: Date | null;
  readonly revokedAt?: Date | null;
}

/**
 * Doble en memoria del puerto de la invitación. Cada método espeja la
 * condición del adaptador real (S16/S22/S23), así el caso de uso se prueba sin
 * Mongo: emitir revoca la pendiente del mismo `(seniorId, email)` antes de
 * crear; reclamar y revocar exigen `usedAt: null`, `revokedAt: null` y
 * `expiresAt > now`, y el que pierde recibe `null` sin escribir nada.
 */
export class InMemoryCaregiverInvitationRepository
  implements CaregiverInvitationRepositoryPort
{
  /** tokenHash → registro, como el índice único del modelo. */
  readonly invitations = new Map<string, CaregiverInvitationRecord>();
  /** Los comandos recibidos por `issueInvitation`, en orden: el test los pina. */
  readonly issued: IssueInvitationInput[] = [];
  issueCalls = 0;
  findCalls = 0;
  claimCalls = 0;
  revokeCalls = 0;
  listCalls = 0;
  /** Falla la emisión desde la persistencia (S22: el caso de uso no la tapa). */
  issueError: Error | null = null;
  /** Simula la carrera perdida del reclamo sin tocar el registro. */
  claimReturnsNull = false;

  async issueInvitation(input: IssueInvitationInput): Promise<CaregiverInvitationRecord> {
    this.issueCalls += 1;
    this.issued.push(input);
    if (this.issueError !== null) throw this.issueError;
    // S23: primero se revoca la pendiente del mismo par, después se crea.
    for (const [hash, record] of this.invitations) {
      if (record.seniorId !== input.seniorId || record.email !== input.email) continue;
      if (record.usedAt !== null || record.revokedAt !== null) continue;
      this.invitations.set(hash, { ...record, revokedAt: new Date(input.now.getTime()) });
    }
    const record: CaregiverInvitationRecord = {
      id: fakeObjectIdHex(),
      seniorId: input.seniorId,
      invitedBy: input.invitedBy,
      email: input.email,
      expiresAt: new Date(input.expiresAt.getTime()),
      usedAt: null,
      revokedAt: null,
      createdAt: new Date(input.now.getTime()),
    };
    this.invitations.set(input.tokenHash, record);
    return record;
  }

  async findByTokenHash(tokenHash: string): Promise<CaregiverInvitationRecord | null> {
    this.findCalls += 1;
    return this.invitations.get(tokenHash) ?? null;
  }

  async claimInvitation(
    tokenHash: string,
    now: Date,
  ): Promise<CaregiverInvitationRecord | null> {
    this.claimCalls += 1;
    if (this.claimReturnsNull) return null;
    const record = this.invitations.get(tokenHash);
    if (record === undefined) return null;
    if (record.usedAt !== null || record.revokedAt !== null) return null;
    if (record.expiresAt.getTime() <= now.getTime()) return null;
    const claimed: CaregiverInvitationRecord = { ...record, usedAt: new Date(now.getTime()) };
    this.invitations.set(tokenHash, claimed);
    return claimed;
  }

  async revokeInvitation(
    seniorId: string,
    invitationId: string,
    now: Date,
  ): Promise<CaregiverInvitationRecord | null> {
    this.revokeCalls += 1;
    for (const [hash, record] of this.invitations) {
      if (record.id !== invitationId || record.seniorId !== seniorId) continue;
      if (record.usedAt !== null || record.revokedAt !== null) return null;
      if (record.expiresAt.getTime() <= now.getTime()) return null;
      const revoked: CaregiverInvitationRecord = {
        ...record,
        revokedAt: new Date(now.getTime()),
      };
      this.invitations.set(hash, revoked);
      return revoked;
    }
    return null;
  }

  async listPendingInvitations(
    seniorId: string,
    now: Date,
  ): Promise<PendingInvitationSummary[]> {
    this.listCalls += 1;
    return [...this.invitations.values()]
      .filter(
        (record) =>
          record.seniorId === seniorId &&
          record.usedAt === null &&
          record.revokedAt === null &&
          record.expiresAt.getTime() > now.getTime(),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((record) => ({
        id: record.id,
        email: record.email,
        invitedBy: record.invitedBy,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
      }));
  }

  // ─── Utilidades del test ─────────────────────────────────────────────────

  /** Siembra una invitación con las fechas que el caso exige (vencida, usada…). */
  seed(input: SeedInvitationInput): CaregiverInvitationRecord {
    const record: CaregiverInvitationRecord = {
      id: fakeObjectIdHex(),
      seniorId: input.seniorId,
      invitedBy: input.invitedBy,
      email: input.email,
      expiresAt: new Date(input.expiresAt.getTime()),
      usedAt: input.usedAt === undefined || input.usedAt === null ? null : new Date(input.usedAt.getTime()),
      revokedAt:
        input.revokedAt === undefined || input.revokedAt === null
          ? null
          : new Date(input.revokedAt.getTime()),
      createdAt: new Date(input.createdAt.getTime()),
    };
    this.invitations.set(hashInvitationToken(input.token), record);
    return record;
  }

  /** El registro del token en claro que el test recibió por el correo. */
  byToken(token: string): CaregiverInvitationRecord | null {
    return this.invitations.get(hashInvitationToken(token)) ?? null;
  }

  all(): CaregiverInvitationRecord[] {
    return [...this.invitations.values()];
  }
}

/**
 * Remitente de correo del flujo: acumula los tres tipos por separado, así el
 * test pina que la invitación usa su método propio (`email-adapter` regla 5) y
 * nunca `sendVerificationEmail`.
 */
export class RecordingInvitationEmailSender implements EmailSenderPort {
  readonly invitations: CaregiverInvitationEmailMessage[] = [];
  readonly verifications: VerificationEmailMessage[] = [];
  readonly passwordResets: PasswordResetEmailMessage[] = [];
  /** `delivered: false` (S: la invitación ya quedó creada y el pedido responde 500). */
  failInvitations = false;
  /** Excepción del transporte (mismo desenlace: 500, falla cerrado). */
  explodeInvitations = false;

  async sendCaregiverInvitationEmail(
    message: CaregiverInvitationEmailMessage,
  ): Promise<EmailDeliveryResult> {
    if (this.explodeInvitations) throw new Error('el transporte de correo no responde');
    if (this.failInvitations) return { delivered: false, channel: 'smtp' };
    this.invitations.push(message);
    return { delivered: true, channel: 'smtp' };
  }

  async sendVerificationEmail(
    message: VerificationEmailMessage,
  ): Promise<EmailDeliveryResult> {
    this.verifications.push(message);
    return { delivered: true, channel: 'smtp' };
  }

  async sendPasswordResetEmail(
    message: PasswordResetEmailMessage,
  ): Promise<EmailDeliveryResult> {
    this.passwordResets.push(message);
    return { delivered: true, channel: 'smtp' };
  }
}
