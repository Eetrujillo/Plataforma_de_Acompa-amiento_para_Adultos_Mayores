/**
 * HU-017/T3 — pines de persistencia de la RUTINA contra MongoDB REAL (S3, S14).
 *
 * El doble en memoria de `activityFakes.ts` filtra y ordena como el caso de uso
 * se lo pide; este archivo prueba lo que sólo el adaptador Mongoose decide y un
 * doble no puede delatar:
 *
 * - S14: el filtro guardado de «aparece en la rutina» —`status: 'APPROVED'` y
 *   `deletedAt` ausente— es del repositorio, no de cada lector; lo rechazado, lo
 *   pendiente y lo retirado no salen aunque sean del mismo día;
 * - S14: el intervalo es SEMIABIERTO `[from, to)` y lo resuelve la zona del
 *   perfil: el MISMO instante cae en el día local de Bogotá y en el de Kiritimati,
 *   y una ocurrencia exactamente en el borde de las 00:00 locales pertenece al
 *   día que empieza, no al que termina (es lo que hace correctos los días de 23
 *   y de 25 horas de los cambios de horario);
 * - S14: el orden es por `scheduledAt`, no el de inserción;
 * - el índice `{ seniorId, status, scheduledAt }` de la consulta de la rutina
 *   existe, y los dos índices anteriores siguen ahí.
 *
 * Reglas del arnés (las mismas de HU-004/HU-005/HU-013…HU-017):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu017-routine-` y la base
 *   derivada se dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import { dayWindow } from '../src/modules/activities/domain/routine.ts';
import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu017-routine-';

/** El sello con el que nacen los documentos sembrados. */
const SEED_NOW = new Date('2026-03-05T00:00:00.000Z');
/** El día que la rutina consulta: sábado 14 de marzo de 2026. */
const DAY = '2026-03-14';

const SENIOR_ID = '507f1f77bcf86cd799439011';
/** Un segundo perfil: su actividad del mismo día no puede leerse desde el primero. */
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439021';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
const BOGOTA = 'America/Bogota';
/** S14: +14 respecto de UTC, el extremo opuesto a Bogotá (-5). */
const KIRITIMATI = 'Pacific/Kiritimati';

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`; la derivación y el guard viven en `support/mongoTestDb.ts`.
 */
const ROUTINE_MONGO_URL = isolatedUrl(MONGO_URL, '-routine') ?? '';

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
      const connection = await connect(ROUTINE_MONGO_URL);
      connectedOnce = true;
      // El índice de la rutina es sujeto de un pin de esta HU: hay que construirlo.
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

/**
 * La ventana del día local, sin `!`: si el dominio no la resuelve, el pin tiene
 * que fallar acá y no esconderse detrás de un `null`.
 */
function window(day: string, timezone = BOGOTA): { from: Date; to: Date } {
  const resolved = dayWindow(day, timezone);
  assert.ok(resolved !== null, `la ventana de ${day} en ${timezone} debería existir`);
  return resolved;
}

/** El instante de una hora de pared, sin `!`: si no existe, el pin falla acá. */
function instantOf(day: string, time: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${time}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${time} de ${timezone} debería existir`);
  return resolved;
}

function seedTitle(label: string): string {
  return `${TITLE_PREFIX}${label}`;
}

/** Siembra una ocurrencia con `ActivityModel.create`, igual que el slice la deja. */
async function seedOccurrence(options: {
  label: string;
  scheduledAt: Date;
  timezone?: string;
  status?: string;
  deletedAt?: Date;
  seniorId?: string;
}): Promise<string> {
  const created = await ActivityModel.create({
    seniorId: options.seniorId ?? SENIOR_ID,
    title: seedTitle(options.label),
    scheduledAt: options.scheduledAt,
    timezone: options.timezone ?? BOGOTA,
    status: options.status ?? 'PENDING_APPROVAL',
    createdBy: CAREGIVER_ID,
    createdAt: SEED_NOW,
    updatedAt: SEED_NOW,
    ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt }),
  });
  return created._id.toString();
}

