/**
 * R3/T3 — pines HTTP de la ficha médica abierta al adulto mayor
 * (odd/tasks/ruta-medica-senior.md, S6/S7).
 *
 * `GET /api/seniors/:id/medical` pasa de `requireCaregiver` a
 * `requireActivityActor` —el guard compuesto que ya abrió la rutina y la
 * decisión— y la autorización fina la resuelve el caso de uso
 * (`GetSeniorMedicalRecord`): la ficha la lee quien es dueño del perfil
 * (`SENIOR_SELF`) o quien tiene vínculo `ACTIVE` con él. La etiqueta `OWNER`
 * **no** hace falta para leer: leer no es decidir.
 *
 * Cualquier otro caso es el mismo `404 SENIOR_NOT_FOUND`, byte a byte, sea
 * ajeno, inexistente, mal formado o un familiar sin vínculo (S7): un `404`
 * que se distinga del otro filtraría la existencia del perfil.
 *
 * Cada pin captura el EFECTO OBSERVABLE COMPLETO: status, cuerpo serializado
 * y que la lectura no escribió nada — se compara una instantánea profunda del
 * repositorio de seniors antes y después de cada caso (S6 pin 8).
 *
 * El gemelo `seniorMedicalRead.mongo.test.ts` pina lo mismo contra el modelo
 * Mongoose REAL: el documento persistido (`updatedAt`, `linkStatus`,
 * `sessionVersion` incluidos) y `findSeniorProfileById`, la única lectura de
 * producción de una sesión `SENIOR`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { SENIOR_NOT_FOUND_MESSAGE } from '../src/modules/seniors/application/loadAccessibleSenior.ts';
import { MISSING_TOKEN_MESSAGE } from '../src/shared/middlewares/authMiddleware.ts';
import {
  FIXED_NOW,
  TEST_JWT_SECRET,
  VALID_BODY,
  errorEnvelope,
  get,
  makeHarness,
  post,
  withServer,
} from './support/registerHarness.ts';
import type { Harness } from './support/registerHarness.ts';
import { InMemoryUserRepository } from './support/registerHarness.ts';

const SENIORS = '/api/seniors';

/**
 * Instantánea profunda del doble de seniors: perfiles, vínculos y los
 * contadores de escritura. `deepEqual` contra esta forma es el pin 8 de S6:
 * la lectura no escribe — perfiles, vínculos ni contadores cambian.
 */
