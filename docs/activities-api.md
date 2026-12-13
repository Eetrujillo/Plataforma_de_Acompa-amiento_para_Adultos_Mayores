# Activities API — contrato del módulo de actividades

Una actividad es lo que el familiar agenda para el adulto mayor: un título y un momento. Este
documento cubre la creación (HU-013), su repetición (HU-014), su edición (HU-015), su retiro
(HU-016), la aprobación y el rechazo (HU-017) y la rutina de un día (HU-017). Lo que todavía no tiene
contrato acá está en «Lo que este contrato todavía no expone».

Todas las rutas exigen `Authorization: Bearer <jwt>`. Sin token: `401 UNAUTHORIZED`. El slice tiene
cinco rutas: la creación, la edición y el retiro son de un familiar y llevan `requireRole('CAREGIVER')`
—con una sesión de otro rol, `403 FORBIDDEN`—; la decisión y la rutina llevan
`requireAnyRole(['CAREGIVER', 'SENIOR'])`, porque el adulto mayor aprueba y ve su día con su propia
sesión, y ahí la autorización fina la resuelve el caso de uso (que responde el `404` uniforme o el
`403` de la etiqueta). Los dos guards viven en
`backend/src/shared/middlewares/requireRole.ts` y van siempre después del guard de sesión.

La propiedad de la actividad **no** vive en la actividad: vive en el vínculo entre el familiar y el
perfil (`seniorlinks`, ver «Propiedad por vínculos» en `docs/seniors-api.md`). Una actividad es de
quien pueda abrir el perfil al que cuelga.

La zona horaria del perfil es la autoridad para interpretar una fecha. Todo lo demás de esta ruta
—reglas de títulos, de estados y de tiempo— está en la skill `activities-hexagonal`
(`.agents/skills/project/activities-hexagonal/SKILL.md`).

## Qué es una actividad en HU-013

| Campo | Tipo | Origen |
| --- | --- | --- |
| `id` | `ObjectId` en hex | el servidor |
| `seniorId` | `ObjectId` en hex | el `:id` del path |
| `title` | texto, 1 a 60 caracteres | el cuerpo |
| `scheduledAt` | fecha ISO-8601 en UTC | **el servidor**, a partir de `localDateTime` y del `timezone` del perfil |
| `timezone` | zona IANA | **el servidor**: snapshot del `timezone` del perfil al crear |
| `status` | `PENDING_APPROVAL` \| `APPROVED` \| `REJECTED` | el servidor: nace `PENDING_APPROVAL` |
| `createdBy` | `ObjectId` en hex del familiar | **la sesión**, nunca el cuerpo |
| `createdAt`, `updatedAt` | fecha ISO-8601 en UTC | el servidor |

La tabla es también el **JSON de lectura**: son nueve campos y ninguna ocurrencia de una serie agrega
otros («Repetir una actividad»). No hay descripción, ni adjuntos, ni campos de aprobación en esta HU.
Un campo que no esté en la tabla ni sea el `repeat` de HU-014 es `400 INVALID_BODY` con
`details.field`: la ruta **no** ignora lo que no entiende, porque un campo silenciado haría que el
panel creyera que quedó guardado.

## La zona horaria la resuelve el servidor, no el cliente

El cuerpo trae una **hora de pared sin zona**: `localDateTime`, con la forma exacta
`YYYY-MM-DDTHH:mm` (16 caracteres).

```http
POST /api/seniors/507f1f77bcf86cd799439011/activities
Authorization: Bearer <jwt>
Content-Type: application/json

{ "title": "Caminata matutina", "localDateTime": "2026-03-14T08:30" }
```

No se acepta `Z`, ni un offset (`-05:00`), ni segundos, ni una fecha sin hora: las cuatro cosas son
`400 INVALID_SCHEDULED_AT`. La razón es el criterio de la HU —«guarda la actividad ajustada a la zona
horaria del adulto mayor»—: si el cliente mandara el instante ya resuelto, el servidor no ajustaría
nada y la regla quedaría en manos del cliente. Tampoco hay campo para elegir zona: la autoridad es el
`timezone` del perfil.

El servidor guarda el par completo, y por eso el mismo texto significa cosas distintas según el perfil:

| `localDateTime` | `timezone` del perfil | `scheduledAt` guardado |
| --- | --- | --- |
| `2026-03-14T08:30` | `America/Bogota` | `2026-03-14T13:30:00.000Z` |
| `2026-03-14T08:30` | `Europe/Madrid` | `2026-03-14T07:30:00.000Z` |

El instante es el que ordena la agenda y el que dispara los recordatorios; el snapshot de la zona es
lo que permite volver a mostrar «08:30» aunque el perfil cambie de zona después. Ese snapshot no se
recalcula: queda el de la creación.

Dos bordes del calendario, con su respuesta:

- Una hora de pared que **no existe** en esa zona —el hueco que abre el cambio de horario— es
  `400 INVALID_SCHEDULED_AT`. `America/Bogota` no tiene cambios de horario, pero `timezone` es una
  zona IANA libre y el contrato no puede depender de dónde vive la persona. En una serie (HU-014) el
  hueco se resuelve ocurrencia por ocurrencia: la que se está creando sí es este mismo `400` y las
  demás se omiten con `OCCURRENCE_SKIPPED` («Repetir una actividad»).
- Una hora **ambigua** —la que se repite cuando el reloj atrasa— se resuelve en su **primera**
  ocurrencia y no es un error. Es determinista y está documentado para que nadie tenga que adivinar.
- Una zona que el `runtime` **no conozca** —un documento editado a mano, una base IANA vieja— es
  `400 INVALID_SCHEDULED_AT`, no una caída silenciosa a `America/Bogota` y no un `500`. La validación
  del perfil ya rechaza una zona inventada al darlo de alta; esto cubre el documento que llegó por
  otro camino.

## POST /api/seniors/:id/activities — HU-013

Guards `requireSession` + `requireRole('CAREGIVER')` y vínculo `ACTIVE` con el perfil. Sin vínculo, el
mismo `404 SENIOR_NOT_FOUND` de este slice. Acá se documenta el pedido **sin** repetición; el campo
opcional `repeat`, la respuesta con `occurrences` y `INVALID_REPEAT` son de HU-014 y están en «Repetir
una actividad».

```http
201 Created

{
  "activity": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "title": "Caminata matutina",
    "scheduledAt": "2026-03-14T13:30:00.000Z",
    "timezone": "America/Bogota",
    "status": "PENDING_APPROVAL",
    "createdBy": "507f1f77bcf86cd799439012",
    "createdAt": "2026-11-05T20:41:00.000Z",
    "updatedAt": "2026-11-05T20:41:00.000Z"
  },
  "warnings": []
}
```

El título vuelve **normalizado**: espacios internos colapsados y bordes recortados, la misma regla que
el nombre del perfil (`collapseSpaces`, `backend/src/shared/domain/text.ts`). Lo que se cuenta para el
máximo son los 60 caracteres ya normalizados, en puntos de código —no en bytes ni en unidades UTF-16—.

El sobre `{ activity, warnings }` es propio de este slice y se aparta del cuerpo plano de
`docs/seniors-api.md` a propósito: `warnings` habla del pedido, no del recurso. La lista es el sobre
`{ date, activities }` de la rutina, no un `{ activities: [] }` suelto («La rutina del día»).

El `201` no emite header `Location` ni siquiera ahora que hay una ruta de lectura: la lectura del
slice es la rutina de **un día local** —`GET /api/seniors/:id/activities?date=`—, no el recurso que se
acaba de crear, y un `Location` apuntaría a una URL que no devuelve esa ocurrencia. Este repo ya tuvo
un documento de estado afirmando que faltaba un endpoint cuando la ruta existía; acá no se declara una
ruta que no está, ni se promete una que devuelva otra cosa.

Errores:

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_TITLE` | el título falta, no es texto, queda vacío después de normalizar, o supera los 60 caracteres. `details.field: "title"` |
| `400` | `INVALID_SCHEDULED_AT` | `localDateTime` falta, no es texto, no tiene la forma `YYYY-MM-DDTHH:mm`, la fecha no existe en el calendario (`2026-02-30`), o la hora de pared no existe en la zona del perfil. `details.field: "localDateTime"` |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, o trae un campo que este contrato no define —`repeat` ya no está en esa lista: es de HU-014 y tiene su propio código—; `details.field` marca cuál (en el cuerpo no-objeto no hay campo que marcar). Los campos que el contrato **sí** define tienen su propio código cualquiera sea su tipo: un `title` numérico es `INVALID_TITLE`, un `localDateTime` numérico es `INVALID_SCHEDULED_AT` y un `repeat` mal formado es `INVALID_REPEAT` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve |
| `403` | `FORBIDDEN` | la sesión no es de rol `CAREGIVER` |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado o es el de un `CAREGIVER`: **mismo status, mismo código y mismo mensaje en los cuatro casos**, sin `details` |

Un perfil de **otro** familiar y un perfil inexistente devuelven el mismo cuerpo byte por byte.
Distinguirlos confirmaría que un id existe: es la filtración que la regla de propiedad evita, y los
pins lo comparan serializado completo, no por status.

Un `:id` **vacío** (`POST /api/seniors//activities`) no llega a la ruta y responde el `404 NOT_FOUND`
genérico de la app, igual que el resto del slice: el ruteo de Express no matchea un segmento vacío.
No filtra nada y no es una excepción de esta HU.

