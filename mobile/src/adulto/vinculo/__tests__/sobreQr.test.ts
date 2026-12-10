import { validarSobreQr } from '../dominio/sobreQr';

/**
 * S1: el sobre se valida en el teléfono, antes de cualquier llamada de red.
 * Un QR que no es de la app no quema intento, no llama al backend y no cuenta
 * como fallo del perfil (S9); el contenido descartado no se guarda (S10).
 */
const TOKEN_VALIDO = 'abcdefghijklmnopqrstuvwxyz0123456789AZ_-az9'; // 43

describe('sobreQr · el sobre del QR se valida antes de tocar la red (S1)', () => {
  it('acepta el sobre exacto del contrato: type senior-pairing y token base64url de 43', () => {
    const sobre = validarSobreQr(
      `{"type":"senior-pairing","token":"${TOKEN_VALIDO}"}`,
    );
    expect(sobre).not.toBeNull();
    expect(sobre?.type).toBe('senior-pairing');
    expect(sobre?.token).toBe(TOKEN_VALIDO);
  });

  it('devuelve null cuando el tipo no es senior-pairing', () => {
    expect(
      validarSobreQr(`{"type":"familiar-pairing","token":"${TOKEN_VALIDO}"}`),
    ).toBeNull();
    expect(
      validarSobreQr(`{"type":"senior-pairiNg","token":"${TOKEN_VALIDO}"}`),
    ).toBeNull();
  });

  it('devuelve null cuando el token no cumple la forma base64url de 43', () => {
    // Corto de a un carácter.
    expect(validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO.slice(0, 42)}"}`)).toBeNull();
    // Un carácter de más.
    expect(
      validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO}A"}`),
    ).toBeNull();
    // Caracteres que no son base64url.
    expect(
      validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO.slice(0, 42)}+"}`),
    ).toBeNull();
    expect(
      validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO.slice(0, 42)}/"}`),
    ).toBeNull();
    // Con padding, como lo codificaría un codificador ajeno a la app.
    expect(
      validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO.slice(0, 40)}AA=="}`),
    ).toBeNull();
    expect(
      validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO.replace('a', 'á')}"}`),
    ).toBeNull();
  });

  it('devuelve null cuando el JSON no parsea o no es un objeto con los dos campos', () => {
    expect(validarSobreQr('no es json')).toBeNull();
    expect(validarSobreQr('')).toBeNull();
    expect(validarSobreQr('{"type":"senior-pairing","token":}')).toBeNull();
    // Ni lista, ni número, ni cadena JSON válidas.
    expect(validarSobreQr('[1]')).toBeNull();
    expect(validarSobreQr('42')).toBeNull();
    expect(
      validarSobreQr(`"${TOKEN_VALIDO}"`),
    ).toBeNull();
    expect(validarSobreQr('null')).toBeNull();
  });

  it('devuelve null cuando faltan campos o sobra alguno (nada más)', () => {
    expect(validarSobreQr('{"type":"senior-pairing"}')).toBeNull();
    expect(
      validarSobreQr(`{"token":"${TOKEN_VALIDO}"}`),
    ).toBeNull();
    expect(
      validarSobreQr(`{"type":"senior-pairing","token":"${TOKEN_VALIDO}","nota":"hola"}`),
    ).toBeNull();
    expect(
      validarSobreQr(
        `{"type":"senior-pairing","token":"${TOKEN_VALIDO}","seniorId":"abc"}`,
      ),
    ).toBeNull();
  });

  it('no lanza nunca con entrada cualesquiera: devuelve null', () => {
    expect(validarSobreQr('{"type":null,"token":null}')).toBeNull();
    expect(validarSobreQr('{"type":123,"token":456}')).toBeNull();
    expect(validarSobreQr('{"type":"senior-pairing","token":null}')).toBeNull();
  });
});
