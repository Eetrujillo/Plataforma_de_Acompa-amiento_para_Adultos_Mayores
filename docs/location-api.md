# Location API — contrato del seguimiento y del consentimiento de ubicación

El teléfono del adulto mayor mide dónde está: la alerta SOS lleva las coordenadas del toque
(`POST …/sos`, contrato en `docs/sos-api.md`) y el seguimiento periódico envía puntos sueltos que el
servidor guarda por perfil mientras el titular tenga el consentimiento vigente. Este documento cubre
las cuatro rutas de HU-027: el **punto de seguimiento** (`POST …/location`), su **lectura del día**
(`GET …/location`), el **consentimiento que lo habilita** (`POST`/`DELETE …/location-consent`) y la
**purga** a los 30 días. La cadencia adaptativa del cliente —20 minutos si no se movió más de 100
metros desde el último punto enviado, 5 minutos si se movió más—, el SOS que manda su lectura fresca
en el toque sin pasar por esa cadencia, el permiso del sistema y las pantallas son del binario del
adulto mayor; el servidor recibe, valida, guarda, lee y borra.

Reglas del slice: `ley-1581` (`.agents/skills/project/ley-1581/SKILL.md`) para el consentimiento y la
retención. Errores: `docs/error-handling.md`.

## POST /api/seniors/:id/location — el punto de seguimiento (S3)

```http
POST /api/seniors/507f1f77bcf86cd799439011/location
Authorization: Bearer <jwt>
Content-Type: application/json

{ "lat": 4.711, "lng": -74.0721, "accuracy": 8, "capturedAt": "2025-12-31T23:59:00.000Z" }
```

```http
201 Created

{
  "location": {
    "id": "6710f2a41b2c3d4e5f607190",
    "seniorId": "507f1f77bcf86cd799439011",
    "lat": 4.711,
    "lng": -74.0721,
    "accuracy": 8,
    "capturedAt": "2025-12-31T23:59:00.000Z",
    "recordedAt": "2025-12-31T23:59:07.456Z"
  }
}
```

| Campo | Tipo | Origen |
| --- | --- | --- |
| `id` | `ObjectId` en hex | el servidor (la persistencia) |
| `seniorId` | `ObjectId` en hex | el `:id` del path |
| `lat` | número en `[-90, 90]` | **el cliente** (el GPS del teléfono) |
| `lng` | número en `[-180, 180]` | **el cliente** (el GPS del teléfono) |
| `accuracy` | número en metros, `0` a `10000` | **el cliente**; opcional — sale del JSON sólo cuando el punto la trae |
| `capturedAt` | fecha ISO-8601 en UTC | **el cliente**: el instante de la captura (con `Z` o con cualquier offset; se guarda el instante, no el texto) |
| `recordedAt` | fecha ISO-8601 en UTC | **el servidor**, del reloj leído **una sola vez** por pedido — nunca el cuerpo. La diferencia con `capturedAt` es la que deja ver cuánto tardó en llegar el punto |

El cuerpo **es** el punto: los campos `lat`, `lng`, `accuracy` y `capturedAt` son los que el
contrato define. Un campo que la ruta no define — un `reportedAt`, un `id`, un `seniorId` — es `400
INVALID_BODY` con `details.field`, no un campo ignorado: aceptar un `recordedAt` del cliente haría
creer que él sella la llegada. El punto completo — forma y ventana — se juzga con el validador único
(`parseGeoPoint`, el MISMO de la alerta SOS) y falla con **un solo código**:

| Caso | Resultado |
| --- | --- |
| `capturedAt` no es texto o no es un instante ISO-8601 con zona (`Z` u offset), o la fecha o la hora no existen en el calendario | `400 INVALID_LOCATION`, `details.field: "location"` |
| `lat` fuera de `[-90, 90]` o `lng` fuera de `[-180, 180]`, o no son números finitos | `400 INVALID_LOCATION`, `details.field: "location"` |
| `accuracy` presente: no número, no finito, negativo o mayor de `10000` metros | `400 INVALID_LOCATION`, `details.field: "location"` |
| `capturedAt` a más de **60 s** en el futuro respecto del reloj del servidor | `400 INVALID_LOCATION`, `details.field: "location"` |
| `capturedAt` a más de **30 días** en el pasado respecto del reloj del servidor | `400 INVALID_LOCATION`, `details.field: "location"` |
| exactamente a 60 s en el futuro o **exactamente a 30 días** en el pasado, o dentro de la ventana | el punto es válido (los dos bordes son **inclusivos**, como en el SOS) |
| `accuracy` ausente o `capturedAt` ausente | `accuracy` sale del JSON; un `capturedAt` faltante no es válido — es el mismo `400 INVALID_LOCATION` |

