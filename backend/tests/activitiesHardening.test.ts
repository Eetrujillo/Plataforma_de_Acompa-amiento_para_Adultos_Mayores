/**
 * HU-013 — S1/S6/S8/S10-S12/S15-S17 por HTTP: el endurecimiento de la ruta.
 *
 * Nació como sonda de la verificación independiente y se quedó como pin: un
 * perfil en Asia/Kathmandu, los campos de zona que el contrato prohíbe mandar
 * en el cuerpo (timezone, scheduledAt, zone, tz), la paridad byte a byte del
 * 404 incluyendo un vínculo REVOKED, ids de 23 y 25 hex, la ausencia de toda
 * ruta de lectura, el borde «exactamente ahora» contra «un milisegundo
 * después», y que crear no toque linkStatus ni los vínculos del perfil.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import {
  TEST_JWT_SECRET,
  del,
  errorEnvelope,
  get,
  makeHarness,
  patch,
  post,
  put,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';

const CG_ID = 'aa0aa0aa0aa0aa0aa0aa0aa1';
const OTHER_CG_ID = 'bb0bb0bb0bb0bb0bb0bb0bb2';
const UNKNOWN = '507f1f77bcf86cd799439099';

function seedCaregiver(harness: Harness, id: string, email: string): string {
  harness.repo.users.set(email, { id, email, fullName: 'Probe Caregiver', role: 'CAREGIVER' });
  return jwt.sign({ sub: id, email, role: 'CAREGIVER', sv: 0 }, TEST_JWT_SECRET);
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function createSenior(
  _harness: Harness,
  base: string,
  token: string,
  timezone: string,
): Promise<string> {
  const res = await post(
    base,
    '/api/seniors',
    {
      fullName: 'Rosa Probe',
      timezone,
      bloodType: 'O+',
      allergies: [],
      conditions: [],
      medications: [],
      emergencyContact: { fullName: 'Ana Probe', phone: '+573001234567' },
    },
    auth(token),
  );
  assert.equal(res.status, 201, `alta de perfil: ${res.text}`);
  return (res.json as { id: string }).id;
}

test('SONDA S1/S8: la zona del PERFIL decide (Asia/Kathmandu, +05:45) y el cliente no elige zona', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const token = seedCaregiver(harness, CG_ID, 'probe1@example.com');
    const seniorId = await createSenior(harness, base, token, 'Asia/Kathmandu');
    const path = `/api/seniors/${seniorId}/activities`;
    const body = { title: 'Caminata', localDateTime: '2026-03-14T08:30' };

    const ok = await post(base, path, body, auth(token));
    assert.equal(ok.status, 201, ok.text);
    const envelope = ok.json as { activity: Record<string, unknown>; warnings: unknown };
    assert.equal(envelope.activity['scheduledAt'], '2026-03-14T02:45:00.000Z');
    assert.equal(envelope.activity['timezone'], 'Asia/Kathmandu');
    assert.equal(ok.headers.get('location'), null);

    // S8: no hay campo para imponer zona ni instante.
    for (const extra of ['timezone', 'scheduledAt', 'zone', 'tz']) {
      const res = await post(base, path, { ...body, [extra]: 'Europe/Madrid' }, auth(token));
      assert.equal(res.status, 400, `${extra}: ${res.text}`);
      assert.equal(errorEnvelope(res.json).code, 'INVALID_BODY', extra);
      assert.deepEqual(errorEnvelope(res.json).details, { field: extra });
    }
    assert.equal(harness.activityRepo.activities.length, 1);
  });
});

test('SONDA S6/S11: ningún camino escribe sin vínculo ACTIVE y los cinco 404 son el mismo texto', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const token = seedCaregiver(harness, CG_ID, 'probe2@example.com');
    const otherToken = seedCaregiver(harness, OTHER_CG_ID, 'probe2b@example.com');
    const seniorId = await createSenior(harness, base, token, 'America/Bogota');
    const body = { title: 'Caminata', localDateTime: '2026-03-14T08:30' };
    const post1 = (id: string, tk: string) => post(base, `/api/seniors/${id}/activities`, body, auth(tk));

    const ajeno = await post1(seniorId, otherToken);
    const inexistente = await post1(UNKNOWN, token);
    const malformado = await post1('no-es-un-id', token);
    const idDeCaregiver = await post1(CG_ID, token);
    const veintitres = await post1('507f1f77bcf86cd79943909', token);
    const veinticinco = await post1('507f1f77bcf86cd7994390999', token);
    const vacio = await post(base, '/api/seniors//activities', body, auth(token));
    // Control: una ruta que YA existía con el mismo patrón y el id vacío.
    const controlVacio = await get(base, '/api/seniors//medical', auth(token));

    // Vínculo revocado: el camino canónico (loadAccessibleSenior) tiene que cerrarlo.
    const link = harness.seniorRepo.links[0];
    assert.ok(link !== undefined);
    harness.seniorRepo.links.splice(0, 1, { ...link, status: 'REVOKED' });
    const revocado = await post1(seniorId, token);
    harness.seniorRepo.links.splice(0, 1, { ...link, status: 'ACTIVE' });

    for (const [label, res] of Object.entries({
      ajeno,
      inexistente,
      malformado,
      idDeCaregiver,
      veintitres,
      veinticinco,
      revocado,
    })) {
      assert.equal(res.status, 404, `${label}: ${res.text}`);
      assert.equal(errorEnvelope(res.json).code, 'SENIOR_NOT_FOUND', label);
      assert.equal(errorEnvelope(res.json).details, undefined, label);
    }
    assert.equal(inexistente.text, ajeno.text);
    assert.equal(malformado.text, ajeno.text);
    assert.equal(idDeCaregiver.text, ajeno.text);
    assert.equal(veintitres.text, ajeno.text);
    assert.equal(veinticinco.text, ajeno.text);
    // El segmento vacío se colapsa en el cliente/URL y no llega a esta ruta: es
    // 404 igual, pero con el código del fallback o el de `/:id` (pre-existente).
    assert.equal(vacio.status, 404, vacio.text);
    assert.equal(controlVacio.status, 404, controlVacio.text);
    assert.ok(!('activity' in (vacio.json as Record<string, unknown>)));
    assert.equal(revocado.text, ajeno.text);
    assert.equal(harness.activityRepo.createCalls, 0);
  });
});

test('SONDA S17: la colección responde la rutina de HU-017 y ver una ocurrencia no existe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const token = seedCaregiver(harness, CG_ID, 'probe3@example.com');
    const seniorId = await createSenior(harness, base, token, 'America/Bogota');
    const path = `/api/seniors/${seniorId}/activities`;
    const item = `${path}/507f1f77bcf86cd799439011`;

    // HU-015: la EDICIÓN llegó a este slice —`PATCH
    // /api/seniors/:id/activities/:activityId`—, así que sin sesión la ruta de la
    // ocurrencia responde el `401` del guard y no el `404` del fallback.
    // HU-017/S14: la LECTURA de la colección también llegó —la rutina del día—,
    // así que con sesión responde `200` con el sobre `{ date, activities }`.
    // Ver UNA ocurrencia sigue sin existir: esa superficie es el 404 genérico.
    const edicionSinSesion = await patch(base, item, { title: 'Caminata' });
    assert.equal(edicionSinSesion.status, 401, edicionSinSesion.text);
    assert.equal(errorEnvelope(edicionSinSesion.json).code, 'UNAUTHORIZED');

    const rutina = await get(base, path, auth(token));
    assert.equal(rutina.status, 200, rutina.text);
    assert.deepEqual(Object.keys(rutina.json as Record<string, unknown>).sort(), [
      'activities',
      'date',
    ]);

    // El `PATCH` y el `HEAD` de la colección: el `PATCH` sigue sin existir —es
    // el fallback—, y el `HEAD` lo atiende la ruta de la rutina, porque Express
    // sirve `HEAD` con el handler de `GET`.
    const patchColeccion = await fetch(`${base}${path}`, {
      method: 'PATCH',
      headers: auth(token),
    });
    assert.equal(patchColeccion.status, 404);
    const headColeccion = await fetch(`${base}${path}`, { method: 'HEAD', headers: auth(token) });
    assert.equal(headColeccion.status, 200);

    const results = [
      await get(base, item, auth(token)),
      await put(base, path, { title: 'x', localDateTime: '2026-03-14T08:30' }, auth(token)),
      await del(base, path, auth(token)),
    ];
    for (const res of results) {
      assert.equal(res.status, 404, `status ${res.status}`);
    }
    // Las tres son el sobre del fallback.
    for (const res of results) {
      const envelope = errorEnvelope((res as { json: unknown }).json);
      assert.equal(envelope.code, 'NOT_FOUND');
    }
    // HU-016: el `DELETE` de una ocurrencia ya existe: sin sesión responde el
    // `401` del guard, y con sesión el `404 ACTIVITY_NOT_FOUND` de S8 —no el
    // fallback—, porque la ruta está declarada aunque el id no exista.
    const retiroSinSesion = await del(base, item);
    assert.equal(retiroSinSesion.status, 401, retiroSinSesion.text);
    const retiroInexistente = await del(base, item, auth(token));
    assert.equal(retiroInexistente.status, 404, retiroInexistente.text);
    assert.equal(errorEnvelope(retiroInexistente.json).code, 'ACTIVITY_NOT_FOUND');
    const listado = results[0] as { json: unknown };
    assert.ok(!('activities' in (listado.json as Record<string, unknown>)));
    assert.equal(harness.activityRepo.activities.length, 0);
  });
});

test('SONDA S15/S13/S14: campos no definidos y tipos raros', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const token = seedCaregiver(harness, CG_ID, 'probe4@example.com');
    const seniorId = await createSenior(harness, base, token, 'America/Bogota');
    const path = `/api/seniors/${seniorId}/activities`;
    const baseBody = { title: 'Caminata', localDateTime: '2026-03-14T08:30' };

    const extras: Record<string, unknown> = {
      status: 'APPROVED',
      createdBy: '507f1f77bcf86cd799439012',
      seniorId: '507f1f77bcf86cd799439011',
      id: '507f1f77bcf86cd799439011',
      approvedBy: '507f1f77bcf86cd799439012',
      approvedAt: '2026-01-01T00:00:00.000Z',
      description: 'con bastón',
    };
    for (const [field, value] of Object.entries(extras)) {
      const res = await post(base, path, { ...baseBody, [field]: value }, auth(token));
      assert.equal(res.status, 400, `${field}: ${res.text}`);
      assert.equal(errorEnvelope(res.json).code, 'INVALID_BODY', field);
      assert.deepEqual(errorEnvelope(res.json).details, { field });
    }

    // HU-014/S5: `repeat` ya no es un campo desconocido; una forma que no es
    // objeto es una regla inválida, no un campo de más.
    const repeat = await post(base, path, { ...baseBody, repeat: 'DAILY' }, auth(token));
    assert.equal(repeat.status, 400);
    assert.equal(errorEnvelope(repeat.json).code, 'INVALID_REPEAT');
    assert.deepEqual(errorEnvelope(repeat.json).details, { field: 'repeat' });

    const casos: [Record<string, unknown>, string][] = [
      [{ title: {}, localDateTime: '2026-03-14T08:30' }, 'INVALID_TITLE'],
      [{ title: 42, localDateTime: '2026-03-14T08:30' }, 'INVALID_TITLE'],
      [{ title: 'x', localDateTime: null }, 'INVALID_SCHEDULED_AT'],
      [{ title: 'x', localDateTime: 1234 }, 'INVALID_SCHEDULED_AT'],
    ];
    for (const [body, code] of casos) {
      const res = await post(base, path, body, auth(token));
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(errorEnvelope(res.json).code, code, JSON.stringify(body));
    }
    assert.equal(harness.activityRepo.createCalls, 0);
  });
});

test('SONDA S10/S12/S16: advertencia con el reloj inyectado y perfil PENDING', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const token = seedCaregiver(harness, CG_ID, 'probe5@example.com');
    const seniorId = await createSenior(harness, base, token, 'America/Bogota');
    const path = `/api/seniors/${seniorId}/activities`;
    const body = { title: 'Caminata', localDateTime: '2026-03-14T08:30' };
    assert.equal(harness.seniorRepo.profiles.get(seniorId)?.linkStatus, 'PENDING');

    const enElBorde = await (async () => {
      harness.clock.now = new Date('2026-03-14T13:30:00.000Z');
      return post(base, path, body, auth(token));
    })();
    assert.equal(enElBorde.status, 201, enElBorde.text);

    harness.clock.now = new Date('2026-03-14T13:30:00.001Z');
    const unMsDespues = await post(base, path, body, auth(token));
    assert.equal(unMsDespues.status, 201, unMsDespues.text);

    const borde = enElBorde.json as { warnings: unknown[]; activity: Record<string, string> };
    const pasado = unMsDespues.json as { warnings: unknown[]; activity: Record<string, string> };
    assert.deepEqual(borde.warnings, []);
    assert.deepEqual(pasado.warnings, [
      { code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' },
    ]);
    assert.equal(pasado.activity['status'], 'PENDING_APPROVAL');
    assert.equal(pasado.activity['createdBy'], CG_ID);
    assert.equal(pasado.activity['createdAt'], '2026-03-14T13:30:00.001Z');
    assert.equal(pasado.activity['updatedAt'], pasado.activity['createdAt']);
    // S12: crear no toca la vinculación.
    assert.equal(harness.seniorRepo.profiles.get(seniorId)?.linkStatus, 'PENDING');
    assert.equal(harness.seniorRepo.links.length, 1);
  });
});