/** La forma cruda del documento, para afirmar que la rutina no lo toca. */
interface RawActivity {
  _id: { toString(): string };
  scheduledAt: Date;
  status: string;
  deletedAt?: Date;
  updatedAt: Date;
}

async function read(id: string): Promise<RawActivity> {
  const doc = await ActivityModel.findById(id).lean<RawActivity>();
  assert.ok(doc !== null, `la ocurrencia ${id} debería existir`);
  return doc;
}

after(async () => {
  // R3-001/R3-002: el teardown consulta el mismo guard que los pines y no corre
  // si este archivo nunca llegó a conectar (una base caída ya falló una vez).
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, ROUTINE_MONGO_URL);
});

// S3/S14 — el filtro guardado de «aparece en la rutina» y el orden por hora.
mongoTest('S3/S14: listRoutine sólo devuelve lo aprobado y no retirado, en orden de hora', async () => {
  await clean();
  const activities = createMongooseActivityRepository();

  // Sembradas en desorden a propósito: el orden lo decide `scheduledAt`.
  const nueve = await seedOccurrence({
    label: 'nueve',
    scheduledAt: instantOf(DAY, '09:00'),
    status: 'APPROVED',
  });
  const siete = await seedOccurrence({
    label: 'siete',
    scheduledAt: instantOf(DAY, '07:00'),
    status: 'PENDING_APPROVAL',
  });
  const seis = await seedOccurrence({
    label: 'seis',
    scheduledAt: instantOf(DAY, '06:00'),
    status: 'APPROVED',
  });
  const diez = await seedOccurrence({
    label: 'diez',
    scheduledAt: instantOf(DAY, '10:00'),
    status: 'REJECTED',
  });
  const retirada = await seedOccurrence({
    label: 'retirada',
    scheduledAt: instantOf(DAY, '08:00'),
    status: 'APPROVED',
    deletedAt: new Date('2026-03-13T18:00:00.000Z'),
  });
  const otroPerfil = await seedOccurrence({
    label: 'otro-perfil',
    scheduledAt: instantOf(DAY, '11:00'),
    status: 'APPROVED',
    seniorId: OTHER_SENIOR_ID,
  });

  const rutina = await activities.listRoutine(SENIOR_ID, window(DAY));

  assert.deepEqual(
    rutina.map((occurrence) => occurrence.id),
    [seis, nueve],
    'sólo lo aprobado y no retirado, en orden cronológico',
  );
  // El filtro de estado vive en el repositorio: lo demás ni siquiera viaja.
  assert.ok(!rutina.some((occurrence) => [siete, diez, retirada, otroPerfil].includes(occurrence.id)));
  // Y lo que devuelve conserva su forma de dominio.
  assert.equal(rutina[0]?.status, 'APPROVED');
  assert.equal(rutina[0]?.seniorId, SENIOR_ID);
  assert.equal(rutina[0]?.scheduledAt.toISOString(), instantOf(DAY, '06:00').toISOString());
  // El perfil ajeno sí tiene la suya: el aislamiento es por `seniorId`.
  assert.deepEqual(
    (await activities.listRoutine(OTHER_SENIOR_ID, window(DAY))).map((occurrence) => occurrence.id),
    [otroPerfil],
  );
  // Un id mal formado no consulta nada y no es un `500` por el cast.
  assert.deepEqual(await activities.listRoutine('no-es-un-object-id', window(DAY)), []);

  // La rutina es de LECTURA: ningún documento cambió.
  const sembrados: Record<string, string> = {
    nueve: 'APPROVED',
    siete: 'PENDING_APPROVAL',
    seis: 'APPROVED',
    diez: 'REJECTED',
    retirada: 'APPROVED',
    otroPerfil: 'APPROVED',
  };
  for (const [label, id] of Object.entries({ nueve, siete, seis, diez, retirada, otroPerfil })) {
    const doc = await read(id);
    assert.equal(doc.updatedAt.toISOString(), SEED_NOW.toISOString(), `${label} no se escribe`);
    assert.equal(doc.status, sembrados[label], `${label} conserva su estado`);
  }
});

