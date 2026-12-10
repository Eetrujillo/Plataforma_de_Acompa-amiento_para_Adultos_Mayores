/**
 * HU-028/S2, D5 — el dominio del silencio del dispositivo.
 *
 * El aviso de desconexión se dispara por SILENCIO medido con un umbral
 * EXPLÍCITO y configurable (D5), nunca por un único evento perdido: el
 * corte es la edad del último latido (`lastSeenAt`) del perfil vinculado,
 * y el borde del umbral es INCLUSIVO — un silencio de EXACTAMENTE los
 * minutos configurados ya es un aviso.
 *
 * La constante vive en el dominio TypeScript y la replica la del script
 * `backend/scripts/detect-disconnected-devices.mjs` citando su fuente (el
 * `.mjs` no puede importar el TS; el pin del arnés los mantiene iguales,
 * igual que el plazo de la purga de HU-027).
 */

/** S2/D5: cantidad de MINUTOS de silencio que disparan el aviso (default). */
export const DEVICE_SILENCE_ALERT_MINUTES = 45;

/** S2: el umbral en milisegundos, en UNA sola definición. */
export function silenceThresholdMs(minutes: number): number {
  return minutes * 60 * 1000;
}
