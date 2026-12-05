/**
 * HU-022/T1 — el RANGO del avance (S2, S5) y la agregación del resumen
 * (S3, S4), en el dominio puro del slice logbook.
 *
 * Tres decisiones viven acá y en ningún otro lado:
 * - el alcance del avance es una ENUMERACIÓN CERRADA (`day`, `week`, `month`)
 *   y NO un rango `from`/`to` libre (S5): tres rutas o un rango arbitrario
 *   dejarían que un pedido pida un año de historia y desincronizarían el
 *   redondeo del rango entre clientes. Una sola ruta: día, semana y mes son el
 *   mismo cálculo con otro rango;
 * - `resolvePeriod` resuelve el rango en DÍAS de calendario local
 *   (`YYYY-MM-DD` inclusivos en los dos extremos) y la ventana de instantes la
 *   convierte DESPUÉS el caso de uso con `dayWindow` —la MISMA frontera de día
 *   de la rutina—, así que el repositorio recibe una ventana semiabierta y
 *   este módulo no introduce una segunda definición de «día»;
 * - la agregación es DERIVADA al leer (S3): no escribe nada, no agrega campos
 *   y reusa las funciones de HU-019/HU-020 — `isOmitted` para vencidas y
 *   `todayInZone` para asignar cada ocurrencia a su día local — en vez de
 *   duplicarlas: los dos slices tienen que poder discrepar sobre lo que YA
 *   pasó una sola vez, no sobre qué día es hoy.
 *
 * Sin Mongoose y sin Express, y sin lecturas de reloj: `now` llega del caso de
 * uso, que lo leyó UNA sola vez por pedido.
 */
import { todayInZone } from '../../activities/domain/routine.ts';
import { isOmitted } from '../../activities/domain/omission.ts';
import type { ActivityRecord } from '../../activities/domain/activity.ts';

/** S2: la enumeración cerrada del alcance. No hay un cuarto valor. */
export const PROGRESS_PERIODS = ['day', 'week', 'month'] as const;
export type ProgressPeriod = (typeof PROGRESS_PERIODS)[number];

/** S2: `period` que la query cruda trae; el default (`day`) lo decide el caso de uso. */
export function isProgressPeriod(raw: unknown): raw is ProgressPeriod {
  return typeof raw === 'string' && PROGRESS_PERIODS.includes(raw as ProgressPeriod);
}

/** S2: el rango resuelto, como días de calendario `YYYY-MM-DD` inclusivos. */
export interface ProgressRange {
  /** El primer día del rango, inclusivo. */
  readonly from: string;
  /** El último día del rango, inclusivo: un día suelto es `from === to`. */
  readonly to: string;
}

/** El día siguiente de una fecha `YYYY-MM-DD`, por aritmética de calendario. */
export function nextCalendarDay(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  // UTC no tiene cambio de horario, así que sumar un día de calendario es
  // exacto. La hora de pared la resuelve después `fromZonedTime` contra la zona.
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

/** El día ISO-8601 (`1` = lunes … `7` = domingo) de una fecha `YYYY-MM-DD`. */
function isoWeekday(day: string): number {
  const weekday = new Date(
    Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))),
  ).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** Suma días de CALENDARIO a una fecha `YYYY-MM-DD`, sobre UTC sin offset. */
function shiftCalendarDay(day: string, days: number): string {
  return new Date(
    Date.UTC(
      Number(day.slice(0, 4)),
      Number(day.slice(5, 7)) - 1,
      Number(day.slice(8, 10)) + days,
    ),
  )
    .toISOString()
    .slice(0, 10);
}

/**
 * S5: el rango del alcance `period` que contiene el `day` pedido, en la zona
 * del perfil (la conversión a instantes la hace el caso de uso con `dayWindow`).
 *
 * - `day`: el mismo día — un día suelto es `from === to`.
 * - `week`: la SEMANA ISO (lunes..domingo) que contiene el día; una semana son
 *   siete días, aunque la semana cruce el borde de mes.
 * - `month`: el MES calendario completo del día, del 1 al último (2016 y 2024
 *   son bisiestos por aritmética de `Date`, no por una tabla a mano).
 *
 * Sólo comprueba la FORMA `YYYY-MM-DD` y lanza si no la tiene: es una guarda
 * contra un bug del caller, no la validación del contrato. Un día que tiene la
 * forma pero no existe (`2026-02-30`) no lo juzga acá: lo rechaza el caso de uso
 * con `isCalendarDay` ANTES de la autoridad, y `resolvePeriod` se limita a
 * aritmética de calendario sobre un día que ya se validó.
 */
