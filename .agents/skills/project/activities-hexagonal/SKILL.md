---
name: activities-hexagonal
description: Reglas del slice de actividades: la actividad cuelga del perfil y no del familiar, la zona horaria la resuelve el servidor contra el timezone del perfil, el título se normaliza antes de contarse, la fecha pasada se avisa y no se rechaza, el estado nace en por aprobar, la decisión es de una sola ocurrencia y la reabre el cambio de cuidador de confianza, la rutina de un día local lee sólo lo aprobado, la marca de cumplimiento la escribe el servidor y sólo del día local de hoy, la omisión a los 30 minutos se deriva al leer y no se guarda, y la edición reescribe el presente y el futuro sin tocar el pasado ni reemplazar documentos. Usar en HU-013, HU-014, HU-015, HU-016, HU-017, HU-019 y HU-020.
---

# Reglas del slice de actividades (activities) — HU-013 a HU-020

Cómo se modela una actividad y quién decide qué. Se lee antes de escribir código en
`backend/src/modules/activities/` o en cualquier cosa que cree, lea o modifique una actividad.
Gobierna la creación (HU-013); lo que las HUs siguientes agregaron entró sin reescribir estas cinco
reglas. El contrato HTTP completo está en `docs/activities-api.md` y los errores en
`docs/error-handling.md`.

Las reglas 6 y 7 son el borde del slice; las 8 y 9 son de HU-017 —decidir y leer la rutina—, la 10
es de HU-019 —la marca de cumplimiento— y la 11 es de HU-020 —la omisión derivada—. Las cuatro
últimas son las únicas que hablan de la etiqueta de confianza.

## 1. La actividad cuelga del perfil, no del familiar

- Una actividad es del **perfil** (`seniorId`), no de quien la creó. `createdBy` es historia —quién la
  cargó—, no propiedad: si ese familiar se desvincula (HU-012), la actividad sigue ahí y la siguen
  viendo los demás vinculados. Por eso `DELETE /api/seniors/:id/caregivers/:caregiverId` «conserva
  las actividades» sin hacer nada: no hay nada que mover.
- La ruta es `POST /api/seniors/:id/activities`, sub-recurso del perfil. Se declara en
  `backend/src/modules/seniors/infrastructure/seniorRoutes.ts`, al lado de las otras rutas de
  actividades del slice de perfiles, con los mismos dos guards: `requireSession` primero y
  `requireRole('CAREGIVER')` después. Las rutas que comparten las dos apps —la rutina (HU-017) y la
  marca de cumplimiento (HU-019)— son la excepción y llevan `requireAnyRole(['CAREGIVER', 'SENIOR'])`
  (§7).
- La autorización **no se reimplementa**: se resuelve con `loadAccessibleSenior`
  (`modules/seniors/application/loadAccessibleSenior.ts`), el camino canónico de HU-005, que valida la
  forma del id antes de tocar la base y exige un vínculo `ACTIVE`. Ajeno, inexistente, mal formado y
  el `id` de un `CAREGIVER` responden el mismo `404 SENIOR_NOT_FOUND` («No encontramos ese perfil»,
  sin `details`). Un `403` confirmaría que el id existe.
- El slice `activities` **no** consulta `seniorlinks` ni importa `MongooseSeniorRepository`. Declara
  un puerto angosto —`AccessibleSeniorPort`, con el perfil autorizado y su `timezone`— y el adaptador
  que lo implementa vive en el slice `seniors`. El precedente es `SeniorDevicePort`, declarado en
  `modules/pairing/application/` e implementado en `modules/seniors/infrastructure/`. Dos slices
  leyendo la misma colección de vínculos con dos reglas distintas es cómo se pierde la propiedad.
- **Cualquier** vínculo `ACTIVE` alcanza, sin distinción de `role`. El `OWNER` es una etiqueta, no un
  privilegio (HU-005 S1/S2, HU-011): darle la exclusividad de crear actividades reabriría una decisión
  cerrada. La única excepción, desde HU-017, es **decidir** una actividad, y es una excepción acotada a
  ese acto (§8): el resto del slice sigue sin mirar `role`.
