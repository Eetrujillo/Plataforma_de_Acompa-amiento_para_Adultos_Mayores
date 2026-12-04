# SOS API — contrato del módulo de alerta por presión sostenida

La alerta SOS es lo que el botón rojo del teléfono del adulto mayor dispara tras una presión
sostenida: llega al servidor con la hora de activación y queda legible para toda la red de
cuidadores hasta que un familiar la atienda. Este documento cubre la **activación** (`POST …/sos`)
y la **lectura mínima** (`GET …/sos`) de HU-024, y de HU-026 el **«Atendida»**
(`POST …/sos/attend`) y el **canal en tiempo real** (Socket.IO, evento `sos:alert`). El botón, la
presión de 3 segundos y la cancelación por presión corta son del binario del adulto mayor; el
servidor no puede medir una presión, sólo recibir su resultado.

Reglas del slice: la skill `sos-hexagonal` (`.agents/skills/project/sos-hexagonal/SKILL.md`).
Errores: `docs/error-handling.md`.

## La ruta y el sobre

```http
POST /api/seniors/507f1f77bcf86cd799439011/sos
Authorization: Bearer <jwt>
Content-Type: application/json

{ "activatedAt": "2025-12-31T23:59:58.000Z",
  "location": { "lat": 4.711, "lng": -74.0721, "accuracy": 8, "capturedAt": "2025-12-31T23:59:40.000Z" } }
```

```http
201 Created

{
  "alert": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "status": "ACTIVE",
    "activatedAt": "2025-12-31T23:59:58.000Z",
    "reportedAt": "2026-01-01T00:00:00.123Z"
  }
}
```

| Campo | Tipo | Origen |
| --- | --- | --- |
| `id` | `ObjectId` en hex | el servidor (la persistencia) |
| `seniorId` | `ObjectId` en hex | el `:id` del path |
| `status` | `ACTIVE` | el servidor; HU-026 lo pasa a `ATTENDED` con `POST …/sos/attend` |
| `activatedAt` | fecha ISO-8601 | **el cliente** (el instante del toque) o **el reloj del servidor** si el cuerpo no la trajo |
| `reportedAt` | fecha ISO-8601 en UTC | **el servidor**, del reloj leído una sola vez — nunca el cuerpo |
| `location` | `{ lat, lng, accuracy?, capturedAt }` o ausente | **el cliente**, con el toque o sin él — OPCIONAL (HU-027/S1); su validación en «La ubicación con el toque» y en `docs/location-api.md` |

El cuerpo es **vacío (`{}`)**, trae **sólo** `activatedAt`, o trae `activatedAt` y **`location`**, los
dos campos que la ruta define. Un campo que la ruta no define — `status`, `reportedAt`, `id` — es
`400 INVALID_BODY` con `details.field`, no un campo ignorado: silenciar un `status` haría creer que
la alerta quedó en el estado que el cuerpo mandó.

El status distingue lo que el pedido acabó de crear: **`201`** cuando no había ninguna alerta
abierta y la creó; **`200`** cuando ya había una (S4, abajo) y el pedido la encontró — con o sin
haber movido la hora. En los dos casos el sobre es el mismo `{ alert }` con los mismos campos.

## La hora de activación la manda el cliente — y es la única excepción declarada

`activatedAt` es el instante del toque: es la única forma de que una alerta encolada sin red
conserve su hora real (lo exige HU-029, «preserva la hora de activación original»). Por eso, y
sólo por eso, este campo viene del cliente; **todo lo demás que parece hora lo pone el servidor**:

- Sin `activatedAt`, el servidor usa **su reloj** para los dos instantes: el toque es el que llegó.
- `reportedAt` es **siempre** del servidor: el instante del reloj leído **una sola vez** por
  pedido. La diferencia entre `reportedAt` y `activatedAt` es la que después deja ver cuánto
  tardó en llegar la alerta.
- El cliente puede expresar el instante con `Z` o con **cualquier offset** (`-05:00`): los dos son el
  mismo instante y se guarda **el instante**, no el texto. La respuesta lo devuelve siempre en **UTC
  `Z`**, como el resto del contrato: el offset es una forma de escribir la hora, no un dato que la
  alerta conserve. Lo que se preserva —y es lo que HU-029 exige— es la **hora real del toque**: un
  `2025-12-30T19:00:00-05:00` vuelve como `2025-12-31T00:00:00.000Z`, que es el mismo momento.