function snapshotOf(harness: Harness): unknown {
  return {
    profiles: structuredClone([...harness.seniorRepo.profiles.entries()]),
    links: structuredClone(harness.seniorRepo.links),
    createCalls: harness.seniorRepo.createCalls,
    linkCalls: harness.seniorRepo.linkCalls,
    revokeCalls: harness.seniorRepo.revokeCalls,
    revokeWrites: harness.seniorRepo.revokeWrites,
  };
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/**
 * Registra y loguea un familiar por HTTP real: la sesión del pipeline de tests
 * es la misma que la del panel (registro + verificación + login).
 */
async function seedCaregiver(
  harness: Harness,
  base: string,
  email: string,
): Promise<{ token: string; userId: string }> {
  const registered = await post(base, '/api/auth/register', { ...VALID_BODY, email });
  assert.equal(registered.status, 201, `cuerpo: ${registered.text}`);
  const userId = (registered.json as { user: { id: string } }).user.id;
  harness.repo.verifiedAt.set(email, FIXED_NOW);
  const logged = await post(base, '/api/auth/login', { email, password: VALID_BODY.password });
  assert.equal(logged.status, 200, `cuerpo: ${logged.text}`);
  const token = (logged.json as { token: string }).token;
  return { token, userId };
}

/** Da de alta un perfil por HTTP y devuelve su `id`. */
async function createSenior(base: string, token: string, fullName = 'Rosa Pérez'): Promise<string> {
  const created = await post(
    base,
    SENIORS,
    {
      fullName,
      timezone: 'America/Bogota',
      bloodType: 'O+',
      allergies: ['penicilina'],
      conditions: ['hipertensión'],
      medications: ['losartán'],
      emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
    },
    auth(token),
  );
  assert.equal(created.status, 201, `cuerpo: ${created.text}`);
  return (created.json as { id: string }).id;
}

/** Una sesión `SENIOR` sin credenciales (L3): la cuenta se siembra directamente. */
function seniorSession(harness: Harness, seniorId: string, email: string): string {
  harness.repo.users.set(email, {
    id: seniorId,
    email,
    fullName: 'Rosa Pérez',
    role: 'SENIOR',
  });
  return jwt.sign({ sub: seniorId, email, role: 'SENIOR', sv: 0 }, TEST_JWT_SECRET);
}

/**
 * S6-7: el lector de sesión reporta un rol que NO es ni `CAREGIVER` ni
 * `SENIOR` para una cuenta real. Es la única forma de llegar a la rama `403`
 * del guard compuesto: `UserRole` está cerrado a los dos roles y el JWT no
 * decide el rol — lo decide esta lectura por `sub`, que es exactamente el
 * camino de producción (docs/arnes-defectos-conocidos.md, rama 403 del guard).
 */
class SessionReaderWithAlienRole extends InMemoryUserRepository {
  private readonly alienId: string;

  constructor(alienId: string) {
    super();
    this.alienId = alienId;
  }

  override async findSessionUserById(id: string) {
    const user = await super.findSessionUserById(id);
    if (user === null || user.id !== this.alienId) return user;
    return { ...user, role: 'ADMIN' };
  }
}

test('S6-1/S6-8: el adulto mayor lee su propia ficha → 200 y la lectura no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-ficha@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const seniorToken = seniorSession(harness, seniorId, 'ficha-lectura@example.com');
    const antes = snapshotOf(harness);

    const ficha = await get(base, `${SENIORS}/${seniorId}/medical`, auth(seniorToken));

    assert.equal(ficha.status, 200, `cuerpo: ${ficha.text}`);
    const body = ficha.json as Record<string, unknown>;
    // S5: la proyección no gana ni pierde campos — exactamente la ficha.
    assert.deepEqual(Object.keys(body).sort(), [
      'allergies',
      'bloodType',
      'conditions',
      'emergencyContact',
      'medications',
    ]);
    assert.equal(body['bloodType'], 'O+');
    assert.deepEqual(body['allergies'], ['penicilina']);
    assert.deepEqual(body['conditions'], ['hipertensión']);
    assert.deepEqual(body['medications'], ['losartán']);
    assert.deepEqual(body['emergencyContact'], {
      fullName: 'Ana Pérez',
      phone: '+573001234567',
    });

    // S6-8: lectura pura — perfiles, vínculos y contadores quedaron iguales.
    assert.deepEqual(snapshotOf(harness), antes);
  });
});

test('S6-2/S6-3/S6-8: ajeno, inexistente y mal formado son el mismo 404 byte a byte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-ajena@example.com');
    const seniorId = await createSenior(base, dueña.token, 'Rosa Pérez');
    const otroId = await createSenior(base, dueña.token, 'Marta Gómez');
    const seniorToken = seniorSession(harness, seniorId, 'ficha-ajena@example.com');
    const antes = snapshotOf(harness);

    // id de un CAREGIVER (cuenta real, no de senior) también cae en el 404.
    const casos = [otroId, dueña.userId, '507f1f77bcf86cd7994390aa', 'no-es-un-id'];
    const texts: string[] = [];
    for (const id of casos) {
      const result = await get(base, `${SENIORS}/${id}/medical`, auth(seniorToken));
      assert.equal(result.status, 404, `cuerpo (id ${id}): ${result.text}`);
      const envelope = errorEnvelope(result.json);
      assert.equal(envelope.code, 'SENIOR_NOT_FOUND');
      assert.equal(envelope.message, SENIOR_NOT_FOUND_MESSAGE);
      // El 404 no delata cuál de los cuatro casos fue (S7).
      assert.equal(envelope.details, undefined);
      texts.push(result.text);
    }
    // Byte a byte: distinguirlos confirmaría que un id existe.
    assert.equal(new Set(texts).size, 1);

    assert.deepEqual(snapshotOf(harness), antes);
  });
});

