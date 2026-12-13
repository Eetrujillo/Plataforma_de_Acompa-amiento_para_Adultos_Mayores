/**
 * HU-019/T2 — pines de persistencia de la MARCA DE CUMPLIMIENTO contra MongoDB
 * REAL (S1, S2, S5, S6, S10, S11).
 *
 * El doble en memoria de `activityFakes.ts` ejecuta el plan tal como el caso de
 * uso se lo pide; este archivo prueba lo que sólo el adaptador Mongoose decide y
 * un doble no puede delatar:
 *
 * - S1: confirmar escribe `completedAt` y sella `updatedAt` con el reloj
 *   inyectado, no con el `timestamps` de Mongoose, y NO toca `status`;
 * - S5/S6: la escritura es CONDICIONAL —una segunda confirmación devuelve `null`
 *   y no mueve el instante del primer toque—;
 * - S2: deshacer hace `$unset` de la clave (el documento vuelve a NO tenerla, no
 *   la tiene en `null`) y sella `updatedAt`; deshacer lo no confirmado devuelve
 *   `null` sin escribir;
 * - S3/S7: el filtro no matchea una ocurrencia por aprobar, ni una rechazada, ni
 *   una retirada, ni la de otro perfil, ni un id mal formado;
 * - S10: el guardián del borrado de `applySeriesEdit` ahora MUERDE —la ocurrencia
 *   confirmada sobrevive a la poda de la serie y la no confirmada se borra—,
 *   ejercitado con el modelo REAL, no con el driver crudo;
 * - S11: la reapertura (`resetApproval`) devuelve el estado a `PENDING_APPROVAL` y
 *   quita la decisión, y NO borra la marca: se reabre la decisión, no el hecho.
 *
 * Reglas del arnés (las mismas de HU-013 a HU-017):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu019-` y la base derivada se
 *   dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, Types, type Mongoose } from 'mongoose';

import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu019-';

/** El sello con el que nacen los documentos sembrados. */
const SEED_NOW = new Date('2026-03-01T00:00:00.000Z');
/** El reloj del caso de uso: sábado 14 de marzo a las 07:00 en Bogotá (UTC-5). */
const NOW = new Date('2026-03-14T12:00:00.000Z');
/** La ocurrencia del día: 08:30 del sábado 14 en Bogotá es `13:30Z`. */
const TODAY = new Date('2026-03-14T13:30:00.000Z');

const SENIOR_ID = '507f1f77bcf86cd799439011';
/** Un segundo perfil real: su ocurrencia no puede confirmarse desde el primero. */
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439021';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
const BOGOTA = 'America/Bogota';
const MALFORMED_ID = 'no-es-un-id';

const COMPLETION_MONGO_URL = isolatedUrl(MONGO_URL, '-completion') ?? '';

const GUARD_ACCEPTS = guardAcceptsUrl(MONGO_URL);

/** R3-002: la limpieza sólo tiene sentido si este archivo llegó a conectar. */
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
      const connection = await connect(COMPLETION_MONGO_URL);
      connectedOnce = true;
      // El índice compuesto es sujeto de un pin de HU-014: hay que construirlo.
      await ActivityModel.init();
      return connection;
    })();
  }
  return connecting;
}

async function clean(): Promise<void> {
  await db();
  await ActivityModel.deleteMany({ title: { $regex: `^${TITLE_PREFIX}` } });
}

after(async () => {
  if (!connectedOnce) return;
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  await teardownTestDb(MONGO_URL, COMPLETION_MONGO_URL);
});

/** La forma cruda del documento, con la marca que esta HU estrena. */
interface RawActivity {
  _id: Types.ObjectId;
  status: string;
  updatedAt: Date;
  completedAt?: Date;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  deletedAt?: Date;
}

/** Una ocurrencia sembrada directamente, con el estado que el pin necesita. */
async function seed(
  label: string,
  options: {
    status?: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
    day?: Date;
    seniorId?: string;
    /** HU-019/S7: la ocurrencia retirada, para el guardián del filtro real. */
    retired?: boolean;
  } = {},
): Promise<string> {
  const created = await ActivityModel.create({
    seniorId: options.seniorId ?? SENIOR_ID,
    title: `${TITLE_PREFIX}${label}`,
    scheduledAt: options.day ?? TODAY,
    timezone: BOGOTA,
    status: options.status ?? 'APPROVED',
    createdBy: CAREGIVER_ID,
    createdAt: SEED_NOW,
    updatedAt: SEED_NOW,
    ...(options.retired === true ? { deletedAt: SEED_NOW, deletedBy: CAREGIVER_ID } : {}),
  });
  return created._id.toString();
}

