import { Schema, model } from 'mongoose';

/**
 * HU-024 — modelo de la colección `sosalerts` (S1).
 *
 * Una alerta SOS no es una actividad ni una nota: tiene su propio ciclo (activa
 * hasta que un familiar la atiende) y su propia lectura, así que vive en
 * COLECCIÓN propia y en su propio slice (`modules/sos/`). Es la misma decisión
 * de colección propia de la bitácora (HU-021), las invitaciones (HU-011) y los
 * tokens de vinculación (HU-008).
 *
 * `status` nace `ACTIVE` y esta HU no lo mueve de ahí: la transición a una
 * alerta atendida es HU-026, y el esquema no pre-decide esa enumeración — el
 * valor lo escribe quien la define. `activatedAt` es el instante del toque (lo
 * manda el cliente, S3) y `reportedAt` el de la llegada al servidor (siempre
 * del reloj del caso de uso).
 *
 * `attendedBy` / `attendedAt` existen como campos OPCIONALES de HU-026: el
 * esquema los declara para que la migración no tenga que tocar la colección
 * otra vez, pero esta HU nunca los escribe (S6: salen en el JSON sólo cuando
 * existan).
 *
 * `location` (HU-027/S1) es el subtreamen OPCIONAL de las coordenadas del
 * toque: subtreamen sin `_id` y sin `required` — C3: la alerta nace SIN
 * coordenadas cuando el GPS falla o vence el tiempo, y la clave no existe en
 * el documento. Se escribe UNA sola vez, por el pedido de la CREACIÓN (D2):
 * el reenvío que mueve la hora no la reescribe.
 *
 * `seniorId`, `attendedBy` y `attendedAt` apuntan a la colección `users`
 * (los perfiles son documentos con `role: 'SENIOR'`). No llevan `ref`: ningún
 * modelo del repo lo usa porque no hay `populate` en el backend.
 *
 * SIN `timestamps` de Mongoose: `reportedAt` y `activatedAt` los fija el reloj
 * del caso de uso y los escribe el adaptador explícito (S3), y los campos
 * attendidos tampoco llegan todavía.
 */
const sosAlertSchema = new Schema(
  {
    /** S1: el perfil al que pertenece la emergencia. */
    seniorId: { type: Schema.Types.ObjectId, required: true },
    /** S1: nace `ACTIVE`; la transición a atendida la escribe HU-026. */
    status: { type: String, required: true },
    /** S3: el instante del toque que el cliente conservó (o el reloj, sin él). */
    activatedAt: { type: Date, required: true },
    /** S3: la llegada al servidor, del reloj inyectado; jamás la elige el cliente. */
    reportedAt: { type: Date, required: true },
    /** HU-026: quién la atendió. Opcional; esta HU nunca la escribe. */
    attendedBy: { type: Schema.Types.ObjectId, required: false },
    /** HU-026: cuándo la atendió. Opcional; esta HU nunca la escribe. */
    attendedAt: { type: Date, required: false },
    /**
     * HU-027/S1: las coordenadas del toque, OPCIONALES y con snowflake
     * `_id: false` — el subtreamen no es un documento aparte: no lleva
     * `required` ni default, C3 deja la clave ausente y D2 la congela al
     * crear.
     */
    location: new Schema(
      {
        lat: { type: Number, required: true },
        lng: { type: Number, required: true },
        /** S1: opcional, 0–10000 m; sólo si el cliente la mandó. */
        accuracy: { type: Number, required: false },
        capturedAt: { type: Date, required: true },
      },
      { _id: false },
    ),
  },
  // `timestamps: true` es a propósito que NO: los sellos son del reloj del
  // dominio y los campos attendidos pasan por la escritura condicional de HU-026.
  { timestamps: false, collection: 'sosalerts' },
);

// S5: la consulta de la alerta abierta del perfil es perfil + estado, ordenada
// por la hora de activación DESC — la más reciente primero. Sin este índice,
// cada `GET …/sos` escanearía la colección.
sosAlertSchema.index({ seniorId: 1, status: 1, activatedAt: -1 });

// S4: **una sola alerta `ACTIVE` por perfil**, garantizado por el motor. Sin
// este índice, dos primeras pulsaciones simultáneas insertan dos filas ACTIVAS,
// `findOpen` devuelve una y la otra queda invisible.
sosAlertSchema.index(
  { seniorId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'ACTIVE' } },
);

export const SosAlertModel = model('SosAlert', sosAlertSchema);