- **No se exige `linkStatus: 'LINKED'`.** Un perfil `PENDING` puede tener actividades esperando: el
  criterio pide dueño del perfil, no dispositivo reclamado, y preparar la rutina antes de vincular el
  teléfono es el orden natural del panel. La regla de `profiles-hexagonal` §6 —un perfil `PENDING` no
  es elegible para recolección de datos— habla de recolectar del adulto mayor, no de escribir para él.
  El slice `activities` **nunca** escribe `linkStatus` ni `seniorlinks`.
- El `caregiverId` de `createdBy` **nunca** sale del cuerpo del pedido: lo pone el controlador desde
  la sesión y se lo pasa al caso de uso como parámetro. El caso de uso no conoce `req` ni el body.

## 2. La zona horaria la resuelve el servidor contra el perfil

- El cliente manda **hora de pared sin zona**: `localDateTime`, forma exacta `YYYY-MM-DDTHH:mm`.
  Cualquier otra cosa —`Z`, offset, segundos, sólo fecha— es `400 INVALID_SCHEDULED_AT`. No hay campo
  para elegir zona: la autoridad es el `timezone` IANA del perfil
  (`docs/seniors-api.md` § Zona horaria).
- Se guardan **dos** cosas, siempre juntas: `scheduledAt` (instante UTC, tipo `Date`) y `timezone`
  (snapshot del `timezone` del perfil al crear). El instante ordena la agenda y dispara los
  recordatorios; el snapshot permite volver a mostrar la hora local aunque el perfil cambie de zona
  después, y es lo que HU-014 necesita para repetir a la misma hora del reloj de pared.
- Se guarda `Date`, nunca el texto. Guardar la cadena de hora de pared obliga a resolver la zona en
  cada lectura y hace que dos consultas del mismo día puedan ordenar distinto.
- Una hora de pared que **no existe** en esa zona (el hueco de un cambio de horario) es
  `400 INVALID_SCHEDULED_AT`. Una hora **ambigua** (la que se repite al atrasar el reloj) se resuelve
  en su **primera** ocurrencia y no es error. Las dos reglas están en el contrato: no dependen de
  dónde vive la persona.
- `America/Bogota` es el default del perfil, no una constante de este slice. Escribir
  `-5 * 60` en algún lado es la forma más rápida de romper un perfil que no vive en Colombia.
- La biblioteca es `date-fns` + `date-fns-tz` (skill de proveedor `web-utilities-date-fns`), porque
  la aritmética de zonas a mano es donde viven los errores de un día. `Intl.DateTimeFormat` sirve para
  **validar** la zona y ya se usa en `seniors/domain/seniorProfile.ts` (`isValidTimezone`); no se usa
  para calcular instantes.

## 3. El título se normaliza antes de contarse

- Se normaliza con `collapseSpaces` de `backend/src/shared/domain/text.ts` —la misma regla del nombre
  del perfil— y **después** se cuenta. Un título de 60 caracteres con espacios dobles no es más largo
  que el mismo sin ellos.
- Regla: entre 1 y **60** caracteres tras normalizar. Vacío o sólo espacios es `400 INVALID_TITLE` con
  `details.field: "title"`; pasarse también. No hay un código distinto para cada caso: para el cliente
  el problema es el mismo campo.
- Se cuenta en **puntos de código** (`Array.from(texto).length`), no en bytes ni en unidades UTF-16.
  Un emoji o un acento no son dos caracteres para la persona que escribe.
- Un título que **falta o no es texto también es `400 INVALID_TITLE`**, con `details.field`: el
  precedente es `INVALID_NAME` del alta de perfiles, que cubre el campo ausente, el que no es texto y
  el que no llega al mínimo, los tres con un solo código. `INVALID_BODY` queda para los otros campos:
  el que no es del tipo esperado y el que esta HU no define.
- El título se guarda **ya normalizado** y la respuesta devuelve lo guardado. Guardar el original y
  normalizar al leer hace que el máximo dependa de quién lea.

## 4. La fecha pasada se avisa, no se rechaza