// S14 — el intervalo semiabierto `[from, to)` resuelto en la zona del perfil.
mongoTest('S14: el mismo instante cae en el día local de cada zona, y el borde de las 00:00 abre el día', async () => {
  await clean();
  const activities = createMongooseActivityRepository();

  // LA ventana: las 00:00 locales de Bogotá son las 05:00Z, sin cambio de horario.
  const ventana = window(DAY, BOGOTA);
  assert.equal(ventana.from.toISOString(), '2026-03-14T05:00:00.000Z');
  assert.equal(ventana.to.toISOString(), '2026-03-15T05:00:00.000Z');

  // Un solo instante: 21:00 del 14 en Bogotá y 16:00 del 15 en Kiritimati (+14).
  const mismoInstante = new Date('2026-03-15T02:00:00.000Z');
  const enBogota = await seedOccurrence({
    label: 'bogota',
    scheduledAt: mismoInstante,
    timezone: BOGOTA,
    status: 'APPROVED',
  });
  const enKiritimati = await seedOccurrence({
    label: 'kiritimati',
    scheduledAt: mismoInstante,
    timezone: KIRITIMATI,
    status: 'APPROVED',
    seniorId: OTHER_SENIOR_ID,
  });
  // Los dos bordes: el primero pertenece al día que abre, el segundo al que empieza.
  const alAbrir = await seedOccurrence({
    label: 'al-abrir',
    scheduledAt: ventana.from,
    status: 'APPROVED',
  });
  const alCerrar = await seedOccurrence({
    label: 'al-cerrar',
    scheduledAt: ventana.to,
    status: 'APPROVED',
  });

  // S14: cada perfil ve su día local, no el del otro.
  assert.deepEqual(
    (await activities.listRoutine(SENIOR_ID, window(DAY, BOGOTA))).map((o) => o.id),
    [alAbrir, enBogota],
  );
  assert.deepEqual(
    (await activities.listRoutine(OTHER_SENIOR_ID, window('2026-03-15', KIRITIMATI))).map(
      (o) => o.id,
    ),
    [enKiritimati],
  );
  // El instante de Bogotá NO está en el día 15 de Bogotá, y el de Kiritimati NO
  // está en el día 14 de Kiritimati: es la zona, no el instante, lo que decide.
  assert.deepEqual(await activities.listRoutine(OTHER_SENIOR_ID, window(DAY, KIRITIMATI)), []);

  // S14: `[from, to)` — la ocurrencia de las 00:00 del 14 entra en el 14 y la de
  // las 00:00 del 15 entra en el 15. Ninguna cuenta en los dos días.
  const dia15Bogota = (await activities.listRoutine(SENIOR_ID, window('2026-03-15', BOGOTA))).map(
    (occurrence) => occurrence.id,
  );
  assert.deepEqual(
    dia15Bogota,
    [alCerrar],
    'el borde de las 00:00 del 15 abre el 15 y no se cuenta también en el 14',
  );
  assert.ok(!dia15Bogota.includes(enBogota), 'el instante de Bogotá es del 14, no del 15');
  assert.ok(!(await activities.listRoutine(SENIOR_ID, window(DAY, BOGOTA))).some((o) => o.id === alCerrar));
});

// S14 — el índice que sirve la consulta de la rutina (y la de HU-018).
mongoTest('S14: el índice { seniorId, status, scheduledAt } existe y los anteriores siguen', async () => {
  await clean();
  // `init()` no falla: si el modelo hubiera ganado un índice roto, esto lanzaría.
  await ActivityModel.init();
  const names = (await ActivityModel.collection.indexes()).map((index) => index.name);
  // El de la consulta de la rutina: perfil + estado + hora.
  assert.ok(names.includes('seniorId_1_status_1_scheduledAt_1'), `índices: ${names.join(', ')}`);
  // Los dos anteriores siguen sirviendo a lo suyo (HU-013 y HU-014).
  assert.ok(names.includes('seniorId_1_scheduledAt_1'), `índices: ${names.join(', ')}`);
  assert.ok(names.includes('seriesId_1_scheduledAt_1'), `índices: ${names.join(', ')}`);
});
