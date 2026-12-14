import { INTERVALO_ENVIO_UBICACION_MS } from '../envio';

/**
 * P23 · T2 (S5): la cadencia es UNA constante nombrada — treinta minutos,
 * la del anteproyecto y de `docs/location-api.md` — y vive en un solo
 * lugar. Ningún número suelto en un timer.
 */
describe('envio · la cadencia del punto de seguimiento (S5)', () => {
  it('el intervalo del envío es 30 minutos, en un solo lugar', () => {
    expect(INTERVALO_ENVIO_UBICACION_MS).toBe(30 * 60 * 1000);
  });
});
