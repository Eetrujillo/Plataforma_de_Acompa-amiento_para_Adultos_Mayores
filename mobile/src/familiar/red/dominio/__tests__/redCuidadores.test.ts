import { ErrorDelContrato, ErrorSinConexion } from '../../../../compartido/http/errores';
import {
  falloDeRed,
  validarSobreQrRed,
  type ResultadoSobreQrRed,
} from '../redCuidadores';

/**
 * El sobre del QR personal del familiar (`caregiver-network`, L11) se valida
 * EN el cliente y ANTES de tocar la red (skill `pairing-link` §2): un QR
 * ajeno o malformado nunca lanza y nunca llama al backend. Un QR del adulto
 * mayor (`senior-pairing`) se rechaza EXPLÍCITAMENTE con su propia salida.
 *
 * El mapeo de `error.code` del backend (docs/pairing-api.md § red de
 * cuidadores y docs/seniors-api.md § asignaciones) es por código, jamás por
 * mensaje: lo que la UI distingue son los códigos del contrato.
 */
const TOKEN_VALIDO = 'abcdefghijklmnopqrstuvwxyz0123456789AZ_-az9'; // 43

describe('validarSobreQrRed · el sobre del QR del familiar se valida antes de la red', () => {
  it('acepta el sobre exacto del contrato: type caregiver-network y token base64url de 43', () => {
    const resultado = validarSobreQrRed(`{"type":"caregiver-network","token":"${TOKEN_VALIDO}"}`);
    expect(resultado).toEqual({ clase: 'VALIDO', token: TOKEN_VALIDO });
  });

  it('rechaza EXPLÍCITAMENTE un QR del adulto mayor (senior-pairing), con token válido o no', () => {
    const conTokenValido: ResultadoSobreQrRed = validarSobreQrRed(
      `{"type":"senior-pairing","token":"${TOKEN_VALIDO}"}`,
    );
    expect(conTokenValido).toEqual({ clase: 'QR_SENIOR_PAIRING' });

    // Aunque el token esté malformado, el tipo ya delata el QR ajeno.
    expect(validarSobreQrRed('{"type":"senior-pairing","token":"corto"}')).toEqual({
      clase: 'QR_SENIOR_PAIRING',
    });
  });

  it('rechaza como QR_AJENO un tipo distinto de los dos del contrato', () => {
    expect(validarSobreQrRed(`{"type":"familiar-pairing","token":"${TOKEN_VALIDO}"}`)).toEqual({
      clase: 'QR_AJENO',
    });
    expect(validarSobreQrRed(`{"type":"Caregiver-Network","token":"${TOKEN_VALIDO}"}`)).toEqual({
      clase: 'QR_AJENO',
    });
  });

  it('rechaza como QR_AJENO un token fuera de la forma base64url de 43', () => {
    const enElSobre = (token: string) => `{"type":"caregiver-network","token":"${token}"}`;

    // Corto de a un carácter.
    expect(validarSobreQrRed(enElSobre(TOKEN_VALIDO.slice(0, 42)))).toEqual({ clase: 'QR_AJENO' });
    // Un carácter de más.
    expect(validarSobreQrRed(enElSobre(`${TOKEN_VALIDO}A`))).toEqual({ clase: 'QR_AJENO' });
    // Caracteres que no son base64url.
    expect(validarSobreQrRed(enElSobre(`${TOKEN_VALIDO.slice(0, 42)}+`))).toEqual({
      clase: 'QR_AJENO',
    });
    expect(validarSobreQrRed(enElSobre(`${TOKEN_VALIDO.slice(0, 42)}/`))).toEqual({
      clase: 'QR_AJENO',
    });
    // Con padding, como lo codificaría un codificador ajeno a la app.
    expect(validarSobreQrRed(enElSobre(`${TOKEN_VALIDO.slice(0, 40)}AA==`))).toEqual({
      clase: 'QR_AJENO',
    });
  });

  it('rechaza como QR_AJENO un JSON que no parsea o no es el objeto de dos campos', () => {
    expect(validarSobreQrRed('no es json')).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed('')).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed('[1]')).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed('42')).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed('null')).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed(`{"type":"caregiver-network"}`)).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed(`{"token":"${TOKEN_VALIDO}"}`)).toEqual({ clase: 'QR_AJENO' });
    expect(
      validarSobreQrRed(`{"type":"caregiver-network","token":"${TOKEN_VALIDO}","nota":"hola"}`),
    ).toEqual({ clase: 'QR_AJENO' });
  });

  it('nunca lanza, con cualquier entrada escaneada', () => {
    expect(validarSobreQrRed('{"type":null,"token":null}')).toEqual({ clase: 'QR_AJENO' });
    expect(validarSobreQrRed('{"type":"caregiver-network","token":null}')).toEqual({
      clase: 'QR_AJENO',
    });
    expect(validarSobreQrRed('{"type":"senior-pairing"}')).toEqual({ clase: 'QR_SENIOR_PAIRING' });
  });
});

