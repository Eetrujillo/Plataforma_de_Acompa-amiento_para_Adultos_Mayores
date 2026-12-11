/**
 * RG-5: la hora se formatea con la zona del perfil y nunca se recalcula. El día
 * que se muestra es el que el servidor devolvió, no el que adivina el teléfono.
 */
export function formatearHora(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('es-CO', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
    timeZone: timezone,
  }).format(new Date(iso));
}

/** `YYYY-MM-DD` del servidor a "martes 18 dic.". */
export function formatearDia(fechaDelServidor: string, timezone: string): string {
  const instante = new Date(`${fechaDelServidor}T12:00:00.000Z`);
  return new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: timezone,
  }).format(instante);
}
