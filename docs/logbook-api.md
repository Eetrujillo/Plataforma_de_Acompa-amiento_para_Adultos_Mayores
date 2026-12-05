# Logbook API — contrato del módulo de bitácora

La bitácora es donde el familiar escribe lo que pasó en el día del adulto mayor: una nota de texto
asociada al perfil y a una fecha. Este documento cubre la **escritura** (HU-021) y la **lectura**
(HU-022): las notas de un día (`GET …/logbook`) y el avance (`GET …/progress`). El detalle de un día
pasado lo sirve la agenda de la rutina (`GET …/activities?date=`, HU-017) y las vencidas del día, la
lectura de omisiones (`GET …/omissions?date=`, HU-020): las rutas de esta HU no duplican ninguna de
esas dos lecturas. Un historial de notas por rango arbitrario no existe y el contrato no lo promete:
el alcance del avance es la enumeración cerrada de `period` (ver abajo).

Reglas del slice: la skill `bitacora-hexagonal`
(`.agents/skills/project/bitacora-hexagonal/SKILL.md`). Errores: `docs/error-handling.md`.

## La ruta y el sobre

```http
POST /api/seniors/507f1f77bcf86cd799439011/logbook
Authorization: Bearer <jwt>
Content-Type: application/json

{ "content": "Almuerzo completo y caminata de 30 minutos" }
```

```http
201 Created

{
  "note": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "date": "2025-12-31",
    "content": "Almuerzo completo y caminata de 30 minutos",
    "createdBy": "507f1f77bcf86cd799439012",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
}
```

| Campo | Tipo | Origen |
| --- | --- | --- |
| `id` | `ObjectId` en hex | el servidor (la persistencia) |
| `seniorId` | `ObjectId` en hex | el `:id` del path |
| `date` | `YYYY-MM-DD` (texto) | el cuerpo, o **el hoy del perfil** si falta |
| `content` | texto, 1 a 1000 caracteres | el cuerpo, ya normalizado |
| `createdBy` | `ObjectId` en hex del familiar | **la sesión**, nunca el cuerpo |
| `createdAt` | fecha ISO-8601 en UTC | **el servidor**, del reloj leído una sola vez |

El sobre es exactamente `{ note }` con esos seis campos: el `timezone` con el que se resolvió el día se
guarda en el servidor pero **no** sale en el JSON, el `201` no emite `Location` (la lectura es HU-022,
no un recurso que se pueda abrir) y no hay `warnings` (la escritura de la bitácora no tiene nada que
avisar: lo que falla, falla con `400`).

Es `POST` y no `PUT` porque la nota **se agrega**: dos pedidos con el mismo cuerpo crean dos notas
distintas, y la respuesta es la que acabó de crearse.

## La hora la asigna el servidor; el cliente no la puede imponer

`createdAt` es el instante del reloj del servidor, leído **una sola vez** por pedido —el mismo instante
que resuelve el hoy del perfil cuando la fecha no viene—. El cuerpo no trae campo de hora:

- No hay `createdAt`, `createdBy`, `seniorId` ni `id` en el pedido. Mandarlos es `400 INVALID_BODY` con
  `details.field`, no campos ignorados: silenciarlos haría creer al panel que la nota quedó con la hora
  o el autor que mandó.
- El autor siempre sale de la **sesión** del familiar.

## El contenido, normalizado antes de contarse

El contenido se normaliza antes de contarse: espacios internos colapsados y bordes recortados con
`collapseSpaces` (`backend/src/shared/domain/text.ts`), la misma regla del nombre del perfil y del
título de una actividad. Después se cuentan **puntos de código** (`Array.from`), no bytes ni unidades
UTF-16: un emoji o un acento son un carácter para quien escribe.

| Caso | Resultado |
| --- | --- |
| vacío, sólo espacios, campo ausente, no-texto | `400 INVALID_NOTE`, `details.field: "content"` |
| más de 1000 puntos de código | `400 INVALID_NOTE`, `details.field: "content"` |
| exactamente 1000 (incluidos 1000 emojis) | `201`, el contenido entra completo |
| con espacios de sobra | `201`, el contenido vuelve y queda normalizado |

