/**
 * HU-013 — el guard de las bases de prueba, en el nivel más barato: sin Mongo.
 *
 * Nació del advisory `R3-001` de la revisión del helper: el guard era la última
 * barrera antes de un `dropDatabase` y no tenía pin propio. Los dos defectos que
 * lo motivaron —un nombre con barra final y uno con un segundo segmento— se
 * comprobaban a mano; acá quedan pineados.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { guardAcceptsUrl, isolatedUrl, testDbSegment } from './support/mongoTestDb.ts';

const AT = 'mongodb://127.0.0.1:4301/';

test('acepta una base de un solo segmento que empiece con chk-', () => {
  assert.equal(testDbSegment(`${AT}chk-hu013-x`), 'chk-hu013-x');
  assert.equal(guardAcceptsUrl(`${AT}chk-hu013-x`), true);
  assert.equal(isolatedUrl(`${AT}chk-hu013-x`, '-auth'), `${AT}chk-hu013-x-auth`);
});

test('normaliza la barra final antes de validar y de derivar', () => {
  assert.equal(testDbSegment(`${AT}chk-x/`), 'chk-x');
  assert.equal(guardAcceptsUrl(`${AT}chk-x/`), true);
  // La derivada es UN segmento: es la misma base que el guard validó.
  assert.equal(isolatedUrl(`${AT}chk-x/`, '-auth'), `${AT}chk-x-auth`);
});

test('rechaza un segundo segmento: la base derivada no puede ser otra', () => {
  assert.equal(testDbSegment(`${AT}chk-x/prod`), null);
  assert.equal(guardAcceptsUrl(`${AT}chk-x/prod`), false);
  assert.equal(isolatedUrl(`${AT}chk-x/prod`, '-auth'), null);
});

test('rechaza un separador escapado en el nombre', () => {
  assert.equal(guardAcceptsUrl(`${AT}chk-x%2Fprod`), false);
  assert.equal(isolatedUrl(`${AT}chk-x%2F..%2Fprod`, '-auth'), null);
});

test('rechaza una base fuera del espacio chk-', () => {
  assert.equal(guardAcceptsUrl(`${AT}prod`), false);
  assert.equal(isolatedUrl(`${AT}prod`, '-auth'), null);
});

test('rechaza la URL vacía y la que no parsea', () => {
  assert.equal(testDbSegment(''), null);
  assert.equal(guardAcceptsUrl(''), false);
  assert.equal(isolatedUrl('', '-auth'), null);
  // R3-001 del round anterior: la URL malformada se pinea en los TRES caminos, no
  // sólo en el que extrae el segmento.
  assert.equal(testDbSegment('no-es-una-url'), null);
  assert.equal(guardAcceptsUrl('no-es-una-url'), false);
  assert.equal(isolatedUrl('no-es-una-url', '-auth'), null);
});
