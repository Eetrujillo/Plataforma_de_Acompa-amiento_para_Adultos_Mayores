/**
 * Frases exactas del vínculo (S4), separadas de la lógica para que ningún
 * componente componga un texto por su cuenta. La app decide qué mostrar por
 * `error.code`, nunca por el mensaje del servidor, que es un texto inglés que
 * no se muestra tal cual (SN-5).
 */
export type SituacionCanje =
  /** Malformado, vencido o invalidado: el familiar tiene que emitir otro. */
  | 'QR_DESUSADO'
  /** Ya canjeado, o el perfil del token ya no es el del familiar. */
  | 'QR_YA_USADO'
  /** Bloqueo de intentos: 429 ACCOUNT_LOCKED / TOO_MANY_REQUESTS. */
  | 'BLOQUEADO'
  /** Sin respuesta, o una respuesta que no es del sobre del contrato. */
  | 'SIN_CONEXION';

export const FRASES_VINCULO = {
  QR_DESUSADO: 'Pídele a tu familiar un QR nuevo',
  QR_YA_USADO: 'Este código ya se usó. Pídele a tu familiar un QR nuevo.',
  BLOQUEADO: 'Demasiados intentos. Espera 15 minutos.',
  SIN_CONEXION: 'Sin conexión. Reintentando...',
  CAMARA_NEGADA: 'No podemos usar la cámara. Actívala en los ajustes del teléfono.',
} as const;

export function fraseDe(situacion: SituacionCanje): string {
  return FRASES_VINCULO[situacion];
}

/** El QR ajeno (validación local del S1) no pasa por el canje: frase propia. */
export const CODIGO_AJENO = 'Este código no es de la app.';
