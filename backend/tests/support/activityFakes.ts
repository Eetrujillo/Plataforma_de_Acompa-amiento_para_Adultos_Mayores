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
import type {
  PublicationNotice,
  PublicationNoticePort,
} from '../../src/modules/activities/application/PublicationNoticePort.ts';
import type {
  SeniorActor,
  SeniorActorPort,
  SeniorActorRequest,
} from '../../src/modules/activities/application/SeniorActorPort.ts';
import type {
  ActivityCompletionWrite,
  ActivityDecisionWrite,
  ActivityRepositoryPort,
  ActivityRetirement,
  SeriesEditWrite,
} from '../../src/modules/activities/application/ActivityRepositoryPort.ts';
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
  /** HU-015: llamadas a `applySeriesEdit`; un 400/404/409 no suma ninguna. */
  applyEditCalls = 0;
  /** HU-015: llamadas a `findById`, con el perfil como filtro. */
  findByIdCalls = 0;
  /** HU-015: llamadas a `listSeries`, la lectura que la edición reconcilia. */
  listSeriesCalls = 0;
  /** HU-016/S7: llamadas a `retire`; un pedido sin ids no llega hasta acá. */
  retireCalls = 0;
  /**
   * HU-017/S8/S12: simula que OTRA sesión escribió entre la lectura y el
   * `update` del caso de uso. `decide` aplica ese desenlace al documento antes
   * de devolver `null`, que es exactamente lo que hace el adaptador real cuando
   * el filtro condicional no matchea. `null` es el camino normal.
   */
  decideRace: 'SAME' | 'OPPOSITE' | 'RETIRE' | null = null;
  /** HU-017/S11: llamadas a `decide`; un 4xx no suma ninguna. */
  decideCalls = 0;
  /** HU-017/S15: llamadas a `resetApproval`; el fallo de la reasignación no suma. */
  resetCalls = 0;
  /** HU-017/S14: lecturas de la rutina; un 400 de forma no llega hasta acá. */
  routineCalls = 0;
  /**
   * HU-019/S6: simula que OTRA sesión escribió entre la lectura y la escritura
   * de la marca. `writeCompletion` aplica ese desenlace al documento antes de
   * devolver `null`, que es lo que hace el adaptador real cuando el filtro
   * condicional no matchea. `null` es el camino normal.
   *
   * - `SAME` — el otro ganó con la MISMA dirección (confirmó, o ya deshizo);
   * - `OPPOSITE` — la marca cambió de signo DOS veces: quedó como la pide este
   *   pedido, que es el único desenlace que el contrato no enumera (S6);
   * - `RETIRE` — la retiraron mientras tanto;
   * - `REOPEN` — el cambio de cuidador de confianza la devolvió a por aprobar.
   */
  completionRace: 'SAME' | 'OPPOSITE' | 'RETIRE' | 'REOPEN' | null = null;
  /** HU-019: llamadas a `writeCompletion`; un 4xx no suma ninguna. */
  completionCalls = 0;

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

  /** HU-015: siembra la serie que el test va a editar, con su id y su regla. */
  seed(record: ActivityRecord): void {
    this.activities.push(record);
  }

  /** HU-015/S14: ajeno, inexistente y mal formada son el mismo `null`. */
  async findById(seniorId: string, activityId: string): Promise<ActivityRecord | null> {
    this.findByIdCalls += 1;
    return (
      this.activities.find(
        (activity) => activity.id === activityId && activity.seniorId === seniorId,
      ) ?? null
    );
  }

  /**
   * HU-015/S9: la serie del perfil en orden cronológico, sobre una copia.
   * HU-016/S10: incluye las retiradas, igual que el adaptador Mongoose: filtrarlas
   * es de la rutina (HU-018) y de la edición, que se niega con `404`.
   */
  async listSeries(seniorId: string, seriesId: string): Promise<readonly ActivityRecord[]> {
    this.listSeriesCalls += 1;
    return this.activities
      .filter(
        (activity) => activity.seniorId === seniorId && activity.seriesId === seriesId,
      )
      .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime());
  }

  /**
   * HU-016/S5-S7: el doble se parece al adaptador condicional. Escribe una sola
   * vez: una ocurrencia que ya tiene `deletedAt` no se reescribe, así que
   * reintentar no mueve ni el instante ni el autor del retiro. Tampoco destruye
   * nada ni toca el `status` (S5): sólo agrega las dos marcas y el sello.
   */
  async retire(ids: readonly string[], retirement: ActivityRetirement): Promise<void> {
    this.retireCalls += 1;
    for (const id of ids) {
      const index = this.activities.findIndex((activity) => activity.id === id);
      const current = this.activities[index];
      if (current === undefined || current.deletedAt !== undefined) continue;
      this.activities[index] = {
        ...current,
        deletedAt: retirement.deletedAt,
        deletedBy: retirement.deletedBy,
        updatedAt: retirement.deletedAt,
      };
    }
  }

  /**
   * HU-017/S9-S11: espeja la escritura CONDICIONAL del adaptador real. Matchea
   * sólo si el id y el perfil coinciden, la ocurrencia sigue `PENDING_APPROVAL`
   * y no está retirada; en cualquier otro caso devuelve `null` sin escribir, que
   * es lo que hace que un reintento no mueva `approvedAt` y que dos sesiones
   * simultáneas no se pisen el registro. La decisión es POR OCURRENCIA (S13):
   * nunca toca a las demás de la serie, ni `deletedAt`, ni el título.
   */
  async decide(write: ActivityDecisionWrite): Promise<ActivityRecord | null> {
    this.decideCalls += 1;
    // La carrera inyectada se resuelve ANTES del match: el que pierde ve el
    // estado que dejó el que ganó, igual que contra Mongo.
    if (this.decideRace !== null) {
      const index = this.activities.findIndex((activity) => activity.id === write.activityId);
      const current = this.activities[index];
      // El que ganó llegó ANTES: su sello es otro, y es el que la respuesta tiene
      // que devolver (S8). Si el doble sellara al ganador con el instante del
      // perdedor, el pin no distinguiría «devuelve el ganador» de «reescribe».
      const winnerAt = new Date(write.approvedAt.getTime() - 60_000);
      if (current !== undefined) {
        this.activities[index] =
          this.decideRace === 'RETIRE'
            ? { ...current, deletedAt: write.approvedAt, deletedBy: write.approvedBy }
            : this.decideRace === 'SAME'
              ? { ...current, status: write.status, approvedBy: write.approvedBy, approvedAt: winnerAt }
              : { ...current, status: write.status === 'APPROVED' ? 'REJECTED' : 'APPROVED', approvedBy: write.approvedBy, approvedAt: winnerAt };
      }
      return null;
    }
    const index = this.activities.findIndex(
      (activity) =>
        activity.id === write.activityId &&
        activity.seniorId === write.seniorId &&
        activity.status === 'PENDING_APPROVAL' &&
        activity.deletedAt === undefined,
    );
    const current = this.activities[index];
    if (current === undefined) return null;
    const decided: ActivityRecord = {
      ...current,
      status: write.status,
      approvedBy: write.approvedBy,
      approvedAt: write.approvedAt,
      // Mismo criterio que el retiro: el sello lo fija el reloj del caso de uso.
      updatedAt: write.approvedAt,
    };
    this.activities[index] = decided;
    return decided;
  }

  /**
   * HU-017/S15: espeja la lectura del adaptador real. Sólo lo DECIDIDO del perfil
   * que no está retirado, en orden cronológico: qué se reabre lo decide el plan
   * del dominio, no el repositorio.
   */
  async listDecided(seniorId: string): Promise<readonly ActivityRecord[]> {
    return this.activities
      .filter(
        (activity) =>
          activity.seniorId === seniorId &&
          (activity.status === 'APPROVED' || activity.status === 'REJECTED') &&
          activity.deletedAt === undefined,
      )
      .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime());
  }

  /**
   * HU-017/S14: espeja la consulta del adaptador real —aprobada, no retirada, y
   * dentro del intervalo SEMIABIERTO `[from, to)`— y su orden por hora. Es el
   * filtro que define «aparece en la rutina», así que el doble no puede ser más
   * generoso que Mongo: si el adaptador filtrara mal, este pin no lo delataría,
   * y por eso el filtro real se pinea en `activityRoutine.mongo.test.ts`.
   */
  async listRoutine(
    seniorId: string,
    window: { readonly from: Date; readonly to: Date },
  ): Promise<readonly ActivityRecord[]> {
    this.routineCalls += 1;
    return this.activities
      .filter(
        (activity) =>
          activity.seniorId === seniorId &&
          activity.status === 'APPROVED' &&
          activity.deletedAt === undefined &&
          activity.scheduledAt.getTime() >= window.from.getTime() &&
          activity.scheduledAt.getTime() < window.to.getTime(),
      )
      .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime());
  }

  /**
   * HU-017/S15: espeja la escritura del adaptador real. Reabre SÓLO los ids que
   * recibe y no reescribe lo que ya está `PENDING_APPROVAL` ni lo retirado, así
   * que reintentar la reasignación no mueve ningún sello. Limpia las dos claves
   * —no las deja en `undefined`— para que la ocurrencia vuelva a tener la forma
   * de una que nunca se decidió, igual que el `$unset` real.
   */
  // T2/S5: la reasignación de autoría, con la MISMA semántica condicional del
  // adaptador real — sólo las pendientes del cuidador saliente, no retiradas.
  reassignCalls = 0;
  reassignWrites = 0;

  async reassignPendingAuthorship(write: {
    readonly seniorId: string;
    readonly fromCaregiverId: string;
    readonly toFamiliarId: string;
    readonly now: Date;
  }): Promise<number> {
    this.reassignCalls += 1;
    let moved = 0;
    for (const [index, activity] of this.activities.entries()) {
      if (activity.seniorId !== write.seniorId) continue;
      if (activity.createdBy !== write.fromCaregiverId) continue;
      if (activity.status !== 'PENDING_APPROVAL') continue;
      if (activity.deletedAt !== undefined) continue;
      this.activities[index] = {
        ...activity,
        createdBy: write.toFamiliarId,
        updatedAt: new Date(write.now.getTime()),
      };
      moved += 1;
    }
    this.reassignWrites += moved;
    return moved;
  }

  async resetApproval(
    ids: readonly string[],
    write: { readonly updatedAt: Date },
  ): Promise<void> {
    this.resetCalls += 1;
    for (const id of ids) {
      const index = this.activities.findIndex((activity) => activity.id === id);
      const current = this.activities[index];
      if (current === undefined) continue;
      if (current.status === 'PENDING_APPROVAL' || current.deletedAt !== undefined) continue;
      this.activities[index] = {
        id: current.id,
        seniorId: current.seniorId,
        title: current.title,
        scheduledAt: current.scheduledAt,
        timezone: current.timezone,
        status: 'PENDING_APPROVAL',
        createdBy: current.createdBy,
        createdAt: current.createdAt,
        // Mismo criterio que el retiro: el sello lo fija el reloj del caso de uso.
        updatedAt: write.updatedAt,
        ...(current.seriesId === undefined ? {} : { seriesId: current.seriesId }),
        ...(current.repeat === undefined ? {} : { repeat: current.repeat }),
        ...(current.deletedAt === undefined ? {} : { deletedAt: current.deletedAt }),
        ...(current.deletedBy === undefined ? {} : { deletedBy: current.deletedBy }),
        // HU-019/S11: la reapertura reabre la DECISIÓN, no el hecho. El adaptador
        // real hace `$unset` de `approvedBy`/`approvedAt` y no toca la marca; el
        // doble reconstruye el documento campo por campo, así que sin esta línea
        // el doble y el adaptador divergirían en silencio.
        ...(current.completedAt === undefined ? {} : { completedAt: current.completedAt }),
      };
    }
  }

  /**
   * HU-019/S1/S2/S5/S6: espeja la escritura CONDICIONAL del adaptador real.
   * Matchea sólo si el id y el perfil coinciden, la ocurrencia sigue `APPROVED`,
   * no está retirada y la marca está en el estado que la dirección pide —ausente
   * al confirmar, presente al deshacer—; en cualquier otro caso devuelve `null`
   * sin escribir, que es lo que hace que un reintento no mueva el instante del
   * primer toque ni selle de más.
   *
   * Deshacer BORRA la clave del registro guardado, como el `$unset` real: no la
   * deja en `undefined`, para que la ocurrencia vuelva a tener la forma de una
   * que nunca se confirmó.
   */
  async writeCompletion(write: ActivityCompletionWrite): Promise<ActivityRecord | null> {
    this.completionCalls += 1;
    // La carrera inyectada se resuelve ANTES del match: el que pierde ve el
    // estado que dejó el que ganó, igual que contra Mongo.
    if (this.completionRace !== null) {
      const index = this.activities.findIndex((activity) => activity.id === write.activityId);
      const current = this.activities[index];
      if (current !== undefined) {
        if (this.completionRace === 'RETIRE') {
          this.activities[index] = { ...current, deletedAt: write.now, deletedBy: write.seniorId };
        } else if (this.completionRace === 'REOPEN') {
          this.activities[index] = { ...current, status: 'PENDING_APPROVAL', updatedAt: write.now };
        } else if (this.completionRace === 'OPPOSITE') {
          // La marca cambió de signo dos veces: quedó EXACTAMENTE como este
          // pedido la quiere, que es lo que deja al plan del dominio con algo que
          // escribir otra vez (S6). Al confirmar, sin la clave; al deshacer, con
          // la marca del que ganó.
          const { completedAt: _ignored, ...sinMarca } = current;
          this.activities[index] =
            write.direction === 'CONFIRM'
              ? { ...sinMarca, updatedAt: write.now }
              : {
                  ...current,
                  completedAt: new Date(write.now.getTime() - 120_000),
                  updatedAt: write.now,
                };
        } else {
          // `SAME`: el que ganó escribió la misma dirección. Al confirmar selló
          // OTRO instante —el que la respuesta tiene que devolver (S5)—; al
          // deshacer dejó la ocurrencia sin marca.
          this.activities[index] = {
            ...current,
            ...(write.direction === 'CONFIRM'
              ? { completedAt: new Date(write.now.getTime() - 60_000) }
              : { completedAt: undefined }),
            updatedAt: write.now,
          };
        }
      }
      return null;
    }
    const index = this.activities.findIndex(
      (activity) =>
        activity.id === write.activityId &&
        activity.seniorId === write.seniorId &&
        activity.status === 'APPROVED' &&
        activity.deletedAt === undefined &&
        (write.direction === 'CONFIRM'
          ? activity.completedAt === undefined
          : activity.completedAt !== undefined),
    );
    const current = this.activities[index];
    if (current === undefined) return null;
    if (write.direction === 'CONFIRM') {
      const confirmed: ActivityRecord = {
        ...current,
        // S9: con instante del toque, la marca es ESE instante; sin él, el
        // reloj del caso de uso, como siempre. El sello sigue siendo `now`.
        completedAt: write.completedAt ?? write.now,
        updatedAt: write.now,
      };
      this.activities[index] = confirmed;
      return confirmed;
    }
    // Deshacer reconstruye el registro SIN la clave, como el `$unset` real.
    const undone: ActivityRecord = {
      id: current.id,
      seniorId: current.seniorId,
      title: current.title,
      scheduledAt: current.scheduledAt,
      timezone: current.timezone,
      status: current.status,
      createdBy: current.createdBy,
      createdAt: current.createdAt,
      updatedAt: write.now,
      ...(current.seriesId === undefined ? {} : { seriesId: current.seriesId }),
      ...(current.repeat === undefined ? {} : { repeat: current.repeat }),
      ...(current.deletedAt === undefined ? {} : { deletedAt: current.deletedAt }),
      ...(current.deletedBy === undefined ? {} : { deletedBy: current.deletedBy }),
      ...(current.approvedBy === undefined ? {} : { approvedBy: current.approvedBy }),
      ...(current.approvedAt === undefined ? {} : { approvedAt: current.approvedAt }),
    };
    this.activities[index] = undone;
    return undone;
  }

  /**
   * HU-015/S9-S11: el doble se parece al adaptador. Conserva el `id` y el
   * `status` de cada ocurrencia —la edición nunca los escribe—, sella con el
   * reloj del caso de uso, inserta el excedente y borra sólo lo pedido.
   */
  async applySeriesEdit(write: SeriesEditWrite): Promise<readonly ActivityRecord[]> {
    this.applyEditCalls += 1;
    for (const update of write.updates) {
      const index = this.activities.findIndex((activity) => activity.id === update.id);
      const current = this.activities[index];
      if (current === undefined) continue;
      this.activities[index] = {
        ...current,
        scheduledAt: update.scheduledAt,
        ...(update.title === undefined ? {} : { title: update.title }),
        updatedAt: write.updatedAt,
        ...(update.series === null
          ? { seriesId: undefined, repeat: undefined }
          : { seriesId: update.series.seriesId, repeat: update.series.repeat }),
      };
    }
    const created: ActivityRecord[] = [];
    for (const insertion of write.insertions) {
      created.push(await this.create(insertion));
    }
    for (const id of write.deletions) {
      const index = this.activities.findIndex((activity) => activity.id === id);
      if (index === -1) continue;
      // HU-019/S10: el guardián del borrado del adaptador real
      // (`completedAt: { $exists: false }` en el `deleteMany`). Sin esta línea el
      // doble borraría la ocurrencia confirmada y el pin del guardián viviría
      // sólo en Mongo.
      if (this.activities[index]?.completedAt !== undefined) continue;
      this.activities.splice(index, 1);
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

/**
 * T2/S6 — doble del puerto del aviso informativo de la publicación directa:
 * grava los avisos en orden para que los tests afirmen sobre el sobre
 * (`kind` + actividad) y simula un canal caído con `failNext` (un aviso caído
 * no rompe el `201`).
 */
export class RecordingPublicationNotifier implements PublicationNoticePort {
  readonly events: PublicationNotice[] = [];
  failNext = false;

  async publish(notice: PublicationNotice): Promise<void> {
    if (this.failNext) throw new Error('canal caído');
    this.events.push(notice);
  }
}

/**
 * Doble del puerto de autoridad que DELEGA en un doble de `AccessibleSeniorPort`
 * y responde siempre la relación `CAREGIVER`: lo usan los tests de creación que
 * ya sembraban su perfil por el vínculo y no necesitan la etiqueta OWNER. La
 * relación real la resuelve el adaptador de seniors (`createSeniorActorAdapter`),
 * pineado por los tests HTTP; acá sólo se modela el contrato del puerto.
 */
export function caregiverActorFromAccessible(accessible: AccessibleSeniorPort): SeniorActorPort {
  return {
    async resolveSeniorActor(
      seniorId: string,
      actor: SeniorActorRequest,
    ): Promise<SeniorActor | null> {
      if (actor.role === 'SENIOR') return null;
      const senior = await accessible.findAccessibleSenior(seniorId, actor.id);
      if (senior === null) return null;
      return { id: senior.id, timezone: senior.timezone, relation: 'CAREGIVER' };
    },
  };
}
