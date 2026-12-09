import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeHarness, withServer } from './support/registerHarness.ts';

const PAGE = '/verify-email';

/**
 * HU-002: el enlace del correo es `${APP_URL}/verify-email?token=...`. El
 * navegador lo abre con GET, así que el backend tiene que servir la página
 * destino — hoy esa ruta no existe y el enlace cae en el 404 genérico.
 */
test('S1: GET /verify-email responde 200 con la página HTML de confirmación', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const response = await fetch(`${base}${PAGE}?token=un-token-de-prueba`);
    assert.equal(response.status, 200);
    const contentType = response.headers.get('content-type') ?? '';
    assert.match(contentType, /text\/html/);
    const html = await response.text();
    assert.match(html, /Confirmar mi correo/, 'la página ofrece el botón de confirmación');
    assert.match(html, /\/api\/auth\/verify-email/, 'la página llama a la API de verificación');
  });
});

/**
 * S5/D1: el token nunca se interpola en el HTML — la página lo lee del query
 * con JS en el momento del clic. Un token malicioso no puede inyectar markup.
 */
test('S2: el token de la query no aparece interpolado en el HTML', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const malicious = '<script>alert(1)</script>';
    const response = await fetch(
      `${base}${PAGE}?token=${encodeURIComponent(malicious)}`,
    );
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(!html.includes('<script>alert(1)</script>'), 'el token no se refleja en el HTML');
    assert.match(html, /Confirmar mi correo/);
  });
});

/** Sin token la página sigue siendo utilizable: muestra que el enlace no es válido. */
test('S3: GET /verify-email sin token responde 200 con el aviso de enlace inválido', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const response = await fetch(base + PAGE);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /no es válido|venció|ya se us/i);
  });
});

/** Página con token pero sin sesión ni estado: es pública y no toca el repositorio. */
test('S4: la página es pública y no consulta el repositorio', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const before = harness.repo.stateLookups + harness.repo.findByEmailCalls;
    const response = await fetch(`${base}${PAGE}?token=abc`);
    assert.equal(response.status, 200);
    assert.equal(harness.repo.stateLookups + harness.repo.findByEmailCalls, before);
  });
});
