/**
 * HU-028/T1 — puerto del latido del dispositivo.
 *
 * El estado del latido vive EN el documento del perfil del adulto mayor
 * (`deviceHeartbeat: { lastSeenAt, silenceNotifiedAt }`, S1/S2): no hay
 * tabla nueva, y el campo es INVISIBLE para el resto del sistema (S6) — ni
 * el HTTP del perfil, ni la rutina, ni la bitácora lo exponen; los
 * mapeos de proyección del slice seniors no lo leen.
 *
 * Tres deberes, un solo puerto:
 * - `recordDeviceActivity` — S1/S3: la escritura del latido. UNA sola
 *   escritura mueve `lastSeenAt` y LIMPIA el aviso pendiente
 *   (`silenceNotifiedAt: null`): la misma escritura es la cancelación de
 *   S3 — un dispositivo que vuelve a reportar anula el aviso sin
 *   intervención del familiar (D3).
 * - `listSilentlyDisconnected` — S2: la lista del detector. Sólo perfiles
 *   VINCULADOS (`linkStatus: LINKED`), corte INCLUSIVO del umbral
 *   (`lastSeenAt <= now - threshold`) y con el aviso SIN marcar — un
 *   `lastSeenAt` ausente no es silencio: nunca prometió reportar, y un
 *   perfil no vinculado tampoco: no hay dispositivo que esté callando.
 * - `markSilenceNotified` — D4: la marca que evita repetir el aviso en
 *   cada pasada mientras dure la desconexión. Con el reloj del caso de
 *   uso; el siguiente silencio (después de un latido que la limpió, S3)
 *   vuelve a entrar en la lista.
 *
 * El puerto NUNCA rechaza: un latido no puede convertir un `201`/`200` de
 * la actividad que lo originó en un `500` (la MISMA regla de
 * `SosNotifierPort`). El adaptador de Mongo traga y registra el `warn`.
 */
/** Lo que el detector lista: el perfil y su último latido conocido. */
export interface SilentDevice {
  readonly seniorId: string;
  readonly lastSeenAt: Date;
}

export interface DeviceHeartbeatPort {
  /** S1/S3: escribe el latido y limpia el aviso pendiente en UNA escritura. */
  recordDeviceActivity(seniorId: string, at: Date): Promise<void>;

  /** S2: los perfiles vinculados en silencio dentro del umbral, sin aviso marcado. */
  listSilentlyDisconnected(input: { now: Date; thresholdMs: number }): Promise<SilentDevice[]>;

  /** D4: marca el aviso emitido para no repetirlo mientras dure el silencio. */
  markSilenceNotified(seniorId: string, at: Date): Promise<void>;
}
