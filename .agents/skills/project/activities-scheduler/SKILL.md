---
name: activities-scheduler
description: "Reglas de la repetición de una actividad —repetir una actividad: una sola vez, todos los días o días sueltos—: la regla se valida una sola vez al crear, las ocurrencias se materializan como documentos con `seriesId` compartido, la hora de pared se resuelve día por día contra el `timezone` del perfil, toda serie lleva fin o tope, y el hueco de un cambio de horario omite la ocurrencia en vez de rechazar la serie. Usar en HU-014, HU-015 y HU-016."
---

# Repetición de actividades — HU-014

Cómo se convierte «todos los días» en filas de `activities`. Se lee **después** de
`activities-hexagonal`, que sigue mandando sobre la actividad individual, y antes de tocar `repeat`,
`seriesId` o la generación de ocurrencias. Este archivo no repite esas reglas: agrega las que sólo
existen cuando una actividad se repite. Si algo de acá contradice `activities-hexagonal`, gana esa.

## 1. La regla vive en el dominio y se valida una sola vez

- `repeat` es un campo **opcional** del cuerpo de `POST /api/seniors/:id/activities` con tres formas:
  ausente o `"ONCE"` —una sola ocurrencia, la de `localDateTime`—, `"DAILY"` —todos los días— y
  `"WEEKLY"` —los días que diga `daysOfWeek`—. No hay un cuarto tipo.
- La validación vive en `domain/activity.ts`, al lado de `isValidTitle` y `resolveScheduledAt`, y
  devuelve **la regla normalizada**: la que se guarda y la que consume la expansión. Una sola función
  valida y normaliza; si el caso de uso y el documento validaran por su lado, dos pedidos iguales
  podrían terminar con reglas distintas.
- Se valida **una sola vez, al crear**. Al leer no se valida nada: la ocurrencia ya está
  materializada y se muestra sin la regla (§4).
- Todo lo que la regla no acepta es `400 INVALID_REPEAT` con `details.field: "repeat"`, no
  `INVALID_BODY`: para el cliente el problema es un solo campo, el mismo criterio de `INVALID_TITLE`.
  Antes de esta HU `repeat` caía en la lista blanca de `CreateActivity.ts` (`REQUEST_FIELDS`) y era
  `400 INVALID_BODY` a propósito; deja de ser un campo desconocido y pasa a tener su propio código.
- `WEEKLY` exige `daysOfWeek`: arreglo **no vacío** de enteros ISO-8601 únicos (`1` = lunes … `7` =
  domingo), en cualquier orden. Vacío, ausente, con repetidos, fuera de rango o con un valor que no es
  entero es `400 INVALID_REPEAT`. Es el criterio de la HU —«exige marcar al menos un día»—: un
  `WEEKLY` sin días no es una serie vacía, es un pedido incompleto.
- El orden del arreglo no significa nada y no se guarda como orden: se normaliza a un conjunto
  ordenado y sin repetidos, y la expansión ordena por instante, nunca por el arreglo recibido.
- Un tipo por días **es** `daysOfWeek`: `DAILY` no lo lleva y mandarlo es `400 INVALID_REPEAT`.
- `ONCE` (o el campo ausente) no acepta `daysOfWeek`, `endsAt` ni `maxOccurrences`: mandarlos es
  `400 INVALID_REPEAT`, **no se ignoran**. Es la regla de `activities-hexagonal` §6 —lo que la HU no
  define se rechaza— aplicada un nivel más abajo: acá los campos existen, pero no en ese tipo.

## 2. Toda serie tiene fin

- Toda repetición (`DAILY` o `WEEKLY`) exige **exactamente uno** de `endsAt` o `maxOccurrences`.
  Ninguno, o los dos, es `400 INVALID_REPEAT`. Es el criterio de la HU y es producto, no técnica: una
  serie abierta no tiene rutina que mostrar ni forma de terminar, y el panel no puede ofrecer «hasta
  siempre» si el servidor no sabe cuándo parar.
- `endsAt` es una **fecha local** con la forma exacta `YYYY-MM-DD`, interpretada en el `timezone` del
  perfil —no un instante UTC y no la zona del servidor—, y no puede ser anterior a la fecha local de
  la primera ocurrencia. Malformada o anterior es `400 INVALID_REPEAT`.
- `maxOccurrences` es un entero entre **1** y **366**. Fuera de rango, o un valor que no es entero, es
  `400 INVALID_REPEAT`.
- 366 —un año de días— es un tope **defensivo**, no producto: no lo pide ninguna HU y no se documenta
  como promesa al cliente. Si alguna vez se quiere una serie más larga, se cambia la constante y el
  contrato, no la expansión.
- El fin se lee **inclusivo**: un `endsAt` igual al día de la primera ocurrencia es válido y genera
  ese día. Excluirlo dejaría esa serie en cero ocurrencias, que es lo contrario de lo que el familiar
  pidió.
