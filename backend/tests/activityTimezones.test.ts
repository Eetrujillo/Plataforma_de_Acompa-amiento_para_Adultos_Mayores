/**
 * HU-013 — S7/S8/S9/S10/S13: la hora de pared y el estado, en el dominio.
 *
 * Nació como sonda de la verificación independiente y se quedó como pin: cubre
 * los offsets que no son horas enteras (Kathmandu +05:45, Chatham +13:45,
 * Adelaide +09:30/+10:30), los dos bordes del cambio de horario de Madrid, la
 * zona desconocida, las catorce formas de hora de pared que se rechazan, el
 * borde de los 60 puntos de código con emojis y con acentos combinados, y un
 * reloj que **lanza si se lo lee dos veces**, que es la forma de pinear S10 sin
 * depender de dos lecturas.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CreateActivity } from '../src/modules/activities/application/CreateActivity.ts';
import { caregiverActorFromAccessible } from './support/activityFakes.ts';
import type {
  AccessibleSenior,
  AccessibleSeniorPort,
} from '../src/modules/activities/application/AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort } from '../src/modules/activities/application/ActivityRepositoryPort.ts';
import {
  createActivity,
  resolveScheduledAt,
  isValidTitle,
  isValidWallClockDateTime,
} from '../src/modules/activities/domain/activity.ts';
import type {
  ActivityDocument,
  ActivityRecord,
} from '../src/modules/activities/domain/activity.ts';
import { AppError } from '../src/shared/errors/AppError.ts';

const SENIOR_ID = '507f1f77bcf86cd799439011';
const CG_ID = '507f1f77bcf86cd7994390aa';

class Repo implements ActivityRepositoryPort {
  readonly docs: ActivityDocument[] = [];
  async create(doc: ActivityDocument): Promise<ActivityRecord> {
    this.docs.push(doc);
    return { id: 'x'.repeat(24), ...doc };
  }
  /** HU-014/T4: delega en `create` para conservar el orden de la serie. */
  async createMany(docs: readonly ActivityDocument[]): Promise<readonly ActivityRecord[]> {
    const created: ActivityRecord[] = [];
    for (const doc of docs) {
      created.push(await this.create(doc));
    }
    return created;
  }
  // HU-015: este archivo pina la resolución de zonas del alta, así que la edición
  // existe sólo para satisfacer el puerto y no se ejercita desde acá.
  async findById(): Promise<ActivityRecord | null> {
    return null;
  }
  async listSeries(): Promise<readonly ActivityRecord[]> {
    return [];
  }
  // HU-017/S14: este archivo pina la resolución de zonas del alta, así que la
  // rutina existe sólo para satisfacer el puerto y no se ejercita desde acá.
  async listRoutine(): Promise<readonly ActivityRecord[]> {
    return [];
  }
  async applySeriesEdit(): Promise<readonly ActivityRecord[]> {
    return [];
  }
  // HU-016: este archivo no ejercita el retiro; el método existe para satisfacer el puerto.
  async retire(): Promise<void> {}
  // HU-017: el fixture no decide nada; las transiciones se pinean en
  // `activityApprovalApi.test.ts` (HTTP), `activityApprovalDecide.mongo.test.ts`
  // (persistencia) y las dos ramas de `domain/approval.ts` en el mismo archivo HTTP.
  async decide(): Promise<ActivityRecord | null> {
    return null;
  }
  // HU-017/S15: este fixture tampoco reabre nada — el reset se pinea en
  // `activityApprovalReset*.test.ts`; los dos métodos existen para satisfacer el puerto.
  async listDecided(): Promise<readonly ActivityRecord[]> {
    return [];
  }
  async resetApproval(): Promise<void> {}
  // HU-019/S1: este fixture no escribe marcas de cumplimiento; el método existe
  // para satisfacer el puerto y la marca se pinea en `activityCompletion*.test.ts`.
  async writeCompletion(): Promise<ActivityRecord | null> {
    return null;
  }
  // T2/S5: este fixture no mueve autorías; la transición se pinea en
  // `caregiverAssignmentsApi.test.ts` (HTTP) y en el pin de Mongo.
  async reassignPendingAuthorship(): Promise<number> {
    return 0;
  }
}

