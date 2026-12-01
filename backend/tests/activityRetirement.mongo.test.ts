/**
 * HU-016/T3 — pines de persistencia del RETIRO contra MongoDB REAL (S3, S5, S6, S7, S10).
 *
 * El doble en memoria de `activityFakes.ts` ejecuta el retiro tal como el caso
 * de uso se lo pide; este archivo prueba lo que sólo el adaptador Mongoose
 * decide y un doble no puede delatar:
 *
 * - S5/S6: el retiro escribe `deletedAt` con el reloj inyectado y `deletedBy` con
 *   la sesión en las ocurrencias de hoy en adelante, y NO en las pasadas; el
 *   `deletedAt` es también el `updatedAt` escrito (`timestamps: false`), y
 *   `status` queda intacto en todas;
 * - S7: llamar `retire` dos veces con relojes distintos deja el primer
 *   `deletedAt` y el primer autor — lo garantiza el filtro
 *   `deletedAt: { $exists: false }` del `updateMany`, que es del adaptador y no
 *   del plan;
 * - S10: `listSeries` devuelve TAMBIÉN las retiradas, con sus dos marcas, y
 *   `findById` las devuelve igual: filtrarlas es de la rutina (HU-018) y del plan
 *   de edición, que necesita verlas para negarse;
 * - los índices declarados siguen ahí: el retiro no cambia el modelo.
 *
 * Reglas del arnés (las mismas de HU-004/HU-005/HU-013/HU-014/HU-015):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu016-` y la base derivada se
 *   dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { RetireActivity } from '../src/modules/activities/application/RetireActivity.ts';
import {
  normalizeRepeat,
  resolveScheduledAt,
} from '../src/modules/activities/domain/activity.ts';
import type { ActivityRepeat } from '../src/modules/activities/domain/activity.ts';
import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { InMemoryAccessibleSenior, ManualClock } from './support/activityFakes.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu016-';

/** El sello con el que nacen los documentos sembrados: es lo que el retiro NO toca en el pasado. */
const SEED_NOW = new Date('2026-03-05T00:00:00.000Z');
/** El reloj inyectado del retiro: sábado 12 a las 07:00 en Bogotá. */
const RETIRE_NOW = new Date('2026-03-12T12:00:00.000Z');
/** Un segundo reloj: el reintento no puede reescribir la marca con este valor. */
const LATER = new Date('2026-03-20T09:00:00.000Z');

const SENIOR_ID = '507f1f77bcf86cd799439011';
/** Un segundo perfil real: su actividad no puede leerse desde el primero. */
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439021';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
/** La sesión del reintento: si el filtro fallara, `deletedBy` cambiaría a este id. */
const OTHER_CAREGIVER_ID = '507f1f77bcf86cd799439013';
const SERIES_ID = '507f1f77bcf86cd7994390a1';
const UNKNOWN_ACTIVITY_ID = '507f1f77bcf86cd7994390cc';
const BOGOTA = 'America/Bogota';
/** La hora de pared de la serie: 08:30 en Bogotá son 13:30Z, sin cambio de horario. */
const WALL_CLOCK = '08:30';

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`; la derivación y el guard viven en `support/mongoTestDb.ts`.
 */
const RETIRE_MONGO_URL = isolatedUrl(MONGO_URL, '-retire') ?? '';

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
      const connection = await connect(RETIRE_MONGO_URL);
      connectedOnce = true;
      // Los dos índices declarados son sujetos de un pin de esta HU: hay que construirlos.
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

/** La hora de pared resuelta, sin `!`: si es null el pin tiene que fallar acá. */
function instant(day: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${WALL_CLOCK}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${WALL_CLOCK} de ${timezone} debería existir`);
  return resolved;
}

/** La regla normalizada del dominio: es lo que el adaptador persiste, sin traducir. */
function rule(raw: unknown): ActivityRepeat {
  const normalized = normalizeRepeat(raw);
  assert.ok(normalized !== null, `regla de test inválida: ${JSON.stringify(raw)}`);
  return normalized;
}

/** La forma cruda del documento, con las dos marcas del retiro de HU-016. */
interface RawActivity {
  _id: { toString(): string };
  seniorId: { toString(): string };
  title: string;
  scheduledAt: Date;
  timezone: string;
  status: string;
  createdBy: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
  /** HU-014/S17: ausente en los documentos de HU-013 y en los de una sola vez. */
  seriesId?: { toString(): string };
  repeat?: { type?: string; daysOfWeek?: number[]; endsAt?: string; maxOccurrences?: number };
  /** HU-016/S5: ausentes mientras la ocurrencia está en la rutina. */
  deletedAt?: Date;
  deletedBy?: { toString(): string };
}

