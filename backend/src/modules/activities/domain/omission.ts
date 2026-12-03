/**
 * HU-020/S1/S3 — la omisión de una actividad, DERIVADA al leer, en el dominio
 * puro.
 *
 * La clasificación de la agenda — Pendiente / Completada / Vencida — es una
 * función pura de `scheduledAt`, `completedAt` y del reloj del servidor, y no
 * se guarda: un campo de estado que depende del reloj obliga a un escritor
 * periódico — un barrido, un cron — y a decidir qué pasa si el proceso se cae;
 * derivarlo al leer no tiene ese estado intermedio. Ni un campo nuevo en el
 * documento de Mongoose ni en el JSON de la ocurrencia: los contratos ya
 * pineados de HU-013/017/019 no cambian ni un byte.
 *
 * Sin Mongoose y sin Express: los códigos HTTP y la serialización viven en el
 * caso de uso y en el controlador, y acá sólo se decide si una ocurrencia
 * venció. Tampoco hay lectura de reloj: `now` llega del caso de uso, que lo
 * leyó UNA sola vez por pedido y reusa ese mismo instante para resolver el día
 * (S7) y para planificar (S3).
 *
 * La regla es la de los 30 minutos del criterio: un PLAZO — media hora sin
 * confirmación —, no una hora de pared. El instante entre `scheduledAt` y
 * `now` es aritmética de milisegundos sobre UTC: la zona ya se usó al agendar
 * (HU-013/S7) y al resolver el día (HU-017/S14), y no se usa de nuevo acá.
 */
import type { ActivityRecord } from './activity.ts';

/**
 * S3: la ventana de gracia del criterio, en minutos. La constante del dominio
 * es la regla del servidor — no un número del cliente —, y el sobre de la
 * lectura la expone (`graceMinutes`) para que el panel la muestre en vez de
 * repetirla.
 */
export const OMISSION_GRACE_MINUTES = 30;
const GRACE_MS = OMISSION_GRACE_MINUTES * 60_000;

/**
 * S3 — una ocurrencia está omitida si y sólo si:
 *
 *   (b) `status === 'APPROVED'` — lo por aprobar y lo rechazado no entra;
 *   (c) no está retirada — una retirada ya no existe para la API (HU-016/S7);
 *   (d) no tiene `completedAt` — lo confirmado se hizo, aunque fuera tarde;
 *   (e) `now - scheduledAt >= 30 minutos` — con el borde INCLUSIVO.
 *
 * La condición (a) — que la ocurrencia pertenezca al día local pedido — no se
 * juzga acá: la reside en la lectura, que la resuelve el repositorio con
 * `dayWindow` (la ventana semiabierta de HU-017/S14), la única definición de
 * «un día» del slice. Repetirla en el plan duplicaría la regla y las dos
 * podrían discrepar; quien llama ya filtró por día, y este plan no deja pasar
 * ninguna ocurrencia que no pertenecía al intervalo.
 *
 * Un plazo es una diferencia de instantes, no una hora del reloj: agendar a
 * las 23:50 y mirar a las 00:20 ya es vencida, aunque el considerar el día
 * cambie a la medianoche — esa frontera ya la decidió la ventana de la
 * lectura.
 */
export function isOmitted(occurrence: ActivityRecord, now: Date): boolean {
  // (d) la marca de cumplimiento de HU-019 es la única evidencia que anula el
  // aviso (S5): el contrato la trae ausente cuando no se confirmó — no en
  // `null` (HU-019/S9). Son exclusiones y no se solapan, así que el orden de
  // las tres primeras no forma parte del contrato.
  if (occurrence.completedAt !== undefined) return false;
  // (c) el retiro suave de HU-016: la clave AUSENTE es «vivo», no un `null`.
  if (occurrence.deletedAt !== undefined) return false;
  // (b) sólo lo aprobado entra: aprobar es lo único que transita `status`
  // (HU-017/S5), y lo que no se aprobó no puede haberse incumplido.
  if (occurrence.status !== 'APPROVED') return false;
  // (e) el plazo, con el borde INCLUSIVO: a los 30 minutos EXACTOS ya venció.
  // Es `>=` y no `>` porque el criterio dice «pasan 30 minutos»: el instante
  // en que se cumple esa cantidad ES la marca.
  return now.getTime() - occurrence.scheduledAt.getTime() >= GRACE_MS;
}

/**
 * S1/S4 — el plan puro de la lectura: qué ocurrencias están omitidas, EN EL
 * ORDEN de la lectura — el de la hora, porque `listRoutine` ordena —.
 *
 * La unicidad del aviso es POR CONSTRUCCIÓN (S4), no por un deduplicador: el
 * conjunto se deriva del día y no se acumula, así que cada ocurrencia aparece
 * una sola vez, siempre la misma, y no hay contador que se pueda
 * desincronizar. Repetir los mismos argumentos devuelve el mismo conjunto,
 * byte a byte.
 */
export function planOmissions(
  occurrences: readonly ActivityRecord[],
  now: Date,
): readonly ActivityRecord[] {
  return occurrences.filter((occurrence) => isOmitted(occurrence, now));
}
