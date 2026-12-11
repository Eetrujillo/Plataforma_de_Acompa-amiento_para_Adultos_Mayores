/**
 * T1/S3 — puerto del codificador del QR del familiar. Misma forma que el del
 * slice pairing: el caso de uso codifica ANTES de tocar la base, así que un
 * fallo del codificador no invalida nada y se puede reintentar.
 */
export interface NetworkQrEncoderPort {
  /**
   * Recibe el sobre del QR y devuelve la imagen PNG data URL. Cualquier
   * fallo del codificador se traduce a `503 NETWORK_QR_UNAVAILABLE` en el
   * adaptador — una sola vez, fuera del caso de uso.
   */
  toDataUrl(payload: string): Promise<string>;
}
