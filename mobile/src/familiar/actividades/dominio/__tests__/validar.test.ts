import {
  FIN_DE_SERIE_MAX_DIAS,
  MAX_LARGO_TITULO,
  MENSAJE_FECHA_HORA_LOCAL,
  MENSAJE_RANGO_DE_SERIE_LOCAL,
  MAX_TOPE_DE_SERIE,
  MENSAJE_DIAS_DE_SERIE_LOCAL,
  MENSAJE_FIN_DE_SERIE_LOCAL,
  MENSAJE_TITULO_LOCAL,
  diaDeLaSemanaISO,
  diasEntre,
  filtrarFecha,
  filtrarHora,
  normalizarDiasDeSemana,
  normalizarTitulo,
  sumarDias,
  validarFechaYHora,
  validarReglaDeRepeticion,
  validarTitulo,
} from '../validar';

/**
 * Las reglas del formulario P17 son la MISMA regla del contrato
 * `docs/activities-api.md`: título 1..60 en PUNTOS DE CÓDIGO tras
 * normalizar (skill activities-hexagonal §3), `localDateTime` con la forma
 * EXACTA `YYYY-MM-DDTHH:mm` sin zona (RG-5: la zona la resuelve el
 * servidor), y la regla de repetición de la skill activities-scheduler:
 * días 1..7 ISO únicos, EXACTAMENTE un fin y `endsAt` no anterior a la
 * primera ocurrencia ni a más de 3 660 días de ella.
 */

describe('normalizarTitulo y validarTitulo · la regla del título', () => {
  it('colapsa espacios internos y bordes, la MISMA regla del backend', () => {
    expect(normalizarTitulo('  Caminata   matutina  ')).toBe('Caminata matutina');
  });

  it('un título vacío o sólo espacios falla', () => {
    expect(validarTitulo('')).toBe(MENSAJE_TITULO_LOCAL);
    expect(validarTitulo('    ')).toBe(MENSAJE_TITULO_LOCAL);
  });

  it('el tope es 60 PUNTOS DE CÓDIGO: ni un emoji ni un acento cuentan doble', () => {
    expect(validarTitulo('😀'.repeat(MAX_LARGO_TITULO))).toBeNull();
    expect(validarTitulo('😀'.repeat(MAX_LARGO_TITULO + 1))).toBe(MENSAJE_TITULO_LOCAL);
    expect(validarTitulo('á'.repeat(MAX_LARGO_TITULO))).toBeNull();
    expect(validarTitulo('á'.repeat(MAX_LARGO_TITULO + 1))).toBe(MENSAJE_TITULO_LOCAL);
  });

  it('los espacios dobles no hacen el título más largo que el mismo sin ellos', () => {
    // 58 x + doble espacio + y: 61 crudos pero 60 YA normalizados.
    expect(validarTitulo('x'.repeat(58) + '  y')).toBeNull();
    expect(validarTitulo('x'.repeat(59) + '  y')).toBe(MENSAJE_TITULO_LOCAL);
  });
});

describe('validarFechaYHora · la forma EXACTA YYYY-MM-DDTHH:mm', () => {
  it('acepta una fecha y hora válidas', () => {
    expect(validarFechaYHora('2026-03-14', '08:30')).toBeNull();
    expect(validarFechaYHora('2024-02-29', '00:00')).toBeNull();
  });

  it('rechaza una fecha inexistente en el calendario (RG-5)', () => {
    expect(validarFechaYHora('2026-02-30', '08:30')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('2025-02-29', '08:30')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('2026-13-01', '08:30')).toBe(MENSAJE_FECHA_HORA_LOCAL);
  });

  it('rechaza horas que no son la forma del contrato', () => {
    expect(validarFechaYHora('2026-03-14', '24:00')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('2026-03-14', '08:60')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('2026-03-14', '8:30')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('2026-03-14', '08:30:15')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('', '08:30')).toBe(MENSAJE_FECHA_HORA_LOCAL);
    expect(validarFechaYHora('2026-03-14', '')).toBe(MENSAJE_FECHA_HORA_LOCAL);
  });

  it('el cliente NO calcula: la zona del pedido no entra por acá', () => {
    // La fecha/hora que el formulario manda es hora de pared SIN zona; el
    // servidor la resuelve contra el timezone del perfil.
    expect(validarFechaYHora('2026-03-16', '09:30')).toBeNull();
  });
});

