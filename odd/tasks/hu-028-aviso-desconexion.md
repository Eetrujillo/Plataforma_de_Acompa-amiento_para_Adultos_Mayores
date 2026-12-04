# HU-028 — Aviso de desconexión del dispositivo (sólo backend)

Última HU del Sprint 3 con trabajo del servidor. El latido lo manda el teléfono del adulto mayor y el
aviso llega a la red de cuidadores; lo que el servidor tiene que sostener es lo que el backlog pide
del lado del servidor: **registrar el latido del dispositivo vinculado**, **avisar al familiar cuando
el silencio supera un umbral explícito y configurable**, **no repetir el aviso** y **cancelar el aviso
al recuperar el reporte sin intervención del familiar**. El canal de push real (FCM) entra cuando
exista el proyecto Firebase, pero el puerto y el canal de consola llevan el aviso el día de hoy.

- **Rama**: `hu-028-aviso-desconexion`, cortada de `main` (integrado HU-027 en `289e8cf`).
- **Skills obligatorias**: `sos-hexagonal` (el patrón del slice, el guard de los dos roles, la
  autoridad por RELACIÓN con el `SeniorActorPort` de sos), `jwt-security` (la sesión del teléfono del
  adulto mayor).
- **Contrato**: `docs/sos-api.md` (la desvinculación), `docs/location-api.md` (el punto como latido),
  `docs/error-handling.md` (códigos nuevos si hacen falta).
- **Fuera de alcance**: el cliente que manda el latido, la detección en la carpeta del teléfono y la
  pantalla del panel del familiar; el adaptador FCM cuando haya proyecto Firebase.
- **Base de partida**: suite en verde con Mongo (`npm test`), `typecheck` limpio.

---

## Specs

### Del backlog (`docs/backlog.md:339-347`, verbatim)

**D1** — «Detecta que el dispositivo dejó de reportar y avisa al familiar.» → **S2** (el detector que
le calcula el aviso) + **S4** (el envío del aviso).
**D2** — «No confunde «sin conexión» con «app cerrada»: el aviso se basa en el silencio del heartbeat,
no en un único evento.» → **S1** (el latido es la lecturas acumulada, no un evento de transporte) +
**S2** (el corte es por edad del último latido).
**D3** — «Un dispositivo que recupera el reporte cancela el aviso sin intervención del familiar.» →
**S3**.
**D4** — «El aviso no se repite en cada ciclo mientras dure la desconexión.» → **S2**.
**D5** — «El umbral de silencio que dispara el aviso es explícito y configurable; no se infiere de un
único evento perdido.» → **S2** (`DEVICE_SILENCE_ALERT_MINUTES`, variable de entorno del compose).

### Del contrato (lo que decide este round)

**S1** — **El latido es la actividad del perfil, no un evento.** El servidor NO recibe un «ping»
nuevo: el latido se **deriva** de la actividad que el dispositivo vinculado YA envía — el punto de
ubicación (`POST …/location`) y la alerta SOS (`POST …/sos`) son actividad del dispositivo, y la
ESCRITURA de cada uno actualiza `deviceHeartbeat.lastSeenAt` del perfil con el reloj del caso de uso.
Un perfil nunca vinculado mantiene `lastSeenAt: null` y el detector lo ignora: **«app sin vincular» no
es un dispositivo desconectado** — no hay nada que prometiera reportar.

**S2** — **El detector de silencio es una lectura con regla, no un daemon.** Constante
`DEVICE_SILENCE_ALERT_MINUTES = 45` en el dominio (`modules/device/`), configurable por variable de
entorno del compose (`DEVICE_SILENCE_ALERT_MINUTES`), leída por `loadEnv` con la misma fábrica
`readInt` de las demás. El caso de uso `DetectSilentDevices` recorre los perfiles `LINKED` cuyo
`lastSeenAt` es anterior a `now - umbral` y a los que **todavía no** se les notificó este silencio
(`silenceNotifiedAt === null`) y devuelve uno por perfil; **no tiene estado propio**: el corte es SIEMPRE
por los campos del documento del perfil, no por una tabla extra. Primera pasada: se emite el aviso y se
escribe `silenceNotifiedAt = now` (D4: un perfil notificado no vuelve a la lista hasta que S3 limpie el
campo). El umbral es **inclusivo**: un silencio de EXACTAMENTE el aviso.

**S3** — **La recuperación cancela el aviso.** Cuando la escritura del latido (S1) encuentra el perfil
con un `silenceNotifiedAt` anterior y el `lastSeenAt` nuevo se vuelve reciente, el caso de uso limpia
`silenceNotifiedAt` a `null`. La regla es de la **escritura** del latido: si el latido que entra lleva
el dispositivo otra vez dentro del umbral (recién reportado ⇒ siempre), se borra la marca del aviso.
Entrada del borrado: `null`. Un silencio nuevo (D4) vuelve a la lista del detector y genera
un aviso nuevo: el ciclo completo es avisar → (silencio se sigue) → volver a la vida → avisar de nuevo
si vuelve a callar. La cancelación es efectiva a partir del momento del latido; el familiar ya avisa-
do no recibe otro aviso automático, porque la Marca de silencio del S2 no volverá a listarlo.