- R1-001: el tope de una serie son **3 660 días de calendario**. Un `endsAt` más lejos es
  `400 INVALID_REPEAT`, no un `201` con la serie cortada: el caso de uso lo valida antes de expandir y
  el bucle del dominio sólo mantiene el tope como invariante.
- Un solo criterio decide el fin: llegar a `maxOccurrences` o pasar el día de `endsAt`, lo que ocurra
  primero. Los dos campos no se combinan porque no pueden venir juntos.

## 3. La hora de pared manda, y se resuelve día por día

- Cada ocurrencia conserva la **hora de pared** de `localDateTime` en el `timezone` del perfil; lo
  único que cambia es la fecha. Su instante UTC se resuelve **contra la zona, día por día**, nunca
  sumando 24 h al anterior.
- Sumar 24 h es exactamente lo que esta HU prohíbe: en una zona con cambio de horario, una `DAILY` de
  las 08:30 cruza el cambio y queda a las 09:30 o 07:30 de reloj. El instante UTC **sí** se mueve —una
  hora menos o una más—; la hora de pared **no**. Es la razón por la que la zona es del servidor
  (`activities-hexagonal` §2) y no del cliente.
- La expansión usa `date-fns` + `date-fns-tz` (skill de proveedor `web-utilities-date-fns`), la misma
  biblioteca con la que `resolveScheduledAt` resuelve una ocurrencia sola. La aritmética de zonas a
  mano es donde viven los errores de un día.
- `DAILY` **sin** `daysOfWeek` genera **todos** los días desde la primera ocurrencia; `WEEKLY` genera
  **sólo** los días elegidos. El día de `localDateTime` es la fecha de arranque y aporta la hora de
  pared: si en `WEEKLY` no está entre los elegidos, **no** genera, y la serie empieza en el primero
  que sí (R3-001). `occurrences[0]` es ese día, no el del pedido.
- Un día no elegido **no** es una omisión: no suma a `skipped`.
- La zona que gobierna la expansión es el **snapshot** guardado en las ocurrencias, no el `timezone`
  actual del perfil. Si el perfil se muda a mitad de la serie, la serie no se reinterpreta.
- La hora **ambigua** —la que se repite al atrasar el reloj— se resuelve en su primera vuelta, igual
  que en `activities-hexagonal` §2: hay un solo instante por ocurrencia y la regla no cambia por
  repetir.

## 4. Las ocurrencias se materializan

- Repetir **no** guarda la regla para expandir al leer: escribe un documento de `activities` por
  ocurrencia. Guardar sólo la regla obligaría a que la agenda de HU-018, la edición de HU-015 y el
  borrado de HU-016 resolvieran zonas y huecos de calendario en cada consulta, y HU-019/HU-020
  necesitan estado **por ocurrencia**.
- Todas las ocurrencias de una serie comparten `seriesId` (`ObjectId`). Se genera uno nuevo por
  pedido y no se reutiliza: agrupa lo que nació junto, no lo que se parece.
- Cada ocurrencia guarda también la regla `repeat` **normalizada** (§1). La redundancia es
  deliberada: es lo que la edición de HU-015 lee sin reconstruir nada, y no hay riesgo de que se
  desincronice porque la regla no cambia después de crear.
- Toda ocurrencia nace `PENDING_APPROVAL`, todas, sin excepción y sin mirar la fecha: la regla de
  `activities-hexagonal` §5 no cambia por repetir. El estado es de la **ocurrencia**, no de la serie:
  no hay una aprobación de serie que reparta estado entre las filas.
- Una actividad de HU-013 **no** tiene `seriesId` ni `repeat` y no se toca. Un documento sin ellos se
  lee como `ONCE`: no hay migración, no hay backfill y no aparece un campo obligatorio nuevo.
- El índice nuevo es `{ seriesId: 1, scheduledAt: 1 }`, además del `{ seniorId: 1, scheduledAt: 1 }`
  que ya existe. El primero es para lo que HU-015 y HU-016 van a pedir —«todas las ocurrencias de esta
  serie, en orden»—; el segundo sigue sirviendo la agenda del día de HU-018 sin cambios.

## 5. Un hueco de calendario omite la ocurrencia; el pasado se avisa

- Si una ocurrencia cae en una hora de pared que **no existe** en esa zona —el hueco que abre el
  cambio de horario—, esa ocurrencia **se omite** y la respuesta agrega
  `{ code: "OCCURRENCE_SKIPPED", message: … }`. No es un `400`: una serie de treinta días no se
  rechaza entera por un día raro, y el familiar no tiene desde el formulario ninguna forma de arreglar
  ese día.
- `resolveScheduledAt` ya devuelve `null` en ese hueco; la expansión lo lee como «este día no tiene
  instante», no como error. La ocurrencia omitida **no** se guarda: no queda una fila sin instante.
- La **primera** ocurrencia no se omite nunca. Si su hora no existe, es `400 INVALID_SCHEDULED_AT`,
  igual que en HU-013: omitirla haría que la serie empezara en otro día y que `activity` —que es la
  primera ocurrencia— no tuviera qué devolver.
