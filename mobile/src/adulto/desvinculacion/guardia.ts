import { ErrorDelContrato } from '../../compartido/http/errores';

/**
 * Los únicos códigos del sobre que dicen VÍNCULO MUERTO en este servidor
 * (`docs/seniors-api.md` § Desvinculación del dispositivo): al subir la
 * `sessionVersion` el guard de sesión responde el `401 UNAUTHORIZED`
 * («La sesión no es válida»), y el retorno a `PENDING` hace que la próxima
 * lectura del perfil responda el `404 SENIOR_NOT_FOUND` de siempre.
 * `NOT_FOUND` (404 del sub-recurso) NO es vínculo muerto: RG-2 — el cliente
 * no interpreta, los códigos son exactos.
 */
const CODIGOS_DE_VINCULO_MUERTO: ReadonlySet<string> = new Set([
  'UNAUTHORIZED',
  'SENIOR_NOT_FOUND',
]);

export function esRevocacionDeVinculo(
  error: unknown,
): error is ErrorDelContrato {
  return (
    error instanceof ErrorDelContrato &&
    CODIGOS_DE_VINCULO_MUERTO.has(error.codigo)
  );
}

/**
 * La única salida del adulto sin vínculo (HU-009): la misma frase que el SOS
 * ya muestra cuando su envío cae con la sesión muerta (S11 de P14). La frase
 * vive UNA sola vez acá; los mensajes del vínculo siguen en `vinculo/mensajes`.
 */
export const FRASE_REVINCULAR = 'Pídele a tu familiar un QR nuevo.';

/**
 * RG-2: el aviso sube el MENSAJE DEL SOBRE tal cual, y sólo le agrega la
 * salida que ya era de producto. Ninguna frase nueva que nombre el porqué.
 */
export function avisoDeRevocacion(error: ErrorDelContrato): string {
  return `${error.message}. ${FRASE_REVINCULAR}`;
}