## La advertencia de fecha pasada

Si el instante resuelto es anterior al reloj del servidor, la actividad **se crea igual** y la
respuesta lo dice:

```http
201 Created

{
  "activity": { "…": "…", "scheduledAt": "2025-01-02T13:30:00.000Z" },
  "warnings": [
    { "code": "SCHEDULED_IN_PAST",
      "message": "La fecha y hora agendadas ya pasaron" }
  ]
}
```

No es un `400`. El criterio de la HU dice «**avisa** al familiar» donde el anterior dice «**rechaza**
los títulos»: la diferencia de verbo es deliberada. Y rechazar sería peor producto: registrar algo que
ya ocurrió es legítimo y es histórico que HU-016 tendrá que conservar.

Detalles que fija el contrato:

- La comparación es `scheduledAt < ahora`, estricta: agendado exactamente en este instante no es
  pasado.
- Se evalúa una sola vez por pedido, con el reloj del servidor (inyectable, el mismo mecanismo de los
  límites por ventana). Un pedido no puede crear la actividad y advertir con dos relojes distintos.
- `warnings` es **siempre** un arreglo: `[]` cuando no hay nada que avisar. Nunca falta y nunca es
  `null`, para que el cliente no distinga «no hay advertencias» de «el servidor no las manda».
- `SCHEDULED_IN_PAST` no bloquea nada: la actividad queda en el mismo estado que cualquier otra y
  sigue el camino de aprobación de HU-017 («Aprobar o rechazar una actividad»).
- Con repetición (HU-014) se evalúa **sólo sobre la primera ocurrencia**, con el mismo reloj leído una
  sola vez por pedido; las ocurrencias siguientes no se comparan contra el reloj («Repetir una
  actividad»).

## Repetir una actividad — HU-014

El cuerpo acepta un campo **opcional** `repeat`. Sin él, el pedido y la respuesta son los de HU-013
byte a byte. Con él, el pedido crea una **serie**: la misma actividad agendada en los días que diga la
regla, con la hora de pared y la zona de siempre.

| `repeat.type` | Qué genera |
| --- | --- |
| ausente o `"ONCE"` | una sola ocurrencia: la de `localDateTime` |
| `"DAILY"` | una ocurrencia por día |
| `"WEEKLY"` | una ocurrencia por cada día de `daysOfWeek` |

Los nombres son exactos y el conjunto es cerrado: `"ones"`, `"DIARIO"` o cualquier otro `type` es
`400 INVALID_REPEAT`. Los otros campos de `repeat`:

| Campo | Regla | Cuándo |
| --- | --- | --- |
| `daysOfWeek` | arreglo **no vacío** de enteros ISO-8601, `1` = lunes … `7` = domingo, únicos y en cualquier orden | sólo `WEEKLY`; es el «al menos un día» del criterio |
| `endsAt` | fecha local `YYYY-MM-DD` en el `timezone` del perfil, no anterior a la fecha local de la primera ocurrencia | toda repetición |
| `maxOccurrences` | entero de `1` a `366` | toda repetición |

Una serie abierta no existe: `DAILY` y `WEEKLY` exigen **exactamente uno** de `endsAt` o
`maxOccurrences`. Ninguno, o los dos, es `400 INVALID_REPEAT`. El tope de `366` —un año— es defensivo,
no una regla de producto.

`ONCE` —o el campo ausente— no lleva ninguno de los tres: `daysOfWeek`, `endsAt` o `maxOccurrences`
junto a `ONCE` es `400 INVALID_REPEAT`, no un campo ignorado. Es la misma razón de HU-013: lo que la
ruta no entiende se rechaza, porque el panel creería que quedó guardado.

Pedido con repetición:

```http
POST /api/seniors/507f1f77bcf86cd799439011/activities
Authorization: Bearer <jwt>
Content-Type: application/json

{
  "title": "Caminata matutina",
  "localDateTime": "2026-03-16T08:30",
  "repeat": { "type": "WEEKLY", "daysOfWeek": [1, 3, 5], "maxOccurrences": 3 }
}
```

La respuesta de una serie agrega `occurrences` al sobre de HU-013:

```http
201 Created

{
  "activity": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "title": "Caminata matutina",
    "scheduledAt": "2026-03-16T13:30:00.000Z",
    "timezone": "America/Bogota",
    "status": "PENDING_APPROVAL",
    "createdBy": "507f1f77bcf86cd799439012",
    "createdAt": "2026-11-05T20:41:00.000Z",
    "updatedAt": "2026-11-05T20:41:00.000Z"
  },
  "occurrences": [
    { "id": "6710f2a41b2c3d4e5f607182", "…": "…", "scheduledAt": "2026-03-16T13:30:00.000Z" },
    { "id": "6710f2a41b2c3d4e5f607183", "…": "…", "scheduledAt": "2026-03-18T13:30:00.000Z" },
    { "id": "6710f2a41b2c3d4e5f607184", "…": "…", "scheduledAt": "2026-03-20T13:30:00.000Z" }
  ],
  "warnings": []
}
```

- `activity` es la **primera** ocurrencia y `occurrences` las trae **todas**, en orden cronológico y
  con la primera incluida. `warnings` es **siempre** un arreglo, como en HU-013.
- Cada ocurrencia se serializa con **exactamente** los nueve campos de HU-013 (`id`, `seniorId`,
  `title`, `scheduledAt`, `timezone`, `status`, `createdBy`, `createdAt`, `updatedAt`). La serie **no**
  agrega `seriesId` ni `repeat` al JSON: son persistencia, el panel ya sabe qué pidió, y un mapper
  menos es un lugar menos donde divergir. Ninguna ruta expone `seriesId` ni `repeat`, tampoco ahora que
  existe la lectura: la rutina de HU-017 devuelve el mismo sobre de nueve campos, y la agenda del panel
  es de HU-018.
- Cada ocurrencia conserva la **hora de pared** de `localDateTime` —`08:30` en el ejemplo— y su
  instante UTC se resuelve contra el `timezone` del perfil día por día, nunca sumando 24 horas: un
  `DAILY` que cruza un cambio de horario mueve el instante y deja la hora de pared igual. La regla de
  la zona es la de la skill `activities-hexagonal` §2.
- Toda ocurrencia nace en el mismo estado que una actividad de una sola vez («El estado de la
  actividad»): `PENDING_APPROVAL`, sin excepción. La repetición no aprueba nada; cada ocurrencia se
  decide por separado («Aprobar o rechazar una actividad»).
- Sin `repeat`, y también con `"ONCE"` explícito, el sobre **no** cambia: `201` con
  `{ activity, warnings }` y sin `occurrences`. Es el cuerpo de HU-013 byte a byte, y su pin sigue
  comparándolo entero.
- En `WEEKLY` la serie arranca en el **primer día elegido** a partir de `localDateTime`: si ese día no
  está en `daysOfWeek`, no se crea. `localDateTime` aporta la fecha de arranque y la hora de pared, no
  una ocurrencia extra.
- Una serie abarca como mucho **3 660 días de calendario**. Un `endsAt` más lejano es
  `400 INVALID_REPEAT`: el contrato no trunca series en silencio.

### Las advertencias de una serie

`warnings` sigue siendo un arreglo y una serie puede traer dos códigos; ninguno es un `400`:

| `code` | Cuándo | Efecto |
| --- | --- | --- |
| `SCHEDULED_IN_PAST` | la **primera** ocurrencia es anterior al reloj del servidor | la serie se crea igual |
| `OCCURRENCE_SKIPPED` | una ocurrencia cae en una hora de pared que **no existe** en el `timezone` del perfil —el hueco de un cambio de horario— | esa ocurrencia se **omite** y el resto de la serie se crea igual |

```json
{ "code": "OCCURRENCE_SKIPPED", "message": "…" }
```

- `SCHEDULED_IN_PAST` se evalúa **sólo sobre la primera ocurrencia**, con el reloj del servidor leído
  una sola vez por pedido (§ La advertencia de fecha pasada). Una serie cuya primera fecha ya pasó se
  crea y advierte; las ocurrencias siguientes no se comparan contra el reloj.
- `OCCURRENCE_SKIPPED` existe porque una serie larga no se rechaza entera por un día raro: se omite la
  ocurrencia imposible y se crea el resto.
- La **primera** ocurrencia no se omite nunca: si su hora de pared no existe en la zona, es
  `400 INVALID_SCHEDULED_AT` como en HU-013 y no se crea nada.

### Errores propios de la repetición

