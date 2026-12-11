import { Schema, model } from 'mongoose';

/**
 * T1/S3 — modelo CaregiverNetworkLink: el vínculo cuidador↔familiar de la
 * «Lista de Cuidadores Vinculados». Colección PROPIA, separada de
 * `seniorlinks` (que es el vínculo del adulto mayor con sus familiares, otra
 * cosa). Estar en esta lista NO da acceso a ningún adulto mayor (S3/S8): eso
 * llega con la asignación de T2.
 *
 * Desvincular es desactivar, nunca borrar (S9, el mismo criterio de
 * `seniorlinks`): el documento queda `REMOVED` con su historia. El índice único
 * es PARCIAL —sólo alcanza a los `ACTIVE`—, así que un par desvinculado puede
 * volverse a vincular con un documento nuevo sin perder la historia del
 * anterior.
 */
const caregiverNetworkLinkSchema = new Schema(
  {
    familiarId: { type: Schema.Types.ObjectId, required: true },
    caregiverId: { type: Schema.Types.ObjectId, required: true },
    /** Sólo un vínculo activo autoriza (a aparecer en la lista); quitar desactiva. */
    status: { type: String, required: true, default: 'ACTIVE', enum: ['ACTIVE', 'REMOVED'] },
    /** Fecha del vínculo, explícita: el dominio decide el instante. */
    linkedAt: { type: Date, required: true, default: () => new Date() },
    /** Instante de la desvinculación; `null` mientras el vínculo está activo. */
    removedAt: { type: Date, default: null },
  },
  { collection: 'caregiverlinks' },
);

// Un solo vínculo ACTIVO por par. El filtro parcial deja fuera los REMOVED,
// que conservan la historia y permiten la re-vinculación (S9).
caregiverNetworkLinkSchema.index(
  { familiarId: 1, caregiverId: 1 },
  { unique: true, partialFilterExpression: { status: 'ACTIVE' } },
);
// La consulta de la lista del cuidador: todos los familiares activos.
caregiverNetworkLinkSchema.index({ caregiverId: 1, status: 1 });
// La consulta de la lista del familiar y de la desvinculación.
caregiverNetworkLinkSchema.index({ familiarId: 1, status: 1 });

export const CaregiverNetworkLinkModel = model(
  'CaregiverNetworkLink',
  caregiverNetworkLinkSchema,
);
