/**
 * HU-027/T4 — el pin de persistencia de la lectura del día de la ubicación
 * contra MongoDB real (S6).
 *
 * El doble en memoria de `locationFakes.ts` filtra y ordena como el caso de
 * uso le pide; este archivo prueba lo que sólo el adaptador Mongoose decide:
 * la lectura del día filtra por la ventana SEMIABIERTA `[from, to)` de la
 * captura en la zona del perfil y ordena por `capturedAt` ASCENDENTE — el
 * orden de la línea de tiempo, no el de inserción: se siembran en desorden a
 * propósito. Es la consulta exacta del índice `{ seniorId, capturedAt: -1 }`
 * que el modelo ya declaró para esto, con el sort explícito (R3-001 de la
 * bitácora: Mongo no garantiza orden sin él).
 *
 * Reglas del arnés (las mismas de `locationPointRepository.mongo.test.ts`):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - La base derivada se dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseLocationPointRepository } from '../src/modules/location/infrastructure/MongooseLocationPointRepository.ts';
import { createLocationPoint } from '../src/modules/location/domain/locationPoint.ts';
import { LocationPointModel } from '../src/shared/models/LocationPoint.ts';
import { dayWindow } from '../src/modules/activities/domain/routine.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const SENIOR_ID = '507f1f77bcf86cd799439011';
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439013';
const BOGOTA = 'America/Bogota';
const DIA = '2025-12-31';

/** Cada archivo corre en su propio proceso y aislado: la base deriva del nombre. */
const READS_MONGO_URL = isolatedUrl(MONGO_URL, '-locationpoint-reads') ?? '';
const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

let connectedOnce = false;

function mongoTest(name: string, body: () => Promise<void>): void {
  test(name, async (t) => {
    if (MONGO_URL === '') {
      t.skip('MONGO_URL no está definida: este pin exige Mongo real');
      return;
    }
    if (!GUARD_ACCEPTS) {
      throw new Error(
        `El arnés se niega a correr contra la base "${testDbSegment(MONGO_URL) ?? 'desconocida'}" de ` +
          'MONGO_URL: sólo bases de prueba cuyo nombre empiece con chk- (mearn_db está fuera de límites)',
      );
    }
    await body();
  });
}

let connecting: Promise<Mongoose> | null = null;

function db(): Promise<Mongoose> {
  if (connecting === null) {
    connecting = (async () => {
      const connection = await connect(READS_MONGO_URL);
      connectedOnce = true;
      // El índice compuesto de la lectura es sujeto del pin: hay que construirlo.
      await LocationPointModel.init();
      return connection;
    })();
  }
  return connecting;
}

/** La ventana SEMIABIERTA del día en la zona del perfil, como la manda el caso de uso. */
function ventana(day: string): { from: Date; to: Date } {
  const window = dayWindow(day, BOGOTA);
  if (window === null) throw new Error(`la ventana de ${day} debería resolver`);
  return window;
}

/** El punto de prueba, por el MISMO camino que producción: la fábrica del dominio. */
function point(capturedAt: Date, seniorId = SENIOR_ID) {
  return createLocationPoint({
    seniorId,
    point: {
      lat: 4.711 + capturedAt.getTime() / 1e12,
      lng: -74.0721,
      capturedAt,
    },
    recordedAt: new Date(capturedAt.getTime() + 5_000),
  });
}

after(async () => {
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, READS_MONGO_URL);
});

// S6 — la lectura del día: filtro por la ventana en la zona y sort explícito.
mongoTest('S6: listByDay filtra la ventana [from, to) del día del perfil y ordena capturedAt ascendente', async () => {
  await db();
  await LocationPointModel.deleteMany({});
  const repo = createMongooseLocationPointRepository();

  const window = ventana(DIA); // [2025-12-31T05:00Z, 2026-01-01T05:00Z) en Bogotá

  // Tres del día pedido, sembradas en desorden a propósito: el orden de la
  // respuesta es el de `capturedAt`, no el de inserción (R3-001: el sort es
  // explícito, Mongo no garantiza orden sin él).
  const ultima = await repo.create(point(new Date('2026-01-01T04:00:00.000Z')));
  const temprana = await repo.create(point(new Date('2025-12-31T11:00:00.000Z')));
  const delMedio = await repo.create(point(new Date('2025-12-31T13:00:00.000Z')));
  // El punto EXACTAMENTE en la frontera `from` ENTRA: la ventana es [from, to).
  const frontera = await repo.create(point(window.from));
  // Los tres que NO pueden entrar: día anterior (antes del from), el punto
  // EXACTO en la frontera `to` (primer instante del día siguiente) y otro perfil.
  await repo.create(point(new Date('2025-12-31T01:00:00.000Z')));
  await repo.create(point(window.to));
  await repo.create(point(new Date('2025-12-31T15:00:00.000Z'), OTHER_SENIOR_ID));

  const delDia = await repo.listByDay(SENIOR_ID, window);

  // Sólo los del perfil y del día pedido, en orden de captura: frontera (05:00Z),
  // temprana (11:00Z), del medio (13:00Z) y última (04:00Z del 01-01).
  assert.deepEqual(
    delDia.map((entry) => entry.id),
    [frontera.id, temprana.id, delMedio.id, ultima.id],
  );
  assert.deepEqual(
    delDia.map((entry) => entry.seniorId),
    [SENIOR_ID, SENIOR_ID, SENIOR_ID, SENIOR_ID],
  );
  // El orden es ASCENDENTE por capturedAt, verificado como tal.
  const capturas = delDia.map((entry) => entry.capturedAt.getTime());
  assert.deepEqual([...capturas].sort((left, right) => left - right), capturas);
  assert.ok(capturas[0] === window.from.getTime(), 'la frontera `from` es inclusiva');

  // El punto de las 20:00 de Bogotá del 30-12 (01:00Z del 31) es del DÍA
  // ANTERIOR en la zona del perfil: la lectura del 30 lo devuelve, y la del
  // 31 lo excluyó (la primera afirmación de arriba). Un día sin puntos es
  // una lista vacía, no un error.
  const del30 = await repo.listByDay(SENIOR_ID, ventana('2025-12-30'));
  assert.equal(del30.length, 1);
  assert.equal(del30[0]?.capturedAt.toISOString(), '2025-12-31T01:00:00.000Z');
  assert.deepEqual(await repo.listByDay(SENIOR_ID, ventana('2025-12-29')), []);
});