function port(tz: string, canonicalId = SENIOR_ID): AccessibleSeniorPort & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async findAccessibleSenior(seniorId: string): Promise<AccessibleSenior | null> {
      calls.push(seniorId);
      return { id: canonicalId, timezone: tz };
    },
  };
}

test('SONDA S10: el reloj se lee UNA vez (un segundo read revienta)', async () => {
  let reads = 0;
  const clock = {
    now(): Date {
      reads += 1;
      if (reads > 1) throw new Error('el reloj se leyó dos veces en un pedido');
      return new Date('2026-03-14T13:30:00.000Z');
    },
  };
  const repo = new Repo();
  const useCase = new CreateActivity({
    activities: repo,
    seniorActors: caregiverActorFromAccessible(port('America/Bogota')),
    clock,
    newSeriesId: () => 'x'.repeat(24),
  });
  const result = await useCase.execute({
    seniorId: SENIOR_ID,
    caregiverId: CG_ID,
    body: { title: 'Caminata', localDateTime: '2026-03-14T08:30' },
  });
  assert.equal(reads, 1);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.activity.createdAt.toISOString(), '2026-03-14T13:30:00.000Z');
  assert.equal(result.activity.updatedAt.toISOString(), result.activity.createdAt.toISOString());

  reads = 0;
  const pasado = new CreateActivity({
    activities: repo,
    seniorActors: caregiverActorFromAccessible(port('America/Bogota')),
    clock: {
      now(): Date {
        reads += 1;
        if (reads > 1) throw new Error('el reloj se leyó dos veces en un pedido');
        return new Date('2026-03-14T13:30:00.001Z');
      },
    },
    newSeriesId: () => 'x'.repeat(24),
  });
  const warned = await pasado.execute({
    seniorId: SENIOR_ID,
    caregiverId: CG_ID,
    body: { title: 'Caminata', localDateTime: '2026-03-14T08:30' },
  });
  assert.equal(reads, 1);
  assert.equal(warned.warnings.length, 1);
  assert.equal(warned.warnings[0]?.code, 'SCHEDULED_IN_PAST');
});

test('SONDA S7/S8: offsets no enteros y DST en zonas lejanas a Bogotá', () => {
  const cases: [string, string, string][] = [
    ['2026-03-14T08:30', 'America/Bogota', '2026-03-14T13:30:00.000Z'],
    ['2026-03-14T08:30', 'Asia/Kathmandu', '2026-03-14T02:45:00.000Z'],
    ['2026-03-14T08:30', 'Asia/Kolkata', '2026-03-14T03:00:00.000Z'],
    ['2026-01-15T08:30', 'Australia/Adelaide', '2026-01-14T22:00:00.000Z'],
    ['2026-06-15T08:30', 'Australia/Adelaide', '2026-06-14T23:00:00.000Z'],
    ['2026-01-15T08:30', 'Pacific/Chatham', '2026-01-14T18:45:00.000Z'],
    ['2026-03-14T08:30', 'UTC', '2026-03-14T08:30:00.000Z'],
  ];
  for (const [wall, zone, expected] of cases) {
    const resolved = resolveScheduledAt(wall, zone);
    assert.ok(resolved !== null, `${wall} en ${zone}`);
    assert.equal(resolved.toISOString(), expected, `${wall} en ${zone}`);
  }
  // Hueco (no existe) y hora ambigua (primera ocurrencia).
  assert.equal(resolveScheduledAt('2026-03-29T02:30', 'Europe/Madrid'), null);
  assert.equal(
    resolveScheduledAt('2026-10-25T02:30', 'Europe/Madrid')?.toISOString(),
    '2026-10-25T00:30:00.000Z',
  );
  // Zona que el runtime no conoce y zona vacía: no inventan un instante.
  assert.equal(resolveScheduledAt('2026-03-14T08:30', 'Marte/Olympus'), null);
  assert.equal(resolveScheduledAt('2026-03-14T08:30', '   '), null);
});

test('SONDA S7: formas de hora de pared aceptadas y rechazadas', () => {
  for (const bad of [
    '2026-03-14T8:30',
    '2026-3-14T08:30',
    '2026-03-14T24:00',
    '2026-03-14T23:60',
    '2026-02-29T10:00',
    '2026-04-31T10:00',
    '2026-13-01T10:00',
    '2026-00-10T10:00',
    '2026-03-14T08:30 ',
    ' 2026-03-14T08:30',
    '2026-03-14t08:30',
    '202603140830',
    '2026-03-14T08.30',
    '',
  ]) {
    assert.equal(isValidWallClockDateTime(bad), false, JSON.stringify(bad));
  }
  for (const good of ['2028-02-29T10:00', '2026-12-31T23:59', '2026-01-01T00:00', '2000-02-29T00:00']) {
    assert.equal(isValidWallClockDateTime(good), true, good);
  }
});

