import { Schema, model } from 'mongoose';

/**
 * T1/S3 — modelo NetworkToken: el token del QR **personal** del familiar para
 * su red de cuidadores. Colección PROPIA, separada de `pairing_tokens`: es otra
 * credencial con otras reglas de canje y nunca reusa el QR del adulto mayor
 * (L11 del backlog, S3 del rol cuidador). A la base sólo llega el sha256 del
 * token; `usedAt` significa "canjeado" y `invalidatedAt`, "reemplazado" por una
 * emisión posterior — hechos distintos, como en `pairing_tokens`.
 */
const networkTokenSchema = new Schema(
  {
    /** La cuenta del familiar dueño del QR: el token pertenece a la CUENTA, no a un perfil. */
    familiarId: { type: Schema.Types.ObjectId, required: true },
    /** sha256(token) en hex; índice único: el canje busca por él. */
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    invalidatedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'network_tokens' },
);

// El canje consulta por el hash en la base; que un hash se repita no tiene
// modelo posible, igual que en PasswordResetToken y PairingToken.
networkTokenSchema.index({ tokenHash: 1 }, { unique: true });
// La emisión invalida por `familiarId` con los dos flags en `null`: sin este
// índice esa escritura recorre la colección entera.
networkTokenSchema.index({ familiarId: 1, usedAt: 1, invalidatedAt: 1 });

export const NetworkTokenModel = model('NetworkToken', networkTokenSchema);
