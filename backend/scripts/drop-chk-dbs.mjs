#!/usr/bin/env node
/**
 * Limpieza de las bases de prueba que sobrevivieron a una corrida.
 *
 * El arnés ya no las deja (`backend/tests/support/mongoTestDb.ts`: cada archivo
 * deriva su base, la valida con el guard y la borra con `teardownTestDb`), pero
 * las corridas anteriores a ese cambio dejaron bases `chk-*` sembradas en el
 * host. Este script las inventaría y, con autorización explícita, las borra.
 *
 * Falla cerrado a propósito:
 *   - sólo toca nombres que empiezan con `chk-`;
 *   - se niega a correr contra un host que no sea local sin `--force`;
 *   - sin `--apply` no borra nada: imprime el plan.
 *
 * Uso:
 *   MONGO_URL='mongodb://127.0.0.1:4301/chk-higiene?directConnection=true' \
 *     node scripts/drop-chk-dbs.mjs
 *   ... --only='^chk-hu012-'            # limita por regex
 *   ... --apply --only='^chk-hu012-'    # borra lo que el plan mostró
 */
import mongoose from 'mongoose';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
const PREFIX = 'chk-';

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const apply = argv.includes('--apply');
  const force = argv.includes('--force');
  const onlyArg = argv.find((arg) => arg.startsWith('--only='));
  const only = onlyArg === undefined ? null : onlyArg.slice('--only='.length);
  if (apply && only === null) {
    fail('--apply exige --only=<regex>: no se borra todo lo que empiece con chk- de una.');
  }
  return { apply, force, only };
}

function selected(name, only) {
  if (!name.startsWith(PREFIX)) return false;
  if (only === null) return true;
  return new RegExp(only).test(name);
}

async function describe(db, name) {
  const collections = await db.listCollections().toArray();
  const counts = await Promise.all(
    collections.map(async (c) => ({
      name: c.name,
      docs: await db.collection(c.name).countDocuments(),
    })),
  );
  const total = counts.reduce((sum, c) => sum + c.docs, 0);
  return { collections: collections.length, docs: total, detail: counts };
}

const { apply, force, only } = parseArgs(process.argv.slice(2));
const url = process.env.MONGO_URL ?? '';
if (url === '') fail('MONGO_URL no está definida.');

const host = new URL(url).hostname;
if (!LOOPBACK.has(host) && !force) {
  fail(`el host "${host}" no es local: pasá --force si de verdad querés tocarlo.`);
}

const connection = await mongoose.connect(url, { serverSelectionTimeoutMS: 5_000 });
try {
  const admin = connection.connection.db.admin();
  const { databases } = await admin.listDatabases();
  const targets = databases.map((d) => d.name).filter((name) => selected(name, only)).sort();

  if (targets.length === 0) {
    console.log('No hay bases que empiecen con chk- que coincidan.');
  }

  for (const name of targets) {
    const db = connection.connection.db.client.db(name);
    const info = await describe(db, name);
    console.log(`${apply ? 'borrando' : 'planeada'}  ${name}  ${info.collections} colecciones, ${info.docs} documentos`);
    for (const c of info.detail) {
      if (c.docs > 0) console.log(`    ${c.name}: ${c.docs}`);
    }
    if (apply) {
      await db.dropDatabase();
    }
  }

  console.log(
    apply
      ? `\n${targets.length} bases borradas.`
      : `\n${targets.length} bases en el plan. Nada se borró: agregá --apply --only=<regex> para ejecutarlo.`,
  );
} finally {
  await mongoose.disconnect();
}
