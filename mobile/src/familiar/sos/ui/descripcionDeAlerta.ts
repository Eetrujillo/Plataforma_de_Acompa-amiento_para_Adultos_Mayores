/**
 * Los textos derivados de la alerta (P22 · T2): RG-5 — la hora que se
 * MUESTRA se resuelve con `Intl` en la zona del PERFIL, la que el servidor
 * usó para resolver su día; acá no se calcula ningún instante. Y S6 — la
 * ubicación es TEXTO legible: el mapa (Leaflet en un WebView sobre teselas
 * OSM) es otra unidad y no se cuela acá.
 *
 * El cliente no interpreta: las coordenadas se muestran tal cual llegaron,
 * sin redondeo ni decisión (RG-2).
 */

/** `14/03/2026 08:00` en la zona del perfil: fecha y hora de pared juntas. */
export function instanteDeLaAlerta(activatedAt: string, timezone: string): string {
  const partes = new Intl.DateTimeFormat('es', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(activatedAt));
  const valorDe = (tipo: string): string => partes.find(parte => parte.type === tipo)?.value ?? '';
  return `${valorDe('day')}/${valorDe('month')}/${valorDe('year')} ${valorDe('hour')}:${valorDe(
    'minute',
  )}`;
}

/** «4.711, -74.0721» tal cual el GPS la midió (S6, C3: sin clave, nada). */
export function coordenadasDeLaAlerta(location: { lat: number; lng: number }): string {
  return `${location.lat}, ${location.lng}`;
}
