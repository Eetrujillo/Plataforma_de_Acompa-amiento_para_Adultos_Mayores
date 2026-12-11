/**
 * P13 S6/S8: el intent del marcador del sistema. El número que viaja es el
 * DEL CONTRATO, sin normalizar: el servidor ya validó su forma, el cliente no
 * inventa formato ni antepone código de país.
 */
export function urlMarcador(numero: string): string {
  return `tel:${numero}`;
}