Se suman a los de HU-013; los guards, el `401`, el `403` y el `404 SENIOR_NOT_FOUND` uniforme no
cambian con una serie, porque la autorización no mira el cuerpo del pedido.

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_REPEAT` | la regla no es válida: un `repeat` que no es un objeto, un `type` que no es `ONCE`, `DAILY` o `WEEKLY`, `WEEKLY` sin `daysOfWeek` o con un arreglo vacío, un día repetido, fuera de `1..7` o que no es entero, `DAILY` o `WEEKLY` sin exactamente uno de `endsAt` / `maxOccurrences`, `endsAt` malformado, anterior a la primera ocurrencia o a más de 3 660 días de calendario de ella, `maxOccurrences` fuera de `1..366`, `daysOfWeek` / `endsAt` / `maxOccurrences` junto a `ONCE`, o una regla que no genera ninguna ocurrencia porque todos sus días elegidos caen en el hueco de un cambio de horario. `details.field: "repeat"` |

## El estado de la actividad

`status` es una enumeración cerrada de tres valores, y desde HU-017 tiene una sola transición:

- `PENDING_APPROVAL` — «por aprobar». Es el estado en que **toda** actividad nace en HU-013, y en el
  que nace también la ocurrencia nueva que inserta la edición.
- `APPROVED` — la actividad fue aceptada, por el adulto mayor o por el cuidador de confianza
  («Aprobar o rechazar una actividad»). HU-013 no lo escribía nunca; lo escribe HU-017.
- `REJECTED` — la actividad fue rechazada, por esos mismos dos actores. HU-013 no lo escribía nunca;
  lo escribe HU-017.

La fábrica de HU-013 escribe **sólo** `PENDING_APPROVAL`, siempre, y el cuerpo del pedido no tiene
ningún campo que permita pedir otro estado: pedirlo es `400 INVALID_BODY`. La única transición que
existe —`PENDING_APPROVAL → APPROVED | REJECTED`— la escribe el `PUT …/approval` de HU-017, con
`approvedBy` y `approvedAt` como registro de quién la dio y cuándo, y no se deshace: el camino de
vuelta a «por aprobar» es la reasignación del cuidador de confianza, no un segundo pedido.

«No aparece en la rutina del adulto mayor hasta la aprobación» se cumple por el filtro, no por
ausencia de ruta: la rutina lee **sólo** `status: 'APPROVED'` y no retiradas («La rutina del día»).
Una `REJECTED` no aparece nunca, que es el tercer criterio de la HU.

## Aprobar o rechazar una actividad — HU-017

`PUT /api/seniors/:id/activities/:activityId/approval` decide **una** ocurrencia: la aprueba o la
rechaza. Es la ruta que transita el `status` que HU-013 sólo supo crear, y por eso su unidad es la
ocurrencia y no la serie.

```http
PUT /api/seniors/507f1f77bcf86cd799439011/activities/6710f2a41b2c3d4e5f607182/approval
Authorization: Bearer <jwt>
Content-Type: application/json

{ "decision": "APPROVED" }
```

```http
200 OK

{
  "activity": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "title": "Caminata matutina",
    "scheduledAt": "2026-03-14T13:30:00.000Z",
    "timezone": "America/Bogota",
    "status": "APPROVED",
    "createdBy": "507f1f77bcf86cd799439012",
    "createdAt": "2026-11-05T20:41:00.000Z",
    "updatedAt": "2026-11-07T09:12:00.000Z",
    "approvedBy": "507f1f77bcf86cd799439011",
    "approvedAt": "2026-11-07T09:12:00.000Z"
  }
}
```

El sobre es el de la creación sin `warnings` y sin `occurrences`: la decisión no habla del pedido,
habla de la ocurrencia. `PUT` y no `POST` porque la operación es **idempotente** (§ «Repetir la misma
decisión, y la que no se reescribe»: repetirla responde `200` con el mismo cuerpo y no escribe nada).

`decision` es obligatoria y de la enumeración cerrada `"APPROVED" | "REJECTED"`; cualquier otro
valor es `400 INVALID_DECISION` con `details.field: "decision"`. El cuerpo **no** define ningún otro
campo —`status` incluido: el estado no se pide, se decide—, así que uno de más es `400 INVALID_BODY`
con `details.field`, igual que en la creación. La forma del cuerpo se juzga **antes** de la autoridad,
como la fecha de la rutina: un `400` no consulta la colección ni resuelve el vínculo.

### Quién decide, y por qué el `403` no rompe la regla del `404`

Dos actores y ninguno más:

- **el adulto mayor**, con su propia sesión `SENIOR`, y sólo sobre su propio perfil;
- **el cuidador de confianza**, es decir el familiar vinculado con `role: 'OWNER'` en `seniorlinks`: el
  **cuidador principal** que HU-011 designa con `PUT /api/seniors/:id/primary-caregiver`, del que sólo
  puede haber uno activo. No hay campo nuevo, ni etiqueta paralela, ni migración: la etiqueta que
  HU-005 declaró informativa es, desde esta HU, la que autoriza exactamente este acto.

La consecuencia se asume y por eso queda escrita: `role` deja de ser decorativo para **una**
operación —decidir— y sigue sin cambiar nada más (`profiles-hexagonal` §2: los N familiares conservan
permisos equivalentes sobre todo lo demás). Un familiar vinculado que no es el de confianza crea,
edita, retira, lee la rutina y ve las actividades; lo que no puede es decidirlas.

El resto de los casos sigue siendo el `404 SENIOR_NOT_FOUND` uniforme, con el mismo cuerpo que en la
creación: perfil ajeno, inexistente, con id mal formado, o el de una sesión `SENIOR` que no es la del
perfil. Nunca se confirma que exista, ni siquiera para decir que no es suyo.

Un familiar **vinculado** que no es el de confianza recibe `403 NOT_TRUSTED_CAREGIVER`. La regla del
`404` uniforme protege los perfiles **ajenos** —ahí un `403` confirmaría que el id existe—; acá quien
pide ya sabe que el perfil existe, porque está en su red de cuidadores, y `profiles-hexagonal` §2 le
da permiso de lectura sobre él. Un `404` sería mentirle a alguien que ya ve el perfil, y el panel no
podría distinguirlo de un error de id. El mensaje, además, no nombra a quién sí puede: a una sesión
vinculada no se le cuenta quién es el de confianza, igual que el `403 FORBIDDEN` del guard no nombra
el rol que falta.

### La decisión es de una ocurrencia, no de la serie

La decisión toca **exactamente una** ocurrencia —la del `:activityId` del path— y no arrastra a la
serie: las demás ocurrencias conservan su estado, y la consecuencia se asume y se documenta porque es
la decisión de la HU. Una serie `DAILY` de 30 días se decide ocurrencia por ocurrencia; aprobar la de
mañana no aprueba la de pasado mañana, y la rutina muestra sólo las que ya están `APPROVED`.

El porqué: aprobar es un acto del adulto mayor o de su cuidador de confianza sobre un día concreto de
su vida, no una configuración de la serie. Arrastrar la decisión escribiría una aprobación que nadie
dio sobre días que todavía no se vivieron, y el registro de `approvedBy`/`approvedAt` —que es
justamente lo que el criterio pide guardar— quedaría afirmando algo falso sobre esas ocurrencias. Por
la misma razón `seriesId` y `repeat` siguen sin salir en el JSON: la decisión no es una propiedad de
la serie que el panel pueda leer y reusar.

### Repetir la misma decisión, y la que no se reescribe

- **Mismo signo sobre una ocurrencia ya decidida**: `200` con el mismo cuerpo y **sin escribir nada**.
  `approvedAt` no se mueve y `updatedAt` tampoco. Es el `PUT` idempotente del contrato: reintentar por
  una red que se cortó no es un error ni un segundo registro.
- **Signo contrario sobre una ocurrencia ya decidida**: `409 ACTIVITY_ALREADY_DECIDED`, y no se
  escribe. `PENDING_APPROVAL → APPROVED | REJECTED` es la única transición; reescribir `approvedBy` y
  `approvedAt` destruiría la auditoría de «quedó registrado quién la dio y cuándo». El camino de
  vuelta a «por aprobar» es el cambio de cuidador de confianza («Reasignar al cuidador de
  confianza»), no un segundo `PUT`.
- **Una ocurrencia retirada no se decide**: `404 ACTIVITY_NOT_FOUND`, el mismo cuerpo que la edición y
  el retiro. Aprobar no resucita nada.

El registro se escribe también al **rechazar**: es la misma decisión con el signo opuesto y sin el
autor el rechazo no sería auditable. `approvedBy` sale siempre de la **sesión**, nunca del cuerpo, y
`approvedAt` del reloj del servidor, leído una sola vez por pedido; un reintento idempotente ni
siquiera lee el reloj, porque no tiene nada que sellar.

### La serialización es aditiva

Una ocurrencia por aprobar sigue serializando **exactamente** los nueve campos de HU-013. Una
decidida **suma** dos: `approvedBy` y `approvedAt`. Es el mismo criterio del slice para `occurrences`
(HU-014) y para `seriesId`/`repeat` (HU-015): un campo que no existe no aparece con `null`, así que
ningún sobre ya pineado cambia de forma. La rutina y la edición devuelven la ocurrencia decidida con
los once campos y la por aprobar con nueve, con el mismo mapeo en las tres rutas.

Errores:

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_DECISION` | `decision` falta, no es texto o no es `APPROVED` ni `REJECTED`. `details.field: "decision"` |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, o trae un campo que esta ruta no define —`status` incluido—; `details.field` marca cuál |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve |
| `403` | `FORBIDDEN` | la sesión no es de rol `CAREGIVER` ni `SENIOR` |
| `403` | `NOT_TRUSTED_CAREGIVER` | la sesión es de un familiar vinculado con `role: 'FAMILY'`: puede ver el perfil, no decidir. No se escribe nada |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado, es el de un `CAREGIVER`, o la sesión `SENIOR` no es la del perfil: **mismo status, mismo código y mismo mensaje**, sin `details` |
| `404` | `ACTIVITY_NOT_FOUND` | `:activityId` mal formado, inexistente, de otro perfil o **retirado**: mismo cuerpo en los cuatro casos |
| `409` | `ACTIVITY_ALREADY_DECIDED` | la ocurrencia ya está `APPROVED` o `REJECTED` con el **otro** signo. No se escribe nada |

