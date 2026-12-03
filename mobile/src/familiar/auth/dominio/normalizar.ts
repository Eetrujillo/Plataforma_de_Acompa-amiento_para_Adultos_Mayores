/**
 * S5 del binario familiar: mismo criterio del repo —el correo viaja en
 * minúsculas y sin bordes, y el nombre colapsa espacios—. S6: cada código
 * 400 del registro apunta al campo donde se escribe su mensaje.
 */

/** `Ana@X.com ` viaja como `ana@x.com` (S5). */
export function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

/** Colapsa bordes y series de blancos (incluye salto y tabulador). */
export function colapsarEspacios(texto: string): string {
  return texto.trim().replace(/\s+/g, ' ');
}

/**
 * La misma regla del backend que el cliente ayuda a mirar (RF-2.1): mínimo
 * 8 caracteres, con al menos una letra y un dígito. La decisión final sigue
 * siendo del servidor.
 */
export function esClaveValida(clave: string): boolean {
  return clave.length >= 8 && /[A-Za-z]/.test(clave) && /\d/.test(clave);
}

/**
 * S6: los 400 del registro muestran su mensaje junto al campo que
 * corresponde. `TERMS_NOT_ACCEPTED` apunta al casillero de la Ley 1581; un
 * código que no enumera el contrato no apunta a ningún campo. C7: el
 * registro no tiene campo «nombre» con 400 propio — el contrato no lo
 * senala—, así que no queda ninguna rama inalcanzable.
 */
export function campoDeErrorRegistro(codigo: string): 'correo' | 'clave' | 'terminos' | null {
  switch (codigo) {
    case 'INVALID_EMAIL':
    case 'EMAIL_ALREADY_REGISTERED':
      return 'correo';
    case 'WEAK_PASSWORD':
      return 'clave';
    case 'TERMS_NOT_ACCEPTED':
      return 'terminos';
    default:
      return null;
  }
}
