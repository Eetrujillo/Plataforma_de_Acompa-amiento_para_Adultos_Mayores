---
name: device-hexagonal
description: >-
  Reglas del slice de desconexión del dispositivo (HU-028): el latido se DERIVA de la actividad
  que el teléfono ya envía (ubicación y SOS exitosos son latido, escrita DESPUÉS de la escritura
  principal y nunca por un pedido fallido), vive en el subdocumento deviceHeartbeat del perfil e
  INVISIBLE para el HTTP, la UNA escritura del latido limpia el aviso pendiente (la recuperación),
  el detector es una LECTURA con regla (inclusivo en el umbral, sólo perfiles vinculados, con
  marca silenceNotifiedAt para no repetir) y el aviso sale por realtime + push por PUERTO
  (console hoy, FCM cuando exista el proyecto Firebase). Usar en HU-028 y en cualquier cosa que
  lea o escriba deviceHeartbeat o emita device:disconnected.
---

# Reglas del slice device (desconexión del dispositivo) — HU-028

Cómo se mide la vida de un dispositivo y cómo se avisa su silencio. Se lee antes de escribir
código en `backend/src/modules/device/` o en cualquier cosa que toque el latido del dispositivo.
El contrato de canal está en `docs/sos-api.md` (sección HU-028) y los errores del slice no
existen: es un slice interno, sin rutas HTTP.

## 1. El latido es el resultado de la actividad, nunca un endpoint nuevo

- El servidor NO tiene un «ping»: el latido de un perfil **se escribe** cuando un caso de uso ya
  aceptó la actividad de su teléfono — `RecordLocation` (ubicación) y `ReportSos` (SOS), los dos
  con `SENIOR_SELF`. Es la misma decisión del consentimiento de ubicación (HU-027): la
  plataforma no agrega pedidos que el teléfono tenga que inventar.
- La escritura del latido va **DESPUÉS** de la escritura principal y sólo si el pedido ya salió
  bien: un `404`, `403` o `400` NO escribe latido (un dispositivo que falla no «late» por
  fallar). Un `200` de reenvío de SOS sí late: es actividad que el teléfono presentó.
- La marca la hace el puerto `DeviceHeartbeatPort` (`modules/device/application/`); los slices
  `sos` y `location` lo declaran OBLIGATORIO en su composición (`buildSosUseCases` /
  `buildLocationUseCases`), y el composition root instanció `createMongooseDeviceHeartbeatAdapter`
  UNA sola vez: un olvido rompe el arranque, no el primer pedido.
- El puerto **NUNCA rechaza**: un latido no puede convertir un `201` en un `500` (la misma regla
  que `SosNotifierPort`). El adaptador de Mongo traga el error con el `warn` del logger.

## 2. El estado vive en el perfil y es invisible

- El subdocumento `deviceHeartbeat: { lastSeenAt, silenceNotifiedAt }` cuelga del documento
  `users` del perfil, igual que `locationConsent`: sin tabla nueva, y la clave ausente o
  nula es «nunca reportó».
- **Invisible para el HTTP**: ninguna proyección del perfil lo lee ni lo expone. El latido no es
  un dato de la ficha; es estado operativo del sistema.
- Un perfil `PENDING` no enta en el detector aunque tenga `lastSeenAt`: un dispositivo sin
  vincular no prometió reportar nada, y su latido (del canje, por ejemplo) no genera «silencio»
  añejo.

## 3. Un latido es la cancelación del aviso en la misma escritura

- `recordDeviceActivity` UN SOLO update mueve `lastSeenAt` y limpia `silenceNotifiedAt` a `null`
  (S3/D3): la recuperación no es un segundo update, y pollen races con el marcaje del barrido se
  resuelven por la regla del que entra último gana — y el latido reciente saca al perfil de la
  lista del detector, así que el ciclo queda limpio en la siguiente pasada.
- `markSilenceNotified` (D4) sólo escribe la marca, nunca el `lastSeenAt`: el marcaje no
  desplaza el latido.

## 4. El detector es una lectura con regla, no un daemon con estado

- `NotifySilentDevices` no tiene tabla propia ni caché: el corte es SIEMPRE por los campos del
  documento del perfil. La unidad observable es el conteo de avisos entregados.
- El orden del aviso es **primero el aviso, después la marca**: un aviso entregado y no marcado
  se repetiría en la siguiente pasada; uno marcado y no entregado se perdería.
- El corte del umbral es **inclusivo**: un silencio de EXACTAMENTE `DEVICE_SILENCE_ALERT_MINUTES`
  ya avisa. Solamente da igual parseos de config: la variable cae al default del dominio.
- Cadencia: el barrido corre **dentro del proceso** (`DEVICE_SILENCE_SCAN_MINUTES`, default 5
  minutos; `0` lo apaga). Decisión del humano (L3 del feature doc): el aviso live realtime y
  push, cosas del proceso; no(script externo).
- La pasada caída (transporte, Mongo) vuelve en el próximo tick: es idempotente por la marca.

## 5. El aviso: realtime y push por puerto

- El evento `device:disconnected` viaja por el canal autenticado de HU-026 (mismo servidor
  Socket.IO, mismo `userRoom`, misma audiencia de vínculos `ACTIVE` calculada al publicar), con
  UNA excepción: **el propio adulto mayor no escucha su propio aviso** — el teléfono que calla
  no es el destinatario. El sobre es `{ seniorId, lastSeenAt-ISO-8601 }`.
- El push es PUERTO (`DevicePushNotifierPort`, la misma decisión del puerto de correo de HU-002):
  hoy el adaptador console imprime `push: device:disconnected seniorId=… lastSeenAt=…
  silentForMinutes=…` con el prefijo de la guía operativa; el adaptador FCM se enchufa en el
  composition root cuando exista el proyecto Firebase, SIN tocar el caso de uso ni el puerto.
- Ni el realtime ni el push autorizan nada ni reemplazan la lectura: el canal acelera, y la
  marca del aviso queda en el perfil.

## 6. Fuera del alcance de este slice

- No registra tokens de dispositivo: el push console no necesita, y el FCM traerá la suya con su
  HU del cliente.
- No toca el vínculo, las actividades ni la bitácora: el silencio no cancela nada de la vida del
  perfil, sólo avisa. Si el dispositivo desaparece para siempre, el familiar lo desvincula
  (HU-012) y el detector deja de listar el perfil.
- No hay retry interno de aviso: la pasada siguiente lo reintenta de forma natural si el
  transporte falló antes de la marca.
