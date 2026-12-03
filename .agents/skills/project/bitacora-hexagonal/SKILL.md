---
name: bitacora-hexagonal
description: >-
  Reglas del slice de bitácora: la nota es del perfil y vive en la colección logentries, la hora y el
  autor los pone el servidor (el cuerpo que los manda se rechaza), el contenido se normaliza antes de
  contarse (1 a 1000 puntos de código, un solo error), la fecha es un día local guardado como texto
  con snapshot de zona y su default es el hoy del perfil, cualquier vínculo ACTIVE escribe y el adulto
  mayor no, la escritura es POST que agrega (dos pedidos son dos notas), y no hay edición ni retiro de
  notas hasta que una HU lo pida. HU-022 añade la lectura: las notas del día en orden de createdAt
  ascendente y el avance (day|week|month) con cuatro cifras derivadas y el invariante
  completed + expired + pending = total, con autoridad por RELACIÓN (SeniorActorPort) y los guards
  requireSession + requireActivityActor — nunca requireCaregiver. Usar en HU-021 y HU-022.
---

# Reglas del slice de bitácora (logbook) — HU-021, HU-022

Cómo se modela una nota y quién decide qué. Se lee antes de escribir código en
`backend/src/modules/logbook/` o en cualquier cosa que cree, lea o modifique una nota de bitácora.
El contrato HTTP está en `docs/logbook-api.md` y los errores en `docs/error-handling.md`
(`INVALID_NOTE`, `INVALID_PERIOD`, y los reusados `INVALID_BODY`, `INVALID_DATE`, `SENIOR_NOT_FOUND`).

## 1. La nota es del perfil y vive en colección propia

- Una nota es del **perfil** (`seniorId`), no de quien la escribió. `createdBy` es historia —quién la
  escribió—, no propiedad: si ese familiar se desvincula (HU-012), la nota sigue ahí y la siguen
  viendo los demás vinculados. Es la misma regla de `activities-hexagonal` §1.
- El documento vive en `backend/src/shared/models/LogEntry.ts`, colección `logentries`, **no** embebido
  en el perfil: una bitácora crece sin límite y el perfil se lee entero en cada panel, así que
  embeberla convertiría una nota más en un documento cada vez más pesado. Es la misma decisión de
  colección propia de las invitaciones (HU-011) y de los tokens de vinculación (HU-008).
- El índice es `{ seniorId: 1, date: 1, createdAt: 1 }`: es la consulta exacta de la lectura del día
  de HU-022 —perfil + día + orden en que el familiar lo escribió—. No hay otro índice hasta que
  exista una segunda lectura que lo pida (el historial de HU-022 contendrá con este).
- El modelo **no lleva `timestamps` de Mongoose**: el `createdAt` lo fija el reloj del caso de uso y
  lo escribe el adaptador explícito, y la nota no se edita ni se retira (§5), así que no hay
  `updatedAt` que sostener. El pin de Mongo compara el documento y la ausencia del par
  `createdAt`/`updatedAt` de Mongoose.
- El slice es `backend/src/modules/logbook/` con la misma estructura `domain/ application/
  infrastructure/` del resto. La ruta cuelga del perfil porque la nota es del adulto mayor, no del
  familiar que la escribió.

## 2. La ruta cuelga del perfil: `POST /api/seniors/:id/logbook`

- Se declara en `backend/src/modules/seniors/infrastructure/seniorRoutes.ts` al lado de las de
  actividades, con los mismos dos guards: `requireSession` primero y `requireRole('CAREGIVER')`
  después. Sin ningún `app.use` nuevo: el montaje es el router de seniors, compuesto en
  `modules/seniors/index.ts` y montado una sola vez en `app.ts`/`server.ts`.
- Se compone en `modules/logbook/index.ts` (`buildLogbookUseCases`), igual que el resto de los
  módulos: el punto de montaje recibe los puertos y devuelve los casos de uso armados. La
  persistencia es el campo **obligatorio** `logEntryRepository` de `SeniorsDependencies`: una
  composición sin él no puede escribir notas, y ese olvido rompe el arranque, no el primer pedido.
- La autorización **no se reimplementa** (S5): declara el puerto angosto propio
  (`logbook/application/AccessibleSeniorPort.ts`) y lo cumple el MISMO adaptador de
  `modules/seniors/infrastructure/AccessibleSeniorAdapter.ts` sobre `loadAccessibleSenior`, el camino
  canónico de HU-005. Los dos slices (activities y logbook) necesitan lo mismo; para una sola
  definición de «puede escribir en este perfil» comparten **adaptador**, no import de application.
  Un perfil ajeno, inexistente, mal formado o el `id` de un `CAREGIVER` es el mismo
  `404 SENIOR_NOT_FOUND` uniforme, sin `details`; un `403` confirmaría que el id existe.