**S4** — **El aviso es un evento realtime + push por puerto.** Caseuse
`NotifyCaregiversOfDisconnection` compone los dos:

1.  **Canal realtime**: S5 del canal autenticado de HU-026 (`createSosRealtime`), NUEVO EVENTO
    `device:disconnected` sobre la MISMA sala de audiencia (`createSosAudiencePort`, la de SOS, que
    calcula el panel del familiar al publicar). Sobre del evento:
    `{ seniorId, identity: { seniorSelf: boolean }, lastSeenAt: ISO-8601 }`.
2.  **Push por puerto** `PushNotifierPort` (`modules/device/application/`): el caso de uso lo llama
    con el sobre del aviso — y los adaptadores pasan: `ConsolePushNotifier` (el canal de consola por
    defecto, `console.log('[push] …')` con el sobre serializado, si `NODE_ENV` no es `production`… no:
    SIEMPRE, porque el canal console es el que hace el trabajo cuando no hay FCM), y el adaptador FCM
    cuando exista el proyecto Firebase (fuera de alcance de esta HU).
    El puerto NUNCA rechaza — la MISMA regla de `SosNotifierPort` y `createSafePushNotifier` sobre el
    adaptador real, con el tope de tiempo del SOS (`PUSH_NOTIFY_TIMEOUT_MS = 1000`).

**S5** — **El detector se consume por script excluyente, como la purga de HU-027.** NUEVO MÓDULO
`modules/device/` con la MISMA estructura `domain/ application/ infrastructure/` que el resto, y un
script `backend/scripts/detect-disconnected-devices.mjs` análogo a
`purge-location-points.mjs`: por defecto informa el plan (los perfiles caídos), `--apply` ejecuta el
aviso; el compose declara el cron (HU-027 ya lo hizo para S5). El caso de uso recibe los puertos
(puerto del perfil, `PushNotifierPort`) y el reloj: en tests los dos en memoria del arnés.

**S6** — **Sólo el canal del perfil le escribe el latido.** La marca de `lastSeenAt` la escriben los
casos de uso QUE YA CONOCEN al actor del dispositivo — `RecordLocation` y `ReportSos` con el actor
`SENIOR_SELF`, o el caso de uso análogo de `location` con su puerto —. El campo `deviceHeartbeat` del
documento del perfil es INVISIBLE para el resto del sistema: ni el HTTP (la ficha del perfil), ni la
rutina, ni stats lo exponen.

## Límites declarados

**D-lim** — **Sin scheduler en proceso** (HU-027/D1 ya lo declaró): el detector es un script
idempotente que un cron externo dispara. No hay `setInterval` ni índice TTL.

**D-pu** — **El push real (FCM) entra cuando exista el proyecto Firebase.** El puerto
`PushNotifierPort` y la cola console están hoy y no cambian al enchufar el adaptador FCM.

## Tasks

| ID | Qué | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Modelo `deviceHeartbeat` del perfil (`shared/models/User.ts`), ping de escritura en `RecordLocation` + `ReportSos`, S6, pins (RED→GREEN) | S1, S6 | `shared/models/User.ts`, `modules/location/application/RecordLocation.ts`, `modules/sos/application/ReportSos.ts` | 1 |
| T2 | `modules/device/`: dominio (umbral + ventana), puerto de push, `DetectSilentDevices`, S2, D4, D-lim | S2 | `modules/device/` | 2 |
| T3 | Cancelación de la marca en la escritura del latido (S3) + pins | S3 | `modules/location/application/RecordLocation.ts`, `modules/sos/application/ReportSos.ts` | 2 |
| T4 | Realtime `device:disconnected` + `ConsolePushNotifier` + el aviso compuesto (S4) | S4 | `modules/device/`, `modules/sos/infrastructure/SosRealtime.ts` | 3 |
| T5 | Script `detect-disconnected-devices.mjs` + env (`DEVICE_SILENCE_ALERT_MINUTES`) (S5) | S5 | `backend/scripts/`, `config/env.ts`, `docker-compose.yml` | 4 |
| T6 | Contrato `docs/`, skill `.agents/skills/project/` (HU-028), anexo del backlog | S1-S6, D-lim/D-pu | `docs/`, `.agents/skills/project/` | 5 |

## Log

**L1** — pedido del humano, verbatim:

