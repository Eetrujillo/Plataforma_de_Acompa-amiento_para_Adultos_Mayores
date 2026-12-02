/**
 * HU-015/T5 — pines de persistencia de la EDICIÓN contra MongoDB REAL (S9-S11, S17).
 *
 * El doble en memoria de `activityFakes.ts` ejecuta el plan tal como el caso de
 * uso se lo pide; este archivo prueba lo que sólo el adaptador Mongoose decide y
 * un doble no puede delatar:
 *
 * - el UPDATE va EN SU documento (`_id` intacto) y sella con el reloj inyectado,
 *   no con el `updatedAt` de Mongoose (`timestamps: false`);
 * - pasar a `ONCE` hace `$unset` de `seriesId` y `repeat` y borra el excedente;
 * - el guardián de `completedAt` en el `deleteMany` (S11): un documento con
 *   evidencia de cumplimiento sobrevive aunque su día deje de pertenecer a la
 *   serie, y Mongoose 8 no filtra esa ruta desconocida (`strictQuery: false`);
 * - alargar la serie inserta los días nuevos con el `seriesId` compartido y la
 *   regla normalizada;
 * - `listSeries` y `findById`: orden cronológico, aislamiento por perfil y `null`
 *   para el id mal formado y para la actividad de otro perfil.
 *
 * Reglas del arnés (las mismas de HU-004/HU-005/HU-013/HU-014):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu015-` y la base derivada se
 *   dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, Types, type Mongoose } from 'mongoose';

import { UpdateActivity } from '../src/modules/activities/application/UpdateActivity.ts';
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
const TITLE_PREFIX = 'chk-hu015-';

/** El sello con el que nacen los documentos sembrados: es lo que la edición NO toca. */
const SEED_NOW = new Date('2026-03-05T00:00:00.000Z');
/** El reloj inyectado de la edición: sábado 12 a las 07:00 en Bogotá. */
const EDIT_NOW = new Date('2026-03-12T12:00:00.000Z');

