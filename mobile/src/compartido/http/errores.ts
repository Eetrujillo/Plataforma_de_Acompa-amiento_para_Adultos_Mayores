/**
 * RG-2: el cliente no interpreta, y tampoco inventa. Un error del backend llega
 * con la forma de docs/error-handling.md —{ error: { code, message, details } }—
 * y el mensaje que se muestra sale del contrato, nunca de un texto nuevo.
 */
export interface CuerpoDeError {
  error: {
    code: string;
    message: string;
    details?: { field?: string; retryAfterSeconds?: number };
  };
}

export class ErrorDelContrato extends Error {
  readonly codigo: string;
  readonly estado: number;
  readonly campo: string | undefined;
  readonly reintentarEnSegundos: number | undefined;

  constructor(estado: number, cuerpo: CuerpoDeError) {
    super(cuerpo.error.message);
    this.name = 'ErrorDelContrato';
    this.estado = estado;
    this.codigo = cuerpo.error.code;
    this.campo = cuerpo.error.details?.field;
    this.reintentarEnSegundos = cuerpo.error.details?.retryAfterSeconds;
  }
}

/** El pedido no llegó: sin red, DNS, timeout. No es culpa del contrato. */
export class ErrorSinConexion extends Error {
  constructor(causa?: unknown) {
    super('sin conexión');
    this.name = 'ErrorSinConexion';
    this.cause = causa;
  }
}

export function esCuerpoDeError(valor: unknown): valor is CuerpoDeError {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const error = (valor as { error?: unknown }).error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    typeof (error as { message?: unknown }).message === 'string'
  );
}