test('S6-4: CAREGIVER vinculado sigue viendo la ficha → 200, la lectura no escribe', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-vinculada@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const antes = snapshotOf(harness);

    const ficha = await get(base, `${SENIORS}/${seniorId}/medical`, auth(dueña.token));

    assert.equal(ficha.status, 200, `cuerpo: ${ficha.text}`);
    const body = ficha.json as Record<string, unknown>;
    assert.deepEqual(Object.keys(body).sort(), [
      'allergies',
      'bloodType',
      'conditions',
      'emergencyContact',
      'medications',
    ]);
    assert.equal(body['bloodType'], 'O+');

    assert.deepEqual(snapshotOf(harness), antes);
  });
});

test('S6-5/S6-8: familiar sin vínculo recibe el mismo 404 byte a byte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-muestra@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const ajena = await seedCaregiver(harness, base, 'sin-vinculo@example.com');
    const antes = snapshotOf(harness);

    // Referencias del mismo 404: un id inexistente y uno mal formado.
    const referencias = [
      await get(base, `${SENIORS}/507f1f77bcf86cd7994390aa/medical`, auth(ajena.token)),
      await get(base, `${SENIORS}/no-es-un-id/medical`, auth(ajena.token)),
    ];
    for (const [index, result] of referencias.entries()) {
      assert.equal(result.status, 404, `cuerpo (${index}): ${result.text}`);
      assert.equal(errorEnvelope(result.json).code, 'SENIOR_NOT_FOUND');
    }

    // El sin vínculo sobre un perfil REAL: el mismo cuerpo, no una pista.
    const ajeno = await get(base, `${SENIORS}/${seniorId}/medical`, auth(ajena.token));
    assert.equal(ajeno.status, 404, `cuerpo: ${ajeno.text}`);
    assert.equal(errorEnvelope(ajeno.json).code, 'SENIOR_NOT_FOUND');
    assert.equal(errorEnvelope(ajeno.json).details, undefined);
    assert.equal(new Set([...referencias.map((r) => r.text), ajeno.text]).size, 1);

    assert.deepEqual(snapshotOf(harness), antes);
  });
});

/**
 * R3-F7 — el 404 no distingue roles tampoco ENTRE roles. Los pines de arriba
 * comparan cuerpos dentro de cada rol; la comparación que faltaba es la de un
 * `SENIOR` contra un `CAREGIVER`: el contrato promete el mismo cuerpo byte a
 * byte en todos los casos, así que un mensaje por rol (o un `details` por
 * rol) tiene que romper esta suite.
 */
test('R3-F7: el 404 de un SENIOR y el de un CAREGIVER son el mismo cuerpo byte a byte', async () => {
  const harness = makeHarness();
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-entre-roles@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const otro = await createSenior(base, dueña.token, 'Marta Gómez');
    const ajena = await seedCaregiver(harness, base, 'caregiver-ajena@example.com');
    const seniorToken = seniorSession(harness, seniorId, 'senior-ajeno@example.com');
    const antes = snapshotOf(harness);

    // El 404 de un SENIOR (perfil ajeno REAL) y el de un CAREGIVER sin vínculo
    // (perfil real): los dos la misma respuesta, byte a byte.
    const seniorAjeno = await get(base, `${SENIORS}/${otro}/medical`, auth(seniorToken));
    const caregiverAjeno = await get(base, `${SENIORS}/${seniorId}/medical`, auth(ajena.token));

    assert.equal(seniorAjeno.status, 404, `cuerpo: ${seniorAjeno.text}`);
    assert.equal(caregiverAjeno.status, 404, `cuerpo: ${caregiverAjeno.text}`);
    const seniorEnvelope = errorEnvelope(seniorAjeno.json);
    const caregiverEnvelope = errorEnvelope(caregiverAjeno.json);
    assert.equal(seniorEnvelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(caregiverEnvelope.code, 'SENIOR_NOT_FOUND');
    assert.equal(seniorEnvelope.details, undefined);
    assert.equal(caregiverEnvelope.details, undefined);
    // La comparación ENTRE roles: si un rol recibiera su propio mensaje, esta
    // igualdad se rompe y con ella la promesa de no filtrar la existencia.
    assert.equal(seniorAjeno.text, caregiverAjeno.text);

    assert.deepEqual(snapshotOf(harness), antes);
  });
});