- Si `scheduledAt` es **estrictamente anterior** al reloj del servidor, la actividad se crea igual y
  la respuesta trae `warnings: [{ code: "SCHEDULED_IN_PAST", message: … }]`. No es un `400`.
- La razón es el criterio: la HU dice «**avisa**» para la fecha y «**rechaza**» para los títulos. Y es
  mejor producto: registrar algo que ya ocurrió es legítimo y es histórico que HU-016 tiene que
  conservar.
- La comparación es `<`, no `<=`: agendado exactamente ahora no es pasado.
- Se lee el reloj **una sola vez** por pedido y con reloj inyectable, el mismo mecanismo de los
  límites por ventana. Un pedido no puede crear la actividad con un reloj y advertir con otro, y un
  test no puede depender del reloj de la máquina.
- `warnings` es **siempre** un arreglo: `[]` cuando no hay nada que avisar, nunca ausente y nunca
  `null`. El cliente no tiene que distinguir «no hay advertencias» de «el servidor no las manda», y el
  pin de cuerpo completo compara el sobre entero, incluido el arreglo vacío.
- Una advertencia no cambia el estado ni bloquea la aprobación de HU-017: es información para el
  familiar, no una máquina de estados paralela.

## 5. El estado nace en por aprobar y se transita desde HU-017

- `status` es enumeración cerrada: `PENDING_APPROVAL | APPROVED | REJECTED`. Los tres valores existen
  desde el modelo porque el criterio de HU-013 ya habla de exclusión hasta la aprobación; el nombre
  sigue la convención del repo (`PENDING|LINKED`, `ACTIVE|REVOKED`).
- La fábrica de HU-013 escribe **sólo** `PENDING_APPROVAL`, siempre, sin excepción y sin mirar la
  fecha: una actividad agendada para ayer también nace por aprobar. El cuerpo del pedido no tiene
  ningún campo que permita pedir otro estado; pedirlo es `400 INVALID_BODY`, no un valor ignorado.
- La **única** transición es `PENDING_APPROVAL → APPROVED | REJECTED`, y la escribe el `PUT …/approval`
  de HU-017 (§8). No hay otra ruta ni otro caso de uso que toque `status`, y no hay transición de
  vuelta: la decisión no se deshace, se reabre. La confirmación del cumplimiento (HU-019) escribe otra
  cosa —`completedAt`— y no toca `status` en ningún sentido (§10).
- La edición (HU-015) no transita estados en ninguna ocurrencia existente: no escribe `status`,
  `approvedBy` ni `approvedAt`.
- Una ocurrencia que la edición **inserta** nace `PENDING_APPROVAL` aunque sus vecinas de serie estén
  `APPROVED`: la decisión es de la ocurrencia (§8) y heredarla escribiría una aprobación que nadie
  dio. Está decidido y documentado, no queda como pregunta abierta.
- La rutina lee `status: 'APPROVED'` y no retiradas (§9), no «todo lo que tenga `scheduledAt` de hoy».
  Una `REJECTED` no aparece nunca: es el tercer criterio de la HU.

## 6. Frontera: lo que este slice todavía no hace

- No hay `DELETE` de una ocurrencia suelta ni resurrección: el retiro es de la serie (HU-016) y una
  ocurrencia retirada no vuelve, ni editándose ni decidiéndose.
- No hay recordatorios (HU-018), ni notificaciones push, ni Socket.IO. La ruta de la rutina de HU-017
  es HTTP puro; lo que pasa en el dispositivo sigue sin existir en este repo.
- No hay designación propia del cuidador de confianza: se **reusa** la etiqueta `role: 'OWNER'` de
  HU-011 (§8). Agregar un campo, una tabla o una etiqueta paralela reabre una decisión cerrada.
- Un campo que la HU no define se **rechaza** con `400 INVALID_BODY` y `details.field`, en vez de
  ignorarse: silenciar un `repeat` haría que el panel creyera que la repetición quedó guardada, y
  silenciar un `status` haría creer que la decisión quedó pedida.
- El `PATCH` de la edición no transita estados: no escribe `status` en ninguna ocurrencia, ni siquiera
  para devolverla a `PENDING_APPROVAL`. La única transición existe en `PUT …/approval` (§8).