describe('calendario de la serie', () => {
  it('diaDeLaSemanaISO: 1 = lunes … 7 = domingo', () => {
    expect(diaDeLaSemanaISO('2026-03-16')).toBe(1); // lunes
    expect(diaDeLaSemanaISO('2026-03-21')).toBe(6); // sábado
    expect(diaDeLaSemanaISO('2026-03-22')).toBe(7); // domingo
  });

  it('sumarDias cruza meses y años sin perder un día', () => {
    expect(sumarDias('2026-03-30', 1)).toBe('2026-03-31');
    expect(sumarDias('2025-12-31', 1)).toBe('2026-01-01');
    expect(sumarDias('2024-02-28', 1)).toBe('2024-02-29');
    expect(sumarDias('2025-02-28', 1)).toBe('2025-03-01');
  });

  it('diasEntre cuenta días de calendario', () => {
    expect(diasEntre('2026-03-14', '2026-03-15')).toBe(1);
    expect(diasEntre('2026-03-15', '2026-03-14')).toBe(-1);
    expect(diasEntre('2026-03-14', '2026-03-14')).toBe(0);
  });
});

describe('normalizarDiasDeSemana · la regla de daysOfWeek', () => {
  it('acepta cualquier orden y elimina repetidos, como el servidor', () => {
    expect(normalizarDiasDeSemana([3, 1, 5])).toEqual([3, 1, 5]);
    expect(normalizarDiasDeSemana([5, 1])).toEqual([5, 1]);
  });

  it('vacío, repetido, fuera de rango o no entero no es una regla (HU-014)', () => {
    expect(normalizarDiasDeSemana([])).toBeNull();
    expect(normalizarDiasDeSemana([1, 1, 3])).toBeNull();
    expect(normalizarDiasDeSemana([0])).toBeNull();
    expect(normalizarDiasDeSemana([8])).toBeNull();
    expect(normalizarDiasDeSemana([1.5])).toBeNull();
  });
});

describe('validarReglaDeRepeticion · la serie tiene fin y sólo uno', () => {
  it('DAILY con fecha fin igual al día del anclaje vale: el fin se lee INCLUSIVO', () => {
    const salida = validarReglaDeRepeticion('daily', [], '2026-03-16', '', '2026-03-16');
    expect(salida).toEqual({ ok: true, regla: { tipo: 'daily', dias: [], endsAt: '2026-03-16' } });
  });

  it('endsAt ANTERIOR a la primera ocurrencia no vale (SU frase, no un envío garantizado a caer)', () => {
    expect(validarReglaDeRepeticion('daily', [], '2026-03-15', '', '2026-03-16')).toEqual({
      ok: false,
      mensaje: MENSAJE_RANGO_DE_SERIE_LOCAL,
    });
  });

  it('una fecha mal formada tampoco vale', () => {
    expect(validarReglaDeRepeticion('daily', [], '20-03-2026', '', '2026-03-16')).toEqual({
      ok: false,
      mensaje: MENSAJE_RANGO_DE_SERIE_LOCAL,
    });
  });

  it('un endsAt a más de 3 660 días de la primera ocurrencia no vale (R1-001)', () => {
    const todalaVida = sumarDias('2026-03-16', FIN_DE_SERIE_MAX_DIAS + 1);
    expect(validarReglaDeRepeticion('daily', [], todalaVida, '', '2026-03-16').ok).toBe(false);
    const alLimite = sumarDias('2026-03-16', FIN_DE_SERIE_MAX_DIAS);
    expect(validarReglaDeRepeticion('daily', [], alLimite, '', '2026-03-16').ok).toBe(true);
  });

  it('sin fin, o con los DOS, no es una regla: el formulario no deja enviar una serie sin fin', () => {
    expect(validarReglaDeRepeticion('daily', [], '', '', '2026-03-16')).toEqual({
      ok: false,
      mensaje: MENSAJE_FIN_DE_SERIE_LOCAL,
    });
    expect(validarReglaDeRepeticion('daily', [], '2026-03-20', '5', '2026-03-16')).toEqual({
      ok: false,
      mensaje: MENSAJE_FIN_DE_SERIE_LOCAL,
    });
  });

  it('el tope es un entero de 1 a 366: fuera de ahí no vale', () => {
    expect(validarReglaDeRepeticion('daily', [], '', '1', '2026-03-16')).toEqual({
      ok: true,
      regla: { tipo: 'daily', dias: [], maxOccurrences: 1 },
    });
    expect(validarReglaDeRepeticion('daily', [], '', '366', '2026-03-16')).toEqual({
      ok: true,
      regla: { tipo: 'daily', dias: [], maxOccurrences: MAX_TOPE_DE_SERIE },
    });
    for (const topeMalo of ['0', '367', '2.5', 'cinco']) {
      expect(validarReglaDeRepeticion('daily', [], '', topeMalo, '2026-03-16').ok).toBe(false);
    }
  });

  it('WEEKLY sin días elegidos, o con un día fuera de 1..7 o repetido, no vale', () => {
    expect(validarReglaDeRepeticion('weekly', [], '2026-03-20', '', '2026-03-16')).toEqual({
      ok: false,
      mensaje: MENSAJE_DIAS_DE_SERIE_LOCAL,
    });
    expect(validarReglaDeRepeticion('weekly', [8], '2026-03-20', '', '2026-03-16').ok).toBe(false);
    expect(validarReglaDeRepeticion('weekly', [1, 1], '2026-03-20', '', '2026-03-16').ok).toBe(false);
  });

  it('WEEKLY: el fin se compara contra el PRIMER día elegido, no contra el ancla (R3-001)', () => {
    // El ancla es lunes 16, pero la serie elige viernes (5): la primera
    // ocurrencia es el 20; un fin del 16 es anterior a ELLA.
    expect(validarReglaDeRepeticion('weekly', [5], '2026-03-16', '', '2026-03-16')).toEqual({
      ok: false,
      mensaje: MENSAJE_RANGO_DE_SERIE_LOCAL,
    });
    expect(validarReglaDeRepeticion('weekly', [5], '2026-03-20', '', '2026-03-16')).toEqual({
      ok: true,
      regla: { tipo: 'weekly', dias: [5], endsAt: '2026-03-20' },
    });
  });
});

