import { Schema, model } from 'mongoose';

/**
 * Modelo CaregiverInvitation (HU-011). Colección propia y separada del vínculo:
 * la invitación es una credencial pendiente, no un vínculo. A la base sólo llega
 * el sha256 del token (S2); `usedAt` y `revokedAt` son hechos distintos y se
 * guardan distinto, aunque la aceptación los colapse en la misma respuesta (S6).
 */
const caregiverInvitationSchema = new Schema(
  {
    /** Perfil al que se suma el invitado. */
    seniorId: { type: Schema.Types.ObjectId, required: true },
    /** Familiar que invitó (de la sesión, nunca del cuerpo del pedido). */
    invitedBy: { type: Schema.Types.ObjectId, required: true },
    /** Correo normalizado del invitado: ata la invitación a una cuenta (S5). */
    email: { type: String, required: true },
    /** sha256(token) en hex; la aceptación busca por él. */
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'caregiverinvitations' },
);

// S2: un hash repetido no tiene modelo posible.
caregiverInvitationSchema.index({ tokenHash: 1 }, { unique: true });
// Emitir revoca la pendiente del mismo par `(seniorId, email)` y el listado lee
// por `seniorId`: el prefijo sirve a las dos consultas calientes.
caregiverInvitationSchema.index({ seniorId: 1, email: 1, usedAt: 1, revokedAt: 1 });
// S23: un solo token vivo por par, garantizado por la BASE y no por el barrido
// previo (advisory R3-001). Dos emisiones simultáneas del mismo correo pueden
// no ver ninguna fila pendiente y crear dos tokens; con este índice parcial la
// segunda pierde contra el duplicado y el adaptador la reintenta revocando a la
// que ganó. Las revocadas y usadas quedan fuera del índice para poder guardar
// el historial de S2.
caregiverInvitationSchema.index(
  { seniorId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { usedAt: { $eq: null }, revokedAt: { $eq: null } },
  },
);

export const CaregiverInvitationModel = model('CaregiverInvitation', caregiverInvitationSchema);