## La rutina del día — HU-017

`GET /api/seniors/:id/activities?date=YYYY-MM-DD` devuelve la rutina de **un** día local: sólo las
ocurrencias `APPROVED` y no retiradas de ese día, ordenadas por hora. Cualquier relación con el perfil
puede leerla —el adulto mayor, el cuidador de confianza y cualquier otro familiar vinculado—, porque
**mirar no decide**: el `403 NOT_TRUSTED_CAREGIVER` protege el acto de aprobar o rechazar, no el de
ver. Acotar la lectura a la etiqueta de confianza le escondería la rutina a la mitad de la red de
cuidadores sin que ninguna HU lo pida.

```http
GET /api/seniors/507f1f77bcf86cd799439011/activities?date=2026-03-14
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "date": "2026-03-14",
  "activities": [
    {
      "id": "6710f2a41b2c3d4e5f607182",
      "seniorId": "507f1f77bcf86cd799439011",
      "title": "Caminata matutina",
      "scheduledAt": "2026-03-14T13:30:00.000Z",
      "timezone": "America/Bogota",
      "status": "APPROVED",
      "createdBy": "507f1f77bcf86cd799439012",
      "createdAt": "2026-11-05T20:41:00.000Z",
      "updatedAt": "2026-11-07T09:12:00.000Z",
      "approvedBy": "507f1f77bcf86cd799439011",
      "approvedAt": "2026-11-07T09:12:00.000Z"
    }
  ]
}
```

- El sobre es `{ date, activities }`: `date` es el día que **se devolvió** —el pedido o el hoy del
  perfil—, así que el cliente no tiene que adivinar qué día leyó. `activities` es siempre un arreglo;
  un día sin rutina es `200` con `[]`, no un `404`.
- `date` es opcional. Sin él la respuesta es el **hoy del perfil**, resuelto en su `timezone`: a las
  21:00 de Bogotá el día del adulto mayor no es el que dice el servidor en UTC.
- La forma es `YYYY-MM-DD` exacta y la fecha tiene que existir en el calendario (`2026-02-30` no).
  Cualquier otra cosa —`date=` vacío, un parámetro repetido, un texto con hora— es `400 INVALID_DATE`
  con `details.field: "date"`, y se juzga **antes** de la autoridad: un pedido mal formado no consulta
  la colección ni resuelve el vínculo.
- El día se convierte en el intervalo **semiabierto** `[00:00 local, 00:00 local del día siguiente)`
  con el `timezone` **del perfil** —el de la agenda de hoy, no el snapshot de cada ocurrencia—. Es la
  misma frontera de día de la edición, del retiro y de la reapertura, y semiabierta a propósito: un día
  con cambio de horario dura 23 o 25 horas, y así no se cuenta dos veces una ocurrencia del borde ni
  se pierde ninguna.
- `status: 'APPROVED'` es el filtro, no un detalle del cliente. `PENDING_APPROVAL` no está —es el
  «hasta que la acepte» del criterio— y `REJECTED` tampoco: una actividad rechazada no aparece en la
  rutina. Las retiradas por HU-016 quedan fuera por su marca (`deletedAt` ausente en la consulta).
- El orden es la hora (`scheduledAt`), no el orden de inserción, y lo sirve el índice
  `{ seniorId: 1, status: 1, scheduledAt: 1 }` del modelo.
- Cada ocurrencia se serializa con el **mismo** mapeo aditivo del resto del slice: desde HU-019 eso
  incluye `completedAt` cuando existe. Es lo que le permite a la agenda del día (HU-018) diferenciar
  **«Pendiente» de «Completada»** sin una segunda lectura y sin mirar el reloj: la ocurrencia
  confirmada viaja con su marca y la pendiente no gana la clave —ni con `null`—. `status` sigue
  diciendo si la actividad está aprobada, que no es lo mismo que haberse hecho.

Errores:

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_DATE` | `?date` no es un día de calendario `YYYY-MM-DD`: texto con otra forma, fecha inexistente, valor vacío o parámetro repetido. `details.field: "date"` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve |
| `403` | `FORBIDDEN` | la sesión no es de rol `CAREGIVER` ni `SENIOR` |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado, es el de un `CAREGIVER`, o la sesión `SENIOR` no es la del perfil: mismo cuerpo que en la creación |

## Reasignar al cuidador de confianza — HU-017

Reasignar el cuidador principal **reabre** las decisiones del perfil: toda ocurrencia no retirada
cuyo día local sea hoy o posterior vuelve a `PENDING_APPROVAL` y pierde `approvedBy` y `approvedAt`.
Lo de días anteriores no se toca —es historial— y tampoco se borra nada (el criterio dice «deja las
actividades en por aprobar, no las borra»).

La reapertura acompaña un **cambio** de designación, no un pedido idempotente: si el cuerpo pide
asignar a quien **ya** es el `OWNER`, la ruta responde el mismo `200 { primaryCaregiverId }` y no toca
ninguna ocurrencia. Sin eso, un reintento del cliente borraría las aprobaciones del día sin que nadie
haya cambiado de cuidador.

- La ruta es la de HU-011, sin cambios: `PUT /api/seniors/:id/primary-caregiver`. No hay ruta nueva en
  esta HU.
- Alcanza a lo decidido por **cualquier** aprobador, incluido el adulto mayor: un cambio de
  designación reabre la decisión para el nuevo de confianza, sin mirar quién la había dado.
- La frontera es el **día local de cada ocurrencia**, leída en el `timezone` que esa ocurrencia guardó
  al crearse —el snapshot de HU-013—, y no en la zona actual del perfil: es la misma frontera del
  retiro.
- `DELETE /api/seniors/:id/caregivers/:caregiverId` **no** reabre nada. Desvincular al de confianza
  pasa por transferir la etiqueta primero —el `OWNER` responde `409 CURRENT_OWNER` desde HU-012—, así
  que el reset ocurre en la reasignación y el `DELETE` del vínculo ya degradado no tiene nada nuevo
  que reabrir. Un disparador en la revocación sería una escritura que no cambia nada o, peor, una que
  reabriera el perfil entero al desvincular a un familiar cualquiera.
- Es una **escritura** del slice `seniors` hacia `activities`, por un puerto angosto, y no un cálculo
  al leer. El porqué está en la skill `activities-hexagonal`: recalcular al leer duplicaría la regla
  de confianza en cada lector, haría que la rutina de ayer dependa de la designación de hoy y dejaría
  el estado guardado mintiendo sobre lo que el adulto mayor aprobó.

## Lo que este contrato todavía no expone

Cada superficie salió de esta lista con su HU: repetir con HU-014, editar con HU-015, eliminar con
HU-016, y aprobar, rechazar y listar la rutina con HU-017. Sus contratos están en «Repetir una
actividad», «Editar una actividad», «Retirar una actividad», «Aprobar o rechazar una actividad» y «La
rutina del día».

Queda una sola cosa fuera, y es de pantalla y de dispositivo:

| Superficie | HU dueña |
| --- | --- |
| La agenda del día en el panel del cuidador y los recordatorios locales | HU-018 |

HU-017 entrega la **ruta** que esa pantalla va a consumir —el `GET` de la rutina— porque sin ella la
aprobación no tendría efecto observable; lo que sigue siendo de HU-018 es la pantalla, la navegación
y los recordatorios en el dispositivo, que no se programan desde el servidor. El modelo (`status`,
`timezone`, `scheduledAt`, `deletedAt`, `approvedBy`, `approvedAt`) está pensado para que esa HU entre
sin reescribir nada de lo que ya hay.

## Editar una actividad — HU-015

`PATCH /api/seniors/:id/activities/:activityId` reescribe las ocurrencias **de hoy en adelante** de
la serie a la que pertenece `:activityId`, y no toca ni un documento de un día pasado.

```http
PATCH /api/seniors/507f1f77bcf86cd799439011/activities/507f1f77bcf86cd799439022
Authorization: Bearer <jwt>
Content-Type: application/json

