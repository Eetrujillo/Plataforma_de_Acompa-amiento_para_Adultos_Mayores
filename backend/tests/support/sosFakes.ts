/**
 * HU-024/T2 — doble en memoria del puerto de persistencia del slice sos.
 *
 * Guarda lo que la fábrica `createSosAlert` produjo (status ACTIVE, los dos
 * instantes ya fijados) y agrega el id, igual que el adaptador Mongoose. Espeja
 * las TRES operaciones del puerto (`create`, `findOpen`, `touchActivatedAt`)
 * con contadores para los pines HTTP, y la escritura DE ACTUALIZACIÓN respeta
 * la condición exacta del puerto: sólo sobre la alerta `ACTIVE` del perfil y
 * sólo cuando la hora nueva es estrictamente más reciente.
 */
import { randomUUID } from 'node:crypto';

import { SOS_STATUS_ATTENDED } from '../../src/modules/sos/domain/sosAlert.ts';
import type { SosAlertRepositoryPort } from '../../src/modules/sos/application/SosAlertRepositoryPort.ts';
import type { SosAlertDocument, SosAlertRecord } from '../../src/modules/sos/domain/sosAlert.ts';
import type { SosEvent, SosNotifierPort } from '../../src/modules/sos/application/SosNotifierPort.ts';

/** Id con la forma de los ObjectId de Mongo (24 hex), como el adaptador real. */
function fakeObjectIdHex(): string {
  return randomUUID().replace(/-/g, '').slice(0, 24);
}

export class InMemorySosAlertRepository implements SosAlertRepositoryPort {
  /** Las alertas persistidas, en el orden en que se crearon. */
  readonly alerts: SosAlertRecord[] = [];
  /** Llamadas a `create`; un 400/403/404 del caso de uso no suma ninguna. */
  createCalls = 0;
  /** Llamadas a `findOpen` (incluso las que devuelven `null`, que es 200). */
  findOpenCalls = 0;
  /** Llamadas a `touchActivatedAt`; el plan KEEP no llega hasta acá. */
  touchCalls = 0;
  /** HU-026: llamadas a `attend`; un 400/401/404 del caso de uso no suma ninguna. */
  attendCalls = 0;

  /**
   * Carrera inyectada para el pin de relectura (S4): cuando no es `null`,
   * simula un toque concurrente que aterrizó PRIMERO con una hora AÚN más
   * reciente que la del pedido — la escritura condicional del perdedor no
   * matchea y el caso de uso tiene que RELEER y responder la del ganador. La
   * hora guardada queda en `raceWinnerActivatedAt`, nunca en la del perdedor.
   */
  raceWinnerActivatedAt: Date | null = null;

  /**
   * S4: cuando no es `null`, la PRÓXIMA creación la rechaza el índice único
   * parcial —espeja el E11000 del adaptador real— y el caso de uso tiene que
   * releer y responder por la alerta que ganó. Se apaga en la misma llamada: es
   * una carrera de una sola vez, como la de la base.
   */
  rejectNextCreateWithOpenAlert: Date | null = null;

  async create(alert: SosAlertDocument): Promise<SosAlertRecord | null> {
    this.createCalls += 1;
    if (this.rejectNextCreateWithOpenAlert !== null) {
      // El ganador ya había insertado su alerta abierta: queda guardada y el
      // perdedor recibe `null`, igual que el E11000 del índice real.
      const winnerAt = this.rejectNextCreateWithOpenAlert;
      this.rejectNextCreateWithOpenAlert = null;
      const winner: SosAlertRecord = {
        id: fakeObjectIdHex(),
        ...alert,
        activatedAt: winnerAt,
      };
      this.alerts.push(winner);
      return null;
    }
    const record: SosAlertRecord = { id: fakeObjectIdHex(), ...alert };
    this.alerts.push(record);
    return record;
  }

  async findOpen(seniorId: string): Promise<SosAlertRecord | null> {
    this.findOpenCalls += 1;
    return this.mostRecentOpen(seniorId) ?? null;
  }

  async touchActivatedAt(seniorId: string, activatedAt: Date): Promise<SosAlertRecord | null> {
    this.touchCalls += 1;
    // El filtro es el del puerto: el perfil, el estado abierto y la flia —
    // una hora que NO sea estrictamente más reciente no matchea.
    const current = this.mostRecentOpen(seniorId);
    if (current === undefined || !(current.activatedAt.getTime() < activatedAt.getTime())) {
      return null;
    }
    if (this.raceWinnerActivatedAt !== null) {
      // El toque del ganador aterrizó primero: queda SU hora guardada y el
      // perdedor recibe el `null` de una escritura que no matcheó.
      this.replace(current, { ...current, activatedAt: this.raceWinnerActivatedAt });
      return null;
    }
    const touched: SosAlertRecord = { ...current, activatedAt };
    this.replace(current, touched);
    return touched;
  }

  /**
   * HU-026/S2: el «Atendida» con el filtro EXACTO del puerto —el perfil y la
   * alerta `ACTIVE`—, estado, quién y cuándo en la MISMA reescritura, igual que
   * el `findOneAndUpdate` condicional del adaptador. `null` cuando no había
   * ninguna abierta: no se inventa una escritura que la base no haría.
   */
  async attend(
    seniorId: string,
    actorId: string,
    attendedAt: Date,
  ): Promise<SosAlertRecord | null> {
    this.attendCalls += 1;
    const open = this.mostRecentOpen(seniorId);
    if (open === undefined) return null;
    const attended: SosAlertRecord = {
      ...open,
      status: SOS_STATUS_ATTENDED,
      attendedBy: actorId,
      attendedAt,
    };
    this.replace(open, attended);
    return attended;
  }

  /** Helper de test: la alerta abierta del perfil, la más reciente primero. */
  private mostRecentOpen(seniorId: string): SosAlertRecord | undefined {
    return this.alerts
      .filter((alert) => alert.seniorId === seniorId && alert.status === 'ACTIVE')
      .sort((left, right) => right.activatedAt.getTime() - left.activatedAt.getTime())[0];
  }

  private replace(old: SosAlertRecord, next: SosAlertRecord): void {
    const index = this.alerts.indexOf(old);
    if (index !== -1) this.alerts[index] = next;
  }
}

/**
 * HU-026/T3 — doble del puerto del notificador (S5/S6).
 *
 * Guarda los eventos publicados en el orden en que el controlador los mandó,
 * para que los pines de HTTP (`sosApi`, `sosAttend`) sigan sosteniéndose con el
 * default del arnés. `failNext` simula un canal caído: la PRÓXIMA entrega
 * rechaza y se apaga en la misma llamada — el pin de S6 es que el `201`/`200`
 * sale IGUAL aunque el canal rechace (la entrega no rompe la respuesta).
 */
export class RecordingSosNotifier implements SosNotifierPort {
  /** Eventos publicados, en orden; un canal que rechaza no graba. */
  readonly events: SosEvent[] = [];
  /** S6: la próxima entrega rechaza (canal caído). Queda apagada en la misma llamada. */
  failNext = false;

  async publish(event: SosEvent): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('canal sos caído');
    }
    this.events.push(event);
  }
}
