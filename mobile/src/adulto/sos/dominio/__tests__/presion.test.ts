import {
  INSTRUCCION_SOS,
  MS_PRESION_SOSTENIDA,
  planPresion,
  restaPresion,
  segundosRestantes,
} from '../presion';

describe('presión · el detonante es una constante en un solo lugar (S2)', () => {
  it('el detonante es 3 s, nombrado una sola vez', () => {
    expect(MS_PRESION_SOSTENIDA).toBe(3000);
  });

  it('la instrucción visible antes de tocar dice los 3 s reales (S2)', () => {
    expect(INSTRUCCION_SOS).toBe('Mantené presionado 3 segundos');
  });
});

describe('presión · el plan puro de la prensa (S2, S3)', () => {
  const AHORA = Date.parse('2026-01-01T00:00:00.000Z');

  it('presionar desde el reposo toma el inicio UNA vez (S4)', () => {
    let plan = planPresion({ tipo: 'reposo' }, { tipo: 'presionar', ahora: AHORA });
    plan = planPresion(plan, { tipo: 'presionar', ahora: AHORA + 500 });
    expect(plan).toEqual({ tipo: 'presionando', inicio: AHORA });
  });

  it('soltar vuelve al reposo: el progreso se deshace (S3)', () => {
    const plan = planPresion({ tipo: 'presionando', inicio: AHORA }, { tipo: 'soltar' });
    expect(plan).toEqual({ tipo: 'reposo' });
  });

  it('presionar de nuevo, en reposo sí, toma un inicio nuevo (S2)', () => {
    let plan = planPresion({ tipo: 'reposo' }, { tipo: 'presionar', ahora: AHORA });
    plan = planPresion(plan, { tipo: 'soltar' });
    plan = planPresion(plan, { tipo: 'presionar', ahora: AHORA + 9000 });
    expect(plan).toEqual({ tipo: 'presionando', inicio: AHORA + 9000 });
  });

  it('faltan los ms que la constante pide y ni uno menos', () => {
    expect(restaPresion(AHORA, AHORA)).toBe(MS_PRESION_SOSTENIDA);
    expect(restaPresion(AHORA, AHORA + 1000)).toBe(2000);
    expect(restaPresion(AHORA, AHORA + MS_PRESION_SOSTENIDA)).toBe(0);
    expect(restaPresion(AHORA, AHORA + MS_PRESION_SOSTENIDA + 5000)).toBe(0);
  });

  it('el contador del texto muestra 3, 2, 1 y no baja de 1 en vuelo (S10)', () => {
    expect(segundosRestantes(AHORA, AHORA)).toBe(3);
    expect(segundosRestantes(AHORA, AHORA + 1)).toBe(3);
    expect(segundosRestantes(AHORA, AHORA + 1000)).toBe(2);
    expect(segundosRestantes(AHORA, AHORA + 2000)).toBe(1);
    expect(segundosRestantes(AHORA, AHORA + 2800)).toBe(1);
  });
});
