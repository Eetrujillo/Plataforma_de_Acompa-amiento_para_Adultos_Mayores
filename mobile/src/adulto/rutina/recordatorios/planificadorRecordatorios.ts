import type { Actividad } from '../dominio/Actividad';

/**
 * Planificador de recordatorios locales (S4, RF-11.3). Puro: no importa nada
 * nativo y no lee el reloj — el `ahora` se inyecta —, así que es testeable en
 * el runner y vale igual con y sin red.
 *
 * Reglas declaradas, fijadas una por una en `__tests__/`:
 *   - sólo `APPROVED` produce avisos (lo que el servidor ya filtra, pero el
 *     planificador es la frontera guardiana);
 *   - `scheduledAt <= ahora` es pasado y no se programa una alarma para ya;
 *   - una actividad marcada cumplida en el almacén local no recibe ninguno de
 *     los dos avisos: la marca es «ya la hice» (deuda R4-1: hoy no hay backend
 *     donde escribirla), y si aparece en un replanificado es porque sobrevivió
 *     a una copia. El segundo aviso a los 10 minutos se cancela al marcar;
 *     mientras eso no ocurra, el planificador no lo programa tampoco.
 *   - el desempate a misma hora es por id: siempre el mismo orden.
 *
 * Las frases viven acá —y no en el adaptador— para poder pinar el RG-1 (≤ 8
 * palabras, español neutro) con pruebas del runner. El adaptador sólo las
 * manda a la notificación.
 */
export const MINUTOS_SEGUNDO_AVISO = 10;

const MINUTO_MS = 60_000;
const ESPERA_SEGUNDO_AVISO = MINUTOS_SEGUNDO_AVISO * MINUTO_MS;

const FRASE_HORA = 'Es hora de esta actividad.';
const FRASE_SEGUNDO_AVISO = 'Aún queda pendiente. ¿La haces ahora?';

export type TipoRecordatorio = 'HORA' | 'DIEZ_MINUTOS';

/** Un aviso programable: dato puro, sin saber si es notificación o alarma. */
export interface Recordatorio {
  /** Id determinista para que el adaptador pueda reponer por id. */
  id: string;
  actividadId: string;
  tipo: TipoRecordatorio;
  /** Momento en que el aviso suena, epoch en ms. */
  momento: number;
  /** Copia lista para la notificación (RG-1). */
  solicitud: { title: string; body: string };
}

export interface EntradaPlanificador {
  actividades: readonly Actividad[];
  /** Epoch en ms, inyectado: el planificador no toca el reloj. */
  ahora: number;
  /** Marcas locales de cumplimiento (R4-1). */
  cumplidas: ReadonlySet<string>;
}

export function planificarRecordatorios({
  actividades,
  ahora,
  cumplidas,
}: EntradaPlanificador): Recordatorio[] {
  const recordatorios: Recordatorio[] = [];

  for (const actividad of actividades) {
    if (actividad.status !== 'APPROVED') {
      continue;
    }
    const hora = Date.parse(actividad.scheduledAt);
    if (Number.isNaN(hora) || hora <= ahora) {
      continue;
    }
    if (cumplidas.has(actividad.id)) {
      continue;
    }

    recordatorios.push({
      id: `${actividad.id}/hora`,
      actividadId: actividad.id,
      tipo: 'HORA',
      momento: hora,
      solicitud: { title: actividad.title, body: FRASE_HORA },
    });
    recordatorios.push({
      id: `${actividad.id}/10min`,
      actividadId: actividad.id,
      tipo: 'DIEZ_MINUTOS',
      momento: hora + ESPERA_SEGUNDO_AVISO,
      solicitud: { title: actividad.title, body: FRASE_SEGUNDO_AVISO },
    });
  }

  return recordatorios.sort(
    (a, b) => a.momento - b.momento || compararDesempate(a, b),
  );
}

/** A la misma hora manda el id: el orden es siempre el mismo. */
function compararDesempate(a: Recordatorio, b: Recordatorio): number {
  if (a.actividadId !== b.actividadId) {
    return a.actividadId < b.actividadId ? -1 : 1;
  }
  return a.tipo === b.tipo ? 0 : a.tipo === 'HORA' ? -1 : 1;
}