Es **un solo código** para el vacío y el pasado el límite: para el cliente el problema es el mismo
campo. El límite y la normalización viven en el **dominio** (`MAX_LOG_CONTENT_LENGTH`,
`isValidLogContent`, en `backend/src/modules/logbook/domain/logEntry.ts`), valen para cualquier
transporte y no se repiten en el controlador ni en el modelo.

## La fecha es un día local, y su default es el hoy del perfil

`date` es el **día local** al que se asocia la nota, con la forma exacta `YYYY-MM-DD` y una fecha que
exista en el calendario: es la misma validación de la rutina (`isCalendarDay`, HU-017). Cualquier otra
cosa —formato distinto, `2026-02-30`, un texto con hora, un valor vacío explícito— es
`400 INVALID_DATE` con `details.field: "date"`, y se juzga **antes** de la autoridad: un pedido mal
formado no consulta la colección ni resuelve el vínculo.

- **Con `date`**: el texto se guarda tal cual y sale tal cual en el sobre. La fecha puede ser pasada
  (asentar algo que pasó ayer es legítimo) y futura (dejar algo asentado para mañana del adulto mayor
  también): la bitácora no tiene la frontera del «hoy» de la marca de cumplimiento, porque la nota no
  ejecuta ninguna rutina.
- **Sin `date`**: el **hoy del perfil**, resuelto con `todayInZone` sobre el `timezone` del perfil —la
  MISMA función que la rutina y la marca de cumplimiento— y el mismo instante del reloj que sella
  `createdAt`. A las 21:00 de Bogotá con reloj del 1 de enero en UTC, el día del adulto mayor es el
  31 de diciembre, no el del servidor.

El documento guarda el **texto** del día y el `timezone` del perfil como **snapshot**: el día local es
la unidad de la bitácora (es lo que HU-022 lee por ese texto) y con el snapshot sigue siendo
interpretable si el perfil cambia de zona después. El snapshot no sale en el JSON.

## Quién puede escribir

Dos capas, como en el resto del repo:

1. **El guard de la ruta**: `requireSession` + `requireRole('CAREGIVER')`. Sin sesión, `401
   UNAUTHORIZED`; con una sesión del adulto mayor, `403 FORBIDDEN` — una sesión `SENIOR` no escribe la
   bitácora de nadie, ni la suya propia.
2. **La autoridad del caso de uso**: `loadAccessibleSenior`, el camino canónico de HU-005, que exige
   un vínculo `ACTIVE`. **Cualquier** familiar vinculado escribe, no sólo el cuidador de confianza: el
   criterio dice «los familiares vinculados», y los N vinculados tienen permisos equivalentes
   (`profiles-hexagonal` §1). Un perfil ajeno, inexistente, con id mal formado o el id de un
   `CAREGIVER` es el mismo `404 SENIOR_NOT_FOUND` con el mismo cuerpo, sin `details`: un `403`
   confirmaría que el id existe.

Un perfil `PENDING` (sin teléfono vinculado todavía) sí recibe notas: la bitácora exige el vínculo,
no el dispositivo.

## HU-022 — Leer las notas del día: `GET /api/seniors/:id/logbook`

```http
GET /api/seniors/507f1f77bcf86cd799439011/logbook?date=2026-03-14
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "date": "2026-03-14",
  "notes": [
    {
      "id": "6710f2a41b2c3d4e5f607182",
      "seniorId": "507f1f77bcf86cd799439011",
      "date": "2026-03-14",
      "content": "Caminata de la mañana",
      "createdBy": "507f1f77bcf86cd799439012",
      "createdAt": "2026-03-14T11:00:00.000Z"
    },
    {
      "id": "6710f2a41b2c3d4e5f60743f",
      "seniorId": "507f1f77bcf86cd799439011",
      "date": "2026-03-14",
      "content": "Almuerzo completo",
      "createdBy": "507f1f77bcf86cd799439012",
      "createdAt": "2026-03-14T12:00:00.000Z"
    }
  ]
}
```

El sobre es exactamente `{ date, notes }` y cada nota los **seis campos** del alta, serializada con el
mismo mapeo que el `201` — el `timezone` tampoco sale en la lectura.

