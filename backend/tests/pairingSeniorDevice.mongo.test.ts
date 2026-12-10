/**
 * HU-012 / T3 — pin contra MongoDB REAL de la desvinculación del dispositivo
 * (S2, S6, S8, S12-S13).
 *
 * La desvinculación es UNA escritura condicional sobre el documento `User` del
 * adulto mayor: filtro `linkStatus: { $ne: 'PENDING' }` y, en la misma
 * operación, `linkStatus` a `PENDING` (S13) y `sessionVersion` + 1 (S12, la
 * misma maquinaria de HU-004 que mata el JWT del teléfono). Este archivo pina
 * las cuatro cosas que el doble en memoria no puede probar:
 *
 * - que los dos efectos viajan juntos y nada más se mueve (la evidencia de la
 *   Ley 1581 queda intacta) — S10/S17;
 * - que un perfil ya `PENDING` devuelve `NOT_LINKED` sin escribir (S8);
 * - que un `sessionVersion` en `null` —el default del alta, porque ningún
 *   perfil del rewrite nace con versión— sube a 1 y no rompe la escritura;
 * - que un documento legacy SIN `linkStatus` se desvincula, el mismo criterio
 *   con el que `MongoosePairingSeniorReader` lo cuenta como vinculado (D12).
 *
 * Misma disciplina del resto de los pines: sin `MONGO_URL` se saltea, se niega a
 * correr contra una base que no empiece con `chk-`, y usa una base propia del
 * archivo porque `node --test` corre los archivos en paralelo.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, Types, type Mongoose } from 'mongoose';

import { createMongooseRedeemSeniorWriter } from '../src/modules/pairing/index.ts';
import { UserModel } from '../src/shared/models/User.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const NOW = new Date('2026-01-01T00:00:00.000Z');
const TERMS_VERSION = '9.9-hu012';

/** Base propia del archivo: comparte host pero no base con los demás pines. */
const DEVICE_MONGO_URL = isolatedUrl(MONGO_URL, '-device') ?? '';

function mongoTest(name: string, body: () => Promise<void>): void {
  test(name, async (t) => {
    if (MONGO_URL === '') {
      t.skip('MONGO_URL no está definida: este pin exige Mongo real');
      return;
    }
    if (!guardAcceptsUrl(MONGO_URL)) {
      throw new Error(
        'El arnés se niega a correr contra la base de MONGO_URL: ' +
          'sólo bases de prueba cuyo nombre empiece con chk- (mearn_db está fuera de límites)',
      );
    }
    await body();
  });
}

let connecting: Promise<Mongoose> | null = null;