export function resolvePeriod(period: ProgressPeriod, day: string): ProgressRange {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error('resolvePeriod requiere un día de calendario YYYY-MM-DD');
  }
  if (period === 'day') {
    return { from: day, to: day };
  }
  if (period === 'week') {
    // S5: lunes es el 1 de ISO-8601; el rango arranca el lunes de esa semana.
    const monday = shiftCalendarDay(day, 1 - isoWeekday(day));
    return { from: monday, to: shiftCalendarDay(monday, 6) };
  }
  // `month`: el primer día es el 01 y el último lo da el calendario
  // (`Date.UTC(year, month, 0)` = la víspera del 1 del mes siguiente).
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${day.slice(0, 7)}-01`, to: `${day.slice(0, 7)}-${String(last).padStart(2, '0')}` };
}

/** S3: las cuatro cifras del avance. Ninguna se guarda: se derivan al leer. */
export interface ProgressSummary {
  /** Las ocurrencias de la agenda (S3) que caen dentro del rango, todas. */
  readonly total: number;
  /** S3: las que HU-019 confirmó (`completedAt` presente). */
  readonly completed: number;
  /** S3/S4: las que `isOmitted` marca vencidas — fuera de completadas. */
  readonly expired: number;
  /** S3/S4: el resto —jamás una vencida ni una completada—. */
  readonly pending: number;
}

/**
 * S3/S4 — la agregación pura del rango: sobre las ocurrencias que la AGENDA
 * sirvió (S3: `APPROVED` y no retiradas, la MISMA lectura de la rutina, la
 * trae el caso de uso con su ventana `dayWindow`) cuenta las cuatro cifras de
 * las ocurrencias cuya día local —asignado con `todayInZone` y la zona del
 * PERFIL, no el snapshot de la ocurrencia, para que el borde sea el mismo de
 * la ventana— cae dentro de `[from, to]` inclusive.
 *
 * S4: los conjuntos son disjuntos POR CONSTRUCCIÓN: `isOmitted` exige la marca
 * ausente, así que una completada no puede estar vencida y el pendiente —
 * `total - completed - expired`— es el resto. El invariante
 * `completed + expired + pending === total` vale siempre, incluso con
 * `total === 0` (un día sin agenda no es un error, es un resumen en cero).
 *
 * Nota de alcance (S3): lo NO aprobado no entra en ninguna de las cuatro
 * cifras porque la lectura de la agenda ya lo excluyó — el avance cuenta lo
 * que la rutina sirve, no los pedidos sin decisión.
 */
export function summarizeProgress(
  occurrences: readonly ActivityRecord[],
  from: string,
  to: string,
  profileTimezone: string,
  now: Date,
): ProgressSummary {
  const zone = profileTimezone.trim();
  let total = 0;
  let completed = 0;
  let expired = 0;
  for (const occurrence of occurrences) {
    // La asignación de día es la MISMA función de «hoy» de la rutina y de la
    // marca de cumplimiento: un instante cae en el día local que dice la zona
    // VIGENTE del perfil, y un cambio de horario medio pause no lo
    // desalinea de la ventana que el caso de uso resolvió con `dayWindow`.
    const day = todayInZone(occurrence.scheduledAt, zone);
    if (day < from || day > to) continue;
    total += 1;
    // S4: primero la vencida — `isOmitted` exige la marca ausente, así que una
    // confirmada NUNCA entra acá ni el orden podría hacer que contara doble.
    if (isOmitted(occurrence, now)) {
      expired += 1;
      continue;
    }
    if (occurrence.completedAt !== undefined) completed += 1;
  }
  // S3/S4: el pendiente es el resto, no un contador propio — el invariante
  // lo sostiene la aritmética, no tres bucles que podrían desincronizarse.
  return { total, completed, expired, pending: total - completed - expired };
}
