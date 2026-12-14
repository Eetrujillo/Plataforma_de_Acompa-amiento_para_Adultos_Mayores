/**
 * RG-5: el instante que selló el SERVIDOR se muestra, no se recalcula. El
 * cliente no inventa horas: `Intl` resuelve el instante del sobre en la zona
 * del PERFIL — la misma regla de la hora de la nota de la bitácora.
 */
export function instanteLegible(instante: string, zona: string): string {
  try {
    return new Intl.DateTimeFormat('es', {
      timeZone: zona,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(instante));
  } catch {
    // Un instante que el teléfono no sabe resolver no se muestra: el par
    // queda con su línea vacía y nunca sale texto crudo ni un id (SN-6).
    return '';
  }
}
