/**
 * HU-027/T5 — el pin del TEXTO de la retención (S6, C9).
 *
 * El plazo de retención del seguimiento es UNA sola definición del código
 * (`LOCATION_RETENTION_DAYS`, en `locationRetention.ts`) y los DOS textos que
 * el adulto mayor y quien opera leen tienen que decir EL MISMO número:
 *
 * - `docs/location-api.md` (el contrato del área) informa la retención;
 * - `docs/pairing-api.md` lleva el consentimiento que el adulto mayor ve al
 *   vincular.
 *
 * El pin lee los dos documentos con `node:fs` y exige que el párrafo de la
 * retención de cada uno diga la misma cantidad de días que la constante. Un
 * documento sin la frase FALLA: un pin que pase por ausencia no pinnea nada.
 *
 * Sin Mongo y sin arnés: es un pin de documento, como los del S6.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { LOCATION_RETENTION_DAYS } from '../src/modules/location/domain/locationRetention.ts';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = join(THIS_DIR, '..', '..');

/**
 * Lee un documento y devuelve el texto del par `fromHeading` hasta el
 * siguiente encabezado de mismo nivel (`\n## `): el recorte del párrafo de la
 * retención, para que un «días» de otra sección no confunda el pin.
 */
function retentionSection(docPath: string, fromHeading: string): string {
  const raw = readFileSync(join(BACKEND_ROOT, docPath), 'utf8');
  const start = raw.indexOf(fromHeading);
  assert.notEqual(start, -1, `"${docPath}" no tiene la sección "${fromHeading}"`);
  const rest = raw.slice(start + fromHeading.length);
  const end = rest.indexOf('\n## ');
  return end === -1 ? rest : rest.slice(0, end);
}

/** El número de días que el texto declara; falla si la frase no existe. */
function daysStated(section: string, source: `${string}`): number {
  const match = /(\d+)\s*días/.exec(section);
  assert.notEqual(
    match,
    null,
    `la sección de retención de ${source} no dice ningún plazo en días: la S6 exige la frase`,
  );
  return Number(match![1]);
}

test('S6/C9: docs/location-api.md informa el mismo plazo de retención que LOCATION_RETENTION_DAYS', () => {
  const section = retentionSection('docs/location-api.md', '## La retención');
  const stated = daysStated(section, 'docs/location-api.md');
  assert.equal(stated, LOCATION_RETENTION_DAYS);
});

test('S6/C9: el consentimiento que ve el adulto mayor en docs/pairing-api.md dice el mismo plazo que LOCATION_RETENTION_DAYS', () => {
  const section = retentionSection(
    'docs/pairing-api.md',
    '## El consentimiento de ubicación que el adulto mayor ve al vincular',
  );
  const stated = daysStated(section, 'docs/pairing-api.md');
  assert.equal(stated, LOCATION_RETENTION_DAYS);
});