{ "title": "Caminata con bastón", "localDateTime": "2026-03-16T08:30" }
```

La unidad que se edita es la **serie**, no el documento: `:activityId` puede ser cualquier ocurrencia
(la de hoy, una futura o una pasada) y el efecto alcanza a todas las que todavía se pueden cambiar. El
modelo ya guarda `seriesId` y `repeat` en cada ocurrencia justamente para que esta ruta no tenga que
reconstruir la regla desde cero.

### El cuerpo es parcial

Sólo tres campos, todos opcionales, y **al menos uno**:

| Campo | Regla |
| --- | --- |
| `title` | la de HU-013: 1 a 60 puntos de código tras normalizar |
| `localDateTime` | la de HU-013: `YYYY-MM-DDTHH:mm` sin zona, resuelta contra el `timezone` del perfil |
| `repeat` | la de HU-014: `ONCE`, `DAILY` o `WEEKLY`, con fin o tope |

Un campo **ausente no se toca**: mandar sólo `title` no mueve ninguna fecha, y mandar sólo
`localDateTime` no cambia el título de nadie. Un campo que no sea uno de los tres es
`400 INVALID_BODY` con `details.field`, y un cuerpo vacío es `400 INVALID_BODY` sin `details` — un
`PATCH` que no pide nada es un error del panel, no una escritura silenciosa.

Los valores se validan **antes** de consultar la base, en este orden: título, hora de pared, regla. Un
`title` inválido responde `INVALID_TITLE` aunque el perfil no exista, igual que en el alta.

### La frontera es el día, no el instante

Una ocurrencia es **historia** cuando su fecha local —leída en el `timezone` guardado en la propia
ocurrencia, que es el snapshot de HU-013 y no se recalcula— es anterior a hoy. Las de hoy y las futuras
son editables.

El corte es el día, y no el instante, porque el criterio de la HU dice que una tarea de hoy ya marcada
como completada sigue completada después de editar. Con un corte por instante, una tarea de hoy a las
08:00 estaría vencida a las 10:00 y la edición nunca podría respetar esa marca.

Consecuencias, todas verificadas por los tests:

- El historial de días pasados no se lee para escribir, ni se cuenta, ni se reescribe (§ «Preservar el
  historial»).
- Editar el título de una serie de hace un mes **no** cambia el pasado: cambia el título de hoy en
  adelante.
- El «hoy» se calcula con el reloj del servidor leído **una sola vez** por pedido, el mismo instante
  para la frontera y para la advertencia.

### Cómo se reconcilia sin romper la identidad

La serie se re-expande desde su **primera ocurrencia** —el ancla— con la hora de pared y la regla
vigentes, o con las del cuerpo si vienen, y usando las mismas funciones de HU-014: `endsAt`,
`maxOccurrences`, los días elegidos y el hueco del cambio de horario se comportan igual que al crear.
Si el cuerpo trae `localDateTime`, el ancla se mueve a esa hora.

Después se empareja el resultado con lo que ya existe, **de hoy en adelante**:

1. primero por día local —la ocurrencia del 16 se queda con el documento del 16—;
2. lo que sobra de un lado y del otro se empareja por orden cronológico, así mover una actividad de
   martes a jueves conserva su `id`;
3. sólo cuando todavía sobran ocurrencias nuevas se **insertan**, y sólo cuando sobran documentos se
   **borran**.

Nunca se borra y se recrea: el `id` sobrevive a la edición, y con él la marca de cumplimiento de
HU-019, que cuelga del documento de la ocurrencia.

### Lo que la edición no cambia

- **`status`**, en ninguna ocurrencia: no lo crea, no lo transita y no lo devuelve a
  `PENDING_APPROVAL`. Aprobar, rechazar y sus marcas son de HU-017 («Aprobar o rechazar una
  actividad»), y la única forma de volver a «por aprobar» es reasignar al cuidador de confianza, no
  editar la serie.
- **El pasado**, ni un documento ni un campo.
- **El `timezone`** de las ocurrencias: el snapshot con el que nacieron se conserva aunque el perfil
  haya cambiado de zona, y los instantes nuevos se resuelven contra ese snapshot.
- **La marca de cumplimiento**: una ocurrencia con evidencia de cumplimiento no se borra ni cuando su
  día deja de pertenecer a la serie; se conserva como historia. Hoy ningún documento la tiene —el campo
  es de HU-019—, así que el filtro no descarta nada; queda escrito para que HU-019 lo herede sin tocar
  este código.

Las ocurrencias **nuevas** nacen con la fábrica de HU-013, es decir `PENDING_APPROVAL`: la edición no
tiene parámetro para pedir otro estado. HU-017 ya decidió la pregunta que esta nota dejaba abierta, y
la decisión es que **no hereda**: la ocurrencia que la edición inserta nace por aprobar aunque sus
vecinas de serie estén `APPROVED`, porque cada decisión es de su ocurrencia (es la misma regla del
`PUT …/approval`) y heredarla escribiría una aprobación que nadie dio sobre un día que el adulto mayor
todavía no vio. Editar tampoco reabre lo ya decidido: esta ruta no escribe `status`, `approvedBy` ni
`approvedAt` en ninguna ocurrencia existente.

### Pasar a una sola vez, y volver a una serie

- `repeat: { "type": "ONCE" }` deja **una** ocurrencia —la primera editable— y borra el resto de las
  editables. La conservada pierde `seriesId` y `repeat`: vuelve a tener la forma exacta de un documento
  de HU-013.
- De `ONCE` a `DAILY` o `WEEKLY`, todas las ocurrencias de la serie comparten un `seriesId` **nuevo**.
  El JSON no expone ninguno de los dos campos, igual que en HU-014.

Una serie que ya es **toda** historia no se edita: no hay ocurrencia de hoy en adelante que
actualizar, y cambiarla exigiría reescribir el pasado. La respuesta es `409 ACTIVITY_EDIT_CLOSED` y no
se escribe nada. Si lo que se quiere es una ocurrencia futura, el cuerpo tiene que traer también
`localDateTime`.

### La respuesta

`200` con el mismo sobre de la serie:

```json
{
  "activity": { "id": "…", "scheduledAt": "2026-03-16T13:30:00.000Z", "…": "…" },
  "occurrences": [ { "id": "…" }, { "id": "…" } ],
  "warnings": []
}
```

- `occurrences` son las ocurrencias **de hoy en adelante** después de la edición, en orden
  cronológico, serializadas con los mismos nueve campos de HU-013. Las de días pasados no viajan en la
  respuesta: el cliente ya las tiene y el contrato dice que no cambian.
- `activity` es `occurrences[0]`.
- `warnings` es siempre un arreglo y puede traer los dos códigos de siempre: `SCHEDULED_IN_PAST` si la
  primera ocurrencia editable es anterior al reloj, `OCCURRENCE_SKIPPED` si la re-expansión omitió un
  día sin hora de pared en la zona.

### Errores propios de la edición

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, no trae ninguno de los tres campos o trae uno que la ruta no define (`details.field`) |
| `400` | `INVALID_TITLE` | `title` viene y no cumple la regla de HU-013. `details.field: "title"` |
| `400` | `INVALID_SCHEDULED_AT` | `localDateTime` viene y no cumple la regla de HU-013. `details.field: "localDateTime"` |
| `400` | `INVALID_REPEAT` | `repeat` viene y no cumple la regla de HU-014. `details.field: "repeat"` |
| `404` | `SENIOR_NOT_FOUND` | el perfil no existe, es ajeno, está mal formado o no es de rol `SENIOR`; mismo cuerpo serializado que en HU-013 |
| `404` | `ACTIVITY_NOT_FOUND` | `:activityId` mal formado, inexistente, de otro perfil o de un perfil al que la sesión no está vinculada: mismo cuerpo en los cuatro casos |
| `409` | `ACTIVITY_EDIT_CLOSED` | después de re-expandir no queda ninguna ocurrencia de hoy en adelante |

## Retirar una actividad — HU-016

`DELETE /api/seniors/:id/activities/:activityId` retira la serie a la que pertenece `:activityId` de
la rutina **sin destruir ningún documento**. Los mismos dos guards de la creación y la edición
(`requireSession` y `requireCaregiver`) y el vínculo `ACTIVE` que resuelve el caso de uso.

```http
DELETE /api/seniors/507f1f77bcf86cd799439011/activities/507f1f77bcf86cd799439022
Authorization: Bearer <jwt>
```

La unidad que se retira es la **serie**, no el documento: `:activityId` puede ser cualquier ocurrencia
—la de hoy, una futura o una pasada— y el efecto alcanza a todas las que todavía se pueden retirar. No
hay cuerpo: el autor del retiro es la sesión, nunca el cuerpo del pedido.

### El retiro es suave

Cada ocurrencia retirada gana dos marcas y nada más:

| Campo | Origen | Significado |
| --- | --- | --- |
| `deletedAt` | el servidor, leído **una sola vez** por pedido | cuándo salió de la rutina |
| `deletedBy` | la sesión | quién la retiró |

**Ningún documento se destruye** y `status` **no se toca**: aprobar y rechazar son de HU-017. Es la
única forma de que «conserva los registros históricos pasados para auditoría» se cumpla sin depender de
copias, y la razón por la que HU-019 y HU-022 pueden leer ese pasado sin pedir un respaldo. Las dos
marcas son opcionales y sin `default` para que un documento anterior a esta HU se lea como «vivo», sin
migración ni backfill.

### La frontera es el día, no el instante

Se retiran las ocurrencias cuya **fecha local** —leída en el `timezone` guardado en la ocurrencia, el
snapshot de HU-013, y no en la zona actual del perfil— es **hoy o posterior**. Las de días anteriores
no se tocan: son el historial que la HU pide conservar.

Es exactamente la misma frontera de la edición (§ «La frontera es el día, no el instante», en HU-015), y por la
misma razón: el día es la unidad en que el adulto mayor vive la rutina. Tener dos definiciones de
«presente» en el mismo slice es la clase de divergencia que nadie revisa hasta que un test falla por un
día. Consecuencia, también la misma que en la edición: una ocurrencia de hoy ya cumplida sale de la
rutina y su documento queda con sus marcas, así que el historial de hoy no se pierde.

### `204` sin cuerpo, y el reintento es otro `204`

La respuesta es `204` **sin cuerpo**: no hay recurso que devolver, porque para la API la actividad dejó
de existir. Reintentar el mismo pedido es otro `204` **sin efectos nuevos**: `deletedAt` y `deletedBy`
se escriben una sola vez, y el segundo pedido no los mueve ni con otro reloj ni con otra sesión.

Es el precedente del slice `seniors`, no una excepción nueva: desde HU-012, reintentar sobre lo ya
revocado es otro `204`. Un `409` acá obligaría al panel a tratar el reintento como un error cuando el
estado ya es el que pidió.

### Lo retirado no vuelve

- Una actividad retirada **ya no se edita**: `PATCH` sobre ella responde el mismo
  `404 ACTIVITY_NOT_FOUND` de la tabla de abajo, porque para la API no existe. Es la única línea de
  HU-015 que esta HU cambia.
- La **lectura de la serie no filtra** las ocurrencias retiradas, y es a propósito: el plan de la
  edición tiene que ver que la serie se retiró para negarse, y quien filtra es la rutina del día
  (HU-017, «La rutina del día»). La pantalla que la consume es de HU-018.
- Una serie con ocurrencias retiradas **no se edita**: `404 ACTIVITY_NOT_FOUND`, venga el `PATCH` de
  la ocurrencia que venga. Si no, editar una ocurrencia pasada que el retiro dejó viva re-expandiría
  la serie e insertaría ocurrencias nuevas: la actividad retirada reaparecería.

### La confirmación es del panel

«Solicita confirmación antes de eliminar» es un criterio de **pantalla**: el panel confirma antes de
mandar el pedido. **El servidor no tiene token de confirmación** y no lo va a inventar en esta HU —no
hay cliente React Native todavía—. Queda escrito para que la pantalla no lo olvide, y para que un
`DELETE` a mano no se lea como un descuido de la API.

### Qué NO cambia

- Los **recordatorios locales** son de HU-018 y viven en el dispositivo. El servidor cumple su parte
  garantizando que ninguna ocurrencia de hoy en adelante quede visible para el cliente: retirar no
  programa ni cancela nada, sólo saca la ocurrencia de las lecturas de la rutina.
- **`status`** no se toca: retirar no aprueba, no rechaza y no reabre. Las transiciones las escribe
  el `PUT …/approval` de HU-017 y la vuelta a «por aprobar» la dispara la reasignación del cuidador de
  confianza; el retiro no participa de ninguna de las dos.
- El **`timezone`** ni los instantes de las ocurrencias retiradas: son el snapshot con el que nacieron
  y el retiro no los reinterpreta.
- El **pasado**, ni un documento ni un campo.

### Errores propios del retiro

No agrega códigos: reusa los dos del slice.

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `404` | `SENIOR_NOT_FOUND` | el perfil no existe, es ajeno, está mal formado o no es de rol `SENIOR`; mismo cuerpo serializado que en HU-013 |
| `404` | `ACTIVITY_NOT_FOUND` | `:activityId` mal formado, inexistente, de otro perfil o de un perfil al que la sesión no está vinculada: mismo cuerpo en los cuatro casos |

### Dos clases de baja

El slice tiene dos maneras de sacar filas y no se confunden: el **retiro** de esta HU, que marca y
conserva porque el registro fue verdad y es historial, y el **borrado en duro** del excedente al editar
una serie (HU-015), que elimina la ocurrencia que deja de pertenecer al plan porque esa ocurrencia
nunca ocurrió. La decisión se escribe en la HU, no se improvisa por tabla; la regla vive en la skill
`soft-delete`.

## Confirmar una actividad cumplida — HU-019

`PUT` y `DELETE /api/seniors/:id/activities/:activityId/completion` escriben y borran la **marca de
cumplimiento** (`completedAt`) de **una** ocurrencia. `PUT` confirma, `DELETE` deshace; las dos son
idempotentes sobre el sub-recurso «marca de cumplimiento», igual que `PUT …/approval` lo es sobre la
decisión.

```http
PUT /api/seniors/507f1f77bcf86cd799439011/activities/6710f2a41b2c3d4e5f607182/completion
Authorization: Bearer <jwt>
Content-Type: application/json

