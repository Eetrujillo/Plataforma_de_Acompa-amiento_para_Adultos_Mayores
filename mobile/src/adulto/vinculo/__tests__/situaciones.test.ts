import { fraseDe, type SituacionCanje } from '../mensajes';
import { CODIGO_AJENO, FRASES_VINCULO } from '../mensajes';
import { situacionDe } from '../datos/situaciones';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { CanjeFueraDeContrato } from '../datos/canjeador';

/**
 * S4: la frase sale del código del sobre del contrato, jamás del mensaje del
 * servidor. Ninguna frase revela identidad ni confirma si un perfil existe, y
 * el texto del servidor (en inglés) nunca llega a la pantalla.
 */
function errorDeContrato(codigo: string): ErrorDelContrato {
  return new ErrorDelContrato(409, {
    error: {
      code: codigo,
      // Un mensaje del servidor que NO se debe mostrar nunca tal cual (S4).
      message: 'pairing token already used — texto inglés del servidor',
    },
  });
}

describe('situaciones · map por código del contrato, no por mensaje (S4)', () => {
  it('VALIDATION_ERROR (400: malformado, vencido, invalidado) va a QR_DESUSADO', () => {
    expect(situacionDe(errorDeContrato('VALIDATION_ERROR'))).toBe('QR_DESUSADO');
  });

  it('NOT_FOUND (404: bien formado, desconocido) va a QR_DESUSADO', () => {
    expect(situacionDe(errorDeContrato('NOT_FOUND'))).toBe('QR_DESUSADO');
  });

  it('CONFLICT (409: ya usado) va a QR_YA_USADO', () => {
    expect(situacionDe(errorDeContrato('CONFLICT'))).toBe('QR_YA_USADO');
  });

  it('SENIOR_ALREADY_LINKED (409: ya vinculado) va a QR_YA_USADO', () => {
    expect(situacionDe(errorDeContrato('SENIOR_ALREADY_LINKED'))).toBe('QR_YA_USADO');
  });

  it('ACCOUNT_LOCKED y TOO_MANY_REQUESTS (429) van a BLOQUEADO', () => {
    expect(situacionDe(errorDeContrato('ACCOUNT_LOCKED'))).toBe('BLOQUEADO');
    expect(situacionDe(errorDeContrato('TOO_MANY_REQUESTS'))).toBe('BLOQUEADO');
  });

  it('TERMS_NOT_ACCEPTED no debería ocurrir: cae en la salida de QR nuevo, no en una frase técnica', () => {
    expect(situacionDe(errorDeContrato('TERMS_NOT_ACCEPTED'))).toBe('QR_DESUSADO');
  });

  it('un código ausente de la tabla no inventa frase: cae en SIN_CONEXION', () => {
    expect(situacionDe(errorDeContrato('INTERNAL_ERROR'))).toBe('SIN_CONEXION');
  });

  it('sin respuesta (ErrorSinConexion) va a SIN_CONEXION', () => {
    expect(situacionDe(new ErrorSinConexion(new Error('ECONNREFUSED')))).toBe('SIN_CONEXION');
  });

  it('cualquier error de fuera del contrato va a SIN_CONEXION y no filtra su texto', () => {
    expect(situacionDe(new Error('algo profundo del stack'))).toBe('SIN_CONEXION');
    expect(situacionDe(undefined)).toBe('SIN_CONEXION');
    // Cambiado a propósito: esta línea afirmaba que una respuesta fuera de
  // contrato es «sin conexión», y eso es falso —el servidor respondió— y además
  // mandaba al adulto mayor a revisar el wifi con el token ya consumido. Lo
  // encontró el teléfono: el perfil quedó vinculado y la pantalla decía que no
  // había conexión.
  expect(situacionDe(new CanjeFueraDeContrato())).toBe('RESPUESTA_ILEGIBLE');
  });
});

describe('frases · los textos exactos del contrato (S4, SN-5)', () => {
  const casos: Array<[SituacionCanje, string]> = [
    ['QR_DESUSADO', 'Pídele a tu familiar un QR nuevo'],
    ['QR_YA_USADO', 'Este código ya se usó. Pídele a tu familiar un QR nuevo.'],
    ['BLOQUEADO', 'Demasiados intentos. Espera 15 minutos.'],
    ['SIN_CONEXION', 'Sin conexión. Reintentando...'],
  ];

  it.each(casos)('%s muestra su frase exacta', (situacion, frase) => {
    expect(fraseDe(situacion)).toBe(frase);
    expect(FRASES_VINCULO[situacion]).toBe(frase);
  });

  it('el QR ajeno se dice con su frase exacta, en tinta y sin rojo (S1, S8)', () => {
    expect(CODIGO_AJENO).toBe('Este código no es de la app.');
  });

  it('la cámara negada se dice con su frase exacta y dice qué hacer (S4, S6)', () => {
    expect(FRASES_VINCULO.CAMARA_NEGADA).toBe(
      'No podemos usar la cámara. Actívala en los ajustes del teléfono.',
    );
  });
});

/**
 * Regresión del teléfono: un 201 que el cliente no entiende NO es falta de red.
 * Decir «sin conexión» manda al adulto mayor a revisar el wifi con el token ya
 * consumido en el servidor. Tiene su propia frase y su propia salida.
 */
describe('situaciones · la respuesta ilegible no se disfraza de red', () => {
  it('CanjeFueraDeContrato da RESPUESTA_ILEGIBLE, no SIN_CONEXION', () => {
    expect(situacionDe(new CanjeFueraDeContrato())).toBe('RESPUESTA_ILEGIBLE');
  });

  it('un error de red común sigue siendo SIN_CONEXION', () => {
    expect(situacionDe(new Error('Network Error'))).toBe('SIN_CONEXION');
  });
});