/** El título de cada documento, con el prefijo que la limpieza reconoce. */
function seedTitle(label: string): string {
  return `${TITLE_PREFIX}${label}`;
}

/**
 * Siembra una ocurrencia con `ActivityModel.create`, igual que la dejó HU-014: el
 * instante resuelto contra la zona, el snapshot, la serie y la regla normalizada.
 * Devuelve el id como texto.
 */
async function seedOccurrence(options: {
  label: string;
  day: string;
  seriesId?: string;
  repeat?: ActivityRepeat;
  seniorId?: string;
  status?: string;
}): Promise<string> {
  const created = await ActivityModel.create({
    seniorId: options.seniorId ?? SENIOR_ID,
    title: seedTitle(options.label),
    scheduledAt: instant(options.day),
    timezone: BOGOTA,
    status: options.status ?? 'PENDING_APPROVAL',
    createdBy: CAREGIVER_ID,
    createdAt: SEED_NOW,
    updatedAt: SEED_NOW,
    ...(options.seriesId === undefined ? {} : { seriesId: options.seriesId }),
    ...(options.repeat === undefined ? {} : { repeat: options.repeat }),
  });
  return created._id.toString();
}

/** El caso de uso del retiro con el adaptador REAL y el reloj manual del arnés. */
function retireHarness(): {
  activities: ReturnType<typeof createMongooseActivityRepository>;
  clock: ManualClock;
  useCase: RetireActivity;
} {
  const activities = createMongooseActivityRepository();
  const accessibleSeniors = new InMemoryAccessibleSenior();
  accessibleSeniors.seed(SENIOR_ID, CAREGIVER_ID, BOGOTA);
  const clock = new ManualClock(RETIRE_NOW);
  const useCase = new RetireActivity({ activities, accessibleSeniors, clock });
  return { activities, clock, useCase };
}

/** Un retiro de la serie a la que pertenece `activityId`, con la sesión de la dueña. */
function retire(useCase: RetireActivity, activityId: string): Promise<void> {
  return useCase.execute({ seniorId: SENIOR_ID, activityId, caregiverId: CAREGIVER_ID });
}

/** Una ocurrencia por id, o el fallo con su nombre: nunca un `undefined` mudo. */
async function read(id: string): Promise<RawActivity> {
  const doc = await ActivityModel.findById(id).lean<RawActivity>();
  assert.ok(doc !== null, `la ocurrencia ${id} debería existir`);
  return doc;
}

/** Las ocurrencias de una serie, en orden cronológico, tal como las lee el adaptador. */
function readSeries(seriesId: string): Promise<RawActivity[]> {
  return ActivityModel.find({ seriesId }).sort({ scheduledAt: 1 }).lean<RawActivity[]>();
}

after(async () => {
  // R3-001/R3-002: el teardown consulta el mismo guard que los pines y no corre
  // si este archivo nunca llegó a conectar (una base caída ya falló una vez).
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, RETIRE_MONGO_URL);
});

