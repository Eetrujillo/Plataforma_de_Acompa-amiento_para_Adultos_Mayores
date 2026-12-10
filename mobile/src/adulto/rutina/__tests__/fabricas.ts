import type { Actividad, RespuestaRutina } from '../dominio/Actividad';

/**
 * Fábrica de la prueba: una ocurrencia válida del contrato, con overrides
 * puntuales. Los títulos son frases cortas en español (RG-1, RG-2).
 */
export function actividadRutina(parcial: Partial<Actividad> = {}): Actividad {
  return {
    id: 'act-1',
    seniorId: 'senior-1',
    title: 'Caminar 20 min',
    scheduledAt: '2024-03-15T15:00:00.000Z',
    timezone: 'America/Bogota',
    status: 'APPROVED',
    createdBy: 'familiar-1',
    createdAt: '2024-03-14T05:00:00.000Z',
    updatedAt: '2024-03-14T05:00:00.000Z',
    ...parcial,
  };
}

/** Un sobre completo del contrato, listo para guardar o devolver. */
export function sobreRutina(
  actividades: Actividad[] = [],
  date = '2024-03-15',
): RespuestaRutina {
  return { date, activities: actividades };
}

/** Forma estable de un estado, para que los fallos se lean. */
export function formaDeEstado(estado: unknown): object {
  const actual = estado as {
    tipo: string;
    dia?: string;
    desactualizada?: boolean;
    actividades?: Actividad[];
  };
  if (actual.tipo === 'lista') {
    return {
      tipo: actual.tipo,
      dia: actual.dia,
      desactualizada: actual.desactualizada,
      orden: actual.actividades?.map(a => a.title),
    };
  }
  if (actual.tipo === 'vacio') {
    return { tipo: actual.tipo, dia: actual.dia, desactualizada: actual.desactualizada };
  }
  return { tipo: actual.tipo };
}
