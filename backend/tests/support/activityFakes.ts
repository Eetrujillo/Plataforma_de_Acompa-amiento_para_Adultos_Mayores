/**
 * HU-013/T4 — dobles en memoria de los dos puertos del slice activities y del
 * reloj.
 *
 * `InMemoryActivityRepository` es el puerto de persistencia propio del slice:
 * guarda lo que la fábrica `createActivity` produjo (título normalizado,
 * instante UTC, snapshot de la zona y estado de nacimiento) y le agrega el id,
 * igual que el adaptador Mongoose. El documento guardado es la forma exacta que
 * el controlador serializa.
 *
 * `InMemoryAccessibleSenior` es el puerto angosto de autorización: en
 * producción lo implementa el slice `seniors` sobre `loadAccessibleSenior`, así
 * que el doble sólo modela lo que ese puerto promete — el perfil autorizado y
 * su `timezone`, o nada. No hay `linkStatus`: el slice `activities` no lo mira
 * (S12).
 */
import { randomUUID } from 'node:crypto';

import type { AccessibleSenior, AccessibleSeniorPort } from '../../src/modules/activities/application/AccessibleSeniorPort.ts';
import type { ActivityRepositoryPort } from '../../src/modules/activities/application/ActivityRepositoryPort.ts';
import type {
  ActivityDocument,
  ActivityRecord,
} from '../../src/modules/activities/domain/activity.ts';

/** Id con la forma de los ObjectId de Mongo (24 hex), como el adaptador real. */
function fakeObjectIdHex(): string {
  return randomUUID().replace(/-/g, '').slice(0, 24);
}

/** Doble del repositorio de actividades: acumula lo que el caso de uso creó. */
export class InMemoryActivityRepository implements ActivityRepositoryPort {
  /** Las actividades persistidas, en el orden en que se crearon. */
  readonly activities: ActivityRecord[] = [];
  /** Llamadas a `create`, incluidas las que el caso de uso evita con un 400/404. */
  createCalls = 0;

  async create(activity: ActivityDocument): Promise<ActivityRecord> {
    this.createCalls += 1;
    const record: ActivityRecord = { id: fakeObjectIdHex(), ...activity };
    this.activities.push(record);
    return record;
  }

  /**
   * HU-014/T4: la serie delega en `create` para conservar el orden de
   * `expandOccurrences` y para que `createCalls` siga contando cada escritura.
   */
  async createMany(activities: readonly ActivityDocument[]): Promise<readonly ActivityRecord[]> {
    const created: ActivityRecord[] = [];
    for (const activity of activities) {
      created.push(await this.create(activity));
    }
    return created;
  }
}

/**
 * Doble del puerto `AccessibleSeniorPort`. Se siembra por par
 * (perfil, familiar) con la zona del perfil: lo que no está sembrado es un
 * perfil ajeno o inexistente y el puerto devuelve `null`, que es lo único que
 * el caso de uso necesita para responder el 404 del slice.
 */
export class InMemoryAccessibleSenior implements AccessibleSeniorPort {
  /** `${caregiverId}:${seniorId}` en minúsculas → timezone del perfil. */
  private readonly grants = new Map<string, string>();
  /** Llamadas al puerto: pina que los 400 de forma no llegan hasta acá. */
  lookups = 0;
  /** Los pares consultados, en orden, con la forma cruda que recibió el puerto. */
  readonly calls: { seniorId: string; caregiverId: string }[] = [];

  seed(seniorId: string, caregiverId: string, timezone: string): void {
    this.grants.set(`${caregiverId.toLowerCase()}:${seniorId.toLowerCase()}`, timezone);
  }

  async findAccessibleSenior(
    seniorId: string,
    caregiverId: string,
  ): Promise<AccessibleSenior | null> {
    this.lookups += 1;
    this.calls.push({ seniorId, caregiverId });
    const timezone = this.grants.get(`${caregiverId.toLowerCase()}:${seniorId.toLowerCase()}`);
    if (timezone === undefined) return null;
    return { id: seniorId.toLowerCase(), timezone };
  }
}

/**
 * Reloj manual: el instante lo elige el test y `reads` pina la regla de S10
 * —una sola lectura por pedido—, que es lo que impide crear la actividad y
 * advertir con dos relojes distintos.
 */
export class ManualClock {
  current: Date;
  reads = 0;

  constructor(now: Date) {
    this.current = now;
  }

  now(): Date {
    this.reads += 1;
    return this.current;
  }

  advanceTo(now: Date): void {
    this.current = now;
  }
}