// S5/S6 — el retiro de hoy en adelante: las dos marcas, el sello del reloj
// inyectado y `status` intacto; el pasado no se escribe.
mongoTest('S5/S6: retirar marca hoy y adelante con el reloj inyectado y no toca el pasado', async () => {
  await clean();
  const { useCase, clock } = retireHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 6 });

  const pasado10 = await seedOccurrence({ label: 'diez', day: '2026-03-10', seriesId: SERIES_ID, repeat: daily, status: 'APPROVED' });
  const pasado11 = await seedOccurrence({ label: 'once', day: '2026-03-11', seriesId: SERIES_ID, repeat: daily, status: 'APPROVED' });
  const hoy = await seedOccurrence({ label: 'doce', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily, status: 'APPROVED' });
  const manana = await seedOccurrence({ label: 'trece', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });
  const catorce = await seedOccurrence({ label: 'catorce', day: '2026-03-14', seriesId: SERIES_ID, repeat: daily, status: 'REJECTED' });
  const quince = await seedOccurrence({ label: 'quince', day: '2026-03-15', seriesId: SERIES_ID, repeat: daily });

  // El estado del pasado ANTES: es lo que S3 no toca.
  const pasadoAntes: Record<string, RawActivity> = {
    diez: await read(pasado10),
    once: await read(pasado11),
  };

  // S4: se pide una ocurrencia de MAÑANA y la unidad que se retira es la serie.
  await retire(useCase, manana);

  // S5: `deletedAt` con el reloj del caso de uso y `deletedBy` con la sesión.
  for (const [label, id] of Object.entries({ hoy, manana, catorce, quince })) {
    const doc = await read(id);
    assert.equal(doc.deletedAt?.toISOString(), RETIRE_NOW.toISOString(), `deletedAt de ${label}`);
    assert.equal(doc.deletedBy?.toString(), CAREGIVER_ID, `deletedBy de ${label}`);
    // S5: `timestamps: false` — el sello es el reloj inyectado, no el de Mongoose.
    assert.equal(doc.updatedAt.toISOString(), RETIRE_NOW.toISOString(), `updatedAt de ${label}`);
  }

  // S5: el retiro NO transita estados; las transiciones son de HU-017.
  assert.equal((await read(hoy)).status, 'APPROVED');
  assert.equal((await read(manana)).status, 'PENDING_APPROVAL');
  assert.equal((await read(catorce)).status, 'REJECTED');
  assert.equal((await read(quince)).status, 'PENDING_APPROVAL');

  // S3: los días anteriores quedan campo por campo como estaban, sin marcas.
  for (const [label, id] of Object.entries({ diez: pasado10, once: pasado11 })) {
    const antes = pasadoAntes[label];
    assert.ok(antes !== undefined, `falta el estado previo de ${label}`);
    const doc = await read(id);
    assert.equal('deletedAt' in doc, false, `${label} no se retira`);
    assert.equal('deletedBy' in doc, false, `${label} no lleva autor`);
    assert.equal(doc.updatedAt.toISOString(), SEED_NOW.toISOString(), `${label} conserva su sello`);
    assert.equal(doc.updatedAt.getTime(), antes.updatedAt.getTime(), `${label} no se escribe`);
    assert.equal(doc.status, antes.status, `${label} conserva su estado`);
    assert.equal(doc.title, antes.title);
    assert.equal(doc.scheduledAt.getTime(), antes.scheduledAt.getTime());
  }

  // S3: ningún documento se destruye — los seis siguen en la colección.
  assert.equal((await readSeries(SERIES_ID)).length, 6);
  // El reloj se leyó una sola vez por pedido, y lo que se retiró son cuatro días.
  assert.equal(clock.reads, 1);
  assert.deepEqual(
    (await readSeries(SERIES_ID)).map((doc) => doc._id.toString()),
    [pasado10, pasado11, hoy, manana, catorce, quince],
  );
});

// S7 — el filtro `deletedAt: { $exists: false }` del adaptador: aunque el plan
// ya no pida lo retirado, dos `retire` sobre los mismos ids no reescriben nada.
mongoTest('S7: retirar dos veces deja el primer deletedAt y el primer autor', async () => {
  await clean();
  const { activities } = retireHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 3 });

  const pasado = await seedOccurrence({ label: 'pasado', day: '2026-03-11', seriesId: SERIES_ID, repeat: daily });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const manana = await seedOccurrence({ label: 'manana', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });
  const ids = [hoy, manana];

  await activities.retire(ids, { deletedAt: RETIRE_NOW, deletedBy: CAREGIVER_ID });
  const despuesDelPrimero = await Promise.all(ids.map((id) => read(id)));
  for (const doc of despuesDelPrimero) {
    assert.equal(doc.deletedAt?.toISOString(), RETIRE_NOW.toISOString());
    assert.equal(doc.deletedBy?.toString(), CAREGIVER_ID);
  }

  // El reintento llega con otro reloj y otra sesión: si el filtro no existiera,
  // las dos marcas cambiarían y este pin fallaría.
  await activities.retire(ids, { deletedAt: LATER, deletedBy: OTHER_CAREGIVER_ID });

  for (const id of ids) {
    const doc = await read(id);
    assert.equal(doc.deletedAt?.toISOString(), RETIRE_NOW.toISOString(), `${id}: el instante no se reescribe`);
    assert.equal(doc.deletedBy?.toString(), CAREGIVER_ID, `${id}: el autor no se reescribe`);
    assert.equal(doc.updatedAt.toISOString(), RETIRE_NOW.toISOString(), `${id}: el sello no se mueve`);
  }

  // El pasado ni se enteró de ninguna de las dos llamadas.
  const pasadoDespues = await read(pasado);
  assert.equal('deletedAt' in pasadoDespues, false);
  assert.equal(pasadoDespues.updatedAt.toISOString(), SEED_NOW.toISOString());
  // Y los documentos siguen siendo tres: reintentar no borra nada.
  assert.equal((await readSeries(SERIES_ID)).length, 3);
});