- La edición **no reescribe el pasado**: una ocurrencia de un día local anterior a hoy es historia y no
  se lee para escribir. Y no borra y recrea documentos —los empareja y los actualiza en su lugar—
  porque la marca de cumplimiento de HU-019 cuelga del documento. Desde HU-019 el guardián del borrado
  muerde de verdad: una ocurrencia confirmada no se borra al editar su serie (§10).
- No hay campo de descripción. No lo pide ninguna HU del backlog, y agregarlo sería aditivo y opcional
  cuando exista.

## 7. Estructura del slice

```
backend/src/modules/activities/
  domain/activity.ts               ActivityStatus, la fábrica createActivity (normaliza el título,
  │                                recibe scheduledAt y timezone ya resueltos), isValidTitle,
  │                                SCHEDULED_IN_PAST y el sobre { activity, warnings }, más
  │                                approvedBy / approvedAt opcionales (HU-017)
  domain/approval.ts               HU-017: APPROVAL_DECISIONS, planDecision — el único lugar que
  │                                decide si una transición se escribe (idempotente / conflicto)
  domain/approvalReset.ts          HU-017: planApprovalReset, los ids que hay que reabrir con su
  │                                frontera de día local; no escribe
  domain/routine.ts                HU-017: todayInZone, isCalendarDay y dayWindow — el día local y
  │                                su intervalo semiabierto [from, to) en UTC
  domain/completion.ts             HU-019: planCompletion — la única decisión de si la marca se
  │                                escribe, se borra o no se toca; no lee el reloj ni sella
  application/AccessibleSeniorPort.ts   puerto angosto: perfil autorizado + su timezone.
  │                                Lo implementa el slice seniors, nunca al revés
  application/SeniorActorPort.ts   HU-017: puerto de autorización con la RELACIÓN del actor
  │                                (SENIOR_SELF | TRUSTED_CAREGIVER | CAREGIVER)
  application/ActivityRepositoryPort.ts puerto de persistencia del slice (incluye decide,
  │                                listRoutine, listDecided, resetApproval y writeCompletion)
  application/CreateActivity.ts    caso de uso: forma del pedido, resolución de la zona, regla de
  │                                fecha pasada con reloj inyectable, validación y escritura
  application/DecideActivity.ts    HU-017: cuerpo, autoridad, actividad, reloj y escritura
  │                                condicional a PENDING_APPROVAL
  application/CompleteActivity.ts  HU-019: UN caso de uso para las dos direcciones —cuerpo vacío,
  │                                autoridad, actividad, reloj, plan y escritura condicional—
  application/ListRoutine.ts       HU-017: fecha, autoridad, día local, ventana y lectura
  application/activityMessages.ts  los mensajes de error, en un solo lugar
  infrastructure/ActivityApprovalResetAdapter.ts  HU-017: ejecuta el reset desde el slice seniors
  infrastructure/MongooseActivityRepository.ts  adaptador sobre la colección `activities`
  infrastructure/ActivityController.ts          HTTP: forma del cuerpo, status y traducción de req
  index.ts                         composición del slice; lo monta el slice `seniors`
```

- El documento vive en `backend/src/shared/models/Activity.ts`, colección `activities`, con dos
  índices propios: `{ seniorId: 1, scheduledAt: 1 }` (el listado por perfil) y
  `{ seniorId: 1, status: 1, scheduledAt: 1 }` (la rutina: perfil + estado + hora). No se reemplaza el
  primero: el aislamiento de la serie lo sigue usando.
- El fake del arnés va en `backend/tests/support/`, al lado de los otros, y se registra en
  `backend/tests/support/registerHarness.ts`. Los tests HTTP usan el servidor Express real del arnés
  (`makeHarness`), no mocks de `req`/`res`.
- Los pins de «no se distingue» —el `404` de un perfil ajeno— comparan el **cuerpo serializado
  completo**, no el status ni el mensaje.
