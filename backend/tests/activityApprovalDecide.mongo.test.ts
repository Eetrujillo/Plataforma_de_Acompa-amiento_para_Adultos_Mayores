/**
 * HU-017/T5 — pines de persistencia de la DECISIÓN contra MongoDB REAL
 * (S9, S11, S12).
 *
 * Los pines de la ruta (`activityApprovalApi.test.ts`) corren sobre el doble en
 * memoria, que ESPEJA la escritura condicional pero no la ejecuta: el filtro del
 * `findOneAndUpdate`, las claves que `$set` escribe de verdad y el
 * `timestamps: false` sólo los puede delatar Mongo. Este archivo pina eso:
 *
 * - S9: `decide` escribe `status`, `approvedBy`, `approvedAt` y `updatedAt` —el
 *   sello con el reloj de la decisión, no con el de Mongoose—, y no toca nada
 *   más del documento;
 * - S11: la escritura es CONDICIONAL al estado `PENDING_APPROVAL`. Dos
 *   decisiones simultáneas de signo opuesto no se pisan: gana UNA y la otra
 *   recibe `null`; el signo contrario sobre una ocurrencia ya decidida devuelve
 *   `null` sin reescribir el registro del ganador, y repetir el mismo signo
 *   tampoco mueve `approvedAt`;
 * - S12: una ocurrencia retirada no se decide —aprobar no resucita nada—, y un
 *   id de otro perfil o mal formado tampoco llega a escribir;
 * - S11/S15: la reapertura devuelve la ocurrencia al único estado desde el que
 *   se puede decidir, así que el camino de vuelta a «por aprobar» es el cambio
 *   de cuidador de confianza y no un segundo `PUT`.
 *
 * Reglas del arnés (las mismas de HU-013 a HU-017):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu017-` y la base derivada se
 *   dropea sola en el teardown (`support/mongoTestDb.ts`).
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import type { ActivityRecord } from '../src/modules/activities/domain/activity.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu017-';

/** El sello del alta: la decisión lo mueve, pero no puede tocar `createdAt`. */
const SEED_NOW = new Date('2026-03-05T00:00:00.000Z');
/** Lo que escribe el reloj del servidor cuando la ocurrencia se decide. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');
/** Un segundo reloj: el intento que no escribe no puede resellar con este valor. */
const LATER = new Date('2026-03-20T00:00:00.000Z');
/** Las 08:30 del sábado 14 de marzo en Bogotá: la fecha no decide nada acá. */
const SCHEDULED_AT = new Date('2026-03-14T13:30:00.000Z');
/** El retiro de HU-016: una ocurrencia retirada no se resucita. */
const DELETED_AT = new Date('2026-03-10T18:00:00.000Z');

