import { INTERVALO_ENVIO_UBICACION_MS } from '../envio';

/**
 * P23 · T2 (S5): la cadencia es UNA constante nombrada — diez minutos —
 * y vive en un solo lugar. Ningún número suelto en un timer.
 */
describe('envio · la cadencia del punto de seguimiento (S5)', () => {
  it('el intervalo del envío es 10 minutos, en un solo lugar', () => {
    expect(INTERVALO_ENVIO_UBICACION_MS).toBe(10 * 60 * 1000);
  });
});
