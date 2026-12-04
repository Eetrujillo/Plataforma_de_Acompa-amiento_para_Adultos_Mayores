/**
 * HU-028/S4 — puerto de PUSH del aviso de desconexión.
 *
 * El push es un PUERTO (la MISMA decisión del puerto de correo de HU-002):
 * el caso de uso lo llama con el sobre del aviso y no sabe por qué
 * transporte sale. Hoy el adaptador es `ConsolePushNotifier` (el que
 * cumple con el criterio D1 sin Firebase); cuando exista el proyecto
 * Firebase, el adaptador FCM se enchufa en el composition root SIN tocar
 * ni el caso de uso ni este puerto (D-pu del feature doc).
 *
 * El sobre del aviso: qué dispositivo calla y desde cuándo. Un solo
 * destino posibles para cada aviso — los familiares vinculados los
 * calcula la ENTREGA, igual que la audiencia del canal realtime.
 */
export interface DisconnectionNotice {
  /** El perfil cuyo dispositivo dejó de reportar. */
  readonly seniorId: string;
  /** El latido más reciente que el servidor conoce del dispositivo. */
  readonly lastSeenAt: Date;
  /** Cuánto lleva callando en el momento del aviso (minutos redondeados hacia abajo). */
  readonly silentForMinutes: number;
}

export interface DevicePushNotifierPort {
  /**
   * S4: entrega el aviso a los familiares del perfil. NUNCA rechaza — un
   * push caído no puede romper la pasada del detector: el aviso ya quedó
   * marcado (D4) y el siguiente silencio no lo repite.
   */
  notify(notice: DisconnectionNotice): Promise<void>;
}
