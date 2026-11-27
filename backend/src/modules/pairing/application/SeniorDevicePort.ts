/**
 * HU-012 / T3 — puerto del DISPOSITIVO del adulto mayor (S2, S6, S8, S12-S13).
 *
 * Desvincular el dispositivo es volver el perfil a `PENDING` y subir su
 * `sessionVersion` en la MISMA escritura condicional: el JWT que el teléfono
 * obtuvo en `POST /api/pairing/redeem` deja de valer en el acto (S12, la misma
 * maquinaria de HU-004) y el panel puede emitir un QR nuevo, porque la emisión
 * exige `PENDING` (S13). No hay un «token de dispositivo» guardado aparte: el
 * token del dispositivo ES ese JWT, y por eso invalidarlo es subir la versión.
 *
 * El puerto vive en este slice porque `linkStatus` es de este slice: el canje lo
 * escribe y la desvinculación es la única otra transición del campo. El slice
 * `seniors` consume el puerto — la autorización del perfil es suya — pero nunca
 * escribe `linkStatus`.
 */

/**
 * Resultado de la escritura condicional. `UNLINKED` es la transición
 * `LINKED → PENDING`; `NOT_LINKED` es un documento que ya estaba en `PENDING`
 * (o que no existe), donde no se escribe nada y el reintento no tiene efectos
 * nuevos (S8): el caso de uso responde `204` en los dos casos.
 */
export type UnlinkDeviceOutcome = 'UNLINKED' | 'NOT_LINKED';

export interface SeniorDevicePort {
  /**
   * S2/S12/S13: `linkStatus → 'PENDING'` y `sessionVersion + 1` en UNA sola
   * operación, con filtro `linkStatus != 'PENDING'`. La ausencia del campo
   * cuenta como vinculado — el mismo criterio del lector del slice (`$exists`),
   * porque un perfil sin `linkStatus` nació en la vinculación de la versión
   * anterior y sí tiene dispositivo.
   *
   * El `seniorId` llega ya autorizado y en forma de ObjectId: el 404 del slice
   * lo resuelve el caso de uso ANTES de llamar acá.
   */
  unlinkDevice(seniorId: string): Promise<UnlinkDeviceOutcome>;
}
