import { esMedicion } from '../medicion';

/**
 * La guarda de la medición (T3): sólo un punto completo del contrato entra
 * al cuerpo de un envío o de un SOS.
 */
describe('esMedicion · la guarda del punto', () => {
  it('un punto completo del contrato entra', () => {
    expect(
      esMedicion({ lat: 4.711, lng: -74.0721, accuracy: 8, capturedAt: '2026-01-05T14:22:00.000Z' }),
    ).toBe(true);
  });

  it('un punto sin accuracy entra (la clave es opcional)', () => {
    expect(
      esMedicion({ lat: 4.711, lng: -74.0721, capturedAt: '2026-01-05T14:22:00.000Z' }),
    ).toBe(true);
  });

  it('sin capturedAt no hay punto: la captura ES el instante', () => {
    expect(esMedicion({ lat: 4.711, lng: -74.0721 })).toBe(false);
  });

  it('una latitud fuera de rango no entra', () => {
    expect(esMedicion({ lat: 95, lng: -74, capturedAt: '2026-01-05T14:22:00.000Z' })).toBe(false);
  });

  it('una longitud fuera de rango no entra', () => {
    expect(esMedicion({ lat: 4, lng: -200, capturedAt: '2026-01-05T14:22:00.000Z' })).toBe(false);
  });

  it('un número no finito no entra', () => {
    expect(
      esMedicion({ lat: Number.NaN, lng: -74, capturedAt: '2026-01-05T14:22:00.000Z' }),
    ).toBe(false);
  });

  it('una accuracy que no es número no entra', () => {
    expect(
      esMedicion({
        lat: 4.711,
        lng: -74.0721,
        accuracy: '8',
        capturedAt: '2026-01-05T14:22:00.000Z',
      }),
    ).toBe(false);
  });

  it('lo que no es objeto no entra', () => {
    expect(esMedicion(null)).toBe(false);
    expect(esMedicion('punto')).toBe(false);
    expect(esMedicion(undefined)).toBe(false);
  });
});
