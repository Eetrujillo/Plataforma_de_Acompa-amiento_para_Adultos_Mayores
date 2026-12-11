import { Schema, model } from 'mongoose';

/**
 * T2/S4 — modelo CaregiverAssignment: la asignación explícita de un cuidador
 * de la red T1 a UN perfil de adulto mayor. Colección `caregiverassignments`,
 * propia del slice network: la red del cuidador vive acá (el vínculo
 * cuidador↔familiar en `caregiverlinks`, T1) y la asignación es su segunda
 * pieza.
 *
 * Estar en la lista de cuidadores vinculados NO da acceso a ningún perfil
 * (S3/S8); la asignación sí, y es explícita y por adulto mayor (S4).
 *
 * Desasignar es desactivar, nunca borrar (S5, el mismo criterio de
 * `seniorlinks` y de `caregiverlinks`): el documento queda `REMOVED` con su
 * historia, y el par puede volver a asignarse con un documento nuevo. El
 * índice único es PARCIAL —sólo alcanza a las `ACTIVE`—, que es quien hace
 * que el alta condicional no acepte una segunda asignación activa del mismo
 * par y que la idempotencia no necesite transacción.
 *
 * La confianza (S6) es una propiedad booleana de la asignación — por
 * (cuidador × adulto mayor), no una etiqueta global — y `assignedBy` guarda
 * el familiar que la hizo: es la clave de la caída de S9 (desvincular de la
 * red de UN familiar no toca las asignaciones de otros).
 */
const caregiverAssignmentSchema = new Schema(
  {
    /** El perfil al que se asigna el cuidador. */
    seniorId: { type: Schema.Types.ObjectId, required: true },
    /** El cuidador asignado (cuenta `CAREGIVER`). */
    caregiverId: { type: Schema.Types.ObjectId, required: true },
    /** El familiar que asignó: sale de la sesión, nunca del cuerpo (S4). */
    assignedBy: { type: Schema.Types.ObjectId, required: true },
    /** S6: el interruptor de confianza de ESTA asignación; nace apagado. */
    trusted: { type: Boolean, required: true, default: false },
    /** Sólo una asignación activa autoriza; desasignar desactiva (S5). */
    status: { type: String, required: true, default: 'ACTIVE', enum: ['ACTIVE', 'REMOVED'] },
    /** Fecha de la asignación, explícita: el dominio decide el instante. */
    assignedAt: { type: Date, required: true, default: () => new Date() },
    /** Instante de la desasignación; `null` mientras la asignación está activa. */
    removedAt: { type: Date, default: null },
  },
  { collection: 'caregiverassignments' },
);

// Una sola asignación ACTIVA por par (perfil, cuidador). El filtro parcial
// deja fuera las REMOVED, que conservan la historia y permiten reasignar (S5).
caregiverAssignmentSchema.index(
  { seniorId: 1, caregiverId: 1 },
  { unique: true, partialFilterExpression: { status: 'ACTIVE' } },
);
// El Espacio Cuidador del cuidador y la caída de S9.
caregiverAssignmentSchema.index({ caregiverId: 1, status: 1 });
// La lectura de administración del perfil y la audiencia realtime del SOS.
caregiverAssignmentSchema.index({ seniorId: 1, status: 1 });

export const CaregiverAssignmentModel = model(
  'CaregiverAssignment',
  caregiverAssignmentSchema,
);