- La ruta se compone en `backend/src/modules/seniors/index.ts` y se monta en `backend/src/app.ts`
  dentro del router de `seniors`: no se agrega un segundo `app.use`, porque la actividad no tiene
  path propio por fuera del perfil.
- El slice tiene **ocho** rutas en `seniorRoutes.ts`: el alta, la rutina, la lectura de omisiones
  (HU-020), la edición, el retiro, la decisión y las dos de la marca de cumplimiento
  (`PUT`/`DELETE …/completion`). Tres llevan `requireSession` + `requireCaregiver`; las cinco que
  comparten las dos apps llevan `requireSession` + `requireActivityActor`, que es
  `requireAnyRole(['CAREGIVER', 'SENIOR'])` compuesto una sola vez. Ese guard no relaja nada: una
  lista de un rol es exactamente `requireRole`, y el `403 FORBIDDEN` del rol sale del mismo lugar
  para que el 401 y el 403 no puedan divergir en dos guards distintos.

## 8. Decidir una actividad: quién, una ocurrencia, una sola vez

### Quién decide (S6/S7)

Dos actores y ninguno más:

- el **adulto mayor**, con su propia sesión `SENIOR`, y sólo sobre su propio perfil;
- el **cuidador de confianza**: el familiar vinculado con `role: 'OWNER'` en `seniorlinks`, es decir
  el cuidador principal de HU-011, del que sólo hay uno activo. **No** se agrega un campo, una
  colección ni una etiqueta paralela: la etiqueta que existía para informar pasa a autorizar
  exactamente este acto, y nada más. `profiles-hexagonal` §2 sigue vigente en todo lo demás.
- La relación con el perfil la resuelve el puerto `SeniorActorPort` (`SENIOR_SELF` |
  `TRUSTED_CAREGIVER` | `CAREGIVER`), implementado en el slice `seniors` sobre el mismo camino
  canónico de HU-005 que `AccessibleSeniorPort`. El caso de uso aplica **su** regla: el puerto no
  conoce códigos HTTP y no responde `403`. Mirar la rutina no exige ser el de confianza; decidir sí.
- Un familiar **vinculado** que no es el de confianza recibe `403 NOT_TRUSTED_CAREGIVER`, y esto no
  rompe la regla del `404` uniforme: esa regla protege los perfiles **ajenos** —donde un `403`
  confirmaría que el id existe—, y acá quien pide ya sabe que el perfil existe porque está vinculado
  y puede leerlo. Un `404` sería mentirle a alguien que ya ve el perfil. Un perfil ajeno, inexistente,
  mal formado, o el de una sesión `SENIOR` que no es la suya, sigue siendo el mismo `404
  SENIOR_NOT_FOUND`, byte a byte igual al de la creación.

### La decisión es de una ocurrencia, y no arrastra a la serie (S13)

- El caso de uso ve **una** ocurrencia —la del `:activityId`— y no toca la serie, ni sus hermanas, ni
  `deletedAt`: `planDecision` recibe un registro y devuelve un plan, así que no puede arrastrar nada
  ni por accidente. Consecuencia que se asume: una serie `DAILY` de 30 días se decide ocurrencia por
  ocurrencia.
- El porqué: aprobar es un acto sobre un día concreto de la vida del adulto mayor, no una propiedad
  de la serie. Arrastrar la decisión escribiría una aprobación que nadie dio, y `approvedBy` /
  `approvedAt` —el registro que el criterio pide guardar— quedaría afirmando algo falso.
- Se escribe también al **rechazar**: es la misma decisión con el signo opuesto y sin autor el
  rechazo no sería auditable. `approvedBy` sale de la **sesión**, nunca del cuerpo; `approvedAt` del
  reloj del servidor, leído una sola vez por pedido.

### Una decisión no se reescribe, y el camino de vuelta es la reapertura (S11/S5)

- `PENDING_APPROVAL → APPROVED | REJECTED` es la **única** transición. Repetir el mismo signo es
  idempotente: `200` con el mismo cuerpo, **sin escribir** y sin mover `approvedAt` —el reloj ni
  siquiera se lee en ese camino—. El signo contrario sobre una decidida es `409
  ACTIVITY_ALREADY_DECIDED` y no escribe: reescribir el registro destruiría la auditoría.
