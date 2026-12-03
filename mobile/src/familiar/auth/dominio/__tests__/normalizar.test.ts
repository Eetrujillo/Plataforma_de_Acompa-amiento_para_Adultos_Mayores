import {
  colapsarEspacios,
  esClaveValida,
  esCorreoValido,
  normalizarCorreo,
  campoDeErrorRegistro,
} from '../normalizar';

/**
 * S5: el correo sale en minúsculas y sin espacios (`Ana@X.com ` viaja como
 * `ana@x.com`); el nombre colapsa espacios como el resto del repo.
 * S6: cada código 400 del registro apunta al campo que le corresponde.
 */
describe('normalizar los datos del registro/entrada (S5, S6)', () => {
  it('el correo queda en minúsculas y sin bordes', () => {
    expect(normalizarCorreo('Ana@X.com ')).toBe('ana@x.com');
  });

  it('el correo con espacios por dentro también se limpia en los bordes, no adentro', () => {
    expect(normalizarCorreo('  cuidador@Example.COM')).toBe('cuidador@example.com');
  });

  it('el nombre colapsa espacios múltiples y bordes', () => {
    expect(colapsarEspacios('Ana    María  del Socorro ')).toBe('Ana María del Socorro');
  });

  it('el nombre colapsa también saltos de línea y tabuladores', () => {
    expect(colapsarEspacios('Esteban\t\nTrujillo')).toBe('Esteban Trujillo');
  });

  it('la clave válida de la regla del contrato: 8 o más, letra y dígito (RF-2.1)', () => {
    expect(esClaveValida('abcdefgh1')).toBe(true);
    // Sin dígito.
    expect(esClaveValida('abcdefgh')).toBe(false);
    // Sin letra.
    expect(esClaveValida('12345678')).toBe(false);
    // Demasiado corta.
    expect(esClaveValida('abc1')).toBe(false);
  });

  it('el formato de correo que el cliente ayuda a mirar', () => {
    expect(esCorreoValido('ana@x.com')).toBe(true);
    expect(esCorreoValido('ana@x')).toBe(false);
    expect(esCorreoValido('@x.com')).toBe(false);
    expect(esCorreoValido('ana.x.com')).toBe(false);
  });
});

describe('campoDeErrorRegistro · cada 400 junto al campo que corresponde (S6)', () => {
  it('INVALID_EMAIL apunta al correo', () => {
    expect(campoDeErrorRegistro('INVALID_EMAIL')).toBe('correo');
  });

  it('WEAK_PASSWORD apunta a la clave', () => {
    expect(campoDeErrorRegistro('WEAK_PASSWORD')).toBe('clave');
  });

  it('EMAIL_ALREADY_REGISTERED apunta al correo', () => {
    expect(campoDeErrorRegistro('EMAIL_ALREADY_REGISTERED')).toBe('correo');
  });

  it('TERMS_NOT_ACCEPTED apunta al casillero de términos', () => {
    expect(campoDeErrorRegistro('TERMS_NOT_ACCEPTED')).toBe('terminos');
  });

  it('un 400 genérico no apunta a ningún campo', () => {
    expect(campoDeErrorRegistro('INVALID_BODY')).toBeNull();
    expect(campoDeErrorRegistro('VALIDATION_ERROR')).toBeNull();
  });
});
