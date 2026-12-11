import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness, withServer, get } from './support/registerHarness.ts';

/**
 * Pin de composición (rol Cuidador T1): el router del slice network queda
 * montado en la app REAL de `buildApp` — no sólo en el arnés del slice. Sin
 * sesión responde el 401 del guard, nunca el 404 del catch-all: un olvido de
 * montaje se ve como 404 y no como 401.
 */
test('el router de la red está montado en la app compuesta', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const res = await get(base, '/api/network/caregivers');
    assert.equal(res.status, 401);
  });
});