Validación de `activatedAt` (S3), un solo código para todo:

| Caso | Resultado |
| --- | --- |
| no es texto, sin zona (`2026-01-01T00:00:00`), sólo fecha (`2026-01-01`), fecha o hora inexistente | `400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"` |
| más de **60 segundos** en el futuro respecto del reloj del servidor | `400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"` |
| más de **24 horas** en el pasado respecto del reloj del servidor | `400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"` |
| exactamente 60 s en el futuro, exactamente 24 h en el pasado, o dentro de la ventana | el instante es válido |

Los dos bordes son **inclusivos**. La ventana se juzga contra el reloj del servidor leído una
sola vez por pedido; la **forma** del instante se juzga antes de la autoridad — un pedido mal
formado no consulta la base ni la relación — y la **ventana** después, porque depende del reloj.

## La ubicación con el toque — HU-027 (S1, D2, C3)

Desde HU-027, `POST …/sos` acepta un campo **`location`** OPCIONAL: las coordenadas GPS del teléfono
al momento de la activación, con la misma forma que el punto de seguimiento (`lat`, `lng`,
`accuracy?`, `capturedAt`) y el **mismo validador** del repo (`parseGeoPoint`,
`shared/domain/geoPoint.ts`). Toda la validación — rangos, `accuracy`, forma y ventana de
`capturedAt`, el código único `400 INVALID_LOCATION` con `details.field: "location"`, y la ventana
que en la alerta es 24 h al pasado — está en `docs/location-api.md`, el contrato del área y el
mismo campo que el punto de seguimiento usa. Acá valen las dos decisiones de la alerta:

- **La ubicación se fija al CREAR (D2)**: la coordenada pertenece al primer toque que originó la
  emergencia. Un reenvío que mueve la `activatedAt` **no reescribe el `location`** — ni `keepOrMove`
  ni el «Atendida» lo tocan: el seguimiento de HU-027 (`POST …/location`, `docs/location-api.md`)
  cubre los puntos posteriores.
- **La alerta sin coordenadas es completa y válida (C3)**: sin `location` en el cuerpo, la alerta
  nace sin coordenadas y el JSON no trae la clave — no hay `null` en el sobre, la clave queda
  **ausente**, como los attendidos. Esa alerta no está incompleta: la posición del toque es un
  añadido si el GPS la midió a tiempo.

## Una sola alerta abierta por perfil, y el reenvío no duplica (S4)

Si el perfil ya tiene una alerta `ACTIVE`, presionar de nuevo **no crea otra**: responde `200` con
la **misma alerta** — misma `id`, mismo `reportedAt` — y, si el `activatedAt` recibido es
**más reciente** que el guardado, lo mueve.

| `activatedAt` recibido vs. guardado | Resultado |
| --- | --- |
| más reciente | `200`, la alerta guarda la hora nueva (una re-activación es información y el panel tiene que ver la última) |
| igual | `200`, la alerta no se reescribe |
| más vieja (un reintento offline que aparece después) | `200`, la hora **no retrocede**: gana la más reciente |

La escritura es **una sola y condicional** sobre `status: 'ACTIVE'` y `activatedAt` guardado
estrictamente anterior. Si dos pedidos compiten, el que pierde **relee** y responde la alerta que
ganó — el mismo criterio de HU-017/HU-019: no se asume conflicto por un `null`, y no hay `409` en
esta ruta. `reportedAt` queda siempre del pedido que **creó** la alerta: es la hora de llegada, no
la del toque que movió la activación.

## HU-024 — Leer la alerta abierta: `GET /api/seniors/:id/sos`

```http
GET /api/seniors/507f1f77bcf86cd799439011/sos
Authorization: Bearer <jwt>
```

```http
200 OK

{ "alert": null }
```