const SENIOR_ID = '507f1f77bcf86cd799439011';
/** Un segundo perfil real: su ocurrencia no se decide desde el primero. */
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439021';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
const BOGOTA = 'America/Bogota';

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`; la derivación y el guard viven en `support/mongoTestDb.ts`.
 */
const DECIDE_MONGO_URL = isolatedUrl(MONGO_URL, '-decide') ?? '';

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
      const connection = await connect(DECIDE_MONGO_URL);
      connectedOnce = true;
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

/** La forma cruda del documento, con el registro de la decisión de HU-017. */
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
  deletedAt?: Date;
  deletedBy?: { toString(): string };
  approvedBy?: { toString(): string };
  approvedAt?: Date;
}

/**
 * Siembra una ocurrencia con `ActivityModel.create`, tal como la dejó el alta:
 * `PENDING_APPROVAL`, sin registro de decisión y con el retiro cuando
 * corresponde. No hace falta corregir `updatedAt` después —a diferencia del
 * pin de la reapertura— porque el `$set` de `decide` lo escribe con el reloj de
 * la decisión y `timestamps: false` lo deja quieto.
 */
async function seedOccurrence(options: {
  label: string;
  seniorId?: string;
  deletedAt?: Date;
}): Promise<string> {
  const created = await ActivityModel.create({
    seniorId: options.seniorId ?? SENIOR_ID,
    title: `${TITLE_PREFIX}${options.label}`,
    scheduledAt: SCHEDULED_AT,
    timezone: BOGOTA,
    status: 'PENDING_APPROVAL',
    createdBy: CAREGIVER_ID,
    createdAt: SEED_NOW,
    ...(options.deletedAt === undefined
      ? {}
      : { deletedAt: options.deletedAt, deletedBy: CAREGIVER_ID }),
  });
  return created._id.toString();
}

/** Una ocurrencia por id, o el fallo con su nombre: nunca un `undefined` mudo. */
async function read(id: string): Promise<RawActivity> {
  const doc = await ActivityModel.findById(id).lean<RawActivity>();
  assert.ok(doc !== null, `la ocurrencia ${id} debería existir`);
  return doc;
}

/** S9: el registro que la decisión deja escrito, campo por campo. */
function assertDecided(
  doc: RawActivity,
  expected: { readonly status: string; readonly approvedBy: string },
): void {
  assert.equal(doc.status, expected.status, 'status de la ocurrencia decidida');
  assert.equal(doc.approvedBy?.toString(), expected.approvedBy, 'approvedBy de S4');
  assert.equal(doc.approvedAt?.toISOString(), DECIDED_AT.toISOString(), 'approvedAt de S4');
  // `timestamps: false`: el sello es el reloj del caso de uso, no el de Mongoose.
  assert.equal(doc.updatedAt.toISOString(), DECIDED_AT.toISOString(), 'updatedAt del registro');
  // La decisión no reescribe el resto del documento.
  assert.equal(doc.createdAt.toISOString(), SEED_NOW.toISOString(), 'createdAt no se mueve');
  assert.equal(doc.scheduledAt.toISOString(), SCHEDULED_AT.toISOString(), 'scheduledAt no se mueve');
  assert.equal(doc.timezone, BOGOTA, 'el snapshot de la zona no se mueve');
}

after(async () => {
  // R3-001/R3-002: el teardown consulta el mismo guard que los pines y no corre
  // si este archivo nunca llegó a conectar (una base caída ya falló una vez).
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, DECIDE_MONGO_URL);
});

// S9 — el registro de la decisión: las cuatro claves que S4 y S11 exigen, con el
// reloj del servidor y sin tocar nada más del documento.
mongoTest('S9: decide escribe status, approvedBy, approvedAt y updatedAt', async () => {
  await clean();
  const activities = createMongooseActivityRepository();
  const id = await seedOccurrence({ label: 'decide-ok' });

  const decided: ActivityRecord | null = await activities.decide({
    seniorId: SENIOR_ID,
    activityId: id,
    status: 'APPROVED',
    approvedBy: SENIOR_ID,
    approvedAt: DECIDED_AT,
  });

  assert.ok(decided !== null, 'la ocurrencia por aprobar se tiene que poder decidir');
  assert.equal(decided.id, id);
  assert.equal(decided.seniorId, SENIOR_ID);
  assert.equal(decided.title, `${TITLE_PREFIX}decide-ok`);
  assert.equal(decided.status, 'APPROVED');
  assert.equal(decided.approvedBy, SENIOR_ID);
  assert.equal(decided.approvedAt?.toISOString(), DECIDED_AT.toISOString());
  assert.equal(decided.updatedAt.toISOString(), DECIDED_AT.toISOString());

  // Y lo persistido es exactamente lo que el caso de uso recibió.
  assertDecided(await read(id), { status: 'APPROVED', approvedBy: SENIOR_ID });

  // El signo opuesto también se registra con autor y fecha (S9): sin autor, el
  // rechazo no sería auditable.
  const rejected = await seedOccurrence({ label: 'decide-reject' });
  const rejection = await activities.decide({
    seniorId: SENIOR_ID,
    activityId: rejected,
    status: 'REJECTED',
    approvedBy: CAREGIVER_ID,
    approvedAt: DECIDED_AT,
  });
  assert.ok(rejection !== null);
  assertDecided(await read(rejected), { status: 'REJECTED', approvedBy: CAREGIVER_ID });
});

// S11 — dos escrituras condicionales simultáneas sobre la MISMA ocurrencia: sólo
// una matchea el `status: 'PENDING_APPROVAL'` y la otra no escribe una sola clave.
mongoTest('S11: dos decisiones simultáneas de signo opuesto: gana UNA y el registro no se pisa', async () => {
  await clean();
  const activities = createMongooseActivityRepository();
  const id = await seedOccurrence({ label: 'carrera' });

  const [approved, rejected] = await Promise.all([
    activities.decide({
      seniorId: SENIOR_ID,
      activityId: id,
      status: 'APPROVED',
      approvedBy: SENIOR_ID,
      approvedAt: DECIDED_AT,
    }),
    activities.decide({
      seniorId: SENIOR_ID,
      activityId: id,
      status: 'REJECTED',
      approvedBy: CAREGIVER_ID,
      approvedAt: LATER,
    }),
  ]);

  const winners = [approved, rejected].filter((decided) => decided !== null);
  const losers = [approved, rejected].filter((decided) => decided === null);
  assert.equal(winners.length, 1, 'la escritura condicional dejó pasar más de una decisión');
  assert.equal(losers.length, 1, 'la decisión que perdió la carrera tiene que recibir null');

  const winner = winners[0];
  assert.ok(winner !== undefined);
  // S11: el documento quedó con la decisión GANADORA completa, no con una mezcla.
  const doc = await read(id);
  assert.equal(doc.status, winner.status, 'el documento no quedó con la decisión ganadora');
  assert.equal(doc.approvedBy?.toString(), winner.approvedBy);
  assert.equal(doc.approvedAt?.toISOString(), winner.approvedAt?.toISOString());
  assert.equal(doc.updatedAt.toISOString(), winner.approvedAt?.toISOString());
});

// S11 — el intento posterior, ya secuencial: el signo contrario no reescribe el
// registro del ganador, y repetir el mismo signo tampoco mueve `approvedAt`.
mongoTest('S11: el signo contrario devuelve null y no pisa el registro de S4', async () => {
  await clean();
  const activities = createMongooseActivityRepository();
  const id = await seedOccurrence({ label: 'secuencial' });

  assert.ok(
    await activities.decide({
      seniorId: SENIOR_ID,
      activityId: id,
      status: 'APPROVED',
      approvedBy: SENIOR_ID,
      approvedAt: DECIDED_AT,
    }),
  );
  const despuesDeAprobar = await read(id);

  // El signo contrario: `null` (el 409 del caso de uso) y el documento intacto.
  assert.equal(
    await activities.decide({
      seniorId: SENIOR_ID,
      activityId: id,
      status: 'REJECTED',
      approvedBy: CAREGIVER_ID,
      approvedAt: LATER,
    }),
    null,
    'una ocurrencia ya decidida no acepta el signo contrario',
  );
  assertDecided(await read(id), { status: 'APPROVED', approvedBy: SENIOR_ID });

  // Repetir el MISMO signo tampoco escribe: sin segundo `approvedAt`.
  assert.equal(
    await activities.decide({
      seniorId: SENIOR_ID,
      activityId: id,
      status: 'APPROVED',
      approvedBy: CAREGIVER_ID,
      approvedAt: LATER,
    }),
    null,
    'repetir el mismo signo no es una segunda escritura',
  );
  const despuesDeRepetir = await read(id);
  assertDecided(despuesDeRepetir, { status: 'APPROVED', approvedBy: SENIOR_ID });
  assert.equal(
    despuesDeRepetir.updatedAt.toISOString(),
    despuesDeAprobar.updatedAt.toISOString(),
    'el reintento no mueve el sello',
  );
});

// S12 — una ocurrencia retirada no se decide; el filtro del adaptador es el que
// lo garantiza aunque el caso de uso recibiera el id.
mongoTest('S12: una ocurrencia retirada no se decide, ni la de otro perfil ni un id mal formado', async () => {
  await clean();
  const activities = createMongooseActivityRepository();

  const retirada = await seedOccurrence({ label: 'retirada', deletedAt: DELETED_AT });
  const antes = await read(retirada);
  assert.equal(
    await activities.decide({
      seniorId: SENIOR_ID,
      activityId: retirada,
      status: 'APPROVED',
      approvedBy: SENIOR_ID,
      approvedAt: DECIDED_AT,
    }),
    null,
    'una retirada se dejó decidir',
  );
  const despues = await read(retirada);
  // Aprobar no resucita nada: el estado, el sello y la marca del retiro no cambian.
  assert.equal(despues.status, 'PENDING_APPROVAL');
  assert.equal('approvedBy' in despues, false, 'la decisión fallida no escribió approvedBy');
  assert.equal('approvedAt' in despues, false, 'la decisión fallida no escribió approvedAt');
  assert.equal(despues.deletedAt?.toISOString(), DELETED_AT.toISOString());
  assert.equal(despues.updatedAt.toISOString(), antes.updatedAt.toISOString());

  // La ocurrencia de otro perfil no se decide desde este: el filtro lleva
  // `seniorId`, no sólo el id.
  const propia = await seedOccurrence({ label: 'propia' });
  const propiaAntes = await read(propia);
  assert.equal(
    await activities.decide({
      seniorId: OTHER_SENIOR_ID,
      activityId: propia,
      status: 'APPROVED',
      approvedBy: CAREGIVER_ID,
      approvedAt: DECIDED_AT,
    }),
    null,
    'la decisión salió del perfil de la ocurrencia',
  );

  // Un id sin forma de ObjectId no llega al driver: `null`, nunca un `CastError`.
  assert.equal(
    await activities.decide({
      seniorId: SENIOR_ID,
      activityId: 'no-es-un-object-id',
      status: 'APPROVED',
      approvedBy: SENIOR_ID,
      approvedAt: DECIDED_AT,
    }),
    null,
  );

  // Y la ocurrencia del camino anterior sigue sin decisión: nada de lo fallido
  // escribió sobre ella.
  const propiaDespues = await read(propia);
  assert.equal(propiaDespues.status, 'PENDING_APPROVAL');
  assert.equal('approvedBy' in propiaDespues, false);
  assert.equal('approvedAt' in propiaDespues, false);
  assert.equal(propiaDespues.updatedAt.toISOString(), propiaAntes.updatedAt.toISOString());
});

// S11/S15 — el camino de vuelta: la reapertura devuelve la ocurrencia al único
// estado desde el que se decide, así que el registro de S4 se puede reconstruir
// con un autor nuevo (el de confianza que llegó) y no con un segundo `PUT`.
mongoTest('S11/S15: tras la reapertura la ocurrencia vuelve a poder decidirse', async () => {
  await clean();
  const activities = createMongooseActivityRepository();
  const id = await seedOccurrence({ label: 'reabierta' });

  assert.ok(
    await activities.decide({
      seniorId: SENIOR_ID,
      activityId: id,
      status: 'APPROVED',
      approvedBy: SENIOR_ID,
      approvedAt: DECIDED_AT,
    }),
  );

  await activities.resetApproval([id], { updatedAt: LATER });

  const reabierta = await read(id);
  assert.equal(reabierta.status, 'PENDING_APPROVAL');
  assert.equal('approvedBy' in reabierta, false);
  assert.equal('approvedAt' in reabierta, false);

  // El reloj nuevo: la decisión de después de la reapertura sella con su propio
  // instante, no con el del registro que la reapertura borró.
  const secondDecidedAt = new Date('2026-03-21T09:00:00.000Z');
  const again = await activities.decide({
    seniorId: SENIOR_ID,
    activityId: id,
    status: 'REJECTED',
    approvedBy: CAREGIVER_ID,
    approvedAt: secondDecidedAt,
  });
  assert.ok(again !== null, 'tras la reapertura la ocurrencia no se pudo volver a decidir');
  assert.equal(again.status, 'REJECTED');
  assert.equal(again.approvedBy, CAREGIVER_ID);
  assert.equal(again.approvedAt?.toISOString(), secondDecidedAt.toISOString());

  const doc = await read(id);
  assert.equal(doc.status, 'REJECTED');
  assert.equal(doc.approvedBy?.toString(), CAREGIVER_ID);
  assert.equal(doc.approvedAt?.toISOString(), secondDecidedAt.toISOString());
  assert.equal(doc.updatedAt.toISOString(), secondDecidedAt.toISOString());
});