describe('falloDeRed · los error.code del backend se traducen a los resultados de la UI', () => {
  const errorDe = (codigo: string, mensaje: string) =>
    new ErrorDelContrato(400, { error: { code: codigo, message: mensaje } });

  it('TERMS_NOT_ACCEPTED → su propia salida', () => {
    expect(falloDeRed(errorDe('TERMS_NOT_ACCEPTED', 'falta el consentimiento'))).toEqual({
      clase: 'TERMS_NOT_ACCEPTED',
    });
  });

  it('NETWORK_SELF_LINK → su propia salida (el familiar escanea su QR)', () => {
    expect(falloDeRed(errorDe('NETWORK_SELF_LINK', 'No podés unirte a tu propia red'))).toEqual({
      clase: 'NETWORK_SELF_LINK',
    });
  });

  it('NETWORK_ALREADY_LINKED → su propia salida', () => {
    expect(falloDeRed(errorDe('NETWORK_ALREADY_LINKED', 'Ya estás vinculado'))).toEqual({
      clase: 'NETWORK_ALREADY_LINKED',
    });
  });

  it('NETWORK_QR_UNAVAILABLE → su propia salida (503 del codificador)', () => {
    expect(falloDeRed(errorDe('NETWORK_QR_UNAVAILABLE', 'No pudimos generar el QR'))).toEqual({
      clase: 'NETWORK_QR_UNAVAILABLE',
    });
  });

  it('NOT_FOUND → su propia salida: el 404 uniforme de la desvinculación', () => {
    expect(falloDeRed(errorDe('NOT_FOUND', 'El cuidador no está en tu red'))).toEqual({
      clase: 'NOT_FOUND',
    });
  });

  it('ASSIGNMENT_ALREADY_ACTIVE → su propia salida', () => {
    expect(
      falloDeRed(errorDe('ASSIGNMENT_ALREADY_ACTIVE', 'El cuidador ya está asignado a este perfil')),
    ).toEqual({ clase: 'ASSIGNMENT_ALREADY_ACTIVE' });
  });

  it('VALIDATION_ERROR → su propia salida (token malformado, vencido o reemplazado)', () => {
    expect(
      falloDeRed(errorDe('VALIDATION_ERROR', 'network token is invalid or expired')),
    ).toEqual({ clase: 'VALIDATION_ERROR' });
  });

  it('los códigos que la UI no distingue suben en OTRO_ERROR con SU código y SU mensaje (RG-2)', () => {
    expect(falloDeRed(errorDe('CONFLICT', 'network token already used'))).toEqual({
      clase: 'OTRO_ERROR',
      codigo: 'CONFLICT',
      mensaje: 'network token already used',
    });
  });

  it('sin conexión (o cualquier error fuera del contrato) cae en SIN_CONEXION', () => {
    expect(falloDeRed(new ErrorSinConexion(new Error('timeout')))).toEqual({
      clase: 'SIN_CONEXION',
    });
    expect(falloDeRed(new Error('bug'))).toEqual({ clase: 'SIN_CONEXION' });
    expect(falloDeRed(undefined)).toEqual({ clase: 'SIN_CONEXION' });
  });
});