| Decisión | Qué implica |
| --- | --- |
| `null` y no `404` | «este adulto no tiene una emergencia activa» es un estado normal, no un error: sin alerta abierta el sobre es `{ "alert": null }` |
| La alerta abierta es LA MÁS RECIENTE | el índice `{ seniorId: 1, status: 1, activatedAt: -1 }` la sirve: perfil + estado, la última activación primero |
| Las tres relaciones leen | el adulto mayor y **toda** la red de cuidadores ven la misma alerta con la misma forma: atender una emergencia exige verla. Mirar no decide (S5) |
| La lectura no escribe nada | es derivada al leer: devuelve lo que existe, sin marcas ni campos nuevos |
| El detalle de la serialización | los cinco campos del contrato siempre; `attendedBy` y `attendedAt` **sólo cuando existan** en la alerta — una `ACTIVE` nunca los lleva, y los escribe el «Atendida» de HU-026 —, `location` **sólo cuando exista** (HU-027/S1: la clave es ausente, nunca `null`) y sin campos de estado derivados (S6) |

## HU-026 — Marcar la alerta como atendida: `POST /api/seniors/:id/sos/attend`

```http
POST /api/seniors/507f1f77bcf86cd799439011/sos/attend
Authorization: Bearer <jwt>
```

La ruta **no define ni un campo**: quién atiende sale de la sesión y cuándo del reloj del
servidor, así que no hay `Content-Type` que declarar. La norma es el pedido sin cuerpo — un
cuerpo vacío `{}` es lo mismo — y cualquier campo que llegue — un `attendedAt`, un `status`, un
`id` — es `400 INVALID_BODY` con `details.field`, no un dato que se ignore: aceptar un
`attendedAt` haría creer que el cliente eligió cuándo atendió.

Con una emergencia abierta, el pedido la cierra y responde:

```http
200 OK

{
  "alert": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "status": "ATTENDED",
    "activatedAt": "2025-12-31T23:59:58.000Z",
    "reportedAt": "2026-01-01T00:00:00.123Z",
    "attendedBy": "507f1f77bcf86cd799570001",
    "attendedAt": "2026-01-01T00:02:10.456Z"
  }
}
```

Y sin emergencia abierta — porque ya la atendió otro o porque nunca hubo —:

```http
200 OK

{ "alert": null }
```

| Decisión | Qué implica |
| --- | --- |
| UNA escritura condicional | el pedido escribe una sola vez, sobre la alerta `ACTIVE` del perfil, y en la misma operación quedan `status: 'ATTENDED'`, `attendedBy` y `attendedAt` (S2). Nada más se escribe: ni el perfil, ni los vínculos, ni actividades ni bitácora (S7) |
| Quién atiende: la sesión, nunca el cuerpo | `attendedBy` es el id del usuario de la sesión y `attendedAt` es el reloj del servidor leído **una sola vez**, después de la autoridad — un `404` no la consume |
| Las tres relaciones atienden | el adulto mayor (`SENIOR_SELF`), el cuidador de confianza (`TRUSTED_CAREGIVER`, la etiqueta `OWNER`) y cualquier familiar vinculado (`CAREGIVER`) cierran la emergencia: atender exige verla, y las etiquetas de los familiares no cambian autorizaciones (L14). Un perfil ajeno, inexistente, mal formado o el de una sesión `SENIOR` que no es la suya es el mismo `404 SENIOR_NOT_FOUND` uniforme, byte a byte, sin escribir |
| `null` y no `409` ni `404` | «no había nada que atender» es el mismo estado normal que el `GET` modela con `{ "alert": null }`: mismo `200`, mismo sobre. Dos pedidos que compiten cierran la misma alerta y el segundo responde `null` sin conflicto: la alerta atendida deja de ser la abierta del perfil, así que no hay nada que releer ni decisión de otro que devolver (S2) |
| La historia no se reescribe | atender dos veces no toca la atendida: la primera cierra, la segunda responde `{ "alert": null }` y los `attendedBy`/`attendedAt` de la primera quedan intactos |
| Atendida, la siguiente presión es una alerta NUEVA | el índice único parcial `{ seniorId, status }` con `partialFilterExpression: { status: 'ACTIVE' }` sólo cubre las abiertas: la atendida libera el perfil y el próximo toque inserta otro documento — `id` distinto, `ACTIVE` — y la atendida conserva su historia; el perfil no reabre el documento viejo (S4) |

## HU-026 — El canal en tiempo real

El canal es Socket.IO (`socket.io@^4`, dependencia nueva del backend — la que el riesgo 5 de
`docs/estado-del-proyecto.md` contaba como pendiente —) sobre el **mismo `http.Server`** que sirve
el Express: ni puerto ni servidor segundo. El evento `sos:alert` es el único que este servidor
emite.