async function read(id: string): Promise<RawActivity> {
  const doc = await ActivityModel.findById(id).lean<RawActivity>();
  assert.ok(doc !== null, `el documento ${id} debería existir`);
  return doc;
}

function repository() {
  return createMongooseActivityRepository();
}

// S1 — la marca la pone el servidor, con el MISMO sello para `completedAt` y
// `updatedAt`, y `status` no se mueve: aprobar sigue siendo lo único que lo
// transita.
mongoTest('S1: confirmar escribe completedAt y sella con el reloj del caso de uso', async () => {
  await clean();
  const id = await seed('hoy');

  const written = await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: NOW,
  });

  assert.ok(written !== null, 'la confirmación debería escribir');
  assert.equal(written.completedAt?.getTime(), NOW.getTime());
  const raw = await read(id);
  assert.equal(raw.completedAt?.getTime(), NOW.getTime());
  // `timestamps: false`: si Mongoose sellara, `updatedAt` sería otro instante.
  assert.equal(raw.updatedAt.getTime(), NOW.getTime());
  assert.equal(raw.status, 'APPROVED');
  assert.equal(raw.approvedBy, undefined);
});

// S5/S6 — la segunda confirmación no matchea y el instante del primer toque
// sobrevive: es la evidencia, y una carrera no la reescribe.
mongoTest('S5: la segunda confirmación no reescribe el instante del primer toque', async () => {
  await clean();
  const id = await seed('hoy');
  await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: NOW,
  });

  const later = new Date(NOW.getTime() + 60_000);
  const second = await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: later,
  });

  assert.equal(second, null);
  const raw = await read(id);
  assert.equal(raw.completedAt?.getTime(), NOW.getTime());
  assert.equal(raw.updatedAt.getTime(), NOW.getTime());
});

// S2 — deshacer BORRA la clave: el documento vuelve a la forma de uno que nunca
// se confirmó (ni `null` ni fecha vieja) y el sello avanza.
mongoTest('S2: deshacer borra la marca y sella con el reloj del caso de uso', async () => {
  await clean();
  const id = await seed('hoy');
  await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: NOW,
  });

  const undoAt = new Date(NOW.getTime() + 5_000);
  const undone = await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'UNDO',
    now: undoAt,
  });

  assert.ok(undone !== null, 'deshacer debería escribir');
  assert.equal(undone.completedAt, undefined);
  const raw = await read(id);
  // `$unset`, no `$set: null`: la clave no existe.
  assert.equal('completedAt' in raw, false);
  assert.equal(raw.updatedAt.getTime(), undoAt.getTime());
  assert.equal(raw.status, 'APPROVED');
});

// S6 — deshacer lo que no está confirmado no matchea y no sella: el reintento
// del `DELETE` es un no-op, no una escritura vacía.
mongoTest('S6: deshacer una ocurrencia sin marca no escribe nada', async () => {
  await clean();
  const id = await seed('hoy');

  const undone = await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'UNDO',
    now: NOW,
  });

  assert.equal(undone, null);
  const raw = await read(id);
  assert.equal(raw.updatedAt.getTime(), SEED_NOW.getTime());
});

// S3 — el filtro exige `APPROVED` también acá, aunque el plan del dominio ya lo
// haya decidido: el adaptador no escribe sobre un estado que no eligió.
mongoTest('S3: por aprobar y rechazada no se confirman ni se deshacen', async () => {
  await clean();
  const pending = await seed('pendiente', { status: 'PENDING_APPROVAL' });
  const rejected = await seed('rechazada', { status: 'REJECTED' });

  for (const id of [pending, rejected]) {
    for (const direction of ['CONFIRM', 'UNDO'] as const) {
      assert.equal(
        await repository().writeCompletion({
          seniorId: SENIOR_ID,
          activityId: id,
          direction,
          now: NOW,
        }),
        null,
      );
    }
  }
  assert.equal('completedAt' in (await read(pending)), false);
  assert.equal('completedAt' in (await read(rejected)), false);
});

