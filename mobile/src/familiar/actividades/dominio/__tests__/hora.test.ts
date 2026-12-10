import { fechaDePared, horaDePared } from '../hora';

/**
 * RG-5: el cliente no inventa horas. La fecha y hora que se MUESTRAN se
 * resuelven con `Intl` a partir del instante (`scheduledAt`) y de la zona
 * que el SERVIDOR ya guardó — mismo instante, misma zona, distinta pared —,
 * sin aritmética propia (ni 24 h, ni offsets a mano).
 */

describe('horaDePared · la hora de pared que el servidor ya resolvió', () => {
  it('el mismo instante dice pared distinta según la zona del snapshot', () => {
    // El par de la tabla del contrato: `2026-03-14T08:30` de pared.
    expect(horaDePared('2026-03-14T13:30:00.000Z', 'America/Bogota')).toBe('2026-03-14 08:30');
    expect(horaDePared('2026-03-14T07:30:00.000Z', 'Europe/Madrid')).toBe('2026-03-14 08:30');
  });

  it('una noche y la medianoche con horaCycle h23 (00, no 24)', () => {
    expect(horaDePared('2026-03-14T05:00:00.000Z', 'America/Bogota')).toBe('2026-03-14 00:00');
  });

  it('una zona con cambio de horario mueve el instante y deja la pared igual', () => {
    // Madrid es UTC+2 en el verano europeo: 10:30 de pared son 08:30Z.
    expect(horaDePared('2026-07-14T08:30:00.000Z', 'Europe/Madrid')).toBe('2026-07-14 10:30');
  });
});

describe('fechaDePared · la fecha local que prefierte el formulario de edición', () => {
  it('saca el YYYY-MM-DD de la pared mostrada', () => {
    expect(fechaDePared('2026-03-14 08:30')).toBe('2026-03-14');
  });
});
