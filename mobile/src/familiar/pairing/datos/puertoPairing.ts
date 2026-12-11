/**
 * Puerto de emisión del QR de vinculación (tramo C, T1). El contrato
 * congelado es `docs/pairing-api.md` § POST /api/pairing/qr (HU-008 y
 * HU-010, la regeneración es el MISMO POST). Las pantallas hablan con este
 * puerto; el adaptador HTTP vive en `pairingApi.ts` y los dobles de los
 * tests no tocan axios.
 */

/**
 * S5: la proyección del contrato es EXACTAMENTE estas tres propiedades. El
 * token no viaja en la respuesta: la única copia en claro está dentro de
 * `qrCodeDataUrl` (que es una imagen PNG), y este tipo no deja dónde
 * guardarlo suelto.
 */
export interface EmisionDeQr {
  /** S2: la vigencia que se muestra es la del SERVIDOR, calculada al emitir. */
  expiresAt: string;
  seniorId: string;
  /** S1: lo que se renderiza; el cliente no lo re-codifica ni lo toca. */
  qrCodeDataUrl: string;
}

export interface PuertoPairing {
  /**
   * S6: emitir y regenerar son el MISMO POST — el servidor invalida los
   * tokens previos antes de crear el nuevo, así que el cliente no distingue.
   * Los cuatro errores del contrato suben como `ErrorDelContrato` con SU
   * código; la traducción por `code` la hace la pantalla.
   */
  emitir(seniorId: string): Promise<EmisionDeQr>;
}