- La escritura es **condicional** a `PENDING_APPROVAL`. Si otra sesión decidió entre la lectura y la
  escritura, la escritura no matchea y la respuesta es el mismo `409`: no se pisa el registro del
  que llegó primero.
- El único camino de vuelta a «por aprobar» es el cambio de cuidador de confianza. No hay `DELETE`
  de una decisión ni un `PUT` con un tercer valor: la enumeración es cerrada y no incluye «deshacer».
- Una ocurrencia **retirada** no se decide: `404 ACTIVITY_NOT_FOUND`, el mismo cuerpo de la edición.
  Aprobar no resucita nada.

### La reapertura por cambio de cuidador de confianza (S5/S15)

- Al reasignar el cuidador principal, toda ocurrencia **no retirada** del perfil cuyo **día local sea
  hoy o posterior** vuelve a `PENDING_APPROVAL` y pierde `approvedBy` y `approvedAt`. Lo de días
  anteriores **no se toca**: es historial, el mismo de la edición y del retiro.
- Alcanza a lo decidido por **cualquier** aprobador, incluido el adulto mayor: `planApprovalReset` no
  recibe la sesión justamente para que no haya autor eximido.
- La frontera se juzga en el `timezone` que **cada ocurrencia** guardó al crearse (el snapshot de
  HU-013), no en la zona actual del perfil: es la misma frontera de `domain/retirement.ts`.
- Es una **escritura**, no un recálculo al leer. La dispara el slice `seniors` desde
  `AssignPrimaryCaregiver` por un puerto angosto —`ActivityApprovalResetPort`, que declara `seniors`
  e implementa `activities`, igual que `AccessibleSeniorPort` y `SeniorDevicePort`—, y el plan vive
  en `domain/approvalReset.ts`. El porqué: recalcular al leer duplicaría la regla de confianza en
  cada lector (la rutina, la edición, el panel), haría que la rutina de ayer dependa de la
  designación de hoy —el historial cambiaría de forma sin que nadie lo viviera— y dejaría el estado
  guardado mintiendo sobre lo que el adulto mayor aprobó. Se escribe una vez, cuando la designación
  cambia, y de ahí en adelante el estado guardado es la verdad.
- El orden es deliberado: **primero** la etiqueta, **después** la reapertura. Al revés habría un
  instante en el que las ocurrencias esperan decisión y el nuevo de confianza todavía no lo es. No
  hay transacción entre las dos escrituras y la consecuencia se asume: una interrupción en el medio
  deja el vínculo nuevo con actividades viejas decididas, un estado seguro que no pierde evidencia y
  que se corrige con otra reasignación. El reloj se lee al final y una sola vez, así que un `404` de
  la reasignación no reabre nada.
- **Desvincular no reabre nada** (S16). El `OWNER` responde `409 CURRENT_OWNER` al desvincularse y la
  etiqueta se transfiere primero con `PUT …/primary-caregiver`, que ya reabrió; el `DELETE` del
  vínculo ya degradado no tiene nada nuevo que reabrir. Un disparador en la revocación sería una
  escritura que no cambia nada o, peor, una que reabriera el perfil entero al desvincular a un
  familiar cualquiera.

## 9. La rutina del día: sólo lo aprobado, del día local

- `GET /api/seniors/:id/activities?date=YYYY-MM-DD` devuelve `{ date, activities }` con las
  ocurrencias **`status: 'APPROVED'`** y **no retiradas** de ese día, ordenadas por hora.
- El filtro es `status: 'APPROVED'` además de la ausencia de `deletedAt`, y vive en el repositorio
  (`listRoutine`), no en el caso de uso ni en el cliente: es la definición guardada de «aparece en la
  rutina» y repetirla en cada lector las dejaría discrepar. Lo `PENDING_APPROVAL` no está y lo
  `REJECTED` tampoco —es el criterio «una actividad rechazada no aparece en la rutina»—.
