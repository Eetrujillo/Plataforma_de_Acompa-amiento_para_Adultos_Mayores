import {
  MAX_NOTA,
  MENSAJE_NOTA_LOCAL,
  contarPuntosDeCodigo,
  diaAnterior,
  diaSiguiente,
  esDiaDeCalendario,
  horaDeLaNota,
  normalizarContenido,
  validarContenido,
} from '../nota';

/**
 * Las reglas de la nota que el cliente puede juzgar ANTES de la red
 * (`docs/logbook-api.md`, skill `bitacora-hexagonal` §4): el contenido se
 * normaliza igual que en el servidor y se cuenta en PUNTOS DE CÓDIGO, el
 * tope es 1000, y el día es un día de calendario `YYYY-MM-DD`. El cliente
 * ayuda; el servidor decide (S2).
 */

describe('normalizarContenido · la MISMA regla del servidor', () => {
  it('colapsa los espacios internos y recorta los bordes', () => {
    expect(normalizarContenido('  Almuerzo   completo \n y caminata  ')).toBe(
      'Almuerzo completo y caminata',
    );
  });

  it('un texto de sólo espacios queda vacío', () => {
    expect(normalizarContenido('   ')).toBe('');
  });
});

describe('contarPuntosDeCodigo', () => {
  it('un emoji es UN punto de código, no dos unidades UTF-16', () => {
    expect('😀'.length).toBe(2);
    expect(contarPuntosDeCodigo('😀')).toBe(1);
  });

  it('un acento es un punto de código', () => {
    expect(contarPuntosDeCodigo('canción')).toBe(7);
  });
});

describe('validarContenido · 1 a 1000 puntos de código', () => {
  it('vacío y sólo espacios son el mismo mensaje local', () => {
    expect(validarContenido('')).toBe(MENSAJE_NOTA_LOCAL);
    expect(validarContenido('    ')).toBe(MENSAJE_NOTA_LOCAL);
  });

  it('exactamente 1000 emojis entra', () => {
    expect(MAX_NOTA).toBe(1000);
    expect(validarContenido('😀'.repeat(MAX_NOTA))).toBeNull();
  });

  it('1001 puntos de código no entra', () => {
    expect(validarContenido('a'.repeat(MAX_NOTA + 1))).toBe(MENSAJE_NOTA_LOCAL);
  });

  it('los espacios de sobra no cuentan: se valida el texto normalizado', () => {
    const conSobra = `  ${'a'.repeat(MAX_NOTA)}  `;
    expect(validarContenido(conSobra)).toBeNull();
  });
});

describe('esDiaDeCalendario · la forma exacta del contrato', () => {
  it('acepta un día que existe', () => {
    expect(esDiaDeCalendario('2026-03-14')).toBe(true);
    expect(esDiaDeCalendario('2028-02-29')).toBe(true);
  });

  it('rechaza una fecha que no existe, otra forma o el vacío', () => {
    expect(esDiaDeCalendario('2026-02-30')).toBe(false);
    expect(esDiaDeCalendario('2027-02-29')).toBe(false);
    expect(esDiaDeCalendario('2026-3-4')).toBe(false);
    expect(esDiaDeCalendario('14/03/2026')).toBe(false);
    expect(esDiaDeCalendario('2026-03-14T10:00')).toBe(false);
    expect(esDiaDeCalendario('')).toBe(false);
  });
});

describe('diaAnterior y diaSiguiente · aritmética de calendario, sin zonas', () => {
  it('cruza el borde del mes y del año', () => {
    expect(diaAnterior('2026-03-01')).toBe('2026-02-28');
    expect(diaAnterior('2026-01-01')).toBe('2025-12-31');
    expect(diaSiguiente('2026-12-31')).toBe('2027-01-01');
    expect(diaSiguiente('2026-02-28')).toBe('2026-03-01');
  });

  it('respeta el 29 de febrero de un año bisiesto', () => {
    expect(diaAnterior('2028-03-01')).toBe('2028-02-29');
    expect(diaSiguiente('2028-02-28')).toBe('2028-02-29');
  });

  it('un día que no es de calendario es el mismo día, sin inventar', () => {
    expect(diaAnterior('2026-02-30')).toBe('2026-02-30');
    expect(diaSiguiente('no-es-un-dia')).toBe('no-es-un-dia');
  });
});

describe('horaDeLaNota · la hora del servidor en la zona del perfil (RG-5)', () => {
  it('13:00 UTC son las 08:00 de Bogotá', () => {
    expect(horaDeLaNota('2026-03-14T13:00:00.000Z', 'America/Bogota')).toBe('08:00');
  });

  it('la medianoche de Bogotá sigue siendo el día del perfil, no el de UTC', () => {
    expect(horaDeLaNota('2026-03-15T05:00:00.000Z', 'America/Bogota')).toBe('00:00');
  });
});
