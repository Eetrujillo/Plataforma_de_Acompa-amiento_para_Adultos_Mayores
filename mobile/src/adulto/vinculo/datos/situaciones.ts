import { ErrorDelContrato } from '../../../compartido/http/errores';
import { CanjeFueraDeContrato } from './canjeador';
import type { SituacionCanje } from '../mensajes';

/**
 * S4: traducir por `error.code` del sobre del contrato, jamás por mensaje.
 * Todo lo que no es un código con su fila en la tabla (incluidos los errores
 * sin respuesta y los de fuera del contrato) cae en `SIN_CONEXION`: una sola
 * salida genérica, sin revelar identidad ni texto del servidor.
 */
const A_NUEVO_QR: ReadonlySet<string> = new Set([
  'VALIDATION_ERROR',
  'NOT_FOUND',
  // No debería ocurrir: la app no llama sin consentimiento. Cae en la salida
  // de QR nuevo, que es la frase que menos ayuda inventa.
  'TERMS_NOT_ACCEPTED',
]);
const A_YA_USADO: ReadonlySet<string> = new Set(['CONFLICT', 'SENIOR_ALREADY_LINKED']);
const A_BLOQUEADO: ReadonlySet<string> = new Set(['ACCOUNT_LOCKED', 'TOO_MANY_REQUESTS']);

export function situacionDe(error: unknown): SituacionCanje {
  if (error instanceof ErrorDelContrato) {
    if (A_NUEVO_QR.has(error.codigo)) {
      return 'QR_DESUSADO';
    }
    if (A_YA_USADO.has(error.codigo)) {
      return 'QR_YA_USADO';
    }
    if (A_BLOQUEADO.has(error.codigo)) {
      return 'BLOQUEADO';
    }
  }
  // El servidor respondió, pero con una forma que no entendemos: NO es falta de
  // red. Decir «sin conexión» ante esto mandaba a revisar el wifi con el token ya
  // consumido en el servidor (pasó en el teléfono, con el perfil ya vinculado).
  if (error instanceof CanjeFueraDeContrato) {
    return 'RESPUESTA_ILEGIBLE';
  }
  return 'SIN_CONEXION';
}
