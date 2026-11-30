/**
 * La unidad de higiene del arnés: el teardown de las bases de prueba.
 *
 * El predicado se pinea sin Mongo en `mongoTestDb.test.ts`. Acá se pinea lo que
 * sólo se ve con una conexión viva: que borre de verdad la derivada, que nunca
 * toque la configurada, y que **falle cerrado** cuando la conexión quedó
 * apuntando a otra base — `mongoose.connect` reusa la conexión por defecto, así
 * que un teardown que confía en la URL del argumento puede borrar la base
 * equivocada.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { connect, disconnect } from 'mongoose';

import { guardAcceptsUrl, isolatedUrl, teardownTestDb } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const DERIVED = isolatedUrl(MONGO_URL, '-td') ?? '';
const OTHER = isolatedUrl(MONGO_URL, '-other') ?? '';

/** Colecciones de una base, contadas por una conexión nueva. */
async function collectionsOf(url: string): Promise<number> {
  const connection = await connect(url, { serverSelectionTimeoutMS: 10_000 });
  try {
    const db = connection.connection.db;
    if (db === undefined) return -1;
    return (await db.listCollections().toArray()).length;
  } finally {
    await disconnect();
  }
}

test('S3: borra la derivada, nunca la configurada, y falla cerrado si la conexión es otra', async (t) => {
  if (MONGO_URL === '') {
    t.skip('MONGO_URL no está definida: este pin exige Mongo real');
    return;
  }
  if (!guardAcceptsUrl(MONGO_URL)) {
    throw new Error('el arnés se niega a correr contra esta base de MONGO_URL');
  }
  assert.notEqual(DERIVED, '');
  assert.notEqual(OTHER, '');

  // 1) La derivada existe con datos y el teardown la deja vacía de colecciones.
  const seeded = await connect(DERIVED, { serverSelectionTimeoutMS: 10_000 });
  await seeded.connection.collection('td_probe').insertOne({ probe: true });
  await disconnect();
  assert.equal(await collectionsOf(DERIVED), 1, 'la siembra tiene que existir');

  assert.equal(await teardownTestDb(MONGO_URL, DERIVED), true);
  assert.equal(await collectionsOf(DERIVED), 0, 'el teardown dejó colecciones atrás');

  // 2) La base de `MONGO_URL` es el punto de entrada del humano: no se borra.
  assert.equal(await teardownTestDb(MONGO_URL, MONGO_URL), false);

  // 3) Con la conexión puesta en otra base, el teardown mira la conexión viva y
  //    se niega: preferimos basura a borrar la base equivocada.
  const other = await connect(OTHER, { serverSelectionTimeoutMS: 10_000 });
  await other.connection.collection('td_probe').insertOne({ probe: true });
  assert.equal(await teardownTestDb(MONGO_URL, DERIVED), false);
  assert.equal(await collectionsOf(OTHER), 1, 'el teardown borró la base equivocada');
});

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (DERIVED !== '') await teardownTestDb(MONGO_URL, DERIVED);
  if (OTHER !== '') await teardownTestDb(MONGO_URL, OTHER);
});