function db(): Promise<Mongoose> {
  if (connecting === null) {
    connecting = (async () => {
      const connection = await connect(DEVICE_MONGO_URL);
      await UserModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await UserModel.deleteMany({});
}

/** El documento crudo, sin la hidratación del esquema (ve la ausencia de campos). */
async function rawDoc(seniorId: string): Promise<Record<string, unknown> | null> {
  await db();
  return UserModel.collection.findOne({ _id: new Types.ObjectId(seniorId) });
}

/**
 * Un perfil del rewrite. `sessionVersion` se omite a propósito cuando no se
 * pide: el default del esquema es `null`, igual que en un alta real.
 */
async function seedProfile(input: {
  seniorId: string;
  linkStatus: 'PENDING' | 'LINKED';
  sessionVersion?: number;
}): Promise<void> {
  await db();
  await UserModel.create({
    _id: new Types.ObjectId(input.seniorId),
    email: `senior+${input.seniorId}@seniors.local`,
    fullName: 'Rosa Pérez',
    role: 'SENIOR',
    timezone: 'America/Bogota',
    linkStatus: input.linkStatus,
    ...(input.sessionVersion === undefined ? {} : { sessionVersion: input.sessionVersion }),
    // Ley 1581: la evidencia que el canje escribió — no se toca al desvincular.
    acceptedTermsAt: NOW,
    termsVersion: TERMS_VERSION,
  });
}

/**
 * Un documento anterior al rewrite: lo inserta `insertOne` crudo, porque
 * `create` aplicaría los defaults del esquema (`linkStatus: 'PENDING'`) y el pin
 * dejaría de probar el perfil que existe en la base del VPS.
 */
async function seedLegacyProfile(seniorId: string): Promise<void> {
  await db();
  await UserModel.collection.insertOne({
    _id: new Types.ObjectId(seniorId),
    email: `senior+${seniorId}@seniors.local`,
    fullName: 'Juan Gómez',
    role: 'SENIOR',
    timezone: 'America/Bogota',
    createdAt: NOW,
    updatedAt: NOW,
  });
}

/** El adaptador real: el MISMO objeto que sirve el canje y la desvinculación. */
function adapter(): ReturnType<typeof createMongooseRedeemSeniorWriter> {
  return createMongooseRedeemSeniorWriter();
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  await teardownTestDb(MONGO_URL, DEVICE_MONGO_URL);
});

// S2/S12/S13 — los dos efectos en la MISMA escritura, y nada más se mueve.
mongoTest('S2/S12/S13: LINKED → PENDING y sessionVersion +1 exacto, sin tocar la evidencia', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439011';
  await seedProfile({ seniorId, linkStatus: 'LINKED', sessionVersion: 3 });
  const before = await rawDoc(seniorId);

  const outcome = await adapter().unlinkDevice(seniorId);

  assert.equal(outcome, 'UNLINKED');
  const afterDoc = await rawDoc(seniorId);
  assert.ok(afterDoc !== null);
  // S13: vuelve a PENDING, que es la precondición que exige la emisión del QR.
  assert.equal(afterDoc['linkStatus'], 'PENDING');
  // S12: sube exactamente uno: el `sv` viejo del teléfono deja de coincidir.
  assert.equal(afterDoc['sessionVersion'], 4);

  // S10/S17: sólo `linkStatus` y `sessionVersion` se movieron. La evidencia de
  // la Ley 1581, el correo sintético y la ficha quedan idénticos — si la
  // escritura tocara un tercer campo, este pin lo vería.
  assert.ok(before !== null);
  const expected = { ...before, linkStatus: 'PENDING', sessionVersion: 4 };
  assert.deepEqual(without(afterDoc, 'updatedAt'), without(expected, 'updatedAt'));
  assert.deepEqual(afterDoc['acceptedTermsAt'], NOW);
  assert.equal(afterDoc['termsVersion'], TERMS_VERSION);
});

// S8 — un perfil ya desvinculado no se reescribe: ni la versión ni la fecha.
mongoTest('S8: un perfil PENDING devuelve NOT_LINKED y el documento no cambia', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439022';
  await seedProfile({ seniorId, linkStatus: 'PENDING', sessionVersion: 7 });
  const before = await rawDoc(seniorId);

  const outcome = await adapter().unlinkDevice(seniorId);

  assert.equal(outcome, 'NOT_LINKED');
  const afterDoc = await rawDoc(seniorId);
  // El filtro condicional no matcheó: la escritura no existió, ni siquiera el
  // `updatedAt` de los timestamps se movió.
  assert.deepEqual(afterDoc, before);
  assert.equal(afterDoc?.['sessionVersion'], 7, 'la versión no sube dos veces');
});

// S12 — el caso real: el alta no escribe `sessionVersion`, así que es null.
mongoTest('S12: un sessionVersion en null sube a 1 y no rompe la escritura', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439033';
  await seedProfile({ seniorId, linkStatus: 'LINKED' });
  const before = await rawDoc(seniorId);
  assert.equal(before?.['sessionVersion'], null, 'el default del alta es null');

  const outcome = await adapter().unlinkDevice(seniorId);

  assert.equal(outcome, 'UNLINKED');
  const afterDoc = await rawDoc(seniorId);
  assert.equal(afterDoc?.['linkStatus'], 'PENDING');
  // null se lee como 0 (la lectura de HU-004), así que sube a 1: el `sv: 0` que
  // el canje firmó para este perfil queda invalidado.
  assert.equal(afterDoc?.['sessionVersion'], 1);
});

// S13/D12 — el documento sin el campo cuenta como vinculado, no como pendiente.
mongoTest('S13/D12: un documento legacy sin linkStatus se desvincula', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439044';
  await seedLegacyProfile(seniorId);
  const before = await rawDoc(seniorId);
  assert.equal(before?.['linkStatus'], undefined, 'el legacy no guarda el campo');
  assert.equal(before?.['sessionVersion'], undefined);

  const outcome = await adapter().unlinkDevice(seniorId);

  assert.equal(outcome, 'UNLINKED');
  const afterDoc = await rawDoc(seniorId);
  assert.equal(afterDoc?.['linkStatus'], 'PENDING');
  // `$inc` sobre un campo ausente lo crea con el incremento: 1.
  assert.equal(afterDoc?.['sessionVersion'], 1);
});