test('SONDA S9: se cuenta en puntos de código y el borde es 60', () => {
  assert.equal(isValidTitle('😀'.repeat(60)), true);
  assert.equal(isValidTitle('😀'.repeat(61)), false);
  // 'e' + U+0301 son DOS puntos de codigo: 30 repeticiones son exactamente 60.
  assert.equal(Array.from('e\u0301'.repeat(30)).length, 60);
  assert.equal(isValidTitle('e\u0301'.repeat(30)), true);
  assert.equal(isValidTitle('e\u0301'.repeat(31)), false);
  assert.equal(isValidTitle('😀'.repeat(59) + 'abc'), false);
  assert.equal(isValidTitle('a'.repeat(60) + '   '), true);
  assert.equal(isValidTitle('a'.repeat(61) + '   '), false);
});

test('SONDA S13/S14: la fábrica no copia campos del pedido y usa el id canónico del perfil', async () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const injected = {
    seniorId: SENIOR_ID,
    title: 'Caminata',
    scheduledAt: new Date('2026-03-14T13:30:00.000Z'),
    timezone: 'America/Bogota',
    createdBy: CG_ID,
    clock: { now: () => now },
    status: 'APPROVED',
    id: 'deadbeefdeadbeefdeadbeef',
    approvedBy: CG_ID,
  } as unknown as Parameters<typeof createActivity>[0];
  const doc = createActivity(injected);
  assert.deepEqual(Object.keys(doc).sort(), [
    'createdAt',
    'createdBy',
    'scheduleAt'.replace('scheduleAt', 'scheduledAt'),
    'seniorId',
    'status',
    'title',
    'timezone',
    'updatedAt',
  ].sort());
  assert.equal(doc.status, 'PENDING_APPROVAL');

  const repo = new Repo();
  const useCase = new CreateActivity({
    activities: repo,
    seniorActors: caregiverActorFromAccessible(port('Europe/Madrid', 'CANONICAL-SENIOR-ID')),
    clock: { now: () => now },
    newSeriesId: () => 'x'.repeat(24),
  });
  const result = await useCase.execute({
    seniorId: 'NOT-A-REAL-ID',
    caregiverId: CG_ID,
    body: { title: 'Caminata', localDateTime: '2026-03-14T08:30' },
  });
  assert.equal(result.activity.seniorId, 'CANONICAL-SENIOR-ID');
  assert.equal(result.activity.createdBy, CG_ID);
  assert.equal(result.activity.status, 'PENDING_APPROVAL');
});

test('SONDA S15: prototipo en el cuerpo no cuela un campo', async () => {
  const repo = new Repo();
  const useCase = new CreateActivity({
    activities: repo,
    seniorActors: caregiverActorFromAccessible(port('America/Bogota')),
    clock: { now: () => new Date('2026-01-01T00:00:00.000Z') },
    newSeriesId: () => 'x'.repeat(24),
  });
  let caught: unknown = null;
  try {
    await useCase.execute({
      seniorId: SENIOR_ID,
      caregiverId: CG_ID,
      body: { title: 'Caminata', localDateTime: '2026-03-14T08:30', ['__proto__']: { repeat: 'x' } },
    });
  } catch (error: unknown) {
    caught = error;
  }
  assert.ok(caught instanceof AppError);
  assert.equal((caught as AppError).code, 'INVALID_BODY');
  assert.equal(repo.docs.length, 0);

  const jsonParsed = JSON.parse('{"title":"Caminata","localDateTime":"2026-03-14T08:30","__proto__":{"status":"APPROVED"}}') as unknown;
  let caught2: unknown = null;
  try {
    await useCase.execute({ seniorId: SENIOR_ID, caregiverId: CG_ID, body: jsonParsed });
  } catch (error: unknown) {
    caught2 = error;
  }
  assert.ok(caught2 instanceof AppError, 'un __proto__ del JSON crudo se rechaza');
  assert.equal((caught2 as AppError).code, 'INVALID_BODY');
});
