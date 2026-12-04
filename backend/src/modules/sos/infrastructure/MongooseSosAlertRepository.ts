import { SosAlertModel } from '../../../shared/models/SosAlert.ts';
import { SOS_STATUS_ACTIVE, SOS_STATUS_ATTENDED } from '../domain/sosAlert.ts';
import type { SosAlertDocument, SosAlertRecord } from '../domain/sosAlert.ts';
import type { SosAlertRepositoryPort } from '../application/SosAlertRepositoryPort.ts';

/** La forma del ObjectId en hex: lo que no matchea no consulta, sin 500. */
const HEX_OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/**
 * S4: el error del índice único parcial cuando ya hay una alerta `ACTIVE` para
 * el perfil. Se comprueba por `code` y no por el texto del mensaje, que cambia
 * entre versiones del driver.
 */
function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11_000
  );
}

/** Documento leído de la colección `sosalerts` con la forma que el mapeo necesita. */
interface PersistedSosAlert {
  _id: { toString(): string };
  seniorId: { toString(): string };
  status: string;
  activatedAt: Date;
  reportedAt: Date;
  attendedBy?: { toString(): string };
  attendedAt?: Date;
  /** HU-027/S1: las coordenadas del toque, sólo cuando existan (C3). */
  location?: {
    lat: number;
    lng: number;
    accuracy?: number;
    capturedAt: Date;
  };
}

/**
 * Lo que se escribe en la colección: los campos del dominio, campo por campo.
 * Los dos instantes van EXPLÍCITOS —los fijó el reloj del caso de uso, no el
 * `timestamps` del modelo, que no existe—, y esta HU no escribe los campos
 * attendidos (S1: son de HU-026).
 *
 * HU-027/S1: la ubicación se mapea campo por campo y SÓLO cuando existe
 * (C3) — la fábrica ya la congeló tal como el validador la produjo. Se
 * escribe UNA vez: sólo `create` la incluye, y las escrituras de
 * actualización (abajo) jamás la tocan (D2).
 */
function toPersisted(alert: SosAlertDocument) {
  const base = {
    seniorId: alert.seniorId,
    status: alert.status,
    activatedAt: alert.activatedAt,
    reportedAt: alert.reportedAt,
  };
  if (alert.location === undefined) return base;
  const { lat, lng, accuracy, capturedAt } = alert.location;
  return accuracy === undefined
    ? { ...base, location: { lat, lng, capturedAt } }
    : { ...base, location: { lat, lng, accuracy, capturedAt } };
}

/**
 * El mapeo de vuelta es field-à-field: el `id` vuelve como texto y los
 * ObjectId del perfil y del atendido vuelven como texto, igual que en todos
 * los adaptadores del repo. Los campos attendidos se mapean SÓLO cuando
 * existen (S6: el JSON no inventa claves que la base no tiene).
 */
function mapSosAlert(doc: PersistedSosAlert): SosAlertRecord {
  const base: SosAlertRecord = {
    id: doc._id.toString(),
    seniorId: doc.seniorId.toString(),
    status: doc.status,
    activatedAt: doc.activatedAt,
    reportedAt: doc.reportedAt,
  };
  // HU-027/S1: la ubicación se mapea campo por campo y SÓLO cuando el
  // documento la tiene — el JSON no inventa claves que la base no tiene.
  let mapped: SosAlertRecord = base;
  if (doc.location !== undefined) {
    const { lat, lng, accuracy, capturedAt } = doc.location;
    mapped =
      accuracy === undefined
        ? { ...base, location: { lat, lng, capturedAt } }
        : { ...base, location: { lat, lng, accuracy, capturedAt } };
  }
  if (doc.attendedBy === undefined || doc.attendedAt === undefined) return mapped;
  return {
    ...mapped,
    attendedBy: doc.attendedBy.toString(),
    attendedAt: doc.attendedAt,
  };
}

/**
 * Adaptador Mongoose del slice sos (colección `sosalerts`, S1).
 *
 * Los dos instantes se escriben explícitos porque los fija el reloj del
 * dominio, no el `timestamps` del modelo —que el modelo no tiene, y eso está
 * pineado en `sosAlertRepository.mongo.test.ts`—.
 */
