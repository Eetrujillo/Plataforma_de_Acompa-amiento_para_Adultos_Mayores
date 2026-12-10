import { Schema, model } from 'mongoose';

/**
 * HU-027/S2 — modelo de la colección `locationpoints`.
 *
 * Un punto de seguimiento NO es una alerta ni una nota: es historia GPS del
 * perfil — una medición que el teléfono del adulto mayor manda cada
 * HU-012/C1 y que se purga a los 30 días de su captura (S5, D1) — así que
 * vive en COLECCIÓN propia y en su propio slice (`modules/location/`). Es la
 * misma decisión de colección propia de la bitácora (HU-021), las
 * invitaciones (HU-011), los tokens de vinculación (HU-008) y las alertas
 * (HU-024). NUNCA guarda el token del dispositivo ni ningún dato de sesión.
 *
 * `capturedAt` es la hora de la medición (del CLIENTE, la misma forma y
 * ventana del validador compartido de S1) y `recordedAt` la de la llegada al
 * servidor (del reloj del caso de uso). La pareja es la de la alerta SOS:
 * la diferencia entre las dos deja ver cuánto tardó en llegar el punto.
 *
 * SIN `timestamps` de Mongoose: `capturedAt` es del cliente y `recordedAt`
 * del reloj del caso de uso — el adaptador los escribe explícitos (S3), y
 * ningún sello del motor se cuela.
 */
const locationPointSchema = new Schema(
  {
    /** S2: el perfil al que pertenece el punto. */
    seniorId: { type: Schema.Types.ObjectId, required: true },
    /** S2: la latitud del GPS, del validador compartido (S1). */
    lat: { type: Number, required: true },
    /** S2: la longitud del GPS, del validador compartido (S1). */
    lng: { type: Number, required: true },
    /** S2: la precisión, opcional (S1: 0–10000 m; sólo si el cliente la mandó). */
    accuracy: { type: Number, required: false },
    /** S2: el instante de la medición, del cliente — es la fecha de la RETENCIÓN (S5). */
    capturedAt: { type: Date, required: true },
    /** S2: la llegada al servidor, del reloj inyectado; jamás la elige el cliente. */
    recordedAt: { type: Date, required: true },
  },
  // `timestamps: true` es a propósito que NO: el `capturedAt` es del cliente
  // y el `recordedAt` del reloj del dominio, y un `updatedAt` inventado
  // sugeriría que el punto se actualiza cuando el rastreo es AGREGAR (S3).
  { timestamps: false, collection: 'locationpoints' },
);

// Índice de la LECTURA del perfil (S2): los puntos de un perfil, los más
// recientes primero. Sin este índice, el mapa del perfil escanearía la
// colección entera.
locationPointSchema.index({ seniorId: 1, capturedAt: -1 });

// Índice de la PURGA por fecha de captura (S5): el corte es `capturedAt <
// now - 30 días`, sobre TODA la colección. Sin este índice, cada pasada del
// job sería un escaneo completo.
locationPointSchema.index({ capturedAt: 1 });

export const LocationPointModel = model('LocationPoint', locationPointSchema);