| Decisión | Qué implica |
| --- | --- |
| El día local manda | `date` es opcional y sin ella es el **hoy del perfil**, resuelto con `todayInZone` sobre el `timezone` del perfil y el reloj del pedido — la misma frontera de día de la rutina y de la escritura. El `date` de la respuesta es el día que se leyó: el pedido o el hoy del perfil |
| El orden es de `createdAt` **ascendente** | Es el orden en que el familiar escribió las notas, que es el de la línea de tiempo. No es el orden de inserción: lo sirve el índice `{ seniorId, date, createdAt }` con un `sort` explícito — Mongo no garantiza orden sin él |
| Un solo filtro, perfil + día | Sólo las notas del perfil (`:id`) y del día pedido: las notas de otros días no se mezclan y un perfil nunca ve las de otro |
| Sin notas no es error | Un perfil sin notas ese día responde `200` con `"notes": []`: es un día sin bitácora, no un recurso que falte |
| Validación antes de la autoridad | Una `date` que no es un día de calendario es `400 INVALID_DATE` (el mismo código del alta) juzgada **antes** de tocar la base o resolver la relación: un pedido mal formado cuesta cero lecturas |
| La lectura no escribe nada | Es derivada al leer y no agrega marcas ni campos (S8): devuelve lo que existe, y si falla, falla antes de leer |

## HU-022 — El avance: `GET /api/seniors/:id/progress`

```http
GET /api/seniors/507f1f77bcf86cd799439011/progress?period=week&date=2026-03-14
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "period": "week",
  "from": "2026-03-09",
  "to": "2026-03-15",
  "summary": { "total": 7, "completed": 4, "expired": 1, "pending": 2 }
}
```

Una sola ruta para los TRES alcances: el día, la semana y el mes son el mismo cálculo con otro rango,
así que van en una ruta y no en tres que se desincronicen en el redondeo.

| Campo | Regla |
| --- | --- |
| `period` | enumeración cerrada `day`, `week`, `month`, con **default `day`**. Cualquier otro valor — `year`, vacío, un parámetro repetido, mayúsculas— es `400 INVALID_PERIOD` con `details.field: "period"`, juzgado antes de la autoridad |
| `from` | el primer día del rango, `YYYY-MM-DD`: para `day` es el mismo día pedido, para `week` el lunes de la semana ISO que lo contiene y para `month` el día 01 |
| `to` | el último día del rango, `YYYY-MM-DD`, **inclusivo**: un día suelto es `from === to`, una semana son siete días y un mes los del calendario (28, 29, 30 o 31). El rango cruza el borde de mes cuando lo toca: la semana del sábado 28 de febrero de 2026 es `2026-02-23..2026-03-01` |
| `summary.total` | las ocurrencias del rango que la agenda sirve — `APPROVED` y no retiradas, la MISMA definición de la rutina (HU-017). Lo no aprobado, lo rechazado y lo retirado no cuentan en ninguna cifra |
| `summary.completed` | las que HU-019 confirmó: `completedAt` presente, la hora sea la que sea — una confirmación tardía también cuenta |
| `summary.expired` | las que HU-020 marca vencidas, con la MISMA función `isOmitted` y la MISMA ventana de 30 minutos, sobre el reloj del pedido — una sin confirmar ya pasó la mitad de hora de su hora de pared. Una confirmada no puede estar vencida |
| `summary.pending` | el resto: `total − completed − expired`. El invariante **`completed + expired + pending === total`** es exacto y está pineado: «5 de 5 completadas» no incluye una vencida, y una vencida no es ni completada ni pendiente (S4) |

| Decisión | Qué implica |
| --- | --- |
| Los rangos los calcula el servidor (S5) | **No** hay `from`/`to` libres en la query: el alcance es la enumeración, así un pedido no puede pedir un año de historia y el contrato no promete paginación. La semana es la ISO (lunes a domingo) que contiene el día pedido y el mes, el calendario de ese día; los dos se resuelven en el `timezone` del perfil y la ventana de instantes la convierte `dayWindow`, con el MISMO borde de día de la rutina |
| El `date` es opcional | Sin `date` el punto de partida es el **hoy del perfil**: `period=day` sin `date` es el día del adulto mayor, y `week`/`month` abren su rango en ese día |
| El reloj se lee UNA sola vez | El mismo instante resuelve el hoy del perfil —cuando falta `date`— y clasifica las ocurrencias después de leerlas: un pedido no puede calcular el rango con un reloj y vencer con otro |
| Nada se escribe | Las cuatro cifras se derivan al leer (S3): la agregación no agrega campos ni documentos, sin barrido ni cron. Lo que se sabe de HU-019 (la marca) y de HU-020 (la ventana de gracia) se relee, no se duplica |
| Un día vacío no es error | Un rango sin ocurrencias responde `200` con las cuatro cifras en cero (y `from === to` cuando corresponde). El invariante vale también con `total === 0` |

