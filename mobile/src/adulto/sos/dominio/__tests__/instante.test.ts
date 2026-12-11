import {
  HORAS_PASADO_MAXIMAS,
  SEGUNDOS_FUTURO_MAXIMOS,
  aInstanteContrato,
  instanteEnVentana,
} from '../instante';

const HORA = Date.parse('2026-01-01T00:00:00.000Z');

describe('instante · la ventana del contrato (S4)', () => {
  it('las cotas viajan con nombres, no con números mágicos', () => {
    expect(SEGUNDOS_FUTURO_MAXIMOS).toBe(60);
    expect(HORAS_PASADO_MAXIMAS).toBe(24);
  });

  it('el presente está en ventana', () => {
    expect(instanteEnVentana(HORA, HORA)).toBe(true);
  });

  it('el borde de 60 s en el futuro es inclusivo; un ms más, fuera', () => {
    expect(instanteEnVentana(HORA + 60_000, HORA)).toBe(true);
    expect(instanteEnVentana(HORA + 60_001, HORA)).toBe(false);
  });

  it('el borde de 24 h en el pasado es inclusivo; un ms más, fuera', () => {
    const borde = HORA - 24 * 60 * 60 * 1000;
    expect(instanteEnVentana(borde, HORA)).toBe(true);
    expect(instanteEnVentana(borde - 1, HORA)).toBe(false);
  });

  it('dentro de la ventana, en los dos lados, hay aceptación', () => {
    expect(instanteEnVentana(HORA + 59_999, HORA)).toBe(true);
    expect(instanteEnVentana(HORA - 23 * 60 * 60 * 1000, HORA)).toBe(true);
  });
});

describe('instante · la forma que viaja (S4)', () => {
  it('el instante se escribe en ISO-8601 con zona (docs/sos-api.md)', () => {
    expect(aInstanteContrato(HORA)).toBe('2026-01-01T00:00:00.000Z');
    expect(aInstanteContrato(HORA + 1500)).toBe('2026-01-01T00:00:01.500Z');
  });
});