// S2 — la adopción del teléfono nuevo: LINKED sigue LINKED y sólo sube la
// versión, en la MISMA escritura condicional que la desvinculación.
mongoTest('S2: adoptDevice deja LINKED, sube sessionVersion +1 exacto y no toca nada más', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439066';
  await seedProfile({ seniorId, linkStatus: 'LINKED', sessionVersion: 3 });
  const before = await rawDoc(seniorId);

  const outcome = await adapter().adoptDevice({ seniorId });

  assert.equal(outcome, true);
  const afterDoc = await rawDoc(seniorId);
  assert.ok(afterDoc !== null);
  // El vínculo no se desarma: el perfil sigue vinculado para el adulto mayor.
  assert.equal(afterDoc['linkStatus'], 'LINKED');
  // Sube exactamente uno: el `sv` viejo del teléfono deja de coincidir.
  assert.equal(afterDoc['sessionVersion'], 4);

  // S10/S17: sólo `sessionVersion` se movió — la evidencia de la Ley 1581 y
  // la ficha quedan idénticas; la adopción no re-escribe el consentimiento.
  assert.ok(before !== null);
  const expected = { ...before, sessionVersion: 4 };
  assert.deepEqual(without(afterDoc, 'updatedAt'), without(expected, 'updatedAt'));
  assert.deepEqual(afterDoc['acceptedTermsAt'], NOW);
  assert.equal(afterDoc['termsVersion'], TERMS_VERSION);
});

mongoTest('S2/S8: adoptDevice sobre un perfil PENDING no matchea y no escribe nada', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439077';
  await seedProfile({ seniorId, linkStatus: 'PENDING', sessionVersion: 5 });
  const before = await rawDoc(seniorId);

  const outcome = await adapter().adoptDevice({ seniorId });

  assert.equal(outcome, false, 'el filtro LINKED no matchea un perfil pendiente');
  const afterDoc = await rawDoc(seniorId);
  // El filtro condicional no matcheó: ni siquiera el `updatedAt` se movió.
  assert.deepEqual(afterDoc, before);
});

mongoTest('S2: un sessionVersion en null adopta subiendo a 1 — el sv: 0 del teléfono viejo muere', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439088';
  await seedProfile({ seniorId, linkStatus: 'LINKED' });
  const before = await rawDoc(seniorId);
  assert.equal(before?.['sessionVersion'], null, 'el default del alta es null');

  const outcome = await adapter().adoptDevice({ seniorId });

  assert.equal(outcome, true);
  const afterDoc = await rawDoc(seniorId);
  assert.equal(afterDoc?.['linkStatus'], 'LINKED');
  // `null` se lee como 0 (la lectura de HU-004 y del guard de sesión): el JWT
  // que el canje firmó con `sv: 0` para este perfil queda invalidado.
  assert.equal(afterDoc?.['sessionVersion'], 1);
});

// S2/S8 — el ciclo completo del MISMO adaptador: canje y desvinculación.
mongoTest('S2: el adaptador sigue vinculando y desvinculando sobre el mismo documento', async () => {
  await clean();
  const seniorId = '507f1f77bcf86cd799439055';
  await seedProfile({ seniorId, linkStatus: 'PENDING' });
  const writer = adapter();

  const linked = await writer.markLinkedWithConsent({
    seniorId,
    acceptedTermsAt: NOW,
    termsVersion: TERMS_VERSION,
  });
  assert.equal(linked, true);
  const afterLink = await rawDoc(seniorId);
  assert.equal(afterLink?.['linkStatus'], 'LINKED');
  assert.equal(afterLink?.['sessionVersion'], null, 'vincular no sube la versión');

  assert.equal(await writer.unlinkDevice(seniorId), 'UNLINKED');
  assert.equal(await writer.unlinkDevice(seniorId), 'NOT_LINKED');
  const afterUnlink = await rawDoc(seniorId);
  assert.equal(afterUnlink?.['linkStatus'], 'PENDING');
  assert.equal(afterUnlink?.['sessionVersion'], 1);
});

/** Copia del documento sin una clave: `updatedAt` lo mueve el motor, no nosotros. */
function without(doc: Record<string, unknown>, key: string): Record<string, unknown> {
  const { [key]: omitted, ...rest } = doc;
  void omitted;
  return rest;
}