{}
```

```http
200 OK

{
  "activity": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "title": "Caminata matutina",
    "scheduledAt": "2026-03-14T13:30:00.000Z",
    "timezone": "America/Bogota",
    "status": "APPROVED",
    "createdBy": "507f1f77bcf86cd799439012",
    "createdAt": "2026-11-05T20:41:00.000Z",
    "updatedAt": "2026-03-14T13:32:07.000Z",
    "approvedBy": "507f1f77bcf86cd799439011",
    "approvedAt": "2026-11-07T09:12:00.000Z",
    "completedAt": "2026-03-14T13:32:07.000Z"
  }
}
```

Con la excepción offline (HU-029), el toque que la cola sincroniza manda su hora:

```http
PUT /api/seniors/507f1f77bcf86cd799439011/activities/6710f2a41b2c3d4e5f607182/completion
Authorization: Bearer <jwt>
Content-Type: application/json

{ "completedAt": "2026-03-15T03:00:00.000Z" }
```

El `200` devuelve la ocurrencia con `completedAt` = el instante del toque (22:00 del sábado 14 en
Bogotá) y `updatedAt` sellado con el reloj del servidor de la sincronización.

El sobre es `{ "activity": … }` en las **dos** respuestas, incluido el `DELETE`: el recurso no sale de
la API —sigue en la rutina— y el cliente necesita la verdad del servidor después de deshacer. Es la
diferencia con el `204` del retiro (HU-016), donde el recurso sí deja de ser visible.

### La marca la pone el servidor — y, desde HU-029, el toque offline puede traer su hora

El cuerpo de `PUT` está **vacío** (`{}` o sin cuerpo), o trae **sólo** `completedAt`: la segunda
excepción declarada del repo (hermana de `activatedAt` del SOS, HU-024). La excepción existe para la
**confirmación offline** (HU-029): una marca hecha sin red no puede sellarse con la hora de la
sincronización — el criterio del backlog pide «transmite la hora real en que se tocó el botón, no la
de sincronización». Cualquier OTRO campo es `400 INVALID_BODY` con `details.field`.

Sin `completedAt`, el reloj del servidor fija la marca: el reloj se lee **una sola vez** por pedido y
ese mismo instante sella `completedAt` y `updatedAt` —nunca `timestamps` de Mongoose—, igual que el
resto del slice.

Con `completedAt`, el instante del toque es el que viaja y el que se escribe:

- **FORMA** (se juzga ANTES de la autoridad, como en el SOS): instante ISO-8601 con zona (`Z` u
  offset `±HH:mm`), con fecha y hora que existan en el calendario — el parser de JS hace rodar los
  componentes que no existen, así que el calendario se valida componente por componente. Es la misma
  regla compartida del repo (`isActivationInstant`, `backend/src/shared/domain/geoPoint.ts`).
- **VENTANA** (se juzga DESPUÉS de la única lectura del reloj, porque depende de él): no más de **60
  segundos** en el futuro ni más de **24 horas** en el pasado, bordes **inclusivos** — los mismos
  valores y la misma razón que la ventana del SOS: una cola offline.
- Forma y ventana comparten UN solo código: `400 INVALID_COMPLETED_AT` con
  `details.field: "completedAt"`. Un `completedAt` que no sea texto con forma de instante también es
  ese código. Un pedido mal formado no consulta la base ni la relación: un perfil ajeno responde el
  `400`, no el `404`.
- La marca se escribe con el instante del toque y `updatedAt` sigue sellando el **reloj del
  servidor**: cuándo se hizo la actividad es del adulto mayor, cuándo llegó la evidencia es historia
  del servidor.
- **La frontera de día se juzga con el DÍA DEL TOQUE**, no con el de la sincronización: si el adulto
  marcó el sábado 22:00 y la cola sincronizó a la 01:00 del domingo, la ocurrencia del sábado se
  confirma con la hora del toque. Sin instante del cliente, la frontera sigue siendo la del reloj del
  pedido, como siempre. El instante del toque no relaja la frontera: un toque de ayer sobre la
  ocurrencia de hoy sigue siendo `409 ACTIVITY_DAY_CLOSED`, aunque esté dentro de la ventana.
- El **deshacer** (`DELETE`) no define campos y el instante no lo toca: juzga el día con el reloj del
  pedido, como siempre.

«Registra la marca de tiempo exacta del toque» se cumple entonces del lado del servidor para el
pedido en línea (hora de llegada) y del lado del cliente para la cola offline (su instante validado).
El cliente, mientras tanto, pinta «Completada» al instante y no espera la respuesta.

### Deshacer es una escritura, no una ventana

`DELETE` de la misma ruta **borra** la marca: `$unset`, la clave deja de existir y la ocurrencia vuelve
a tener la forma de una que nunca se confirmó —no queda en `null`—. Sella `updatedAt` y no toca
`status` ni `approvedBy`/`approvedAt`: deshacer deshace el hecho, no la decisión.

La ventana de 10 segundos del «Deshacer» es **política del cliente** y el servidor no la valida. El
motivo es doble: el contrato no puede depender de un reloj de interfaz, y una ventana de servidor de
10 s convertiría un reintento de red en un error visible. Lo que el servidor sí acota es el **día**
(siguiente sección).

### La frontera es el día local, y sólo el de hoy

Se confirma y se deshace únicamente la ocurrencia cuyo **día local** —`scheduledAt` leído en el
`timezone` que la ocurrencia guardó al crearse— coincide con el día local de `now` en esa misma zona.
Un día anterior responde `409 ACTIVITY_DAY_CLOSED` sin escribir, y el borde cuenta: a las 23:59:59 del
adulto mayor la ocurrencia de su día todavía se confirma, y a las 00:00:01 ya no. Con instante del
toque (HU-029), el día se juzga con el día DEL TOQUE en esa misma zona — el adulto estuvo ahí
mientras el día estaba abierto.

Es la misma frontera que ya usan la edición (HU-015), el retiro (HU-016), la reapertura (HU-017) y la
rutina, resuelta con la **misma** función `todayInZone`: una sola definición de «hoy» en todo el
slice. El pasado es el historial que el retiro suave protege, y reescribirlo dejaría a HU-020
(«Vencida» a los 30 minutos) sin forma de clasificar lo viejo.

### Sólo lo aprobado se confirma

`PENDING_APPROVAL` y `REJECTED` responden `409 ACTIVITY_NOT_APPROVED` y no escriben. La rutina sólo
sirve `APPROVED`, así que el cliente no puede tocar lo que no vio; y confirmar lo rechazado
contradiría la auditoría de la decisión (HU-017). Aprobar sigue siendo lo único que transita `status`:
la confirmación no lo toca en ningún sentido.

El orden de los rechazos es parte del contrato: primero lo **retirado** (`404`, para la API ya no
existe), después el **estado** (es una propiedad del registro, y el cliente merece el código que puede
corregir), después lo **idempotente** (si la marca ya está como el pedido la quiere no hay nada que
escribir) y al final el **día**, que es la frontera de lo que sí se escribe y lo único que depende del
reloj.

### Idempotencia, y el `null` que no es un conflicto

- **Confirmar lo confirmado**: `200` con el `completedAt` que ya estaba. Sin segunda escritura y sin
  mover el instante del primer toque: la marca es evidencia, igual que la decisión de HU-017.
- **Deshacer lo no confirmado**: `200` con la ocurrencia sin marca, también sin escribir.
- Las dos respuestas idempotentes **no las alcanza la frontera de día**: si la marca ya está como el
  pedido la quiere no hay escritura que cerrar, así que un reintento de red que cruza la medianoche
  del adulto mayor sigue respondiendo `200` por lo que ya estaba. El `409 ACTIVITY_DAY_CLOSED` es
  para lo que sí trae una escritura (confirmar lo no confirmado, deshacer lo confirmado).
- **Carrera**: la escritura es una sola y condicional (`status: 'APPROVED'`, `deletedAt` ausente y la
  marca en el estado que la dirección pide). Si el filtro no matchea, el caso de uso **vuelve a leer**
  y responde por lo que ganó: `200` con el ganador si ganó la misma dirección, `404
  ACTIVITY_NOT_FOUND` si la retiraron, `409 ACTIVITY_NOT_APPROVED` si dejó de estar aprobada y `409
  ACTIVITY_DAY_CLOSED` si el día cerró. Un `null` de la escritura condicional **no** se traduce en
  conflicto: es el defecto que encontró la revisión de HU-017 y que acá se evita con la misma
  estructura.
- Si la marca cambió de signo **dos** veces entre la lectura y la escritura — el único desenlace que
  no está en la lista — la respuesta es `409 ACTIVITY_COMPLETION_CONFLICT` y el cliente repite: las
  dos operaciones son idempotentes.

### Quién confirma

Los mismos dos actores de la decisión, con el mismo puerto angosto (`SeniorActorPort`): **el adulto
mayor**, con su sesión, sobre su propio perfil, o **el cuidador de confianza** (`role: 'OWNER'` en
`seniorlinks`). Un familiar vinculado sin la etiqueta recibe `403 NOT_TRUSTED_CAREGIVER` —no `404`:
quien pide ya sabe que el perfil existe—, y un perfil ajeno, inexistente o mal formado sigue siendo el
`404 SENIOR_NOT_FOUND` de siempre. Una ocurrencia inexistente, mal formada, de otro perfil o retirada
es el mismo `404 ACTIVITY_NOT_FOUND` byte a byte que el de la edición.

Los guards de las dos rutas son `requireSession` + `requireActivityActor`: los dos roles reales, y la
autorización fina en el caso de uso.

### La serialización sigue siendo aditiva

Una ocurrencia sin confirmar serializa exactamente los campos que ya tenía —nueve si está por aprobar,
once si está decidida—. Confirmada **suma** uno: `completedAt`. Deshacer lo quita del documento, así
que la ocurrencia vuelve a la forma anterior sin ninguna clave con `null`.

Errores:

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_BODY` | el cuerpo de `PUT` trae un campo que la ruta no define —`status` y cualquier otro—; `details.field` marca cuál |
| `400` | `INVALID_COMPLETED_AT` | el `completedAt` opcional del toque offline (HU-029) no valida: no es texto con forma de instante ISO-8601 con zona, su fecha u hora no existe en el calendario, o está fuera de la ventana — no más de 60 s en el futuro ni más de 24 h en el pasado, bordes inclusivos —. UN solo código para forma y ventana, como `INVALID_ACTIVATED_AT` del SOS. `details.field: "completedAt"`. La forma se juzga antes de la autoridad — un perfil ajeno responde este `400`, no el `404` — y la ventana después de la única lectura del reloj |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve |
| `403` | `FORBIDDEN` | la sesión no es de rol `CAREGIVER` ni `SENIOR` |
| `403` | `NOT_TRUSTED_CAREGIVER` | el familiar está vinculado pero no es el cuidador de confianza. No se escribe nada |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado, es el de un `CAREGIVER`, o la sesión `SENIOR` no es la del perfil: mismo cuerpo en todos los casos |
| `404` | `ACTIVITY_NOT_FOUND` | `:activityId` mal formado, inexistente, de otro perfil o **retirado**: mismo cuerpo en los cuatro casos |
| `409` | `ACTIVITY_NOT_APPROVED` | la ocurrencia está `PENDING_APPROVAL` o `REJECTED`. No se escribe nada |
| `409` | `ACTIVITY_DAY_CLOSED` | la ocurrencia no es del día local de hoy en su propia zona. No se escribe nada |
| `409` | `ACTIVITY_COMPLETION_CONFLICT` | la marca cambió de signo dos veces entre la lectura y la escritura; se responde honesto y el cliente repite |

