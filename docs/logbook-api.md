# Logbook API — contrato del módulo de bitácora

La bitácora es donde el familiar escribe lo que pasó en el día del adulto mayor: una nota de texto
asociada al perfil y a una fecha. Este documento cubre la **escritura** (HU-021). La lectura del día,
el avance y el historial son HU-022 y todavía no existen: acá se declara lo que el servidor garantiza
sin prometer una ruta que falta.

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
la unidad de la bitácora (es lo que HU-022 va a leer) y con el snapshot sigue siendo interpretable si
el perfil cambia de zona después. El snapshot no sale en el JSON.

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

## Lo que la nota no toca

Escribir una nota **no** modifica el perfil, ni `seniorlinks`, ni las actividades, ni el
consentimiento: la única escritura del pedido es la de la colección `logentries`. Y la nota no se edita
ni se retira en esta HU: ninguna HU del round lo pide, y si aparece será su propia HU con la regla de
retiro suave de `soft-delete` (S7). Una nota repetida no es un error ni una deduplicación: son dos
notas.

## Errores

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_NOTE` | `content` falta, no es texto, queda vacío después de normalizar o supera los 1000 caracteres contados en puntos de código. `details.field: "content"` |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, o trae un campo que este contrato no define —`createdAt`, `createdBy`, `seniorId` e `id` incluidos—: `details.field` marca cuál (en el cuerpo no-objeto no hay campo que marcar). Los campos que el contrato sí define tienen su propio código: un `content` numérico es `INVALID_NOTE`, una `date` con otra forma es `INVALID_DATE` |
| `400` | `INVALID_DATE` | `date` viene y no es un día de calendario `YYYY-MM-DD`: otra forma, fecha inexistente (`2026-02-30`) o un texto con hora. Se juzga antes de la autoridad; la fecha ausente no es este error, es el hoy del perfil. `details.field: "date"` |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve |
| `403` | `FORBIDDEN` | la sesión no es de rol `CAREGIVER` (la sesión del adulto mayor no escribe bitácora) |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado o es el de un `CAREGIVER`: **mismo status, mismo código y mismo mensaje en los cuatro casos**, sin `details` |