export function createMongooseSosAlertRepository(): SosAlertRepositoryPort {
  return {
    async create(alert: SosAlertDocument): Promise<SosAlertRecord | null> {
      try {
        const created = await SosAlertModel.create(toPersisted(alert));
        return mapSosAlert(created.toObject() as PersistedSosAlert);
      } catch (error: unknown) {
        // S4: el índice único parcial rechaza la SEGUNDA alerta abierta del
        // perfil. Es la carrera de dos primeras pulsaciones simultáneas, y no un
        // fallo: `null` deja que el caso de uso relea y responda por la que
        // ganó. Cualquier otro error sigue subiendo.
        if (isDuplicateKeyError(error)) return null;
        throw error;
      }
    },

    // S5 — la alerta abierta del perfil: estado `ACTIVE` y la más reciente
    // primero. Es la consulta exacta del índice compuesto
    // `{ seniorId: 1, status: 1, activatedAt: -1 }`: el orden de inserción no
    // es el de activación (una alerta encolada sin red puede llegar después
    // con la hora real del toque, S3), así que el `sort` es explícito.
    async findOpen(seniorId: string): Promise<SosAlertRecord | null> {
      // Misma forma de guard que la rutina: lo que no es un ObjectId no tiene
      // alerta y no se consulta, para no ganar un 500 por el cast del driver.
      if (!HEX_OBJECT_ID.test(seniorId)) return null;
      const doc = await SosAlertModel.findOne({ seniorId, status: 'ACTIVE' }).sort({
        activatedAt: -1,
      });
      return doc === null ? null : mapSosAlert(doc.toObject() as PersistedSosAlert);
    },

    // S4 — la escritura de actualización es UNA y CONDICIONAL: el filtro exige
    // la alerta `ACTIVE` del perfil y una `activatedAt` guardada estrictamente
    // ANTERIOR a la hora nueva — la más vieja no retrocede, el empate no
    // reescribe, y una carrera la gana el toque que aterrizó primero. Devuelve
    // la alerta ya movida, o `null` cuando el filtro no matcheó: el caso de
    // uso es quien relee y responde por la alerta que ganó (S4).
    async touchActivatedAt(seniorId: string, activatedAt: Date): Promise<SosAlertRecord | null> {
      if (!HEX_OBJECT_ID.test(seniorId)) return null;
      const doc = await SosAlertModel.findOneAndUpdate(
        {
          seniorId,
          status: 'ACTIVE',
          activatedAt: { $lt: activatedAt },
        },
        {
          // Sólo la hora de activación: `reportedAt` queda del pedido que
          // CREÓ la alerta — es la hora de llegada, no del toque (S3) — y la
          // `location` tampoco se mueve (HU-027/D2): la coordenada es del
          // primer toque y el reenvío que mueve la hora no la reescribe.
          $set: { activatedAt },
        },
        { new: true },
      );
      return doc === null ? null : mapSosAlert(doc.toObject() as PersistedSosAlert);
    },

    // HU-026/S2 — el «Atendida» es UNA escritura condicional: el filtro exige la
    // alerta `ACTIVE` del perfil y el `$set` mueve estado, quién y cuándo en la
    // misma operación, así que no existe el estado intermedio «atendida sin
    // quién». `null` significa que no había ninguna abierta (ya la atendió otro,
    // o nunca hubo) y el caso de uso responde `{ alert: null }` sin escribir.
    //
    // El índice único parcial de `{ seniorId, status }` sólo cubre `ACTIVE`, así
    // que esta transición LIBERA el perfil: la siguiente presión inserta una
    // alerta nueva en vez de reabrir esta, que conserva su historia (S4).
    async attend(
      seniorId: string,
      actorId: string,
      attendedAt: Date,
    ): Promise<SosAlertRecord | null> {
      if (!HEX_OBJECT_ID.test(seniorId) || !HEX_OBJECT_ID.test(actorId)) return null;
      const doc = await SosAlertModel.findOneAndUpdate(
        { seniorId, status: SOS_STATUS_ACTIVE },
        {
          // S2: quién sale de la SESIÓN (el caso de uso pasa el id del actor) y
          // cuándo del reloj del servidor leído una sola vez. Nunca del cuerpo.
          $set: { status: SOS_STATUS_ATTENDED, attendedBy: actorId, attendedAt },
        },
        { new: true },
      );
      return doc === null ? null : mapSosAlert(doc.toObject() as PersistedSosAlert);
    },
  };
}
