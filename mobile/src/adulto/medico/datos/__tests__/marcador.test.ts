import { urlMarcador } from '../marcador';

/**
 * P13 S8: el número que viaja al intent es el DEL CONTRATO, sin normalizar.
 * El servidor ya validó su forma (+, dígitos, espacios, guiones): el cliente
 * no corrige, no antepone código de país, no quita nada.
 */

describe('urlMarcador · el intent del sistema', () => {
  it(' pone el número EXACTO después de tel: — ni un carácter de más (S8)', () => {
    expect(urlMarcador('+573001234567')).toBe('tel:+573001234567');
  });

  it('espacios y guiones del contrato se respetan, no se «normalizan»', () => {
    expect(urlMarcador('+57 300-123-4567')).toBe('tel:+57 300-123-4567');
  });

  it('un número local no recibe código de país inventado', () => {
    expect(urlMarcador('3001234567')).toBe('tel:3001234567');
  });
});