### Lo que la confirmación no cambia

- `status`, `approvedBy` ni `approvedAt`: confirmar no aprueba ni desaprueba.
- Ninguna otra ocurrencia de la serie, ni `deletedAt`, ni el título.
- La **reapertura** por cambio de cuidador de confianza (HU-017) devuelve `status` a
  `PENDING_APPROVAL` y **conserva** `completedAt`: lo que se reabre es la decisión, no el hecho de que
  la actividad se hizo.
- Límite declarado: la **edición de la serie** todavía reprograma una ocurrencia confirmada de hoy y
  conserva su `completedAt`. Es el advisory abierto de HU-016 —el guardián del borrado no cubre las
  actualizaciones—, no un defecto de esta HU. Lo que sí cambia desde acá es el **borrado**: el filtro
  `completedAt: { $exists: false }` de `applySeriesEdit` existía desde HU-016 y hasta hoy no
  descartaba nada porque el campo no existía; desde esta HU descarta, y una ocurrencia confirmada deja
  de poder borrarse al editar su serie.

## Alertar la omisión de una actividad — HU-020

`GET /api/seniors/:id/omissions?date=YYYY-MM-DD` devuelve el conjunto de actividades **omitidas** de
un día local: las que pasaron más de 30 minutos — la ventana de gracia del criterio — sin que nadie
las confirmara. Es la fuente que el panel del familiar consume para avisar, y de lo único que
responde el servidor en esta HU: **no emite** push ni abre socket (ver los límites D1-D4, al final).
Ruta propia y no un parámetro de la rutina: la agenda del adulto mayor y la alerta del familiar son
dos lecturas con propósitos distintos, y mezclarlas obligaría a la app del adulto a entender el
concepto de omisión.

```http
GET /api/seniors/507f1f77bcf86cd799439011/omissions?date=2026-03-14
Authorization: Bearer <jwt>
```