Es **un solo código para la forma rota y la ventana rota**, con el mismo `details.field` que la
alerta SOS: para el cliente el problema es el mismo campo. La ventana alta es la de la **retención**
(`LOCATION_RETENTION_DAYS`, 30 días): un punto más viejo que la purga se rechaza **en vez de
guardarse para que la purga lo borre enseguida**. La ventana se juzga contra el reloj del servidor
leído una sola vez por pedido; la forma se juzga antes de la autoridad y la ventana después, porque
depende del reloj.

## Quién escribe el punto

Dos capas, como en el resto del repo:

1. **El guard de la ruta**: `requireSession` + `requireActivityActor` (los mismos del SOS). Sin
   sesión, `401 UNAUTHORIZED`.
2. **La autoridad del caso de uso**, fina: sóla la relación **`SENIOR_SELF`** escribe — el punto lo
   manda el teléfono del adulto mayor, no el de un familiar:

| Quién pide | Resultado |
| --- | --- |
| la sesión del propio adulto mayor | escribe el punto, `201` |
| un familiar **vinculado** —aunque sea el cuidador de confianza (`OWNER`)— | `403 LOCATION_SENIOR_ONLY` y **nada se escribe** (alineado con `SOS_SENIOR_ONLY`: quien pide ya sabe que el perfil existe, por eso 403 y no 404) |
| un perfil ajeno, inexistente o con id mal formado | el `404 SENIOR_NOT_FOUND` uniforme, byte a byte en los tres casos, sin `details` y sin escribir |
| sin sesión o con token que no sirve | `401 UNAUTHORIZED` |

No hay ruta de escritura distinta del `POST`: la lectura del día es la ruta propia de la sección
siguiente (`GET …/location`), servida por el índice `{ seniorId: 1, capturedAt: -1 }`; el
`{ capturedAt: 1 }` sirve la purga.

**Cada envío es un punto NUEVO**: dos pedidos guardan dos documentos — rastrear es anexar historia,
nunca un *update*. Ninguna ruta del slice actualiza un punto ya guardado. El documento vive en la colección `locationpoints` y **nunca
guarda el token del dispositivo ni ningún dato de sesión**.

## GET /api/seniors/:id/location — la lectura del día

El cuidador ve dónde está el adulto mayor: los puntos de UN día local del perfil, en orden de
`capturedAt` ascendente — el de la línea de tiempo.

```http
GET /api/seniors/507f1f77bcf86cd799439011/location?date=2025-12-31
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "date": "2025-12-31",
  "points": [
    {
      "id": "6710f2a41b2c3d4e5f607190",
      "seniorId": "507f1f77bcf86cd799439011",
      "lat": 4.711,
      "lng": -74.0721,
      "accuracy": 8,
      "capturedAt": "2025-12-31T11:00:00.000Z",
      "recordedAt": "2025-12-31T11:00:07.456Z"
    }
  ]
}
```

| Pieza | Regla |
| --- | --- |
| `?date=YYYY-MM-DD` | opcional. Si viene, se juzga con la MISMA regla `isCalendarDay` de la rutina y de la bitácora: no es un día de calendario es el `400 INVALID_DATE` con `details.field: "date"`, **juzgado antes de la autoridad** — un perfil ajeno también recibe el `400`, no el `404` |
| `date` ausente | el **hoy del perfil**: `todayInZone` sobre el `timezone` del perfil, nunca el reloj del servidor en UTC (a las 21:00 de Bogotá el día del adulto mayor no es el de UTC). El reloj se lee UNA sola vez por pedido, y sólo en este caso |
| `date` | el día que se leyó: el pedido, o el hoy del perfil — el cliente no repite lo que el servidor calculó |
| `points` | los puntos de ESE día, en orden de `capturedAt` **ascendente**. Un día sin puntos es `200 { date, points: [] }` — no un error |
| frontera del día | la ventana semiabierta `[from, to)` de `dayWindow` sobre la zona del perfil — la MISMA de la rutina: el día es el del PERFIL, no el del UTC del servidor. Un punto capturado exactamente a medianoche del día pedido entra; el primer instante del día siguiente no |
| campos de cada punto | los mismos SIETE de la escritura (`id`, `seniorId`, `lat`, `lng`, `accuracy?`, `capturedAt`, `recordedAt`), con el mismo mapeo: `accuracy` sale del JSON sólo cuando el punto la trae — la clave ausente, nunca `null` — y `recordedAt` es el instante del servidor que fijó la escritura, intacto |

La lectura es **lectura pura**: no escribe nada — ni mueve `recordedAt`, ni purga, ni toca el
consentimiento — y **no exige `locationConsent`**: el consentimiento gobierna la CAPTURA del punto,
no verlo. Tras revocar (que ya borra los puntos del perfil) la lectura devuelve lo que quedó: nada.
No hay paginación: la respuesta es el día entero.