- El día es **local**: se resuelve contra el `timezone` del perfil y se convierte en el intervalo
  semiabierto `[00:00 local, 00:00 local del día siguiente)` en UTC (`dayWindow`). Semiabierto a
  propósito: un día con cambio de horario dura 23 o 25 horas, y así no se cuenta dos veces una
  ocurrencia del borde ni se pierde ninguna.
- Sin `date` es el **hoy del perfil**: a las 21:00 de Bogotá el día del adulto mayor no es el que dice
  el servidor en UTC. El reloj se lee **sólo** en ese caso, porque con `date` explícito el pedido es
  completo. La `date` inválida se juzga **antes** de la autoridad, así que un `400` no cuesta una
  lectura ni resuelve el vínculo.
- Leen las **tres** relaciones: el adulto mayor, el de confianza y cualquier otro familiar vinculado,
  porque **mirar no decide**. Acotar la lectura a la etiqueta le escondería la rutina a la mitad de la
  red de cuidadores sin que ninguna HU lo pida.
- Los recordatorios y la pantalla son de HU-018: el servidor sólo garantiza la lectura correcta.

## 10. La marca de cumplimiento: la pone el servidor, sólo de hoy (HU-019)

- `PUT /api/seniors/:id/activities/:activityId/completion` confirma y `DELETE` de la misma ruta
deshace. Las dos son **idempotentes** sobre el sub-recurso «marca de cumplimiento», como el `PUT
…/approval` lo es sobre la decisión, y las dos responden `200 { activity }` —también el `DELETE`—
porque la ocurrencia **sigue** en la API y el cliente necesita la verdad del servidor. El `204` del
retiro es otra cosa: ahí el recurso deja de ser visible.
- **La marca la pone el servidor.** El cuerpo de `PUT` está vacío o es `{}`, y cualquier campo es `400
INVALID_BODY` con `details.field`: `completedAt` en el cuerpo se **rechaza**, no se ignora. El reloj
del teléfono no es fuente de verdad y una marca que el cliente elige no es evidencia. El reloj se lee
**una sola vez** por pedido y ese mismo instante sella `completedAt` y `updatedAt`.
- La consecuencia se asume: la **confirmación tardía offline** necesita una regla propia, con ventana
declarada y validada, y esta HU no la anticipa aceptando el campo.
- **Deshacer es una escritura, no una ventana.** `DELETE` hace `$unset` de `completedAt` —la clave deja
de existir, no queda en `null`— y sella `updatedAt`. La ventana de 10 segundos es política del
cliente: el contrato no puede depender de un reloj de interfaz, y una ventana de servidor de 10 s
convertiría un reintento de red en un error visible.
- **Sólo `APPROVED`**, y sólo el **día local de hoy** en el `timezone` que guardó la ocurrencia. La
frontera se resuelve con la MISMA `todayInZone` de la rutina, para que no haya dos definiciones de
«hoy». `PENDING_APPROVAL` y `REJECTED` son `409 ACTIVITY_NOT_APPROVED`; un día anterior es `409
ACTIVITY_DAY_CLOSED`. Ninguno escribe. El orden de los rechazos es parte del contrato: retirada
(`404`), estado, idempotencia, día — el día acota lo que se escribe, no lo que ya estaba.
- La marca **no se reescribe**: confirmar lo confirmado y deshacer lo no confirmado son `200` con el
registro tal como está y **sin escritura**. Va antes de la frontera de día: un reintento que cruza la
medianoche del adulto mayor no puede convertirse en un `409` visible por algo que ya había pasado, que
es lo que encontró la revisión de esta HU (R3-001).
- La escritura es **una y condicional** (`status: 'APPROVED'`, `deletedAt` ausente y la marca
ausente/presente según la dirección). Un `null` **no** es un conflicto: se relee y se responde por lo
que ganó —`200` si ganó la misma dirección, `404` si la retiraron, `409` si dejó de estar aprobada o el
día cerró—. Es el defecto que encontró la revisión de HU-017 y acá se repite la misma estructura.
- **Quién confirma**: los mismos dos actores de la decisión y el mismo `SeniorActorPort` (§8): el
adulto mayor sobre su perfil o el `OWNER` de `seniorlinks`; un familiar vinculado sin la etiqueta
recibe `403 NOT_TRUSTED_CAREGIVER` con mensaje propio.
- La **reapertura** por cambio de cuidador de confianza (§8) devuelve `status` a `PENDING_APPROVAL` y
**conserva** `completedAt`: lo que se reabre es la decisión, no el hecho de que la actividad se hizo.
El doble en memoria reconstruye el documento campo por campo, así que sin esa línea el doble y el
adaptador divergirían en silencio.
- El **guardián del borrado** de `applySeriesEdit` (`completedAt: { $exists: false }`) existía desde
HU-016 y hasta HU-019 no descartaba nada porque el campo no existía. Desde esta HU muerde: una
ocurrencia confirmada no se borra al editar su serie. Límite declarado y no pagado acá: el guardián
cubre el borrado y **no** las actualizaciones, así que la edición todavía reprograma una ocurrencia
confirmada de hoy conservando su marca.