```js
// la app del familiar se presenta con la sesión que ya tiene
const socket = io(url, { auth: { token } });   // o header "Authorization: Bearer <token>"
socket.on('sos:alert', ({ kind, alert }) => {
  // kind: 'activated' | 'attended'
  // alert: el mismo sobre que devuelve GET …/sos
});
```

| Decisión | Qué implica |
| --- | --- |
| Handshake autenticado por sesión | el token JWT llega en `auth: { token }` o, con el mismo esquema del HTTP, en el header `Authorization: Bearer <token>`, y se verifica con la MISMA regla del guard HTTP (`resolveSessionUser`): firma y `sv` contra el usuario. Un token ausente, de otra firma, vencido o con un `sv` viejo es el mismo rechazo que en el HTTP: la conexión se cae con `Error('UNAUTHORIZED')`, sin socket y sin nada que recibir |
| Una sala por usuario | con el socket conectado, el servidor lo une a la sala `user:<id>` de SU usuario, resuelto en el handshake. NO existe protocolo de suscripción: el cliente no puede pedir el perfil de otro — la sala quedó fijada por la sesión, no por un mensaje del socket |
| La audiencia la calcula el SERVIDOR al publicar | al persistir un cambio de la alerta, el servidor consulta `seniorlinks` con vínculo `ACTIVE` de ese perfil — el adulto mayor y todos sus familiares vinculados — y emite `sos:alert` a esas salas y no a otras. Ninguna alerta llega a un cuidador ajeno (C7), y desvincular a un familiar lo saca del evento siguiente sin que su socket se entere |
| El sobre del evento es el del HTTP | `{ "kind": "activated" \| "attended", "alert": { …el mismo sobre que `GET …/sos`… } }`: la alerta lleva los cinco campos del contrato más los attendidos cuando existan, serializado con el MISMO mapeo (`toSosAlertResponse`), sin campos nuevos (S6). El `activated` sale tras un `POST …/sos` que persistió; el `attended` tras un attend con alerta — el `null` de «no había nada» no es una escritura y no notifica |
| Una activación se entrega sólo si su alerta sigue abierta | entre la escritura y la entrega hay `await`s, así que un «Atendida» puede cerrar esa misma alerta en el medio. Publicar el `activated` viejo después del `attended` volvería a mostrar —y a sonar— una emergencia ya atendida, así que el canal comprueba que la alerta siga siendo la abierta del perfil **como última lectura del camino y sin ningún `await` hasta la emisión**: si ya la cerraron, ese evento no sale y el que viaja es el del cierre (`GET …/sos` sigue siendo la verdad) |
| La entrega es del transporte, no del caso de uso | el evento lo publica el controlador después de una escritura exitosa, esperado antes de responder para que llegue en el momento de la escritura. Si el canal falla se registra un `warn` y NUNCA rompe la respuesta: el `201`/`200` sale igual, porque la alerta ya está persistida — los casos de uso no conocen sockets (S6) |
| `GET …/sos` como respaldo | el panel puede seguir consultando `GET …/sos`: el canal acelera, no reemplaza la lectura (D3) |

## Quién activa, quién lee y quién atiende

Dos capas, como en el resto del repo:

1. **El guard de la ruta**: `requireSession` + `requireActivityActor` (los mismos guards de la
   rutina y la bitácora). Sin sesión, `401 UNAUTHORIZED`. **Nunca** `requireCaregiver`: el adulto
   mayor activa su alarma con su propia sesión, sin credenciales (L3).
