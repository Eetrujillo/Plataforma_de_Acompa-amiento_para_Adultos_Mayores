/**
 * HU-021/T1 — reglas puras de la nota de bitácora (S2, S4, S6).
 *
 * El contenido se normaliza ANTES de contarse (`collapseSpaces`: espacios
 * internos colapsados y bordes recortados) y se cuenta en PUNTOS DE CÓDIGO,
 * igual que el título de una actividad (HU-013/S4): un emoji o un acento son UN
 * carácter para quien escribe, no dos. La regla es 1..1000 tras normalizar, con
 * un solo código de error para el cliente (INVALID_NOTE).
 *
 * La fábrica no conoce Mongoose ni Express: el caso de uso (T3) traduce estos
 * fallos a errores HTTP y el adaptador (T2) los persiste. Las comprobaciones son
 * invariantes del caller —el caso de uso ya respondió el 400 antes de llegar—,
 * igual que en `createActivity`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_LOG_CONTENT_LENGTH,
  createLogEntry,
  countLogCodePoints,
  isValidLogContent,
  normalizeLogContent,
} from '../src/modules/logbook/domain/logEntry.ts';

test('S4: el contenido se normaliza: espacios colapsados y bordes recortados', () => {
  assert.equal(normalizeLogContent('  Hola   mundo  '), 'Hola mundo');
  // Todo tipo de espacio blanco cuenta: tabs, saltos de línea y Unicode.
  assert.equal(normalizeLogContent('\t Pé  quenos \n día '), 'Pé quenos día');
  // Lo que ya está limpio no cambia.
  assert.equal(normalizeLogContent('Nota del día'), 'Nota del día');
});

test('S4: el límite se cuenta en puntos de código, no en unidades UTF-16', () => {
  // Un emoji son DOS unidades UTF-16 y UN punto de código.
  const emoji = '👵';
  assert.equal(emoji.length, 2);
  assert.equal(countLogCodePoints(emoji), 1);
  // Un acento precompuesto es una sola unidad y un solo punto de código.
  assert.equal(countLogCodePoints('á'), 1);
  // La regla completa: 1000 emojis caben, 1001 no.
  assert.equal(isValidLogContent(emoji.repeat(1000)), true);
  assert.equal(isValidLogContent(emoji.repeat(1001)), false);
  // Ídem con acentos: 1000 con acentos son válidos, 1001 no.
  assert.equal(isValidLogContent('á'.repeat(1000)), true);
  assert.equal(isValidLogContent('á'.repeat(1001)), false);
});

test('S4: la constante del límite es 1000', () => {
  assert.equal(MAX_LOG_CONTENT_LENGTH, 1000);
});

test('S4: vacío, sólo espacios y pasado el límite son inválidos; los tres con una sola regla', () => {
  // Cadena vacía.
  assert.equal(isValidLogContent(''), false);
  // Sólo espacios: tras normalizar queda vacío.
  assert.equal(isValidLogContent('   '), false);
  assert.equal(isValidLogContent('\n\t '), false);
  // 1001 caracteres normales.
  assert.equal(isValidLogContent('a'.repeat(1001)), false);
  // El borde inclusivo: exactamente 1000 es válido.
  assert.equal(isValidLogContent('a'.repeat(1000)), true);
  // Un carácter es válido (mínimo 1, S4: 1..1000).
  assert.equal(isValidLogContent('a'), true);
});

test('S4: un valor que falta o no es texto es inválido, como el título ausente', () => {
  assert.equal(isValidLogContent(undefined), false);
  assert.equal(isValidLogContent(null), false);
  assert.equal(isValidLogContent(42), false);
  assert.equal(isValidLogContent(['nota']), false);
});

test('S2/S6: la fábrica arma el documento con los campos exactos y sin id', () => {
  const now = new Date('2026-03-14T13:30:00.000Z');
  const note = createLogEntry({
    seniorId: '507f1f77bcf86cd799439011',
    date: '2026-03-14',
    timezone: 'America/Bogota',
    content: '  Almuerzo   completo  ',
    createdBy: '507f1f77bcf86cd799439012',
    createdAt: now,
  });

  // El `id` lo pone la persistencia (S1): aquí no existe.
  assert.equal('id' in note, false);
  assert.equal(note.seniorId, '507f1f77bcf86cd799439011');
  assert.equal(note.date, '2026-03-14');
  assert.equal(note.timezone, 'America/Bogota');
  // S4: el contenido se guarda ya normalizado.
  assert.equal(note.content, 'Almuerzo completo');
  assert.equal(note.createdBy, '507f1f77bcf86cd799439012');
  assert.equal(note.createdAt, now);
  // Ninguna clave de más ni de menos.
  assert.deepEqual(
    Object.keys(note).sort(),
    ['content', 'createdBy', 'createdAt', 'date', 'seniorId', 'timezone'].sort(),
  );
});

test('S3/S6: el reloj NO lo lee la fábrica: el instante llega ya fijado por el caso de uso', () => {
  // La fábrica no recibe `clock`: el caso de uso lee el reloj UNA vez y manda
  // el mismo instante como `createdAt`. Un parámetro `clock` sería la segunda
  // lectura que S3 prohíbe.
  const first = createLogEntry({
    seniorId: '507f1f77bcf86cd799439011',
    date: '2026-03-14',
    timezone: 'America/Bogota',
    content: 'nota',
    createdBy: 'x',
    createdAt: new Date('2026-03-14T13:30:00.000Z'),
  });
  const second = createLogEntry({
    seniorId: '507f1f77bcf86cd799439011',
    date: '2026-03-14',
    timezone: 'America/Bogota',
    content: 'nota',
    createdBy: 'x',
    createdAt: new Date('2026-03-14T13:30:00.000Z'),
  });
  assert.equal(first.createdAt.toISOString(), second.createdAt.toISOString());
});

test('S6: la date se guarda como texto YYYY-MM-DD, nunca instante ni Date', () => {
  const note = createLogEntry({
    seniorId: '507f1f77bcf86cd799439011',
    date: '2026-03-14',
    timezone: 'America/Bogota',
    content: 'nota',
    createdBy: 'x',
    createdAt: new Date(),
  });
  assert.equal(typeof note.date, 'string');
  assert.equal(note.date, '2026-03-14');
});