## HU-022 — Quién puede leer

Las dos rutas de lectura abren las TRES relaciones con el perfil (S6):

1. **El guard de la ruta**: `requireSession` + `requireActivityActor` (los mismos del `GET
   …/activities`). Sin sesión, `401 UNAUTHORIZED`. **Nunca** `requireCaregiver`: es la corrección de
   la R2 de la sesión del front — con ese guard el binario del adulto mayor recibiría `403` sobre SU
   bitácora, y el criterio dice que el adulto mayor también la lee.
2. **La autoridad del caso de uso**: el puerto de relación `SeniorActorPort` (el MISMO adaptador del
   slice seniors que usan la rutina y la decisión de HU-017). Una sesión `SENIOR` sólo lee SU perfil;
   un familiar vinculado — con o sin etiqueta de confianza, mirar no decide — lee con su vínculo
   `ACTIVE`. Un perfil ajeno, inexistente, con id mal formado o el de una sesión `SENIOR` que no es la
   suya es el mismo `404 SENIOR_NOT_FOUND` con el mismo cuerpo, sin `details`: un `403` confirmaría
   que el id existe.

El adulto mayor y el familiar van a la MISMA ruta con la MISMA forma: lo que cambia es la sesión que
pide, no la ruta.

## Lo que la nota no toca

Escribir una nota **no** modifica el perfil, ni `seniorlinks`, ni las actividades, ni el
consentimiento: la única escritura del pedido es la de la colección `logentries`. Y la nota no se edita
ni se retira: ninguna HU del round lo pide (S8 de HU-021 sigue vigente en HU-022), y si aparece será
su propia HU con la regla de retiro suave de `soft-delete`. Una nota repetida no es un error ni una
deduplicación: son dos notas.

## Errores

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_NOTE` | (`POST`) `content` falta, no es texto, queda vacío después de normalizar o supera los 1000 caracteres contados en puntos de código. `details.field: "content"` |
| `400` | `INVALID_BODY` | (`POST`) el cuerpo no es un objeto, o trae un campo que este contrato no define —`createdAt`, `createdBy`, `seniorId` e `id` incluidos—: `details.field` marca cuál (en el cuerpo no-objeto no hay campo que marcar). Los campos que el contrato sí define tienen su propio código: un `content` numérico es `INVALID_NOTE`, una `date` con otra forma es `INVALID_DATE` |
| `400` | `INVALID_DATE` | (`POST` y los dos `GET`) la `date` de la query o del cuerpo viene y no es un día de calendario `YYYY-MM-DD`: otra forma, fecha inexistente (`2026-02-30`), un valor vacío o un parámetro repetido. Se juzga antes de la autoridad en las TRES rutas; la fecha ausente no es este error, es el hoy del perfil. `details.field: "date"` |
| `400` | `INVALID_PERIOD` | (sólo `GET …/progress`) el `period` de la query viene y no es `day`, `week` ni `month`: otro texto, un valor vacío o un parámetro repetido. La enumeración es cerrada y el default —`day`— sólo aplica al campo ausente. Se juzga antes de la autoridad, igual que la `date`. `details.field: "period"` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve (las tres rutas) |
| `403` | `FORBIDDEN` | (sólo `POST`) la sesión no es de rol `CAREGIVER` (la sesión del adulto mayor no escribe bitácora). Las dos rutas de lectura NO tienen este error: el adulto mayor lee (S6) |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado o, en las lecturas, una sesión `SENIOR` pregunta por otro perfil: **mismo status, mismo código y mismo mensaje en todos los casos**, sin `details` |