- **El puerto no mira `role`:** CUALQUIER vínculo `ACTIVE` escribe (S5): el criterio dice «los
  familiares vinculados», y el reparto de `profiles-hexagonal` §1 —los N tienen permisos
  equivalentes— sigue vigente. La única excepción del repo a la equivalencia sigue siendo decidir
  actividades (activities-hexagonal §8), y la bitácora no es esa excepción. Una sesión `SENIOR` no
  escribe la bitácora de nadie: lo bloquea el guard de la ruta con `403 FORBIDDEN`.

## 3. La hora y el autor los pone el servidor

- El reloj se lee **una sola vez** por pedido (reloj inyectable, el mismo mecanismo del resto del
  repo) y el mismo instante resuelve el hoy del perfil (cuando la `date` no viene) y sella
  `createdAt`. La lectura del reloj va DESPUÉS de la autoridad: un `404` no consume una lectura.
- `createdBy` sale de la **sesión**, nunca del cuerpo. El caso de uso recibe los dos ids por
  parámetro y no conoce `req` ni el body.
- La fábrica del dominio **no recibe `clock`**: recibe `createdAt` ya fijado. Un `clock` con dos
  lecturas en el mismo pedido es la clase de divergencia que el pin de reloj único viene a evitar.
- El cuerpo no define `createdAt`, `createdBy`, `seniorId` ni `id`: mandarlos es
  `400 INVALID_BODY` con `details.field`, no campos ignorados (S3). Un `createdAt` aceptado y
  rechazado haría creer al panel que la nota quedó con la hora que mandó.

## 4. El contenido se normaliza antes de contarse

- Se normaliza con `collapseSpaces` de `backend/src/shared/domain/text.ts` —la misma regla del nombre
  del perfil y del título de una actividad— y **después** se cuenta.
- Regla: entre 1 y **1000** puntos de código tras normalizar (`MAX_LOG_CONTENT_LENGTH`, en el
  dominio, no en el controlador ni en el modelo). Un emoji o un acento son UN punto de código
  (`Array.from`): una nota de 1000 emojis entra completa.
- Vacío, sólo espacios, campo ausente, no-texto y pasado el límite son `400 INVALID_NOTE` con
  `details.field: "content"`, **un solo código** para todos: para el cliente el problema es el mismo
  campo. El contenido se guarda ya normalizado y lo que sale en el sobre es lo guardado.

## 5. La fecha es un día local, guardado como texto, con snapshot de zona

- `date` es opcional en el cuerpo. Con `date`, la forma exacta `YYYY-MM-DD` y la existencia en el
  calendario se juzgan con `isCalendarDay` —la MISMA validación de la rutina, importada de
  `modules/activities/domain/routine.ts`— y **antes de la autoridad**: un pedido mal formado no
  consulta la colección ni el vínculo, igual que en la rutina (HU-017/S14, HU-020/S7).
- Sin `date`, el **hoy del perfil**: `todayInZone` —la MISMA función de «hoy» de la rutina y de
  HU-019, también importada— sobre el `timezone` del perfil y el instante del reloj del pedido. El
  día del adulto mayor no es el que dice el servidor en UTC.
- Se guarda el **texto** del día y el `timezone` del perfil como **snapshot**: el día local es la
  unidad de la bitácora (es lo que HU-022 va a leer), y el snapshot deja el día interpretable si el
  perfil cambia de zona después. Ni el dia ni la zona se reinterpretan al leer.
- El día puede ser pasado mañana (asentar un hecho y anotar uno anticipado son legítimos): la
  bitácora no tiene la frontera del «hoy» de la marca de cumplimiento, porque la nota no ejecuta
  ninguna rutina.
- El cruzar a `modules/activities/domain/routine.ts` es la decisión del slice: dos reglas de
  calendario (qué texto es una fecha y qué día es hoy) con dos copias llevan a que la bitácora y la
  rutina discrepen sobre qué día es hoy. Importarlas en vez de duplicarlas sigue el precedente de
  HU-019, que reusa la MISMA `todayInZone` para tener **una sola** definición de «hoy». Los
  MENSAJES, en cambio, son propios del slice (`logbookMessages.ts`), y por decisión escrita: el
  texto de la rutina habla de la rutina y el de la nota habla de la nota, así que se copian y no se
  importan — un import de application entre slices acopla los dos por una cadena de texto.

