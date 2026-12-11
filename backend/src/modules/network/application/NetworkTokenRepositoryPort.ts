/**
 * T1/S3 — puerto de persistencia del token del QR personal del familiar.
 * Colección propia: la emisión la invalida y la crea, el canje la reclama.
 */

/** Lo que la emisión escribe: nada del token en claro, sólo el sha256. */
export interface NetworkTokenWrite {
  readonly familiarId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

/** Un token tal como la base lo recuerda: el hash es la única huella. */
export interface NetworkTokenRecord {
  readonly id: string;
  readonly familiarId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  /** "canjeado": lo fija el canje con la escritura condicional de un solo uso. */
  readonly usedAt: Date | null;
  /** "reemplazado": lo fija la emisión. Hecho distinto de `usedAt`. */
  readonly invalidatedAt: Date | null;
  readonly createdAt: Date;
}

export interface NetworkTokenRepositoryPort {
  /**
   * Marca TODOS los tokens anteriores no usados de la cuenta con
   * `invalidatedAt` ANTES de crear el nuevo (un solo QR vigente por
   * familiar). Sólo toca `usedAt: null` e `invalidatedAt: null` — nunca
   * mezcla "canjeado" con "reemplazado" — y devuelve cuántos quedaron
   * marcados.
   */
  invalidateUnusedForFamiliar(familiarId: string, invalidatedAt: Date): Promise<number>;

  /**
   * Alta del token nuevo. El orden del caso de uso garantiza que los
   * anteriores ya quedaron inválidos: si esta escritura falla, la cuenta
   * queda sin QR vivo (falla cerrado) y el familiar pide otro.
   */
  create(token: NetworkTokenWrite): Promise<NetworkTokenRecord>;

  /** Lectura por hash para resolver el canje ANTES del reclamo. */
  findByTokenHash(tokenHash: string): Promise<NetworkTokenRecord | null>;

  /**
   * Escritura condicional de un solo uso — un solo pedido gana la carrera.
   * Matchea `usedAt: null`, `invalidatedAt: null` y vigente, y fija `usedAt`
   * con la hora recibida; el perdedor recibe `null` sin escribir nada.
   */
  claimUnused(tokenHash: string, now: Date): Promise<NetworkTokenRecord | null>;
}