// S10 — las dos lecturas del adaptador: `listSeries` devuelve también las
// retiradas, con sus dos marcas y en orden cronológico, y `findById` también.
// Filtrarlas es de quien arma la rutina (HU-018), no del repositorio.
mongoTest('S10: listSeries devuelve también las retiradas y findById las devuelve', async () => {
  await clean();
  const { activities, useCase } = retireHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 4 });

  const pasado = await seedOccurrence({ label: 'pasado', day: '2026-03-11', seriesId: SERIES_ID, repeat: daily });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const manana = await seedOccurrence({ label: 'manana', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });
  const otroPerfil = await seedOccurrence({
    label: 'otro-perfil',
    day: '2026-03-12',
    seriesId: SERIES_ID,
    repeat: daily,
    seniorId: OTHER_SENIOR_ID,
  });

  await retire(useCase, hoy);

  // S10: la lectura de la serie trae TODAS sus ocurrencias, retiradas incluidas.
  const serie = await activities.listSeries(SENIOR_ID, SERIES_ID);
  assert.deepEqual(
    serie.map((occurrence) => [occurrence.id, occurrence.deletedAt?.toISOString()]),
    [[pasado, undefined], [hoy, RETIRE_NOW.toISOString()], [manana, RETIRE_NOW.toISOString()]],
    'la lectura de la serie incluye las retiradas, en orden cronológico y con su marca',
  );
  assert.equal(serie.find((occurrence) => occurrence.id === hoy)?.deletedBy, CAREGIVER_ID);
  // El perfil ajeno sigue aislado: su documento no aparece y el suyo sí se lee.
  assert.ok(!serie.some((occurrence) => occurrence.id === otroPerfil));
  assert.deepEqual(
    (await activities.listSeries(OTHER_SENIOR_ID, SERIES_ID)).map((occurrence) => occurrence.id),
    [otroPerfil],
  );

  // S7/S9: `findById` sí devuelve la retirada, con sus dos marcas — es lo que
  // permite que el `DELETE` reintentado responda `204` y que la edición, que
  // mira `deletedAt`, responda `404`.
  const retirada = await activities.findById(SENIOR_ID, hoy);
  assert.equal(retirada?.id, hoy);
  assert.equal(retirada?.deletedAt?.toISOString(), RETIRE_NOW.toISOString());
  assert.equal(retirada?.deletedBy, CAREGIVER_ID);
  // La que sigue viva se lee sin marcas, y el id mal formado sigue siendo `null`.
  const viva = await activities.findById(SENIOR_ID, pasado);
  assert.equal(viva?.id, pasado);
  assert.equal(viva?.deletedAt, undefined);
  assert.equal(viva?.deletedBy, undefined);
  assert.equal(await activities.findById(SENIOR_ID, UNKNOWN_ACTIVITY_ID), null);

  // Nada se destruyó: los cuatro documentos siguen en la colección.
  assert.equal((await readSeries(SERIES_ID)).length, 4);
});

// El modelo no cambia con el retiro: `init()` no falla y los dos índices siguen.
mongoTest('los dos índices declarados siguen ahí después del retiro', async () => {
  await clean();
  const { useCase } = retireHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 2 });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  await seedOccurrence({ label: 'manana', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });

  await retire(useCase, hoy);

  // `init()` no falla: si el modelo hubiera ganado un índice roto, esto lanzaría.
  await ActivityModel.init();
  const indexes = await ActivityModel.collection.indexes();
  const names = indexes.map((index) => index.name);
  // S14 de HU-013: la consulta de la rutina de HU-018.
  assert.ok(names.includes('seniorId_1_scheduledAt_1'), `índices: ${names.join(', ')}`);
  // S17 de HU-014: «todas las ocurrencias de esta serie, en orden».
  assert.ok(names.includes('seriesId_1_scheduledAt_1'), `índices: ${names.join(', ')}`);
});