## 6. POST que agrega, y nada más

- Es `POST` y no `PUT`: la nota **se agrega**, dos pedidos iguales son dos notas distintas, y la
  respuesta es `{ note }` con la que acabó de crearse. No hay deduplicación ni upsert.
- Sobre `{ note: { id, seniorId, date, content, createdBy, createdAt } }`: los seis campos exactos,
  ni `timezone` (metadata interna de la nota, no del contrato del JSON) ni `warnings` (lo que falla,
  falla con `400`).
- **No hay edición ni retiro** (S7 de HU-021, S8 de HU-022): la lectura ya existe (§8) y retirar o
  editar una nota no está pedido por ninguna HU. Si aparece, será su propia HU con la regla de retiro
  suave de `soft-delete`; inventarlo tocaría el modelo (marcas que hoy no existen) y el índice, y
  ninguna HU lo pide.
- Escribir la nota **no toca nada más** (S7): ni el perfil, ni `seniorlinks`, ni las actividades, ni
  el consentimiento. La única escritura del pedido es la de `logentries`, así que el doble de
  actividades del arnés queda en cero y el perfil byte a byte igual.

## 7. Estructura del slice

```
backend/src/modules/logbook/
  domain/logEntry.ts                   la fábrica createLogEntry (normaliza el contenido), isValidLogContent,
  │                                    normalizeLogContent, countLogCodePoints y MAX_LOG_CONTENT_LENGTH
  domain/progress.ts                   HU-022: PROGRESS_PERIODS (day|week|month), isProgressPeriod,
  │                                    resolvePeriod (el rango en días YYYY-MM-DD inclusivos) y
  │                                    summarizeProgress (la agregación derivada: total/completed/expired/pending)
  application/AccessibleSeniorPort.ts  puerto angosto de la ESCRITURA: vínculo ACTIVE + timezone. Lo
  │                                    implementa el slice seniors, nunca al revés
  application/SeniorActorPort.ts       HU-022: puerto de las LECTURAS por RELACIÓN (SENIOR_SELF |
  │                                    TRUSTED_CAREGIVER | CAREGIVER). El MISMO adaptador de seniors
  │                                    (createSeniorActorAdapter) lo implementa
  application/RoutineReaderPort.ts     HU-022: la AGENDA (listRoutine del slice activities) que el
  │                                    avance reusa, con su definición guardada de «aparece en la rutina»
  application/LogEntryRepositoryPort.ts puerto de persistencia: create (HU-021) y las dos lecturas
  │                                    de HU-022 (listByDay, listByWindow)
  application/logbookMessages.ts       los mensajes de error, en un solo lugar (propios, sin import
  │                                    application de activities): INVALID_NOTE, INVALID_DATE,
  │                                    INVALID_PERIOD, INVALID_BODY
  application/CreateLogEntry.ts        caso de uso de escritura: forma del cuerpo, contenido, fecha,
  │                                    autoridad, reloj leído una vez y escritura
  application/ListNotes.ts             HU-022: las notas del día, espejo de ListRoutine (S1/S6)
  application/GetProgress.ts           HU-022: el avance, una ruta para los tres alcances (S2-S6)
  infrastructure/MongooseLogEntryRepository.ts  adaptador sobre la colección `logentries`
  infrastructure/LogEntryController.ts          HTTP: los tres sobres ({ note }, { date, notes },
  │                                    { period, from, to, summary }) y traducción de req
  index.ts                             composición del slice; lo monta el slice seniors
```

- El documento vive en `backend/src/shared/models/LogEntry.ts` (colección `logentries`, con el índice
  `{ seniorId: 1, date: 1, createdAt: 1 }` y sin `timestamps`).
- El fake del arnés va en `backend/tests/support/logbookFakes.ts`, al lado de los otros, y se registra
  en `backend/tests/support/registerHarness.ts` (expuesto como `harness.logEntryRepo` para que los
  pines cuenten escrituras y lecturas). Los tests HTTP usan el servidor Express real del arnés
  (`makeHarness`), no mocks de `req`/`res`.
- Los pins de «no se distingue» —el `404` de un perfil ajeno— comparan el **cuerpo serializado
  completo**, no el status ni el mensaje.
