import { Schema, model } from 'mongoose';

/**
 * HU-021 — modelo de la colección `logentries` (S1/S2/S6).
 *
 * La nota cuelga del perfil (`seniorId`), no del familiar: `createdBy` es
 * historia de quién la escribió, no propiedad. Una bitácora crece sin límite,
 * por eso vive en COLECCIÓN PROPIA y no embebida en el documento del perfil,
 * que se lee entero en cada panel (S1).
 *
 * `date` es el día LOCAL al que se asocia la nota, guardado como TEXTO
 * `YYYY-MM-DD` (S6): el día local es la unidad de la bitácora y es lo que
 * HU-022 va a leer. `timezone` es el snapshot de la zona del perfil al crear,
 * para que el día siga siendo interpretable si el perfil cambia de zona.
 *
 * `seniorId` y `createdBy` apuntan a la colección `users` (los perfiles son
 * documentos con `role: 'SENIOR'`). No llevan `ref`: ningún modelo del repo lo
 * usa porque no hay `populate` en el backend.
 *
 * SIN `timestamps` de Mongoose: el `createdAt` lo fija el reloj del caso de uso
 * y lo escribe el adaptador explícito (S3) — un pedido no puede crear la nota y
 * sellarla con dos relojes—, y una nota no se edita ni se retira (S7), así que
 * no hay `updatedAt` que sostener.
 */
const logEntrySchema = new Schema(
  {
    /** El perfil al que pertenece la nota. */
    seniorId: { type: Schema.Types.ObjectId, required: true },
    /** S6: el día local como TEXTO `YYYY-MM-DD`; la valida el caso de uso. */
    date: { type: String, required: true },
    /** S6: snapshot IANA del perfil al crear; no se recalcula. */
    timezone: { type: String, required: true },
    /** S4: ya normalizado por `createLogEntry` (1..1000 puntos de código). */
    content: { type: String, required: true },
    /** S3: familiar de la sesión que la escribió. */
    createdBy: { type: Schema.Types.ObjectId, required: true },
    /** S3: instante UTC fijado por el reloj inyectado, nunca por Mongoose. */
    createdAt: { type: Date, required: true },
  },
  // `timestamps: true` es a propósito que NO: el sello es del reloj del dominio
  // y la nota es inmutable (S7): no hay actualización que sellar.
  { timestamps: false, collection: 'logentries' },
);

// S6: la lectura del día de HU-022 pregunta perfil + día y ordena por createdAt
// (el orden en que el familiar escribió). Sin este índice, cada lectura del día
// escanearía la colección, y una bitácora crece sin límite.
logEntrySchema.index({ seniorId: 1, date: 1, createdAt: 1 });

export const LogEntryModel = model('LogEntry', logEntrySchema);