- Una omisión no impide crear la serie ni cambia el estado de las demás ocurrencias: el pedido
  responde `201` con lo que sí se creó.
- `SCHEDULED_IN_PAST` se evalúa sobre la **primera** ocurrencia, con el mismo reloj del servidor
  leído **una sola vez** (`activities-hexagonal` §4): una serie cuya primera fecha ya pasó se crea
  igual y advierte. Las siguientes no se evalúan una por una; avisar «doce ya pasaron» es ruido, no
  información.
- Las advertencias conviven en el mismo arreglo: un pedido puede traer `SCHEDULED_IN_PAST` y una o
  varias `OCCURRENCE_SKIPPED` a la vez, y el arreglo nunca falta.

## 6. El sobre de respuesta y la frontera

- Sin repetición, la respuesta es la de HU-013 **byte a byte**: `201` con `{ activity, warnings }`. No
  hay una rama nueva que toque ese caso, y por eso el pin de HU-013 sigue verde.
- Con `DAILY` o `WEEKLY`, `201` con `{ activity, occurrences, warnings }`: `activity` es la **primera**
  ocurrencia —la misma que abre `occurrences`—, `occurrences` las trae todas en orden cronológico y
  `warnings` es **siempre** un arreglo.
- Cada ocurrencia se serializa con **exactamente** los nueve campos de HU-013: `id`, `seniorId`,
  `title`, `scheduledAt`, `timezone`, `status`, `createdBy`, `createdAt`, `updatedAt`. La serie **no**
  agrega `seriesId` ni `repeat` al JSON: el panel ya sabe qué pidió, y un mapper menos es un lugar
  menos donde divergir. Leer la serie es HU-018, con su propio contrato.
- `warnings` no cambia de forma entre los dos sobres: `[]` cuando no hay nada que avisar, nunca
  ausente y nunca `null`.
- La autorización **no cambia**: cualquier vínculo `ACTIVE`, la misma ruta y los mismos guards. Ajeno,
  inexistente, mal formado y el id de un `CAREGIVER` responden el mismo `404 SENIOR_NOT_FOUND` byte a
  byte. Repetir no reimplementa ni relaja `loadAccessibleSenior`.
- Frontera de la HU: **no** lista ocurrencias ni agenda (HU-018), **no** borra (HU-016) y **no**
  aprueba (HU-017). Un `repeat` guardado no crea rutas nuevas: la única superficie que agrega esta HU
  es el `POST` que ya existía.
- La edición de una serie es de HU-015 y re-expande desde el ancla con la **misma** función de
  `expandOccurrences`, así que el fin, el tope, los días elegidos y el hueco de un cambio de horario se
  comportan igual al editar que al crear, y lo anterior a hoy no se toca.

## 7. Estructura del slice

Base: `activities-hexagonal` §7. Esta HU **no** agrega un slice, un puerto ni una ruta: agrega la
regla y la expansión dentro del slice `activities` existente.

```
backend/src/modules/activities/
  domain/activity.ts                    + validación y normalización de `repeat` (los tres tipos,
  │                                       `daysOfWeek`, el tope obligatorio)
  │                                     + expansión de ocurrencias con la hora de pared resuelta día
  │                                       por día, reusando `resolveScheduledAt`, y el hueco de DST
  │                                       devuelto como ocurrencia omitida y no como error
  application/CreateActivity.ts         + `repeat` en `REQUEST_FIELDS`; escribe N ocurrencias con un
  │                                       `seriesId` por pedido y arma `{ activity, occurrences,
  │                                       warnings }` o el sobre de HU-013 sin cambios
  application/activityMessages.ts       + los mensajes de `INVALID_REPEAT` y `OCCURRENCE_SKIPPED`
  infrastructure/ActivityController.ts  + traduce `INVALID_REPEAT` a `400` con `details.field: "repeat"`
  application/ActivityRepositoryPort.ts y MongooseActivityRepository.ts
                                        la escritura deja de ser de un documento y pasa a ser de N;
                                        el puerto no gana ningún método de lectura, porque leer es
                                        HU-018
backend/src/shared/models/Activity.ts   + `seriesId` y `repeat` opcionales, índice
                                          `{ seriesId: 1, scheduledAt: 1 }`
```

- El contrato documentado —el campo, la tabla de tipos, los dos sobres y los dos códigos nuevos— vive
  en `docs/activities-api.md` y `docs/error-handling.md`. Esta skill manda sobre el **cómo**; el
  contrato, sobre la **forma**.
- Los tests de esta HU son de comportamiento y por criterio: la regla de cada tipo (con los días
  vacíos y el tope obligatorio por separado), la expansión a través de un cambio de horario real, la
  ocurrencia omitida y el sobre en los dos casos. El índice se pinea contra Mongo, como en HU-013.
- Los tests HTTP usan el servidor Express real del arnés (`makeHarness`), no mocks de `req`/`res`, y el
  reloj es inyectable: `SCHEDULED_IN_PAST` y la expansión tienen que dar el mismo resultado todos los
  días del año.