2. **La autoridad del caso de uso**, que distingue las dos rutas:
   - **`POST …/sos`**: sólo la relación `SENIOR_SELF` activa. Un familiar vinculado —**aunque sea
     el cuidador de confianza (`OWNER`)**— recibe `403 SOS_SENIOR_ONLY` y **nada se escribe**: la
     presión sostenida es del adulto, y un cuidador no puede disparar una alarma en un teléfono
     ajeno. Un perfil ajeno, inexistente o mal formado es el `404 SENIOR_NOT_FOUND` uniforme, byte
     a byte en los tres casos: un `403` confirmaría que el id existe.
   - **`GET …/sos`**: las tres relaciones (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`) leen;
     un perfil ajeno, inexistente, mal formado o el de una sesión `SENIOR` que no es la suya es el
     mismo `404 SENIOR_NOT_FOUND` uniforme.
   - **`POST …/sos/attend` (HU-026)**: las tres relaciones (`SENIOR_SELF`, `TRUSTED_CAREGIVER`,
     `CAREGIVER`) atienden, por la misma razón que la lectura: atender una emergencia exige
     verla, y las etiquetas de los familiares no cambian autorizaciones (L14: `OWNER` no se
     exige). Ajeno, inexistente o mal formado es el mismo `404 SENIOR_NOT_FOUND` uniforme, sin
     escribir nada.

El adulto mayor y el familiar van a la MISMA ruta con la MISMA forma: lo que cambia es la sesión
que pide, y para la activación, lo que cada relación puede hacer.

## Límites de la HU-024 (D1–D3, tal como se construyó)

La HU-024 entregó la alerta guardada y legible, y declaró tres límites. Los que le faltaban
llegaron después con HU-026; quedan así como su historia:

| Límite | Qué implicaba |
| --- | --- |
| **D1** — sin push ni socket | la alerta se guardaba y se leía, no «sonaba» en otro teléfono. El canal en tiempo real y el «Atendida» son desde HU-026 |
| **D2** — sin canal realtime | el panel la descubría **consultando** `GET …/sos`; el canal de HU-026 lleva el aviso en el momento de la escritura |
| **D3** — sin coordenadas ni «Atendida» | sigue sin `location` (HU-027); el «Atendida», que en la HU-024 no existía, es la ruta propia de HU-026 |

## Límites de HU-026 (D1–D3)

| Límite | Qué implica |
| --- | --- |
| **D1** — sin FCM en este tramo | la alerta llega por el canal a la app del familiar abierta. Un envío push necesita el token de dispositivo del familiar, y el repo no tiene ninguna colección ni ruta que lo registre: esa pieza nace con la app del familiar. Por eso la casilla FCM del backlog **no se marca** |
| **D2** — sin coordenadas | `location` es HU-027; la alerta sin coordenadas es válida y completa para esta HU |
| **D3** — `GET …/sos` como respaldo | el panel puede seguir consultando `GET …/sos`: el canal acelera, no reemplaza la lectura |

## Lo que la alerta no toca

Activar el SOS no modifica el perfil, ni `seniorlinks`, ni las actividades, ni la bitácora, ni el
consentimiento: la única escritura del pedido es la de la colección `sosalerts` — y el «Atendida»
de HU-026 escribe una sola fila, la de la alerta que cierra, y nada más (S7). La alerta no se edita
ni se cancela: la única transición de estado es la del «Atendida». Las coordenadas entran al
documento una sola vez — con el `location` de la creación (HU-027/S1, D2: fijas al crear, y
jamás reescritas por un reenvío ni por el «Atendida»).

## Errores

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, o trae un campo que este contrato no define —`status`, `reportedAt` o `id` incluidos—: `details.field` marca cuál (en el cuerpo no-objeto no hay campo que marcar). Los campos que la activación define son `activatedAt`, con su propio código, y — desde HU-027 — `location`, con el `INVALID_LOCATION` suyo. En el «Atendida» (`POST …/sos/attend`, HU-026) la ruta NO define ni un campo — `attendedBy` y `attendedAt` los pone el servidor con la sesión y el reloj —: cualquier campo, un `attendedAt` incluido, es este mismo `400`, y el cuerpo vacío es la norma |
| `400` | `INVALID_ACTIVATED_AT` | `activatedAt` no es un instante ISO-8601 con zona (`Z` u offset), no existe en el calendario, cae a más de 60 segundos en el futuro o a más de 24 horas en el pasado respecto del reloj del servidor: un solo código para la forma rota y la ventana rota. `details.field: "activatedAt"`. La forma se juzga antes de la autoridad; la ventana, contra el reloj leído una sola vez |
| `400` | `INVALID_LOCATION` | (sólo `POST …/sos`, HU-027) la `location` OPCIONAL del cuerpo no es una medición GPS válida: no es un objeto, trae un campo del contrato `location` que no existe, `lat`/`lng` fuera de `[-90, 90]` / `[-180, 180]` o no finitos, una `accuracy` fuera de `0..10000`, o un `capturedAt` sin zona, inexistente en el calendario o fuera de la ventana — no más de 60 s al futuro ni más de 24 h al pasado, bordes inclusivos —. Es el MISMO código y el MISMO `details.field: "location"` del punto de seguimiento, porque el validador (`parseGeoPoint`, `shared/domain/geoPoint.ts`) es el mismo: ver `docs/location-api.md` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve (las tres rutas: activar, leer y atender) |
| `403` | `SOS_SENIOR_ONLY` | (sólo `POST …/sos`) la sesión es de un familiar **vinculado** al perfil —aunque sea el cuidador de confianza (`OWNER`)—: la activación es del adulto mayor con su propia sesión. No es un `404` porque quien pide ya sabe que el perfil existe, y nada se escribe |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado o, en la lectura y en el attend (HU-026), una sesión `SENIOR` pregunta por otro perfil: **mismo status, mismo código y mismo mensaje en todos los casos**, sin `details` |

## HU-028 — La desconexión del dispositivo: el latido y el aviso

El dispositivo del adulto mayor no tiene un endpoint de «ping»: **el latido se deriva** — cada
escritura que el teléfono del adulto ya envía con éxito (`POST …/location` y `POST …/sos`,
actividad `SENIOR_SELF`) actualiza `deviceHeartbeat.lastSeenAt` del perfil del adulto mayor con el
reloj del servidor, en la MISMA respuesta **y después** de la escritura principal. El latido solo
se escribe con el pedido ya ganado (`201`/`200`): un `404`, `403` o `400` no escribe. El reenvío de
un SOS sobre la alerta ya abierta (`200`) también late: es igual actividad del teléfono.

La escritura del latido es **un solo update** que también limpia `deviceHeartbeat.silenceNotifiedAt`
a `null`: el retorno del dispositivo es la cancelación del aviso (D3), sin intervención del
familiar. El subdocumento vive en el documento del perfil (`users`) junto con el consentimiento de
ubicación, **invisible para el HTTP**: ninguna proyección del perfil lo expone.

### El aviso de desconexión

Un caso de uso interno recorre los perfiles con la cadena de tres pruebas:

1. `linkStatus: LINKED` (un perfil nunca vinculado no prometió reportar);
2. `lastSeenAt <= now − DEVICE_SILENCE_ALERT_MINUTES` (default **45**) — con el borde
   inclusivo: un silencio de exactamente el umbral ya avisa;
3. `deviceHeartbeat.silenceNotifiedAt` aún `null` — un aviso ya emitido no se repite mientras
   dure el silencio (D4). Al emitir el aviso, el servicio marca
   `silenceNotifiedAt` con el reloj del servidor.

La pasada es idempotente por esa marca: una repetición del mismo silencio cae en el mismo
perfil ya marcado y no avisa de nuevo.

### El canal: `device:disconnected`

El evento viaja por el MISMO canal autenticado de la HU-026: salas `user:<id>` calculadas al
publicar en la audiencia de vínculos `ACTIVE` — con una excepción: **el propio adulto mayor no
escucha su propio aviso** (el teléfono que calla no es el destinatario). El sobre:

```json
{
  "seniorId": "<id del adulto mayor>",
  "lastSeenAt": "2026-01-01T10:00:00.000Z"
}
```

Push con la app cerrada: **el puerto `PushNotifierPort`** (la MISMA decisión del puerto de
correo, HU-002) entrega el aviso por el canal console — buscar
`docker compose logs backend | grep push:` — hoy, y recibirá el adaptador FCM cuando exista el
proyecto Firebase, sin tocar ni el caso de uso ni el canal.

### Barrido y configuración

| Variable | Default | Qué controla |
| --- | --- | --- |
| `DEVICE_SILENCE_ALERT_MINUTES` | `45` | El umbral de silencio que dispara el aviso (D5: explícito y configurable) |
| `DEVICE_SILENCE_SCAN_MINUTES` | `5` | Cada cuántos minutos corre el barrido del detector dentro del proceso (L3 del humano); `0` lo apaga |

El comportamiento del ciclo completo es: avisar → mientras el silencio dura no repetir (D4) →
un latido exitoso cancela la marca (D3) → si el silencio vuelve a alcanzar el umbral, avisa de
nuevo. El umbral y la cadencia se declaran en `env.sample` y `backend/env.sample`.