Quién lee — las TRES relaciones, la misma autoridad fina por RELACIÓN (`SeniorActorPort`) que la
rutina y la bitácora, sobre los guards `requireSession` + `requireActivityActor`: **nunca** un guard
de cuidador a secas:

| Quién pide | Resultado |
| --- | --- |
| la sesión del propio adulto mayor | lee sus puntos, `200` |
| un familiar vinculado —el cuidador de confianza (`OWNER`) o cualquiera de la red— | lee los puntos, `200` (acompañar exige saber dónde está; mirar no decide) |
| un perfil ajeno, inexistente, con id mal formado, o una sesión `SENIOR` que pregunta por otro perfil | el `404 SENIOR_NOT_FOUND` uniforme, byte a byte en los cuatro casos, sin `details` |
| sin sesión o con token que no sirve | `401 UNAUTHORIZED` |

La consulta la sirve el índice `{ seniorId: 1, capturedAt: -1 }` que el slice ya declaró, con un
orden ascendente explícito — Mongo no garantiza orden sin él.

## El consentimiento que habilita el punto (S4)

El seguimiento sin la finalidad consentida sería el dato que la Ley 1581 no admite, así que el punto
exige un **consentimiento vigente** del perfil — otorgado y no revocado —. El consentimiento vive en
el propio perfil (`locationConsent: { grantedAt, revokedAt }`, los dos `null` mientras nunca se
otorgue) y se gestiona por rutas propias, con la **misma autoridad** del punto (`SENIOR_SELF`; el
`403 LOCATION_SENIOR_ONLY` del vinculado y el `404 SENIOR_NOT_FOUND` uniforme por ajeno, inexistente
o mal formado, sin escribir).

```http
POST /api/seniors/507f1f77bcf86cd799439011/location-consent
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "locationConsent": {
    "grantedAt": "2026-01-05T14:22:00.000Z",
    "revokedAt": null
  }
}
```

```http
DELETE /api/seniors/507f1f77bcf86cd799439011/location-consent
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "locationConsent": {
    "grantedAt": "2026-01-05T14:22:00.000Z",
    "revokedAt": "2026-02-10T09:31:11.000Z"
  }
}
```

| Decisión | Qué implica |
| --- | --- |
| `POST` con cuerpo **vacío** | la ruta no define ni un campo — un `grantedAt` del cliente sería que él elige el instante del acto, y el MOMENTO del consentimiento lo fija el servidor con su reloj (la evidencia es de quien la guarda). Un campo en el cuerpo es `400 INVALID_BODY` con `details.field` |
| `200`, no `201` | el recurso se actualiza EN VIVO aunque nazca de una pareja `null`/`null`: el sobre es el mismo la primera vez y todas las veces |
| Otorgar dos veces es idempotente | si ya está vigente, el `POST` **conserva el `grantedAt` original** y no escribe: el momento del consentimiento es historia y no se refecha — dos `POST` no rehacen la prueba de Ley 1581 |
| Reotorgar después de revocar es un acto NUEVO | fija un `grantedAt` nuevo y limpia `revokedAt`: es un consentimiento distinto, no un parche del anterior |
| `DELETE` fija `revokedAt` del reloj del servidor | y **borra los puntos de seguimiento de ESE perfil en la misma operación**: la finalidad consentida desapareció y la ley no admite conservar el dato sin ella (C6). `grantedAt` queda intacto — el momento del consentimiento es historia — y la pareja de instantes vive en el propio perfil |
| `DELETE` es idempotente | revocar lo ya revocado responde lo mismo **sin escribir ni volver a borrar**; revocar lo nunca otorgado responde la pareja `null`/`null` sin escribir |
| `DELETE` borra SÓLO los puntos | **NUNCA** toca el vínculo, las actividades, la bitácora ni la alerta (C6): revocar la ubicación periódica no desvincula el dispositivo ni destruye la historia de rutinas. El `location` de un SOS no es un punto de seguimiento (C8) y no entra en este borrado |
| `200` siempre en el `DELETE` | el recurso quedó con su pareja de instantes y el cliente la lee del sobre: acá el borrado no es `204` |

**Sin consentimiento vigente el punto no entra**: `POST …/location` responde `403
LOCATION_CONSENT_REQUIRED` y **no escribe nada** — ni la venta del punto se consume. Es el mismo
`403` para nunca-otorgado y para revocado; el caso de uso lo lee después de la autoridad — el
`404`/`403` de relación manda primero — y antes del reloj, y el mismo acto que borra los puntos
(revocar) vuelve a cerrar el grifo.

## La retención