```http
200 OK

{
  "date": "2026-03-14",
  "graceMinutes": 30,
  "omissions": [
    {
      "id": "6710f2a41b2c3d4e5f607182",
      "seniorId": "507f1f77bcf86cd799439011",
      "title": "Desayuno",
      "scheduledAt": "2026-03-14T13:30:00.000Z",
      "timezone": "America/Bogota",
      "status": "APPROVED",
      "createdBy": "507f1f77bcf86cd799439012",
      "createdAt": "2026-11-05T20:41:00.000Z",
      "updatedAt": "2026-11-07T09:12:00.000Z",
      "approvedBy": "507f1f77bcf86cd799439011",
      "approvedAt": "2026-11-07T09:12:00.000Z"
    }
  ]
}
```

- El sobre es `{ date, graceMinutes, omissions }`. `date` es el día que **se leyó** — el pedido o el
  hoy del perfil —, como en la rutina. `graceMinutes` sale de la constante del dominio (`30`): es la
  regla del servidor, y el cliente la muestra en vez de repetir el número.
- `omissions` es siempre un arreglo. Cada elemento se serializa con el **mismo mapeo** del slice
  (`toActivityResponse`): los nueve campos de HU-013 más `approvedBy` y `approvedAt` cuando existen
  (HU-017), y `completedAt` cuando existe (HU-019) — que en el conjunto no ocurre, porque una
  confirmada deja de estar omitida.
- Los guards son los mismos de la rutina (`requireSession` + `requireActivityActor`) y la
  autorización fina la resuelve el mismo `SeniorActorPort`: leen el adulto mayor, el cuidador de
  confianza y **cualquier** familiar vinculado, porque mirar no decide (S6) — la omisión es
  información para toda la red de cuidadores. Un perfil ajeno, inexistente o mal formado es el mismo
  `404 SENIOR_NOT_FOUND` uniforme.

### La regla es un plazo, y se deriva al leer

Una ocurrencia está omitida si y sólo si: (a) pertenece al día local pedido, (b) está `APPROVED`,
(c) no está retirada, (d) no tiene `completedAt` y (e) `now - scheduledAt >= 30 minutos`. El borde es
**inclusivo**: a los 30 minutos exactos ya venció.

El cálculo del instante es **aritmética de milisegundos** sobre `scheduledAt` — un plazo —, no una
hora de pared: la zona ya se usó al agendar (HU-013) y al resolver el día, y no se usa de nuevo. Con
secuencia: a las 08:30 de pared, una ocurrencia sin confirmar a las 08:59 de pared sigue **Pendiente**
y a las 09:00 exactas ya es **Vencida**.

Y el estado de la agenda — Pendiente / Completada / Vencida — **no se guarda**: es una función pura de
`scheduledAt`, `completedAt` y del reloj del servidor, evaluada en la misma lectura. No hay barrido,
no hay cron, no hay escritura periódica (D1) y no se agrega un campo de estado al documento ni al
JSON de la ocurrencia — los contratos pineados de HU-013/017/019 no cambian ni un byte. El motivo: un
campo guardado que depende del reloj obliga a un escritor periódico y a decidir qué pasa si el
proceso se cae; derivarlo al leer no tiene ese estado intermedio. Consecuencia asumida: si el reloj
del servidor va mal, la clasificación va mal — la misma dependencia que ya tienen la frontera de día
y la ventana de la rutina.

### Un aviso por actividad: unicidad por construcción

El conjunto se **deriva del día** y no se acumula: cada ocurrencia aparece **una sola vez**, siempre
la misma, y no hay nada que deduplicar ni contador que se pueda desincronizar. Repetir la lectura
devuelve exactamente el mismo conjunto — no un «segundo aviso» y no una lista creciente. Por eso el
servidor no guarda ninguna marca de «ya avisado» (D1) y la emisión real del aviso queda para la
entrega de alertas: lo que esta HU garantiza es una fuente **única por día, estable y anulable**
(D3).

### La confirmación tardía anula el aviso — sin endpoint de cancelación

Sólo hay una forma de sacar una ocurrencia del conjunto: **confirmarla**. Al escribirse
`completedAt` (HU-019, que acepta deshacer y confirmar dentro del día local), la ocurrencia deja de
cumplir la condición (d) y desaparece de la siguiente lectura — la cancelación es el mismo hecho que
la confirmación, no un `DELETE` de un aviso. Una confirmación de un día anterior sigue rechazándose
con el `409 ACTIVITY_DAY_CLOSED` de HU-019, así que el conjunto de un día pasado es estable para
siempre — lo que HU-022 va a poder leer sin re-derivar nada.

### El día es el mismo de la rutina

- `date` es opcional y con la forma exacta `YYYY-MM-DD`; sin él es el **hoy del perfil**, resuelto
  con `todayInZone` sobre su `timezone` (S7). Inválida es `400 INVALID_DATE` con
  `details.field: "date"`, juzgada **antes** de la autoridad — ni consulta la colección ni resuelve
  el vínculo, igual que en la rutina.
- El intervalo es el `dayWindow` semiabierto de siempre `[00:00 local, 00:00 local del día
  siguiente)`, con el `timezone` del **perfil**: una sola definición de «un día» en todo el slice.
  La lectura es la MISMA consulta del repositorio (`listRoutine`, con su índice
  `{ seniorId: 1, status: 1, scheduledAt: 1 }`); la omisión se planifica después, sobre lo leído.
- El reloj se lee **una sola vez por pedido** y el mismo instante resuelve el hoy del perfil (cuando
  no llegó `date`) y el plazo (e). Un pedido no puede clasificar con dos relojes.

Errores (no hay códigos nuevos): la ruta reusa los de la rutina, misma forma y mismo cuerpo.

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_DATE` | `?date` no es un día de calendario `YYYY-MM-DD`: texto con otra forma, con hora, fecha inexistente, valor vacío o parámetro repetido. `details.field: "date"` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve |
| `403` | `FORBIDDEN` | la sesión no es de rol `CAREGIVER` ni `SENIOR` |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado, es el de un `CAREGIVER`, o la sesión `SENIOR` no es la del perfil: mismo cuerpo que en la creación |

Un día **sin omisiones** es `200` con `omissions: []`, nunca un `404`: un día en que todo se cumplió
es un buen día, no un error (S8).

### Límites declarados de la alerta (no se pagan en esta HU)

- **D1** — no hay barrido, cron ni escritura periódica: se decidió derivar (S1), y por eso tampoco
  existe una marca de «ya avisado».
- **D2** — no se agrega Socket.IO ni ninguna dependencia nueva: el backend hoy no tiene realtime y
  el front se está construyendo en paralelo; un canal nuevo acá cambiaría el contrato del panel por
  detrás.
- **D3** — el **envío** del aviso (push/FCM y su centro de alertas) llega con la entrega de alertas:
  consume esta fuente, no la duplica.
- **D4** — «el panel se actualiza en menos de 10 segundos» lo cumple el cliente al consultar esta
  ruta (o al recibir el evento de la entrega de alertas); fingir un push acá sería prometer un canal
  que no existe.

## Persistencia

- Colección `activities`, modelo `backend/src/shared/models/Activity.ts`.
- Índices `{ seniorId: 1, scheduledAt: 1 }` —el listado por perfil y el aislamiento de la serie— y,
  desde HU-017, `{ seniorId: 1, status: 1, scheduledAt: 1 }`: la consulta de la rutina filtra perfil y
  estado (`APPROVED`) y acota por hora, así que el índice por perfil solo la dejaría leer todas las
  ocurrencias para descartar la mayoría.
- La actividad guarda `timezone` y **no** recalcula la zona del perfil: una actividad creada en
  `America/Bogota` sigue diciendo `America/Bogota` aunque el perfil se mueva, porque ese es el valor
  con el que se resolvió su `scheduledAt`.
- El retiro (HU-016) agrega `deletedAt` y `deletedBy` opcionales, sin `default`: un documento que no
  los tiene está en la rutina. Quien lea la rutina o el historial filtra por la **ausencia** de
  `deletedAt` —`null` o `{ $exists: false }` matchean también los documentos anteriores a HU-016, y la
  rutina consulta la segunda forma—; filtrar `{ $ne: null }` los dejaría fuera.
- La decisión (HU-017) agrega `approvedBy` y `approvedAt` opcionales, también sin `default` y por la
  misma razón: una ocurrencia por aprobar no tiene decisión que registrar, y ningún documento
  anterior necesita migración ni backfill. `status` sigue siendo la fuente de verdad del estado; los
  dos campos son su auditoría.
- La marca de cumplimiento (HU-019) agrega `completedAt` opcional, sin `default` y con el mismo
  criterio: deshacer la **borra** con `$unset`, así que «sin confirmar» es la ausencia de la clave y no
  un `null`. Ningún documento anterior necesita migración, y la escritura es condicional a que la
  clave esté ausente o presente según la dirección, que es lo que hace idempotentes a las dos
  operaciones.
- Crear una actividad no escribe `linkStatus`, no toca `seniorlinks`, no toca el consentimiento del
  titular ni la ficha médica. Un perfil `PENDING` puede tener actividades esperando: el criterio pide
  que el familiar sea dueño del perfil, no que el teléfono ya esté vinculado.