## 11. La omisión a los 30 minutos es derivada (HU-020)

- `GET /api/seniors/:id/omissions?date=YYYY-MM-DD` devuelve `{ date, graceMinutes, omissions }` el
  espejo de la rutina: la misma `date` opcional (`400 INVALID_DATE` ANTES de la autoridad), la
  misma autoridad (`SeniorActorPort`, el `404` uniforme) y la misma ventana `dayWindow`. Un caso de
  uso nuevo (`ListOmissions`) porque la agenda del adulto mayor y la alerta del familiar son dos
  lecturas con propósitos distintos (S2).
- **La clasificación no se guarda** (S1): el estado Pendiente / Completada / Vencida es una función
  pura de `scheduledAt`, `completedAt` y del reloj, evaluada al leer. Ni campo nuevo en el documento
  de Mongoose ni en el JSON, ni barrido, ni cron, ni escritura periódica: un campo guardado que
  depende del reloj obliga a un escritor periódico y a decidir qué pasa si el proceso se cae; el
  reloj del servidor ya gobierna la frontera de día y la ventana de la rutina con la misma
  consecuencia. El reloj se lee UNA sola vez por pedido y el mismo instante resuelve el hoy del
  perfil y el plazo.
- **La regla es un plazo, no una hora de pared** (S3): omitida si y sólo si (a) pertenece al día
  local pedido, (b) `APPROVED`, (c) no retirada, (d) sin `completedAt` y (e)
  `now - scheduledAt >= OMISSION_GRACE_MINUTES` (la constante, `30`). El borde es INCLUSIVO: a los
  30 minutos exactos ya venció. La aritmética es de milisegundos sobre `scheduledAt` en UTC; la
  zona ya se usó al agendar y al resolver el día. La condición (a) no la repite el plan: vive en
  la consulta del repositorio (`listRoutine`), que es la única definición de «aparece en la rutina».
- **La unicidad del aviso es por construcción** (S4): el conjunto se deriva del día y no se
  acumula — cada ocurrencia aparece una sola vez y repetir la lectura devuelve el mismo conjunto
  byte a byte —. No hay marca de «ya avisado» que deducir ni contador que desincronizar; el envío
  del aviso es de la entrega de alertas (D3), que consume esta fuente.
- **La anulación es el mismo hecho que la confirmación** (S5): escribir `completedAt` (HU-019) saca
  la ocurrencia del conjunto en la lectura siguiente. No hay endpoint de cancelación. La misma
  frontera de HU-019/ S4 hace estable el conjunto de un día pasado para siempre, que es lo que lee
  HU-022.
- **Mirar las omisiones no decide** (S6): leen las tres relaciones con los MISMOS guards de la
  rutina (`requireSession` + `requireActivityActor`); mantener la etiqueta de confianza como
  condición escondería las omisiones a la mitad de la red de cuidadores sin que ninguna HU lo pida.
- **Un día sin omisiones es `200` con `omissions: []` y `graceMinutes`**, nunca `404` (S8): el buen
  día no es un error.
- Lo que NO agrega esta HU: canal de realtime, push, cron ni dependencias (D2); el refresco del
  panel lo cumple el cliente al consultar la ruta (D4).
