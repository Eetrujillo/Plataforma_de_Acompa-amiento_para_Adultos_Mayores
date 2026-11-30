# Activities API — contrato del módulo de actividades

Una actividad es lo que el familiar agenda para el adulto mayor: un título y un momento. Este
documento cubre **sólo** la creación (HU-013). Repetir, editar, eliminar, aprobar y listar la rutina
son HUs distintas y no tienen contrato acá todavía (ver «Lo que esta HU no expone»).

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

No hay descripción, ni repetición, ni adjuntos, ni campos de aprobación en esta HU. Un campo que no
esté en la tabla es `400 INVALID_BODY` con `details.field`: la ruta **no** ignora lo que no entiende,
porque un `repeat` silenciado haría que el panel creyera que la repetición quedó guardada, y la
repetición es HU-014.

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
  zona IANA libre y el contrato no puede depender de dónde vive la persona.
- Una hora **ambigua** —la que se repite cuando el reloj atrasa— se resuelve en su **primera**
  ocurrencia y no es un error. Es determinista y está documentado para que nadie tenga que adivinar.
- Una zona que el `runtime` **no conozca** —un documento editado a mano, una base IANA vieja— es
  `400 INVALID_SCHEDULED_AT`, no una caída silenciosa a `America/Bogota` y no un `500`. La validación
  del perfil ya rechaza una zona inventada al darlo de alta; esto cubre el documento que llegó por
  otro camino.

## POST /api/seniors/:id/activities — HU-013

Guards `requireSession` + `requireRole('CAREGIVER')` y vínculo `ACTIVE` con el perfil. Sin vínculo, el
mismo `404 SENIOR_NOT_FOUND` de este slice.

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
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, o trae un campo que esta HU no define; `details.field` marca cuál (en el cuerpo no-objeto no hay campo que marcar). Los dos campos que la HU **sí** define tienen su propio código cualquiera sea su tipo: un `title` numérico es `INVALID_TITLE` y un `localDateTime` numérico es `INVALID_SCHEDULED_AT` |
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

## Lo que esta HU no expone

No hay `GET`, `PATCH`, `DELETE` ni ruta de listado de actividades, y no es un olvido:

| Superficie | HU dueña |
| --- | --- |
| Listar la rutina del día | HU-018 |
| Repetir (una vez, diario, días sueltos) | HU-014 |
| Editar la información de las ocurrencias | HU-015 |
| Eliminar y retirar de la rutina | HU-016 |
| Aprobar, rechazar y designar al cuidador de confianza | HU-017 |
| Recordatorios locales en el dispositivo | HU-018 |

Agregar cualquiera de las cinco acá adelanta decisiones que esas HUs tienen que tomar con su criterio
delante, y el modelo (`status`, `timezone`, `scheduledAt`) está pensado para que las cinco entren sin
reescribir lo que HU-013 creó.

## Persistencia

- Colección `activities`, modelo `backend/src/shared/models/Activity.ts`.
- Índice `{ seniorId: 1, scheduledAt: 1 }`: es la consulta que la rutina de HU-018 va a hacer (las
  actividades de un perfil, ordenadas por hora).
- La actividad guarda `timezone` y **no** recalcula la zona del perfil: una actividad creada en
  `America/Bogota` sigue diciendo `America/Bogota` aunque el perfil se mueva, porque ese es el valor
  con el que se resolvió su `scheduledAt`.
- Crear una actividad no escribe `linkStatus`, no toca `seniorlinks`, no toca el consentimiento del
  titular ni la ficha médica. Un perfil `PENDING` puede tener actividades esperando: el criterio pide
  que el familiar sea dueño del perfil, no que el teléfono ya esté vinculado.