Los puntos de seguimiento se purgan a los **30 días** de su captura; el plazo es UNA sola constante
del dominio (`LOCATION_RETENTION_DAYS`, `backend/src/modules/location/domain/locationRetention.ts`)
que comparten la ventana de envío (un punto más viejo se rechaza) y la purga (borra lo que vence).
El texto de `docs/pairing-api.md` — el consentimiento que el adulto mayor ve al vincular — dice el
mismo número, y un pin (`backend/tests/locationRetentionDoc.test.ts`) compara los dos documentos con
la constante: si el plazo cambia en el código y no en los textos, la prueba falla.

La purga **no es un barrido escondido del proceso**. Es un job explícito (D1) con reloj inyectado —
el caso de uso `PurgeLocationPoints`, que devuelve cuántos puntos borró — disparado por el script
`backend/scripts/purge-location-points.mjs`: sin `--apply` **informa el plan y no borra**; con
`--apply` ejecuta y borra. Lo llama un cron externo, con la línea exacta que este contrato declara:

```
15 3 * * * cd /ruta/backend && MONGO_URL='mongodb://127.0.0.1:27017/meoserver?replicaSet=rs0' node scripts/purge-location-points.mjs --apply
```

El corte de la purga es **estricto** (`capturedAt < now - 30 días`): un punto capturado EXACTAMENTE a
30 días sobrevive la pasada — es el mismo borde que lo hace válido al enviar, así que la purga no
borra en su primera pasada lo que la ventana acababa de aceptar. El corte es por `capturedAt`, la
fecha del CLIENTE, sobre TODOS los perfiles.

**La ubicación de una alerta SOS no es un punto de seguimiento (C8)**: vive en `sosalerts`, se fija
al crear, y no entra en esta purga — se conserva mientras exista la alerta y se borra CON ella.
Ninguna ruta del slice toca `sosalerts`.

## Límites de la HU-027 (D1–D3, tal como se construyó)

| Límite | Qué implica |
| --- | --- |
| **D1** — sin scheduler dentro del proceso | la purga es un script idempotente que dispara un cron externo (la línea exacta de arriba). El proyecto no tiene scheduler — HU-022 ya declaró ese límite — y no hay `setInterval` ni índice TTL de Mongo: el job observable, contable y probado es el caso de uso + el script |
| **D2** — la ubicación de la alerta se fija al crear | el reenvío de un SOS que mueve la hora NO reescribe la coordenada: el `location` pertenece al primer toque (la creación), y el seguimiento de S3 cubre el resto. Ver `docs/sos-api.md` |
| **D3** — la cadencia adaptativa es del cliente | el servidor recibe, valida y guarda el punto; no programa envíos ni sabe qué cadencia usó el teléfono. La cadencia la decide el teléfono: espera **20 minutos** si no se movió más de 100 metros respecto del último punto enviado y **5 minutos** si se movió más; cada ciclo mide y envía. El SOS no pasa por esa cadencia: manda su lectura fresca en el toque |

## Errores

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto (sin `details`), o trae un campo que la ruta no define con `details.field`: el cuerpo de este contrato es el punto, así que un `reportedAt`, un `id` o un `seniorId` se rechazan acá en vez de ignorarse; en el consentimiento (`POST …/location-consent`, S4) la ruta no define NI UN campo y cualquier campo es el mismo `400` |
| `400` | `INVALID_LOCATION` | la medición GPS no es válida: `lat`/`lng` fuera de rango o no finitos, una `accuracy` que rompe `0..10000`, `capturedAt` sin zona o inexistente en el calendario, o fuera de la ventana — no más de 60 s al futuro, no más de 30 días al pasado, bordes inclusivos. Un solo código y `details.field: "location"` en los dos usos del validador: la alerta SOS (`docs/sos-api.md`) y el punto |
| `400` | `INVALID_DATE` | (sólo `GET …/location`) la `?date` no es un día de calendario `YYYY-MM-DD`: la misma validación `isCalendarDay` de la rutina y de la bitácora, con `details.field: "date"`, y se juzga ANTES de la autoridad — un perfil ajeno también recibe este `400` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve (las cuatro rutas) |
| `403` | `LOCATION_SENIOR_ONLY` | (el punto y el consentimiento) la sesión es de un familiar vinculado al perfil —aunque sea el cuidador de confianza—: el punto y el consentimiento son actos del adulto mayor con su propia sesión, y nada se escribe por un 403 |
| `403` | `LOCATION_CONSENT_REQUIRED` | (sólo `POST …/location`) el perfil no tiene un consentimiento vigente — nunca otorgado o revocado —: respuesta única para los dos estados, y nada se escribe. Es el mismo `403` que la revocación reinstala al borrar los puntos |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado o una sesión `SENIOR` pregunta por otro perfil: mismo status, mismo código y mismo mensaje en todos los casos, sin `details` |
