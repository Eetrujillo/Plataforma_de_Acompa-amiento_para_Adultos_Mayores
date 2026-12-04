import { Schema, model } from 'mongoose';

/** Ficha médica del adulto mayor: subdocumento del perfil (HU-007). */
const emergencyContactSchema = new Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
  },
  { _id: false },
);

/**
 * HU-027/S4 — el consentimiento de ubicación del adulto mayor: subdocumento
 * OPCIONAL (`_id: false`, sin `required`, sin default). Ausente o con los
 * dos campos nulos es lo mismo: **nunca otorgado** — el campo no se inventa
 * al crear la cuenta, porque la evidencia de Ley 1581 se fija sólo cuando
 * el caso de uso escribe el acto (otorgamiento o revocación).
 */
const locationConsentSchema = new Schema(
  { grantedAt: { type: Date }, revokedAt: { type: Date } },
  { _id: false },
);

/**
 * HU-028/S1/S2 — el latido del dispositivo vinculado, subdocumento del perfil
 * (`_id: false`). Los dos campos nulos o el subdocumento ausente es lo mismo
 * que «sin latido»: el perfil nunca fue vinculado o el dispositivo nunca
 * reportó — el detector no lo lista (un `lastSeenAt` ausente no es silencio).
 * NO lleva default: la clave queda AUSENTE hasta que un latido escriba, igual
 * que `locationConsent`.
 */
const deviceHeartbeatSchema = new Schema(
  { lastSeenAt: { type: Date }, silenceNotifiedAt: { type: Date } },
  { _id: false },
);

/**
 * Modelo User. Espeja la referencia de datos de `backend/prisma/schema.prisma`
 * (Prisma queda descartado; este modelo es la traducción a Mongoose).
 */
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true },
    /** Solo hash bcrypt; el texto plano jamás llega a la base. */
    passwordHash: { type: String, default: null },
    fullName: { type: String, required: true },
    role: { type: String, required: true, enum: ['CAREGIVER', 'SENIOR'] },
    phone: { type: String, default: null },
    emailVerifiedAt: { type: Date, default: null },
    // HU-002: token de verificación. Sólo el SHA-256 (S6); `select: false` para
    // que ninguna consulta lo traiga por descuido. Un token vigente por cuenta:
    // el reenvío pisa el anterior (D3).
    verificationTokenHash: { type: String, default: null, select: false },
    verificationTokenExpiresAt: { type: Date, default: null, select: false },
    // HU-003: bloqueo persistido. Nullable a propósito: sin intentos fallidos o sin
    // bloqueo activo, el campo queda en null.
    failedLoginAttempts: { type: Number, default: null },
    lockedUntil: { type: Date, default: null },
    // HU-004: versión de sesión; null se lee como 0.
    sessionVersion: { type: Number, default: null },
    // HU-009: bloqueo del canje del QR. Con la misma forma del bloqueo de
    // login (HU-003, D8): contador y fecha sobre el propio documento, nullable
    // a propósito — sin intentos fallidos o sin bloqueo activo queda en null.
    redeemFailedAttempts: { type: Number, default: null },
    redeemLockedUntil: { type: Date, default: null },
    // HU-005/HU-007: el perfil senior. No hay `caregiverId` ni `pinHash`: la
    // propiedad vive en la colección `seniorlinks` (D1) y el PIN se retiró del
    // alcance (L3 del backlog). `linkStatus` solo pasa a LINKED al canjear el QR.
    timezone: { type: String, default: 'America/Bogota' },
    linkStatus: { type: String, default: 'PENDING', enum: ['PENDING', 'LINKED'] },
    bloodType: { type: String, default: null },
    allergies: { type: [String], default: [] },
    conditions: { type: [String], default: [] },
    medications: { type: [String], default: [] },
    emergencyContact: { type: emergencyContactSchema, default: null },
    // HU-027/S4: los dos instantes del consentimiento de ubicación. Puede
    // quedar `grantedAt` no-nulo con `revokedAt` no-nulo (revocado): el
    // momento del consentimiento es historia y la escritura lo conserva.
    // Sin default: la clave queda AUSENTE hasta que el caso de uso escriba un acto
    // (S4); `null`/ausente es «nunca otorgado».
    locationConsent: locationConsentSchema,
    // HU-028/S1/S2: el latido del dispositivo vinculado. Escrito por los
    // casos de uso que reciben actividad del teléfono (ubicación y SOS);
    // INVISIBLE para el HTTP (S6): los mapeos de proyección no lo leen.
    deviceHeartbeat: deviceHeartbeatSchema,
    // Ley 1581: evidencia de consentimiento, fijada por el servidor al crear la cuenta.
    acceptedTermsAt: { type: Date, default: null },
    termsVersion: { type: String, default: null },
    ipAddress: { type: String, default: null },
  },
  { timestamps: true, collection: 'users' },
);

// C4: `verify-email` es un endpoint público y busca por el hash — sin índice
// cada intento de canje escanearía la colección completa.
userSchema.index({ verificationTokenHash: 1 });

export const UserModel = model('User', userSchema);
