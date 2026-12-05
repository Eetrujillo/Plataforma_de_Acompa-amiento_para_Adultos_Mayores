/**
 * HU-017/T2 — pines de persistencia de la REAPERTURA contra MongoDB REAL
 * (S5, S15).
 *
 * El doble en memoria ejecuta la reapertura tal como el caso de uso se la pide;
 * este archivo prueba lo que sólo el adaptador Mongoose decide y un doble no
 * puede delatar:
 *
 * - S15: `resetApproval` hace el `$unset` REAL de `approvedBy` y `approvedAt` —
 *   las dos claves desaparecen del documento, no quedan en `null` ni con el
 *   valor viejo—, pone `status: 'PENDING_APPROVAL'` y sella `updatedAt` con el
 *   reloj inyectado (`timestamps: false`);
 * - S15: el `updateMany` respeta la lista que recibe: un id fuera del plan deja
 *   su decisión, su autor y su sello intactos;
 * - S15: un segundo reset no escribe nada nuevo —el plan ya no devuelve ids—,
 *   así que reintentar la reasignación no mueve el sello;
 * - S5: ninguna ocurrencia se destruye: la reapertura no borra, y la retirada
 *   conserva su `deletedAt`;
 * - `listDecided` es la lectura del plan: sólo lo decidido y no retirado del
 *   perfil, en orden cronológico, y un id mal formado no llega al driver.
 *
 * Reglas del arnés (las mismas de HU-004/HU-005/HU-013/HU-014/HU-015/HU-016):
 * - Sin `MONGO_URL` se SALTEA entero: `npm test` sigue siendo verde sin Mongo.
 * - Se NIEGA a correr contra una base cuyo nombre no empiece con `chk-`.
 * - Todo lo que se siembra lleva el prefijo `chk-hu017-` y la base derivada se
 *   dropea sola en el teardown.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect, type Mongoose } from 'mongoose';

import { createMongooseActivityRepository } from '../src/modules/activities/infrastructure/MongooseActivityRepository.ts';
import { createActivityApprovalResetAdapter } from '../src/modules/activities/infrastructure/ActivityApprovalResetAdapter.ts';
import { resolveScheduledAt } from '../src/modules/activities/domain/activity.ts';
import { ActivityModel } from '../src/shared/models/Activity.ts';
import { guardAcceptsUrl, isolatedUrl, teardownTestDb, testDbSegment } from './support/mongoTestDb.ts';

const MONGO_URL = process.env.MONGO_URL ?? '';
const TITLE_PREFIX = 'chk-hu017-';

/** El sello con el que nacen los documentos sembrados: es lo que el pasado conserva. */
const SEED_NOW = new Date('2026-03-05T00:00:00.000Z');
/** Lo que guardó el registro de S4 cuando esas ocurrencias se decidieron. */
const DECIDED_AT = new Date('2026-03-09T15:00:00.000Z');
/** El reloj de la reasignación: jueves 12 a las 07:00 en Bogotá. */
const RESET_NOW = new Date('2026-03-12T12:00:00.000Z');
/** Un segundo reloj: el reintento no puede resellar con este valor. */
const LATER = new Date('2026-03-20T09:00:00.000Z');
/** El retiro de HU-016 de la ocurrencia futura: tampoco se mueve. */
const DELETED_AT = new Date('2026-03-10T18:00:00.000Z');

const SENIOR_ID = '507f1f77bcf86cd799439011';
/** Un segundo perfil real: su decisión no puede reabrirse desde el primero. */
const OTHER_SENIOR_ID = '507f1f77bcf86cd799439021';
const CAREGIVER_ID = '507f1f77bcf86cd799439012';
const BOGOTA = 'America/Bogota';
/** La hora de pared sembrada: 08:30 en Bogotá son 13:30Z, sin cambio de horario. */
const WALL_CLOCK = '08:30';

/**
 * Cada archivo de pines corre en su propio proceso y `node --test` los lanza en
 * paralelo: compartir la base con otro archivo la deja sin índices a mitad de
 * carrera. La base de este archivo se deriva del nombre configurado y sigue
 * empezando con `chk-`; la derivación y el guard viven en `support/mongoTestDb.ts`.
 */
