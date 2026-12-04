/**
 * HU-028/S4 — puerto del canal realtime para el aviso de desconexión.
 *
 * El evento `device:disconnected` viaja por el canal autenticado que
 * HU-026 abrió (el Socket.IO sobre el mismo `http.Server`): la ENTREGA es
 * del transporte, así que el puerto lo declara el slice que lo necesita
 * (`device`) y lo implementa el adaptador real en
 * `modules/sos/infrastructure/SosRealtime.ts`, que comparte la MISMA
 * instancia de `io` y de audiencia del evento SOS.
 *
 * La audiencia NO la elige el cliente y el caso de uso no la calcula: la
 * calcula el transporte al publicar, de los vínculos `ACTIVE` (C7) — el
 * propio adulto mayor es sólo espectador de este evento: el teléfono que
 * está callando no es el destinatario.
 */
export interface DeviceDisconnectionEvent {
  /** El perfil cuyo dispositivo dejó de reportar. */
  readonly seniorId: string;
  /** El latido más reciente conocido, serializado a ISO-8601 por el transporte. */
  readonly lastSeenAt: Date;
}

export interface DeviceRealtimeNotifierPort {
  /** S4: entrega el evento a los familiares vinculados. NUNCA rechaza. */
  publishDisconnection(event: DeviceDisconnectionEvent): Promise<void>;
}