- La persistencia entra como `logEntryRepository` **obligatorio** de `SeniorsDependencies`:
  `backend/src/server.ts` instancia `createMongooseLogEntryRepository()` al lado del adaptador de
  actividades, y el router no arma ninguno por su cuenta. Un olvido rompe el arranque, como
  `activityRepository`. Los puertos de RELACIÓN y de AGENDA de HU-022 NO son dependencias nuevas:
  son las mismas instancias `seniorActor` y `activityRepository` que el slice activities ya recibía.

## 8. La lectura (HU-022): las notas del día y el avance

- **Quién lee (S6)** — las DOS rutas llevan `requireSession` + `requireActivityActor`, los guards de
  la rutina, y **nunca** `requireCaregiver`: el adulto mayor lee la bitácora de SU perfil con su
  propia sesión (la R2 que la sesión del front dejó anotada — con el guard de escritura recibiría
  `403`). La autoridad fina es el puerto de RELACIÓN `SeniorActorPort`, declarado en el slice
  logbook e implementado por el MISMO `createSeniorActorAdapter` de activities: las TRES relaciones
  leen (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`) y `relation` no se consulta — mirar no
  decide. Un perfil ajeno, inexistente, mal formado o el de una sesión `SENIOR` que no es la suya es
  el mismo `404 SENIOR_NOT_FOUND` uniforme, sin `details`.
- **Las notas del día (S1)** — `GET …/logbook?date=`: el día pedido o el hoy del perfil (`date` se
  juzga con `isCalendarDay`, la MISMA validación de la rutina, ANTES de la autoridad y con el MISMO
  `INVALID_DATE` de la escritura). El reloj se lee SÓLO si falta `date`. El orden es de `createdAt`
  ascendente — el orden en que el familiar escribió, servido por el índice
  `{ seniorId, date, createdAt }` con `sort` explícito. Un perfil sin notas es `200` con `[]`.
- **El avance (S2/S5)** — `GET …/progress?period=day|week|month&date=`: UNA sola ruta para los tres
  alcances, `period` es enumeración cerrada con default `day` (cualquier otro valor, incluso vacío o
  repetido, es `400 INVALID_PERIOD` con `details.field: "period"`, juzgado con la `date` ANTES de la
  autoridad). El rango lo calcula el servidor: `day` = el día suelto, `week` = la semana ISO
  (lunes..domingo) que contiene el día, `month` = su mes calendario completo — los dos como días
  `YYYY-MM-DD` inclusivos (`from === to` para un día suelto) y la semana/mes cruza el borde de mes
  cuando lo toca. **No** hay `from`/`to` libres en la query. La ventana de instantes `[from, to)` la
  resuelve `dayWindow` con la zona del perfil (el último día hasta las 00:00 locales del
  siguiente), la misma frontera de la rutina.
- **Las cuatro cifras (S3/S4)** — derivadas al leer, sin escribir nada: `total` son las ocurrencias
  que la agenda sirve (la lectura del slice activities, `APPROVED` y no retiradas — la MISMA
  definición, reusada por `RoutineReaderPort`, nunca duplicada); `completed` las con `completedAt`
  (HU-019); `expired` las que `isOmitted` marca (la MISMA función de HU-020, con la ventana de 30
  minutos sobre el reloj leído UNA vez por pedido); `pending = total − completed − expired`. Los dos
  conjuntos son disjuntos por construcción y el invariante
  `completed + expired + pending === total` vale siempre, incluso con `total === 0`. Lo NO aprobado
  no cuenta en NINGUNA cifra (tampoco en pendiente): el avance cuenta lo que la rutina sirve.
- **Un día asignado zona por zona** — cada ocurrencia entra al rango por su día local
  (`todayInZone` del dominio de activities sobre el `timezone` del PERFIL, no el snapshot de la
  ocurrencia): un cambio de horario no desalinea la agregación de la ventana que `dayWindow`
  resolvió.
- **El detalle de un día pasado (S7)** — es el de la rutina (`GET …/activities?date=`) y las
  vencidas del día, la de omisiones (`GET …/omissions?date=`): la bitácora NO duplica esas lecturas;
  sólo pinea que sus cifras y el detalle cuentan lo mismo.
- **El reloj** — una sola lectura por pedido en los dos casos de uso: el mismo instante resuelve el
  hoy del perfil (cuando falta `date`) y vence las ocurrencias. Un `404` no consume lectura.
- **Los mensajes** — `INVALID_PERIOD` es nuevo del slice (en `logbookMessages.ts`, con
  `details.field: "period"`); `INVALID_DATE` y `SENIOR_NOT_FOUND` son los mismos códigos del
  contrato con sus textos propios del slice.