> lista lo que hace falata solo de parte de backen antes de segurii con las siguiente HU si no hace
> falta nada INicia cin la HU

**L2** — decisión del humano sobre el orden, elegida con el `ask_user_choice` del round: «Empezar
HU-028 en el servidor con el puerto push + canal console (recomendado)». (CFM: el humano escribió
«solo hace falta el push de las alertas SOS» en la conversación; se acordó que **el adaptador FCM real
espera a que exista el proyecto Firebase** y que el puerto + console cumplen el criterio D1 del
backlog sin pre-comprone los criterios de FCM, que quedan para la HU del cliente.)

**L3** — decisiones propias del round: el latido se deriva de la actividad que el dispositivo ya envía
(ubicación y SOS son los dos mandos del teléfono, con un `POST` cada uno) y el servidor no agrega otro
endpoint de ping, así que ningún pedido extra viaja por la SD; la marca `silenceNotifiedAt` en el
mismo documento del perfil deja el estado en un lugar y no creó tabla nueva; el guión de detección es
un script como el de la purga, no un daemon; `DEVICE_SILENCE_ALERT_MINUTES = 45` como default razonable
contra el umbral de 30 minutos de envío de HU-027 (una ventana caída se cubre, dos seguidas no).

**L4** — **decisión del humano sobre el disparo del detector** (elegida con el `ask_user_choice`
del round): «Intervalo en el proceso (recomendado)». La purga de HU-027 era script externo porque
sólo tocaba datos; el aviso de desconexión emite realtime + push DENTRO del proceso, así que el
barrido corre en el `server.ts` con `DEVICE_SILENCE_SCAN_MINUTES` (default 5, `0` lo apaga), con
`unref` en los temporizadores y limpieza en shutdown. La decisión reemplaza el S5 original del
doc (script + cron), que se deja registrado como la alternativa descartada.

**L5** — decisiones propias del round de implementación: el evento realight `device:disconnected`
se emite a la MISMA audiencia de vínculos `ACTIVE` del canal SOS (C7, una sola definición de
«quién está vinculado») PERO excluyendo al propio adulto mayor (el teléfono que calla no es el
destinatario); el `deviceNotifier` vive en el mismo `SosRealtime` porque la `io` y las salas son
una sola; la pasada del detector ordena aviso → marca (D4) para que ningún reinicio desdoble el
aviso; el push es puerto (`DevicePushNotifierPort`) con adaptador console hoy y FCM después
(D-pu), sin tocar el caso de uso.

**L6** — evidencia de los cuatro commits (RED observado en cada tramo antes de la implementación:
`deviceHeartbeat`/`deviceSilence` fallaban con `ERR_MODULE_NOT_FOUND` sobre el slice device
inexistente y el arnés sin el doble; `deviceRealtime` falló primero por asignar `status` sobre un
registro congelado y después por un vínculo duplicado — `createSenior` ya crea el vínculo OWNER—)
y GREEN al cierre: `npx tsc -p tsconfig.json --noEmit` limpio; suite completa
`MONGO_URL='mongodb://127.0.0.1:4301/chk-hu028?directConnection=true' npm test` = **799 tests:
799 pass, 0 fail** (ocho de HU-024 del corte anterior + 67 de HU-028); pin del adaptador contra
Mongo real (`deviceHeartbeatRepository.mongo.test.ts`, 4 pines); bases `chk-` sobrevivientes
después del teardown: 0 (reporte del script `drop-chk-dbs.mjs`).

## Tasks (cerradas, con su commit)

| ID | Qué | Specs | Commit |
| --- | --- | --- | --- |
| T1 | Latido del dispositivo: modelo, puerto, adaptador Mongo, marca desde `RecordLocation` + `ReportSos`, pin Mongo | S1, S3, S6, D3 | `ec735f3` |
| T2 | Detector: dominio del silencio, `NotifySilentDevices`, dobles del arnés | S2, D4, D5 | `ec735f3` |
| T3 | Cancelación de la marca en la escritura del latido | S3 | `ec735f3` (dentro de T1) |
| T4 | Realtime `device:disconnected` + `ConsolePushNotifier` (puerto de push) | S4 | `9858d16` |
| T5 | Barrido en el proceso con `DEVICE_SILENCE_SCAN_MINUTES` + env | S5 (decisión L4) | `55e86c9` |
| T6 | Contrato `docs/sos-api.md` (HU-028), skill `device-hexagonal`, README de skills, backlog | S1-S6 | este commit |

**Risk: none** — riesgo alto (contract realtime, HU-026 comparte el canal): el evento nuevo es
aditivo (nuevo `DEVICE_EVENT` sobre el mismo `io`), no cambia ningún evento ni contrato
existente; el barrido de aviso es una escritura nueva en un subdocumento que nadie más toca, y
toda la suite y el pin Mongo están en verde.