const RESET_MONGO_URL = isolatedUrl(MONGO_URL, '-reset') ?? '';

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
      const connection = await connect(RESET_MONGO_URL);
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

/** La hora de pared resuelta, sin `!`: si es null el pin tiene que fallar acá. */
function instant(day: string, timezone = BOGOTA): Date {
  const resolved = resolveScheduledAt(`${day}T${WALL_CLOCK}`, timezone);
  assert.ok(resolved !== null, `la hora de pared ${day}T${WALL_CLOCK} de ${timezone} debería existir`);
  return resolved;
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
 * Siembra una ocurrencia con `ActivityModel.create`, tal como la dejó su caso de
 * uso: el instante resuelto contra la zona, el snapshot y, cuando corresponde, el
 * registro de la decisión o la marca del retiro.
 */
async function seedOccurrence(options: {
  label: string;
  day: string;
  status: string;
  seniorId?: string;
  approvedBy?: string;
  decided?: boolean;
  deletedAt?: Date;
}): Promise<string> {
  const created = await ActivityModel.create({
    seniorId: options.seniorId ?? SENIOR_ID,
    title: `${TITLE_PREFIX}${options.label}`,
    scheduledAt: instant(options.day),
    timezone: BOGOTA,
    status: options.status,
    createdBy: CAREGIVER_ID,
    createdAt: SEED_NOW,
    ...(options.decided === true
      ? { approvedBy: options.approvedBy ?? CAREGIVER_ID, approvedAt: DECIDED_AT }
      : {}),
    ...(options.deletedAt === undefined ? {} : { deletedAt: options.deletedAt, deletedBy: CAREGIVER_ID }),
  });
  // El `timestamps: true` del modelo resella `updatedAt` en el alta, así que el
  // sello de la decisión se escribe después, como lo haría el caso de uso de
  // HU-017 con su propio reloj: es el valor que el reset NO debe mover.
  if (options.decided === true) {
    await ActivityModel.updateOne(
      { _id: created._id },
      { $set: { updatedAt: DECIDED_AT } },
      { timestamps: false },
    );
  }
  return created._id.toString();
}

/** Una ocurrencia por id, o el fallo con su nombre: nunca un `undefined` mudo. */
async function read(id: string): Promise<RawActivity> {
  const doc = await ActivityModel.findById(id).lean<RawActivity>();
  assert.ok(doc !== null, `la ocurrencia ${id} debería existir`);
  return doc;
}

/** El repositorio y el adaptador REALES, con el reloj inyectado por parámetro. */
function resetHarness(): {
  activities: ReturnType<typeof createMongooseActivityRepository>;
  adapter: ReturnType<typeof createActivityApprovalResetAdapter>;
} {
  const activities = createMongooseActivityRepository();
  return { activities, adapter: createActivityApprovalResetAdapter(activities) };
}

after(async () => {
  // R3-001/R3-002: el teardown consulta el mismo guard que los pines y no corre
  // si este archivo nunca llegó a conectar (una base caída ya falló una vez).
  if (MONGO_URL === '' || !guardAcceptsUrl(MONGO_URL)) return;
  if (!connectedOnce) return;
  await teardownTestDb(MONGO_URL, RESET_MONGO_URL);
});

// S15/S5 — el reset real: `$unset` de los dos campos, hoy y adelante, con el
// pasado y la retirada intactos y ningún documento destruido.
mongoTest('S15: reabrir hace el $unset real de approvedBy y approvedAt y no toca el pasado', async () => {
  await clean();
  const { adapter } = resetHarness();

  const pasado11 = await seedOccurrence({
    label: 'pasado-once',
    day: '2026-03-11',
    status: 'APPROVED',
    decided: true,
  });
  const hoy = await seedOccurrence({ label: 'hoy', day: '2026-03-12', status: 'APPROVED', decided: true });
  const manana = await seedOccurrence({ label: 'manana', day: '2026-03-13', status: 'REJECTED', decided: true });
  const yaPendiente = await seedOccurrence({ label: 'pendiente', day: '2026-03-14', status: 'PENDING_APPROVAL' });
  const retirada = await seedOccurrence({
    label: 'retirada',
    day: '2026-03-15',
    status: 'APPROVED',
    decided: true,
    deletedAt: DELETED_AT,
  });
  const otroPerfil = await seedOccurrence({
    label: 'otro-perfil',
    day: '2026-03-13',
    status: 'APPROVED',
    decided: true,
    seniorId: OTHER_SENIOR_ID,
  });

  const totalAntes = await ActivityModel.countDocuments({ title: { $regex: `^${TITLE_PREFIX}` } });
  const pasadoAntes = await read(pasado11);
  const retiradaAntes = await read(retirada);

  const reopened = await adapter.resetApprovalsToPending({ seniorId: SENIOR_ID, now: RESET_NOW });

  // S15: sólo las dos que el plan encontró decididas de hoy en adelante.
  assert.equal(reopened, 2);

  // S15: las dos reabiertas pierden las DOS claves — `$unset`, no `null`.
  for (const [label, id] of [['hoy', hoy], ['mañana', manana]] as const) {
    const doc = await read(id);
    assert.equal(doc.status, 'PENDING_APPROVAL', `status de ${label}`);
    assert.equal('approvedBy' in doc, false, `approvedBy de ${label} debe desaparecer`);
    assert.equal('approvedAt' in doc, false, `approvedAt de ${label} debe desaparecer`);
    // `timestamps: false`: el sello es el reloj del caso de uso, no el de Mongoose.
    assert.equal(doc.updatedAt.toISOString(), RESET_NOW.toISOString(), `updatedAt de ${label}`);
  }

  // Lo que ya estaba por aprobar no se reescribe: su sello no se mueve.
  const pendienteDespues = await read(yaPendiente);
  assert.equal(pendienteDespues.status, 'PENDING_APPROVAL');
  assert.equal(pendienteDespues.updatedAt.toISOString(), SEED_NOW.toISOString());

  // El pasado es historial: conserva su decisión, su autor y su sello.
  const pasadoDespues = await read(pasado11);
  assert.equal(pasadoDespues.status, 'APPROVED');
  assert.equal(pasadoDespues.approvedBy?.toString(), pasadoAntes.approvedBy?.toString());
  assert.equal(pasadoDespues.approvedAt?.toISOString(), DECIDED_AT.toISOString());
  assert.equal(pasadoDespues.updatedAt.toISOString(), DECIDED_AT.toISOString());

  // La retirada no se resucita ni pierde nada: sigue decidida y con su marca.
  const retiradaDespues = await read(retirada);
  assert.equal(retiradaDespues.status, 'APPROVED');
  assert.equal(retiradaDespues.approvedBy?.toString(), retiradaAntes.approvedBy?.toString());
  assert.equal(retiradaDespues.deletedAt?.toISOString(), DELETED_AT.toISOString());
  assert.equal(retiradaDespues.updatedAt.toISOString(), retiradaAntes.updatedAt.toISOString());

  // El perfil ajeno no entra: `listDecided` es por perfil.
  const otroDespues = await read(otroPerfil);
  assert.equal(otroDespues.status, 'APPROVED');
  assert.equal(otroDespues.approvedBy?.toString(), CAREGIVER_ID);

  // S5: reabrir no borra nada — los seis documentos siguen ahí.
  assert.equal(await ActivityModel.countDocuments({ title: { $regex: `^${TITLE_PREFIX}` } }), totalAntes);
});

// S15 — el reintento: el plan ya no devuelve ids, así que no hay escritura.
mongoTest('S15: un segundo reset no escribe nada nuevo', async () => {
  await clean();
  const { adapter } = resetHarness();

  const hoy = await seedOccurrence({ label: 'hoy-2', day: '2026-03-12', status: 'APPROVED', decided: true });
  const manana = await seedOccurrence({ label: 'manana-2', day: '2026-03-13', status: 'REJECTED', decided: true });

  assert.equal(await adapter.resetApprovalsToPending({ seniorId: SENIOR_ID, now: RESET_NOW }), 2);

  // El reloj avanza: si el segundo reset escribiera, `updatedAt` se movería.
  const second = await adapter.resetApprovalsToPending({ seniorId: SENIOR_ID, now: LATER });

  assert.equal(second, 0);
  for (const id of [hoy, manana]) {
    const doc = await read(id);
    assert.equal(doc.status, 'PENDING_APPROVAL');
    assert.equal('approvedBy' in doc, false);
    assert.equal('approvedAt' in doc, false);
    assert.equal(doc.updatedAt.toISOString(), RESET_NOW.toISOString(), `${id}: el sello no se mueve`);
  }
  assert.equal(await ActivityModel.countDocuments({ title: { $regex: `^${TITLE_PREFIX}` } }), 2);
});

// S15 — el `updateMany` condicionado a `{ _id: { $in: ids } }`: lo que no está
// en la lista conserva su decisión aunque sea de hoy.
mongoTest('S15: resetApproval escribe sólo los ids que recibe', async () => {
  await clean();
  const { activities } = resetHarness();

  const reabierta = await seedOccurrence({ label: 'en-lista', day: '2026-03-12', status: 'APPROVED', decided: true });
  const intacta = await seedOccurrence({ label: 'fuera-de-lista', day: '2026-03-12', status: 'APPROVED', decided: true });

  await activities.resetApproval([reabierta], { updatedAt: RESET_NOW });

  const despues = await read(reabierta);
  assert.equal(despues.status, 'PENDING_APPROVAL');
  assert.equal('approvedBy' in despues, false);
  assert.equal(despues.updatedAt.toISOString(), RESET_NOW.toISOString());

  const fuera = await read(intacta);
  assert.equal(fuera.status, 'APPROVED');
  assert.equal(fuera.approvedBy?.toString(), CAREGIVER_ID);
  assert.equal(fuera.approvedAt?.toISOString(), DECIDED_AT.toISOString());
  assert.equal(fuera.updatedAt.toISOString(), DECIDED_AT.toISOString());

  // Un arreglo vacío no toca la colección: ni siquiera sella nada.
  await activities.resetApproval([], { updatedAt: LATER });
  assert.equal((await read(intacta)).updatedAt.toISOString(), DECIDED_AT.toISOString());
});

// La lectura del plan: sólo lo decidido y NO retirado del perfil, cronológico,
// y un id mal formado no llega al driver.
mongoTest('S15: listDecided lee sólo lo decidido del perfil, en orden cronológico', async () => {
  await clean();
  const { activities } = resetHarness();

  const manana = await seedOccurrence({ label: 'manana-3', day: '2026-03-13', status: 'REJECTED', decided: true });
  const hoy = await seedOccurrence({ label: 'hoy-3', day: '2026-03-12', status: 'APPROVED', decided: true });
  const pendiente = await seedOccurrence({ label: 'pendiente-3', day: '2026-03-12', status: 'PENDING_APPROVAL' });
  const retirada = await seedOccurrence({
    label: 'retirada-3',
    day: '2026-03-12',
    status: 'APPROVED',
    decided: true,
    deletedAt: DELETED_AT,
  });
  const otroPerfil = await seedOccurrence({
    label: 'otro-perfil-3',
    day: '2026-03-12',
    status: 'APPROVED',
    decided: true,
    seniorId: OTHER_SENIOR_ID,
  });

  const decididas = await activities.listDecided(SENIOR_ID);

  // Orden cronológico y sin nada de lo que no corresponde.
  assert.deepEqual(
    decididas.map((occurrence) => occurrence.id),
    [hoy, manana],
    'listDecided devuelve lo decidido y no retirado del perfil, en orden',
  );
  assert.ok(!decididas.some((occurrence) => occurrence.id === pendiente));
  assert.ok(!decididas.some((occurrence) => occurrence.id === retirada));
  assert.ok(!decididas.some((occurrence) => occurrence.id === otroPerfil));
  // El registro de la decisión viaja al dominio: es lo que hace auditable S4.
  assert.equal(decididas[0]?.approvedBy, CAREGIVER_ID);
  assert.equal(decididas[0]?.approvedAt?.toISOString(), DECIDED_AT.toISOString());

  // Misma validación de forma que `findById`: lo que no es un ObjectId es vacío,
  // nunca un `CastError` que se convertiría en un 500.
  assert.deepEqual([...(await activities.listDecided('no-es-un-object-id'))], []);
});
