/**
 * La fecha/hora que se MUESTRA en el panel del familiar (P17/P18) viene del
 * contrato como `scheduledAt` (instante UTC) + `timezone` (el snapshot de la
 * ocurrencia). RG-5: el cliente NO inventa horas — resuelve con `Intl` el
 * instante que el servidor ya resolvió, en la zona que el servidor guardó,
 * y lo muestra como hora de pared `YYYY-MM-DD HH:mm`. Acá no se calcula
 * ningún instante ni se suma 24 horas: el reloj de pared vive en el servidor.
 */
export function horaDePared(scheduledAt: string, timezone: string): string {
  const partes = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(scheduledAt));
  const valorDe = (tipo: string): string => partes.find(parte => parte.type === tipo)?.value ?? '';
  return `${valorDe('year')}-${valorDe('month')}-${valorDe('day')} ${valorDe('hour')}:${valorDe(
    'minute',
  )}`;
}

/** La FECHA local `YYYY-MM-DD` de la pared del servidor para la primicia del formulario. */
export function fechaDePared(pared: string): string {
  return pared.slice(0, 10);
}
