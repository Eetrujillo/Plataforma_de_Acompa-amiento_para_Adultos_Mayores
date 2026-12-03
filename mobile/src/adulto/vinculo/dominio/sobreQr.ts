/**
 * El sobre del QR, validado en el teléfono y antes de cualquier red (S1).
 *
 * El contenido escaneado tiene que ser exactamente el sobre del contrato
 * (docs/pairing-api.md): `{"type":"senior-pairing","token":"<43 base64url>"}`
 * y nada más. Un `type` distinto, un token fuera de forma, un JSON que no
 * parsea o campos de más no son un QR de vinculación.
 *
 * La función es pura: no llama a la red, no guarda nada, no registra nada, y
 * su resultado se descarta si no sirve (S10). Un QR ajeno no quema intento:
 * eso lo decide la pantalla, esta validación sólo dice si el sobre es de la
 * app.
 */
export interface SobreQr {
  type: 'senior-pairing';
  token: string;
}

const PATRON_TOKEN = /^[A-Za-z0-9_-]{43}$/;

function esSobreDeVinculo(valor: unknown): valor is SobreQr {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const sobre = valor as Record<string, unknown>;
  // Exactamente dos campos: el discriminante y el token. Cualquier campo de
  // más convierte el QR en un QR ajeno.
  if (Object.keys(sobre).length !== 2) {
    return false;
  }
  return (
    sobre.type === 'senior-pairing' &&
    typeof sobre.token === 'string' &&
    PATRON_TOKEN.test(sobre.token)
  );
}

/**
 * Devuelve el sobre validado, o `null` si el código escaneado no es de la app.
 * Nunca lanza: el fallo de parseo es la misma salida que un tipo ajeno.
 */
export function validarSobreQr(texto: string): SobreQr | null {
  let valor: unknown;
  try {
    valor = JSON.parse(texto) as unknown;
  } catch {
    return null;
  }
  return esSobreDeVinculo(valor) ? valor : null;
}
