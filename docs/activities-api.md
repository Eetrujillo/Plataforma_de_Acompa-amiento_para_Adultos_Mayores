# Activities API — contrato del módulo de actividades

Una actividad es lo que el familiar agenda para el adulto mayor: un título y un momento. Este
documento cubre la creación (HU-013), su repetición (HU-014), su edición (HU-015) y su retiro
(HU-016). Aprobar y listar la rutina son HUs distintas y no tienen contrato acá todavía (ver «Lo que
este contrato todavía no expone»).

Todas las rutas exigen `Authorization: Bearer <jwt>` de un usuario con rol `CAREGIVER`. Sin token:
`401 UNAUTHORIZED`. Con sesión de otro rol: `403 FORBIDDEN`. El guard de rol es
`requireRole('CAREGIVER')` (`backend/src/shared/middlewares/requireRole.ts`) y va siempre después del
guard de sesión.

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
`docs/seniors-api.md` a propósito: `warnings` habla del pedido, no del recurso. Una lista futura será
`{ activities: [] }`.

No se emite header `Location`: apuntaría a una ruta de lectura que pertenece a HU-018, y este repo ya
tuvo un documento de estado afirmando que faltaba un endpoint cuando la ruta existía. Acá no se
declara una ruta que no está.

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
  sigue el camino de aprobación de HU-017.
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
  menos es un lugar menos donde divergir. Leer la serie es de HU-018.
- Cada ocurrencia conserva la **hora de pared** de `localDateTime` —`08:30` en el ejemplo— y su
  instante UTC se resuelve contra el `timezone` del perfil día por día, nunca sumando 24 horas: un
  `DAILY` que cruza un cambio de horario mueve el instante y deja la hora de pared igual. La regla de
  la zona es la de la skill `activities-hexagonal` §2.
- Toda ocurrencia nace en el mismo estado que una actividad de una sola vez («El estado de la
  actividad»): la repetición no adelanta nada de HU-017.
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

`status` es una enumeración cerrada de tres valores:

- `PENDING_APPROVAL` — «por aprobar». Es el estado en que **toda** actividad nace en HU-013.
- `APPROVED` — la actividad fue aceptada. HU-013 no lo escribe nunca.
- `REJECTED` — la actividad fue rechazada. HU-013 no lo escribe nunca.

HU-013 escribe **sólo** `PENDING_APPROVAL`, siempre, y el cuerpo del pedido no tiene ningún campo que
permita pedir otro estado: pedirlo es `400 INVALID_BODY`. Las transiciones, quién puede aprobar
—el adulto mayor o el cuidador de confianza—, el rechazo y el registro de quién aprobó y cuándo
(`approvedBy`, `approvedAt`) son de HU-017 y no existen todavía en el modelo.

Ninguna ruta enumera actividades en esta HU, así que el criterio «no aparece en la rutina del adulto
mayor hasta la aprobación» se cumple por construcción. Cuando HU-018 construya la rutina tendrá que
filtrar `status: 'APPROVED'`; queda escrito acá para que no se invente después como si fuera un campo
más.

## Lo que este contrato todavía no expone

No hay `GET` ni ruta de listado de actividades, y no es un olvido. Repetir salió de esta lista con
HU-014, editar con HU-015 y eliminar con HU-016: sus contratos están en «Repetir una actividad»,
«Editar una actividad» y «Retirar una actividad».

| Superficie | HU dueña |
| --- | --- |
| Listar la rutina del día | HU-018 |
| Aprobar, rechazar y designar al cuidador de confianza | HU-017 |
| Recordatorios locales en el dispositivo | HU-018 |

Agregar cualquiera de las tres acá adelanta decisiones que esas HUs tienen que tomar con su criterio
delante, y el modelo (`status`, `timezone`, `scheduledAt`, `deletedAt`) está pensado para que las tres
entren sin reescribir lo que HU-013 creó.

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
  `PENDING_APPROVAL`. Aprobar, rechazar y sus marcas son de HU-017.
- **El pasado**, ni un documento ni un campo.
- **El `timezone`** de las ocurrencias: el snapshot con el que nacieron se conserva aunque el perfil
  haya cambiado de zona, y los instantes nuevos se resuelven contra ese snapshot.
- **La marca de cumplimiento**: una ocurrencia con evidencia de cumplimiento no se borra ni cuando su
  día deja de pertenecer a la serie; se conserva como historia. Hoy ningún documento la tiene —el campo
  es de HU-019—, así que el filtro no descarta nada; queda escrito para que HU-019 lo herede sin tocar
  este código.

Las ocurrencias **nuevas** nacen con la fábrica de HU-013, es decir `PENDING_APPROVAL`: la edición no
tiene parámetro para pedir otro estado. Cuando HU-017 gobierne la aprobación, su regla decide si una
ocurrencia nueva hereda el estado de la serie.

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
  edición tiene que ver que la serie se retiró para negarse, y quien filtra es quien arma la rutina
  del día (HU-018).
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
- **`status`** no se toca, y las transiciones siguen siendo de HU-017.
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

## Persistencia

- Colección `activities`, modelo `backend/src/shared/models/Activity.ts`.
- Índice `{ seniorId: 1, scheduledAt: 1 }`: es la consulta que la rutina de HU-018 va a hacer (las
  actividades de un perfil, ordenadas por hora).
- La actividad guarda `timezone` y **no** recalcula la zona del perfil: una actividad creada en
  `America/Bogota` sigue diciendo `America/Bogota` aunque el perfil se mueva, porque ese es el valor
  con el que se resolvió su `scheduledAt`.
- El retiro (HU-016) agrega `deletedAt` y `deletedBy` opcionales, sin `default`: un documento que no
  los tiene está en la rutina. Quien lea la rutina o el historial filtra `deletedAt: null`, que en
  Mongo también matchea los documentos anteriores a la HU; filtrar `{ $ne: null }` los dejaría fuera.
- Crear una actividad no escribe `linkStatus`, no toca `seniorlinks`, no toca el consentimiento del
  titular ni la ficha médica. Un perfil `PENDING` puede tener actividades esperando: el criterio pide
  que el familiar sea dueño del perfil, no que el teléfono ya esté vinculado.