test('S6-6/S6-7/S6-8: sin sesión 401; otro rol 403 del guard, sin llegar al caso de uso', async () => {
  const rolAjenoEmail = 'rol-ajeno@example.com';
  // El lector con rol ajeno entra por `repository`, antes de armar la app.
  const alienRepo = new SessionReaderWithAlienRole('rol-ajeno-00000000001');
  const harness = makeHarness({ repository: alienRepo });
  await withServer(harness, async (base) => {
    const dueña = await seedCaregiver(harness, base, 'dueña-guards@example.com');
    const seniorId = await createSenior(base, dueña.token);
    const antes = snapshotOf(harness);

    // S6-6: sin sesión → 401, el mensaje de la sesión.
    const sinToken = await get(base, `${SENIORS}/${seniorId}/medical`);
    assert.equal(sinToken.status, 401, `cuerpo: ${sinToken.text}`);
    const sinTokenEnvelope = errorEnvelope(sinToken.json);
    assert.equal(sinTokenEnvelope.code, 'UNAUTHORIZED');
    assert.equal(sinTokenEnvelope.message, MISSING_TOKEN_MESSAGE);

    // S6-7: la cuenta real existe, pero la sesión la resuelve con un rol que
    // no es ni CAREGIVER ni SENIOR → 403 FORBIDDEN con SU mensaje. Si el caso
    // de uso respondiera, sería un 404, no este cuerpo — y el pin de abajo lo
    // PRUEBA en vez de asumirlo: el caso de uso tendría que consultar el
    // vínculo/repo, y `findRoleCalls` seguiría en 0.
    alienRepo.users.set(rolAjenoEmail, {
      id: 'rol-ajeno-00000000001',
      email: rolAjenoEmail,
      fullName: 'Rol Ajeno',
      role: 'CAREGIVER',
    });
    alienRepo.verifiedAt.set(rolAjenoEmail, FIXED_NOW);
    const rolAjenoToken = jwt.sign(
      { sub: 'rol-ajeno-00000000001', email: rolAjenoEmail, role: 'CAREGIVER', sv: 0 },
      TEST_JWT_SECRET,
    );
    const otroRol = await get(base, `${SENIORS}/${seniorId}/medical`, auth(rolAjenoToken));
    assert.equal(otroRol.status, 403, `cuerpo: ${otroRol.text}`);
    const otroRolEnvelope = errorEnvelope(otroRol.json);
    assert.equal(otroRolEnvelope.code, 'FORBIDDEN');
    assert.equal(
      otroRolEnvelope.message,
      'La ruta no está disponible para el rol de la sesión',
    );
    assert.equal(otroRolEnvelope.details, undefined);
    // R3-F5: «el caso de uso nunca corrió» se demuestra, no se asume. El doble
    // cuenta las lecturas de rol (el camino del puerto de actors, hoy retirado
    // de este caso de uso): cero significa que el guard cortó ANTES de
    // consumir nada del slice.
    assert.equal(harness.seniorRepo.findRoleCalls, 0);

    assert.deepEqual(snapshotOf(harness), antes);
  });
});