const SENIOR_ID = '507f1f77bcf86cd799439011';
/** Un segundo perfil real: su actividad no puede leerse ni editarse desde el primero. */
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439021';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
const SERIES_ID = '507f1f77bcf86cd7994390a1';
/** El `seriesId` que la composición entrega cuando hay que sellar uno nuevo (S17). */
const NEW_SERIES_ID = '507f1f77bcf86cd7994390b2';
const UNKNOWN_ACTIVITY_ID = '507f1f77bcf86cd7994390cc';
const MALFORMED_ID = 'no-es-un-id';
const BOGOTA = 'America/Bogota';
/** La hora de pared de la serie: 08:30 en Bogotá son 13:30Z, sin cambio de horario. */
const WALL_CLOCK = '08:30';

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`; la derivación y el guard viven en `support/mongoTestDb.ts`.
 */
const EDIT_MONGO_URL = isolatedUrl(MONGO_URL, '-edit') ?? '';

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
      const connection = await connect(EDIT_MONGO_URL);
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

/** La forma cruda del documento, incluida la marca de HU-019 que el test escribe a mano. */
interface RawActivity {
  _id: Types.ObjectId;
  seniorId: Types.ObjectId;
  title: string;
  scheduledAt: Date;
  timezone: string;
  status: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  /** HU-014/S17: ausente en los documentos de HU-013 y en los de una sola vez. */
  seriesId?: Types.ObjectId;
  repeat?: { type?: string; daysOfWeek?: number[]; endsAt?: string; maxOccurrences?: number };
  /** HU-019: el campo todavía no existe en el modelo; lo escribe el driver crudo. */
  completedAt?: Date;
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

/** El caso de uso de la edición con el adaptador REAL y el reloj manual del arnés. */
function editHarness(): {
  activities: ReturnType<typeof createMongooseActivityRepository>;
  clock: ManualClock;
  useCase: UpdateActivity;
} {
  const activities = createMongooseActivityRepository();
  const accessibleSeniors = new InMemoryAccessibleSenior();
  accessibleSeniors.seed(SENIOR_ID, CAREGIVER_ID, BOGOTA);
  const clock = new ManualClock(EDIT_NOW);
  const useCase = new UpdateActivity({
    activities,
    accessibleSeniors,
    clock,
    newSeriesId: () => NEW_SERIES_ID,
  });
  return { activities, clock, useCase };
}

/** Una edición de la serie a la que pertenece `activityId`, con la sesión de la dueña. */
function edit(
  useCase: UpdateActivity,
  activityId: string,
  body: unknown,
): Promise<{ occurrences: readonly { id: string }[] }> {
  return useCase.execute({
    seniorId: SENIOR_ID,
    activityId,
    caregiverId: CAREGIVER_ID,
    body,
  }) as Promise<{ occurrences: readonly { id: string }[] }>;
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
  await teardownTestDb(MONGO_URL, EDIT_MONGO_URL);
});

// S9 — el `id` sobrevive porque el documento se actualiza en su lugar, y el sello
// lo pone el reloj inyectado: `updatedAt` no es el «ahora» de Mongoose.
mongoTest('S9: la edición actualiza en su documento y sella con el reloj inyectado', async () => {
  await clean();
  const { useCase } = editHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 3 });

  const pasado = await seedOccurrence({ label: 'pasado', day: '2026-03-11', seriesId: SERIES_ID, repeat: daily });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const futuro = await seedOccurrence({ label: 'futuro', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });

  // El estado persistido del pasado, ANTES de la edición: es lo que S2 no toca.
  const pasadoAntes = await read(pasado);
  const nuevoTitulo = seedTitle('caminata con bastón');

  const response = await edit(useCase, hoy, { title: nuevoTitulo });
  assert.equal(response.occurrences.length, 2, 'hoy y mañana, no el pasado');

  const hoyDespues = await read(hoy);
  // S9: MISMO documento, no uno recreado.
  assert.equal(hoyDespues._id.toString(), hoy);
  assert.equal(hoyDespues.title, nuevoTitulo);
  assert.equal(hoyDespues.seriesId?.toString(), SERIES_ID);
  assert.deepEqual(hoyDespues.repeat, { type: 'DAILY', maxOccurrences: 3 });
  // S7: `timestamps: false` — el sello es el reloj del caso de uso, no el de Mongoose.
  assert.equal(hoyDespues.updatedAt.toISOString(), EDIT_NOW.toISOString());
  // El `createdAt` del alta no se reescribe.
  assert.equal(hoyDespues.createdAt.toISOString(), SEED_NOW.toISOString());

  // La ocurrencia futura también cambió de título, también en su documento.
  const futuroDespues = await read(futuro);
  assert.equal(futuroDespues._id.toString(), futuro);
  assert.equal(futuroDespues.title, nuevoTitulo);
  assert.equal(futuroDespues.updatedAt.toISOString(), EDIT_NOW.toISOString());

  // S2: el pasado conserva título y sello originales, campo por campo.
  const pasadoDespues = await read(pasado);
  assert.equal(pasadoDespues.title, pasadoAntes.title);
  assert.equal(pasadoDespues.title, seedTitle('pasado'));
  assert.equal(pasadoDespues.updatedAt.getTime(), pasadoAntes.updatedAt.getTime());
  assert.equal(pasadoDespues.updatedAt.toISOString(), SEED_NOW.toISOString());
  assert.equal(pasadoDespues.scheduledAt.toISOString(), pasadoAntes.scheduledAt.toISOString());
  assert.equal(pasadoDespues.status, 'PENDING_APPROVAL');

  // Ni un documento de más ni de menos: la edición del título no inserta ni borra.
  assert.equal((await readSeries(SERIES_ID)).length, 3);
});

// S17 — una sola vez deja UN documento, sin `seriesId` ni `repeat`, y el
// excedente editable se borra; el pasado sigue donde estaba.
mongoTest('S17: pasar a ONCE hace $unset de la serie y borra el excedente', async () => {
  await clean();
  const { useCase } = editHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 3 });

  const pasado = await seedOccurrence({ label: 'pasado', day: '2026-03-11', seriesId: SERIES_ID, repeat: daily });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const futuro = await seedOccurrence({ label: 'futuro', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });

  const response = await edit(useCase, hoy, { repeat: { type: 'ONCE' } });
  assert.deepEqual(
    response.occurrences.map((occurrence) => occurrence.id),
    [hoy],
    'la conservada es la primera editable',
  );

  // S17: el documento conservado vuelve a tener la forma exacta de HU-013.
  const conservada = await read(hoy);
  assert.equal('seriesId' in conservada, false, 'la serie se quita con $unset, no se vacía');
  assert.equal('repeat' in conservada, false);
  assert.equal(conservada.title, seedTitle('hoy'));
  assert.equal(conservada.updatedAt.toISOString(), EDIT_NOW.toISOString());

  // El excedente editable se borró; el pasado no se toca.
  assert.equal(await ActivityModel.findById(futuro).lean<RawActivity>(), null);
  const pasadoDespues = await read(pasado);
  assert.equal(pasadoDespues.seriesId?.toString(), SERIES_ID);
  assert.deepEqual(pasadoDespues.repeat, { type: 'DAILY', maxOccurrences: 3 });
  assert.equal(pasadoDespues.updatedAt.toISOString(), SEED_NOW.toISOString());
  // La consulta por serie ya sólo ve el pasado: el conservado dejó la serie.
  assert.deepEqual(
    (await readSeries(SERIES_ID)).map((doc) => doc._id.toString()),
    [pasado],
  );
});

// S11 — el guardián de `completedAt`: un documento con evidencia de cumplimiento
// NO se borra aunque el plan lo haya pedido. Nació en HU-015 como pin de una ruta
// que Mongoose todavía no conocía (`strictQuery: false` en el `deleteMany`);
// desde HU-019 el campo existe en el modelo, así que este pin conserva el camino
// del DRIVER CRUDO a propósito —la marca escrita sin pasar por el esquema— y el
// pin que ejercita el camino real del adaptador vive en
// `activityCompletion.mongo.test.ts` (S10).
mongoTest('S11: un documento con completedAt sobrevive al borrado de la edición', async () => {
  await clean();
  const { useCase } = editHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 3 });

  const pasado = await seedOccurrence({ label: 'pasado', day: '2026-03-11', seriesId: SERIES_ID, repeat: daily });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const manana = await seedOccurrence({ label: 'manana', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });
  // El contraste: la misma poda, sin marca de cumplimiento, SÍ se borra.
  const sinMarca = await seedOccurrence({ label: 'sin-marca', day: '2026-03-14', seriesId: SERIES_ID, repeat: daily });

  // La marca se escribe con el driver CRUDO y no con el repositorio: este pin
  // prueba que el `deleteMany` no filtra la ruta aunque el documento la tenga sin
  // haber pasado por el esquema (lo que era el caso entero antes de HU-019).
  const completedAt = new Date('2026-03-12T13:45:00.000Z');
  await ActivityModel.collection.updateOne(
    { _id: new Types.ObjectId(manana) },
    { $set: { completedAt } },
  );

  // Pasar a ONCE pide borrar las ocurrencias de mañana en adelante: es el caso
  // que S11 protege. La de mañana lleva la marca; la del 14 no.
  await edit(useCase, hoy, { repeat: { type: 'ONCE' } });

  const sobreviviente = await read(manana);
  assert.ok(sobreviviente.completedAt instanceof Date, 'el documento con completedAt no se borró');
  assert.equal(sobreviviente.completedAt.getTime(), completedAt.getTime());
  assert.equal(sobreviviente.title, seedTitle('manana'));
  // La otra mitad del pin: el `deleteMany` corrió y borró lo que sí podía borrar.
  assert.equal(await ActivityModel.findById(sinMarca).lean<RawActivity>(), null);
  // El resto del plan sí se ejecutó: hoy quedó sin serie y el pasado no se movió.
  assert.equal('seriesId' in (await read(hoy)), false);
  assert.equal((await read(pasado)).updatedAt.toISOString(), SEED_NOW.toISOString());
});

// S12/S17 — alargar la serie inserta los días nuevos, con la serie y la regla
// normalizada, y las ocurrencias nuevas nacen por aprobar.
mongoTest('S17: alargar la serie inserta los días nuevos con seriesId y repeat', async () => {
  await clean();
  const { useCase } = editHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 2 });

  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const manana = await seedOccurrence({ label: 'manana', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });

  // Sólo la regla: el título de la serie no se toca.
  await edit(useCase, hoy, { repeat: { type: 'DAILY', maxOccurrences: 4 } });

  const docs = await readSeries(SERIES_ID);
  assert.deepEqual(
    docs.map((doc) => doc.scheduledAt.toISOString()),
    [
      '2026-03-12T13:30:00.000Z',
      '2026-03-13T13:30:00.000Z',
      '2026-03-14T13:30:00.000Z',
      '2026-03-15T13:30:00.000Z',
    ],
    'la serie se re-expandió con la misma hora de pared, día por día',
  );
  // Las ocurrencias existentes conservan su documento.
  assert.equal(docs[0]?._id.toString(), hoy);
  assert.equal(docs[1]?._id.toString(), manana);

  const insertadas = docs.slice(2);
  assert.equal(insertadas.length, 2);
  for (const doc of insertadas) {
    // S17: el `seriesId` es el MISMO de la serie: se alarga, no se re-crea.
    assert.equal(doc.seriesId?.toString(), SERIES_ID);
    // S12: la regla persistida es la normalizada del cuerpo.
    assert.deepEqual(doc.repeat, { type: 'DAILY', maxOccurrences: 4 });
    assert.equal(doc.status, 'PENDING_APPROVAL');
    assert.equal(doc.title, seedTitle('hoy'), 'la ocurrencia nueva hereda el título vigente');
    assert.equal(doc.createdBy.toString(), CAREGIVER_ID);
    assert.equal(doc.timezone, BOGOTA);
    assert.equal(doc.updatedAt.toISOString(), EDIT_NOW.toISOString());
  }
});

// S9/S14 — las dos lecturas que la edición usa: la serie del perfil en orden, y
// una ocurrencia acotada al perfil con un solo `null` para todo lo que no es suya.
mongoTest('S9/S14: listSeries ordena y aísla, y findById devuelve null fuera del perfil', async () => {
  await clean();
  const { activities } = editHarness();
  const daily = rule({ type: 'DAILY', maxOccurrences: 3 });

  // Se escriben desordenadas a propósito: el orden lo decide la consulta ordenada.
  const tercera = await seedOccurrence({ label: 'tercera', day: '2026-03-14', seriesId: SERIES_ID, repeat: daily });
  const primera = await seedOccurrence({ label: 'primera', day: '2026-03-12', seriesId: SERIES_ID, repeat: daily });
  const segunda = await seedOccurrence({ label: 'segunda', day: '2026-03-13', seriesId: SERIES_ID, repeat: daily });
  // Mismo `seriesId`, OTRO perfil: no puede aparecer en la lectura del primero.
  const ajena = await seedOccurrence({
    label: 'ajena',
    day: '2026-03-12',
    seriesId: SERIES_ID,
    repeat: daily,
    seniorId: OTHER_SENIOR_ID,
  });

  const serie = await activities.listSeries(SENIOR_ID, SERIES_ID);
  assert.deepEqual(
    serie.map((occurrence) => occurrence.id),
    [primera, segunda, tercera],
  );
  assert.ok(
    !serie.some((occurrence) => occurrence.id === ajena),
    'la serie de otro perfil no se lee',
  );
  assert.deepEqual(
    serie.map((occurrence) => occurrence.scheduledAt.toISOString()),
    ['2026-03-12T13:30:00.000Z', '2026-03-13T13:30:00.000Z', '2026-03-14T13:30:00.000Z'],
  );
  // La regla vuelve como la unión del dominio, lista para re-expandir (S8).
  assert.deepEqual(serie[0]?.repeat, { type: 'DAILY', maxOccurrences: 3 });

  // S14: un solo `null` para id mal formado, inexistente y de otro perfil.
  assert.equal(await activities.findById(SENIOR_ID, MALFORMED_ID), null);
  assert.equal(await activities.findById(SENIOR_ID, UNKNOWN_ACTIVITY_ID), null);
  assert.equal(await activities.findById(SENIOR_ID, ajena), null);
  // Control: el documento ajeno EXISTE; lo que lo esconde es la propiedad.
  const propiaDelOtro = await activities.findById(OTHER_SENIOR_ID, ajena);
  assert.equal(propiaDelOtro?.id, ajena);
  // Y la ocurrencia propia sí se lee, con su serie para que la edición la liste.
  const propia = await activities.findById(SENIOR_ID, primera);
  assert.equal(propia?.seriesId, SERIES_ID);
  assert.equal(propia?.timezone, BOGOTA);

  // El id mal formado de la serie tampoco se consulta: no hay serie que leer.
  assert.deepEqual(await activities.listSeries(SENIOR_ID, MALFORMED_ID), []);
});