// S7 — el `deletedAt: { $exists: false }` del filtro es el que impide marcar una
// ocurrencia retirada, y ese filtro no lo prueba ningún otro pin: el caso de
// carrera del pin HTTP usa el doble en memoria, que devuelve `null` antes de
// llegar al filtro real (advisory R3-002 de la revisión nativa de HU-019).
mongoTest('S7: una ocurrencia retirada no se confirma', async () => {
  await clean();
  const id = await seed('retirada', { retired: true });

  const written = await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: NOW,
  });

  assert.equal(written, null);
  const raw = await read(id);
  assert.equal('completedAt' in raw, false);
  assert.equal(raw.updatedAt.getTime(), SEED_NOW.getTime());
  assert.equal(raw.deletedAt?.getTime(), SEED_NOW.getTime());
});

// S7 — el perfil acota la escritura y el id mal formado no llega al driver: los
// dos casos son el mismo `null` que el caso de uso traduce a `404`.
mongoTest('S7: el perfil acota la marca y el id mal formado no consulta', async () => {
  await clean();
  const id = await seed('hoy');

  assert.equal(
    await repository().writeCompletion({
      seniorId: OTHER_SENIOR_ID,
      activityId: id,
      direction: 'CONFIRM',
      now: NOW,
    }),
    null,
  );
  assert.equal('completedAt' in (await read(id)), false);

  assert.equal(
    await repository().writeCompletion({
      seniorId: SENIOR_ID,
      activityId: MALFORMED_ID,
      direction: 'CONFIRM',
      now: NOW,
    }),
    null,
  );
});

// S10 — el guardián del borrado AHORA muerde. Hasta HU-019 el filtro
// `completedAt: { $exists: false }` no descartaba nada porque el campo no
// existía; desde acá descarta, y se prueba con el modelo REAL: la ocurrencia
// confirmada sobrevive a la poda de la serie y la no confirmada se borra.
mongoTest('S10: una ocurrencia confirmada sobrevive al borrado de la edición', async () => {
  await clean();
  const confirmada = await seed('confirmada', { day: new Date('2026-03-15T13:30:00.000Z') });
  const sinMarca = await seed('sin-marca', { day: new Date('2026-03-16T13:30:00.000Z') });
  // La confirmación va por el MISMO camino que producción, no por el driver.
  await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: confirmada,
    direction: 'CONFIRM',
    now: NOW,
  });

  await repository().applySeriesEdit({
    updates: [],
    insertions: [],
    deletions: [confirmada, sinMarca],
    updatedAt: NOW,
  });

  const sobreviviente = await read(confirmada);
  assert.equal(sobreviviente.completedAt?.getTime(), NOW.getTime());
  // La otra mitad del pin: el `deleteMany` corrió y borró lo que sí podía borrar.
  assert.equal(await ActivityModel.findById(sinMarca).lean<RawActivity>(), null);
});

// S11 — la reapertura reabre la DECISIÓN, no el hecho: `completedAt` sobrevive al
// `$unset` de `approvedBy`/`approvedAt`.
mongoTest('S11: la reapertura no borra la marca de cumplimiento', async () => {
  await clean();
  const id = await seed('hoy');
  await ActivityModel.updateOne(
    { _id: id },
    { $set: { approvedBy: CAREGIVER_ID, approvedAt: SEED_NOW } },
  );
  await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: NOW,
  });

  await repository().resetApproval([id], { updatedAt: NOW });

  const raw = await read(id);
  assert.equal(raw.status, 'PENDING_APPROVAL');
  assert.equal(raw.approvedBy, undefined);
  assert.equal(raw.approvedAt, undefined);
  assert.equal(raw.completedAt?.getTime(), NOW.getTime());
});

// S9/HU-029 — con instante del toque, la marca es ESE instante y el sello
// sigue siendo del reloj del servidor: la hora de la sincronización no borra
// la del toque.
mongoTest('S9: writeCompletion con completedAt del toque escribe ese instante', async () => {
  await clean();
  const id = await seed('hoy');

  /** El toque: 09:00 de Bogotá, tres horas antes del reloj del caso de uso. */
  const toque = new Date('2026-03-14T14:00:00.000Z');
  const written = await repository().writeCompletion({
    seniorId: SENIOR_ID,
    activityId: id,
    direction: 'CONFIRM',
    now: NOW,
    completedAt: toque,
  });

  assert.ok(written !== null, 'la confirmación debería escribir');
  assert.equal(written.completedAt?.getTime(), toque.getTime());
  const raw = await read(id);
  assert.equal(raw.completedAt?.getTime(), toque.getTime());
  // El sello de la llegada sigue siendo el reloj del caso de uso.
  assert.equal(raw.updatedAt.getTime(), NOW.getTime());
  assert.equal(raw.status, 'APPROVED');
});
