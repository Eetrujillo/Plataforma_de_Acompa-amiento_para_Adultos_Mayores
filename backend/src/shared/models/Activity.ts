import { Schema, model } from 'mongoose';

/**
 * HU-013 — modelo de la colección `activities` (S13/S14).
 *
 * La actividad cuelga del perfil (`seniorId`), no del familiar: `createdBy` es
 * historia de quién la cargó y no una fuente de propiedad. Una actividad
 * cualquiera sobrevive a que su autor se desvincule (HU-012) y la siguen viendo
 * los demás vinculados.
 *
 * `scheduledAt` es el instante UTC ya resuelto y `timezone` el snapshot de la
 * zona del perfil con el que se resolvió: nunca se guarda el texto de la hora de
 * pared, porque obligaría a resolver la zona en cada lectura.
 *
 * `seniorId` y `createdBy` apuntan a la colección `users` (los perfiles son
 * documentos con `role: 'SENIOR'`). No llevan `ref`: ningún modelo del repo lo
 * usa porque no hay `populate` en el backend.
 *
 * HU-014/S17 — la repetición suma dos campos OPCIONALES: `seriesId`, compartido
 * por todas las ocurrencias que nacieron juntas, y `repeat`, la regla normalizada
 * (la misma unión discriminada del dominio). Un documento de HU-013 no los tiene
 * y se lee como `ONCE`: no hay migración ni backfill, y por eso ninguno de los
 * dos es `required` ni trae `default`.
 *
 * HU-016 — el retiro de una actividad es SUAVE: `deletedAt` y `deletedBy` marcan
 * la ocurrencia sin destruirla. Es lo único que hace cumplir la auditoría (S3):
 * el pasado del adulto mayor es historial, y un `deleteMany` no se reconstruye
 * después. Por eso los dos campos son OPCIONALES y sin `default`, y por eso
 * quien lea la rutina (HU-018) tiene que filtrar `deletedAt: null` — en Mongo ese
 * filtro también matchea los documentos que todavía no tienen el campo.
 */

/**
 * S17: la regla de la serie tal como se guarda. `_id: false` porque la regla es
 * un valor de la ocurrencia, no una entidad con identidad propia.
 */
const repeatSchema = new Schema(
  {
    /** S5: la misma enumeración cerrada del dominio (`ACTIVITY_REPEAT_TYPES`). */
    type: { type: String, required: true, enum: ['ONCE', 'DAILY', 'WEEKLY'] },
    /** S6: sólo en `WEEKLY`; `default: undefined` para que `DAILY` no gane `[]`. */
    daysOfWeek: { type: [Number], default: undefined },
    /** S8: fecha local inclusiva `YYYY-MM-DD`; la valida el dominio. */
    endsAt: { type: String },
    /** S8: entero 1..366; el techo defensivo vive también acá. */
    maxOccurrences: { type: Number, min: 1, max: 366 },
  },
  { _id: false },
);

const activitySchema = new Schema(
  {
    /** El perfil al que pertenece la actividad. */
    seniorId: { type: Schema.Types.ObjectId, required: true },
    /** S9: ya normalizado por `createActivity`. */
    title: { type: String, required: true },
    /** S7: instante UTC, tipo `Date`, nunca texto. */
    scheduledAt: { type: Date, required: true },
    /** S7: snapshot IANA del perfil al crear; no se recalcula. */
    timezone: { type: String, required: true },
    /**
     * S13: enumeración cerrada, la misma del dominio (`ACTIVITY_STATUSES`).
     * Se repite literal porque `shared/models` no importa slices; el pin de
     * persistencia compara las dos listas para que no se separen.
     */
    status: {
      type: String,
      required: true,
      enum: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'],
      default: 'PENDING_APPROVAL',
    },
    /** S14: familiar de la sesión que la cargó. */
    createdBy: { type: Schema.Types.ObjectId, required: true },
    /** S17: la serie a la que pertenece la ocurrencia; opcional, sin default. */
    seriesId: { type: Schema.Types.ObjectId },
    /** S17: la regla normalizada de la serie; opcional, sin default. */
    repeat: { type: repeatSchema },
    /**
     * HU-016/S5: el instante del retiro, fijado por el reloj del servidor. Suele
     * ser el mismo que el `updatedAt` de esa escritura, pero es un dato propio:
     * dice CUÁNDO salió de la rutina, y `updatedAt` cambia por cualquier motivo.
     */
    deletedAt: { type: Date },
    /** HU-016/S5: la sesión que retiró, nunca el cuerpo del pedido. */
    deletedBy: { type: Schema.Types.ObjectId },
    /**
     * HU-017/S9: la sesión que decidió y el instante en que lo hizo. Los dos
     * OPCIONALES y sin `default`: una ocurrencia por aprobar no tiene decisión
     * que registrar, y el documento de HU-013/014/015/016 sigue siendo válido sin
     * ellos (no hay migración ni backfill). `status` es la fuente de verdad del
     * estado; estos dos son su auditoría.
     */
    approvedBy: { type: Schema.Types.ObjectId },
    approvedAt: { type: Date },
    /**
     * HU-019/S1: la marca de cumplimiento, escrita por el reloj del servidor
     * cuando el adulto mayor confirma la ocurrencia, y borrada cuando deshace
     * (S2). OPCIONAL y sin `default`: los documentos de HU-013 a HU-017 siguen
     * siendo válidos sin ella, y `status` no la acompaña —aprobar es lo único
     * que transita el estado—, así que una ocurrencia `APPROVED` puede no estar
     * cumplida y una reabierta puede conservarla (S11).
     */
    completedAt: { type: Date },
  },
  { timestamps: true, collection: 'activities' },
);

// S14: la consulta de la rutina de HU-018 — las actividades de un perfil
// ordenadas por hora. Sin este índice, cada rutina escanearía la colección.
activitySchema.index({ seniorId: 1, scheduledAt: 1 });

// HU-017/S14: el índice de la RUTINA. La consulta filtra perfil + estado
// (`APPROVED`) y acota por `scheduledAt`, así que el índice por perfil solo la
// dejaría leer todas las ocurrencias para descartar la mayoría. La de HU-018
// —la agenda del día en el panel del cuidador— hace el mismo filtro, así que lo
// comparte. El de arriba sigue sirviendo al resto (el listado por perfil y el
// aislamiento de la serie), por eso no se reemplaza.
activitySchema.index({ seniorId: 1, status: 1, scheduledAt: 1 });

// S17: «todas las ocurrencias de esta serie, en orden» — lo que HU-015 y HU-016
// van a pedir. El índice por perfil sigue sirviendo la agenda del día.
activitySchema.index({ seriesId: 1, scheduledAt: 1 });

export const ActivityModel = model('Activity', activitySchema);
