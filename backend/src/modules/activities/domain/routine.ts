/**
 * HU-017/S14 — el día LOCAL de la rutina, en el dominio puro.
 *
 * La rutina del adulto mayor es de UN día, y ese día se lee en el reloj de su
 * zona (`timezone` del perfil), no en UTC: a las 21:00 de Bogotá el día del
 * adulto mayor no es el que dice el servidor. Es la misma frontera de día que la
 * edición (HU-015/S7), la reapertura (S15) y el retiro (HU-016/S6), por la misma
 * razón — el día es la unidad en que se vive la rutina.
 *
 * Dos piezas y ninguna más:
 * - `todayInZone` — «hoy» para ese perfil. Es el criterio de `localDay` de
 *   `retirement.ts`, con el reloj del caso de uso;
 * - `dayWindow` — el intervalo SEMIABIERTO `[from, to)` de instantes UTC que
 *   cubre ese día local. Semiabierto a propósito: un día con cambio de horario
 *   dura 23 o 25 horas, y así no se cuenta dos veces una ocurrencia del borde ni
 *   se pierde ninguna.
 *
 * Sin Mongoose y sin Express: el 400 `INVALID_DATE` lo arma el caso de uso, que
 * es quien conoce los códigos de error. Acá sólo se decide si un texto es una
 * fecha de calendario y qué instantes cubre.
 */
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

const ISO_DATE_FORMAT = 'yyyy-MM-dd';
const ISO_DATE_LENGTH = 10;

/**
 * S14: el día local de un instante en la zona del perfil, como `yyyy-MM-dd`.
 *
 * `formatInTimeZone` resuelve el offset VIGENTE en ese instante —no una
 * constante de la zona—, así que el día de un cambio de horario también sale
 * bien. Una zona que el runtime no conoce lanza: la del perfil ya se validó al
 * crear el perfil, así que llegar acá con una inválida es un bug y no un pedido.
 */
export function todayInZone(now: Date, timezone: string): string {
  return formatInTimeZone(now, timezone.trim(), ISO_DATE_FORMAT);
}

/**
 * S14: `YYYY-MM-DD` exacto y fecha que exista en el calendario.
 *
 * Está duplicado del validador interno de `domain/activity.ts` (`parseIsoDate`,
 * no exportado) a propósito: exportarlo implicaba tocar la edición de la serie y
 * la repetición en una HU que no las cambia, y la regla es tres líneas de
 * round-trip por UTC. La forma es la MISMA —base bisiesta, el año se fija
 * después, y el round-trip delata `2026-02-30`— para que las dos no puedan
 * discrepar sobre qué fecha existe.
 */
export function isCalendarDay(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length !== ISO_DATE_LENGTH) return false;
  if (raw[4] !== '-' || raw[7] !== '-') return false;
  const yearText = raw.slice(0, 4);
  const monthText = raw.slice(5, 7);
  const dayText = raw.slice(8, 10);
  if (!/^\d{4}$/.test(yearText) || !/^\d{2}$/.test(monthText) || !/^\d{2}$/.test(dayText)) {
    return false;
  }
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);

  // `2026-02-30` se normaliza a marzo y el round-trip lo delata. La base es
  // bisiesta para que `02-29` no se rechace por la base: el calendario se juzga
  // en SU año, que se fija después.
  const probe = new Date(Date.UTC(2000, month - 1, day));
  probe.setUTCFullYear(year);
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** El día siguiente de una fecha `YYYY-MM-DD`, por aritmética de calendario. */
function nextCalendarDay(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  // UTC no tiene cambio de horario, así que sumar un día de calendario es
  // exacto. La hora de pared la resuelve después `fromZonedTime` contra la zona.
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, ISO_DATE_LENGTH);
}

/** S14: el intervalo semiabierto de un día local, en instantes UTC. */
export interface DayWindow {
  /** Las 00:00 locales del día, incluidas. */
  readonly from: Date;
  /** Las 00:00 locales del día siguiente, excluidas. */
  readonly to: Date;
}

/**
 * S14: el día local `day` en `timezone` → `[from, to)` en UTC.
 *
 * `null` cuando `day` no es una fecha de calendario `YYYY-MM-DD`. También cuando
 * la zona no resuelve las 00:00 —una zona que el runtime no conoce—: devolver
 * `null` en vez de lanzar deja el error HTTP en el caso de uso, que es el único
 * que conoce los códigos del contrato.
 *
 * Las 00:00 de un día con cambio de horario pueden no existir (el reloj salta de
 * las 00:00 a la 01:00); `fromZonedTime` las resuelve al primer instante del día
 * igual, y el intervalo sigue cubriendo el día completo sin solaparse con el
 * anterior ni con el siguiente.
 */
export function dayWindow(day: string, timezone: string): DayWindow | null {
  if (!isCalendarDay(day)) return null;
  const zone = timezone.trim();
  if (zone === '') return null;
  try {
    const from = fromZonedTime(`${day}T00:00`, zone);
    const to = fromZonedTime(`${nextCalendarDay(day)}T00:00`, zone);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
    // Un intervalo vacío o invertido no puede ser un día: sólo una zona que no
    // resuelve produce esto, y la rutina de ese día no existe.
    if (to.getTime() <= from.getTime()) return null;
    return { from, to };
  } catch {
    return null;
  }
}
