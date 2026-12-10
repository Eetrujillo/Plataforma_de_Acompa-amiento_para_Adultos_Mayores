/**
 * S2 (RF-7.2): la vigencia que se muestra sale del `expiresAt` del
 * servidor, formateada en la zona horaria del perfil. Esta función NO
 * recibe un reloj y no calcula vencimientos: convierte la ISO del contrato
 * con `Intl`, con la zona del perfil como `timeZone`. La ISO cruda nunca
 * se muestra: la vigencia se lee como texto (S9).
 */

/**
 * La fecha del servidor (`expiresAt`) leída en la zona del perfil, lista
 * para pantalla. Una ISO que no se puede leer devuelve `''`: el contrato
 * siempre emite una fecha válida y el cliente no inventa otra.
 */
export function vigenciaDelQr(expiresAt: string, timezone: string): string {
  const momento = new Date(expiresAt);
  if (Number.isNaN(momento.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('es', {
    timeZone: timezone,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(momento);
}
