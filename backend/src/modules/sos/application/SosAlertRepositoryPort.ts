/**
 * HU-024/T2 — puerto de persistencia del slice sos (S1).
 *
 * La alerta vive en su propia colección; la creación (S2) y la escritura
 * condicional de S4 pasan siempre por acá y por su adaptador (T2). El puerto
 * es la ÚNICA cosa que la capa de aplicación conoce de la persistencia (D6),
 * así que los casos de uso (T3) no conocen Mongoose.
 *
 * La escritura de actualización es CONDICIONAL (S4): mueve `activatedAt` sólo
 * sobre la alerta `ACTIVE` del perfil y sólo cuando la hora nueva es
 * estrictamente más reciente — la más vieja no retrocede y el empate no
 * reescribe. Devuelve la alerta ya actualizada, o `null` cuando el filtro no
 * matcheó: la carrera la resuelve el caso de uso releyendo, no este puerto
 * asumiendo conflicto.
 */
import type { SosAlertDocument, SosAlertRecord } from '../domain/sosAlert.ts';

export interface SosAlertRepositoryPort {
  /**
   * S1/S2: guarda el documento que la fábrica produjo y le agrega el `id` de
   * la persistencia. El resto del documento no se toca: lo que la fábrica
   * decidió es lo que queda guardado.
   */
  create(alert: SosAlertDocument): Promise<SosAlertRecord | null>;

  /**
   * S5: la alerta abierta del perfil — la `ACTIVE`, y la más reciente primero
   * si existiera más de una. Es la consulta exacta del índice
   * `{ seniorId: 1, status: 1, activatedAt: -1 }`. `null` es «sin emergencia
   * activa»: es un estado normal, no un error.
   */
  findOpen(seniorId: string): Promise<SosAlertRecord | null>;

  /**
   * S4: una sola escritura condicional sobre la alerta `ACTIVE` del perfil,
   * y sólo si `activatedAt` guardado es estrictamente ANTERIOR a la hora nueva.
   * Devuelve la alerta con la hora movida, o `null` cuando el filtro no
   * matcheó — la más vieja no retrocede, el empate no reescribe, y el que
   * pierde una carrera se entera por el `null`, que es lo que el caso de uso
   * relee.
   */
  touchActivatedAt(seniorId: string, activatedAt: Date): Promise<SosAlertRecord | null>;

  /**
   * HU-026/S2: el «Atendida», en UNA sola escritura condicional sobre la
   * alerta `ACTIVE` del perfil: `status` a `ATTENDED`, `attendedBy` y
   * `attendedAt` en la misma operación, para que no exista el estado
   * intermedio «atendida sin quién». Devuelve la alerta ya cerrada, o `null`
   * cuando no había ninguna abierta —«ya la atendió otro» o «nunca hubo»—:
   * el contrato responde `{ alert: null }` en los dos casos (S2) y no hay
   * respuesta perdida que releer, porque la alerta atendida ya no es la
   * abierta del perfil.
   */
  attend(
    seniorId: string,
    actorId: string,
    attendedAt: Date,
  ): Promise<SosAlertRecord | null>;
}