describe('MENSAJE_*_LOCAL · una sola frase por campo', () => {
  it('las cuatro frases existen y son literales compartidos', () => {
    expect(MENSAJE_DIAS_DE_SERIE_LOCAL).toContain('día');
    expect(MENSAJE_FIN_DE_SERIE_LOCAL).toContain('fin');
    expect(MENSAJE_RANGO_DE_SERIE_LOCAL).toContain('fin');
    expect(MENSAJE_FECHA_HORA_LOCAL).toContain('AAAA-MM-DD');
  });
});

describe('filtrarFecha · el campo sólo acepta AAAA-MM-DD', () => {
  it('deja sólo dígitos y pone los guiones solo mientras se escribe', () => {
    expect(filtrarFecha('2')).toBe('2');
    expect(filtrarFecha('2026')).toBe('2026');
    expect(filtrarFecha('202612')).toBe('2026-12');
    expect(filtrarFecha('20261214')).toBe('2026-12-14');
  });

  it('descarta letras, símbolos y separadores tipeados a mano', () => {
    expect(filtrarFecha('2026/12/14')).toBe('2026-12-14');
    expect(filtrarFecha('26 mar 2026')).toBe('2620-26'); // los dígitos de las letras caen donde caen
    expect(filtrarFecha('AAAA-MM-DD')).toBe('');
    expect(filtrarFecha('2026-12-14-extra')).toBe('2026-12-14');
  });

  it('no crece más allá de ocho dígitos', () => {
    expect(filtrarFecha('202612149999')).toBe('2026-12-14');
  });
});

describe('filtrarHora · el campo sólo acepta HH:mm', () => {
  it('pone los dos puntos solo mientras se escribe', () => {
    expect(filtrarHora('0')).toBe('0');
    expect(filtrarHora('09')).toBe('09');
    expect(filtrarHora('0930')).toBe('09:30');
  });

  it('descarta lo que no es dígito y no crece de cuatro', () => {
    expect(filtrarHora('09:30')).toBe('09:30');
    expect(filtrarHora('9.30 pm')).toBe('93:0');
    expect(filtrarHora('093012')).toBe('09:30');
  });
});
