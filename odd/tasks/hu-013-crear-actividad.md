# HU-013 — Crear una actividad

Rama: `hu-013-crear-actividad`, desde `main` (`03e677d`). `main` estaba en `2b9eb63`, 23 commits atrás
y **ancestro estricto** de `prod`: se alineó por fast-forward, sin reescribir historia y sin push
(L2-L3). Es la primera HU del Sprint 2, así que **abre** el modelo de actividades.

Alcance de este round: **sólo backend**. La app React Native no existe en el repo
(`docs/estado-del-proyecto.md` §14), así que la pantalla del familiar queda como contrato escrito.

Código: `backend/src/modules/activities/` (slice nuevo: dominio, caso de uso, puerto, adaptador,
controlador) y `backend/src/shared/models/Activity.ts`. La ruta se declara en el router del slice
`seniors` (`backend/src/modules/seniors/infrastructure/seniorRoutes.ts`) porque
`/api/seniors/:id/activities` es sub-recurso del path del perfil, y el caso de uso entra por la
composición de ese slice (`backend/src/modules/seniors/index.ts` → `backend/src/app.ts:42`). El
precedente del puerto cruzado es `backend/src/modules/pairing/application/SeniorDevicePort.ts`.
Contrato en `docs/activities-api.md` (nuevo) y `docs/error-handling.md`.

**Frontera de la unidad de entrega**: la rama nace de `main` ya alineado, así que el diff
rama-vs-`main` **es** HU-013 completa y cada commit es un candidato de revisión nativa por separado.
Los archivos compartidos con HUs cerradas son cuatro y el cambio en ellos es aditivo:
`seniorRoutes.ts`, `seniors/index.ts`, `error-handling.md` y `estado-del-proyecto.md`.

Cuidado con la medición: `origin/main` sigue en `2b9eb63` hasta que el humano pushee `main`, así que
`git diff origin/main..HEAD` mide **8283 líneas y 25 commits** y **no** es esta HU — arrastra HU-011 y
HU-012, que ya están revisadas y quemadas. El corte real es `03e677d..HEAD`, y el candidato de
revisión nativa es cada commit de HU-013 por separado, nunca el diff contra `origin/main` (L7).

## Specs

### Del backlog (HU-013, los cinco criterios literales de `docs/backlog.md:189-193`)

**S1** — «Guarda la actividad ajustada a la zona horaria del adulto mayor.»

**S2** — «Rechaza títulos vacíos o de más de 60 caracteres.»

**S3** — «Avisa al familiar si la fecha u hora agendada ya pasó.»

**S4** — «Asocia la actividad a un perfil del cual el familiar es dueño; un perfil ajeno responde
404.»

**S5** — «La actividad nace en estado "por aprobar" y no aparece en la rutina del adulto mayor hasta la
aprobación de HU-017.»

### Del contrato HTTP (lo que decide este round)

**S6** — Crear una actividad: `POST /api/seniors/:id/activities`, con `requireSession` +
`requireRole('CAREGIVER')` y además un vínculo `ACTIVE` con ese perfil. Sin vínculo responde el mismo
`404 SENIOR_NOT_FOUND` del slice, sin `details`. Éxito: `201` con el sobre
`{ "activity": {…}, "warnings": [] }`. No se emite header `Location`: apunta a una ruta de lectura que
es de HU-018, y prometer una ruta que no existe es exactamente el error que HU-010 dejó anotado.

**S7** — El cliente manda hora de pared **sin zona**: `localDateTime`, forma exacta `YYYY-MM-DDTHH:mm`
(16 caracteres). Cualquier otra cosa —`Z`, offset, segundos, sólo fecha— es `400
INVALID_SCHEDULED_AT`. El servidor resuelve esa hora de pared contra el `timezone` IANA del perfil y
guarda **dos** cosas: el instante UTC (`scheduledAt`, tipo `Date`) y el snapshot de la zona
(`timezone`, el valor del perfil al crear). Es la lectura literal de S1: si el cliente calculara el
instante, el servidor no ajustaría nada. El snapshot importa porque el perfil puede cambiar de zona
después y HU-014 necesita la hora local para repetir.

**S8** — La zona horaria del pedido **no** se acepta: no hay campo para elegirla. La autoridad es el
`timezone` del perfil. Una hora de pared que no existe en esa zona (el hueco de un cambio de horario)
es `400 INVALID_SCHEDULED_AT`; una hora ambigua (la que se repite al atrasar el reloj) se resuelve en
su **primera** ocurrencia y no es error. Colombia es UTC-5 fijo, pero `timezone` es IANA libre.

**S9** — Título: obligatorio, se normaliza con `collapseSpaces`
(`backend/src/shared/domain/text.ts`, la misma regla del nombre) y después se cuenta. Vacío tras
normalizar, o más de **60** caracteres contados en puntos de código, es `400 INVALID_TITLE` con
`details.field: "title"`. Un título que falta o no es texto es el **mismo** `400 INVALID_TITLE`:
el precedente es `INVALID_NAME` del alta de perfiles, que cubre el campo ausente, el que no es texto
y el que no llega al mínimo con un solo código. `INVALID_BODY` queda para los otros campos (el que no
es del tipo esperado y el que esta HU no define).

**S10** — La fecha pasada **no** se rechaza: se crea igual y el sobre trae la advertencia. Si el
instante resuelto es estrictamente anterior al reloj del servidor (una sola lectura por pedido,
reloj inyectable, mismo mecanismo de los límites por ventana), `warnings` trae un elemento con
`code: "SCHEDULED_IN_PAST"`; si no, trae `[]`. El verbo del criterio es «avisa», no «rechaza» —S2
dice «rechaza» y S3 no—, y crear algo que ya ocurrió es legítimo: es histórico que HU-016 deberá
conservar. La comparación es `<`, no `<=`: agendado exactamente ahora no es pasado.

**S11** — Propiedad: cualquier familiar con vínculo **`ACTIVE`**, sin distinción de `role`. «Dueño»
significa el vínculo, que es donde vive la propiedad (`profiles-hexagonal` §2), no el rol `OWNER`:
HU-011 fijó permisos equivalentes y darle al principal la exclusividad de crear actividades reabriría
esa decisión. Se resuelve con `loadAccessibleSenior`, el mismo camino canónico de HU-005, así que
ajeno, inexistente, mal formado y el `id` de un `CAREGIVER` devuelven el **mismo** cuerpo `404`. El
`caregiverId` sale de la sesión y nunca del cuerpo.

**S12** — Crear **no** exige `linkStatus: 'LINKED'`. Un perfil `PENDING` puede tener actividades
esperando: el criterio habla de dueño del perfil, no de dispositivo reclamado, y preparar la rutina
antes de vincular el teléfono es el orden natural del panel. La regla de `profiles-hexagonal` §6
—«un perfil `PENDING` no es elegible para recolección de datos»— habla de recolectar del adulto
mayor, no de escribir para él. El slice `activities` **no** escribe `linkStatus` ni `seniorlinks`.

**S13** — Estado: enumeración cerrada `PENDING_APPROVAL | APPROVED | REJECTED` (`ActivityStatus`,
coherente con `PENDING|LINKED` y con `role`). HU-013 **sólo** escribe `PENDING_APPROVAL`, siempre,
sin campo en el cuerpo que lo permita pedir. Las transiciones, `approvedBy`, `approvedAt`, el
cuidador de confianza y el rechazo son de HU-017 y **no** se implementan acá.

**S14** — Campos persistidos: `seniorId`, `title`, `scheduledAt` (UTC), `timezone` (snapshot IANA),
`status`, `createdBy` (de la sesión), `createdAt`, `updatedAt`. Colección `activities`, modelo
`backend/src/shared/models/Activity.ts`, índice `{ seniorId: 1, scheduledAt: 1 }` para la consulta por
perfil que necesita la rutina de HU-018. **Fuera de HU-013**: repetición (HU-014), descripción,
edición (HU-015), borrado (HU-016), aprobación (HU-017), listado y rutina (HU-018), recordatorios.

**S15** — Un campo que esta HU no define se **rechaza** con `400 INVALID_BODY` y `details.field`, en
vez de ignorarse. Silenciar `repeat` o `description` haría que el panel creyera que los guardó, y
`repeat` es de HU-014: la frontera tiene que ser visible en la respuesta, no en la documentación.

**S16** — El sobre de éxito `{ activity, warnings }` se desvía del cuerpo plano de `seniors-api.md` y
esa desviación se declara en el contrato: la advertencia es del pedido, no del recurso, y meterla en
el recurso ensuciaría cualquier pin de cuerpo completo. El slice `activities` la mantiene como forma
propia (una lista futura será `{ activities: [] }`).

**S17** — Criterio 5: hoy ninguna ruta enumera actividades, así que «no aparece en la rutina» se
cumple por construcción y se pinea como (i) el estado escrito es siempre `PENDING_APPROVAL` y (ii) no
existe ruta de lectura en esta HU. La rutina real es de HU-018 y tendrá que filtrar
`status: 'APPROVED'`; queda escrito para que no se invente después.

**S18** — Códigos de error nuevos en `docs/error-handling.md`: `INVALID_TITLE` e
`INVALID_SCHEDULED_AT`, los dos `400`, con `details.field`. `INVALID_BODY` extiende su fila al campo
desconocido.

## Tasks

- **T1** · S6-S18 · contrato: `docs/activities-api.md` (la ruta, el sobre, la zona horaria, el estado,
  las advertencias y lo que la HU no expone) y `docs/error-handling.md` (las dos filas y la extensión
  de `INVALID_BODY`). Sin código de producción; se revisa antes de implementar. **Hecho: `625df5d`**,
  con el documento de feature en `0899894` y la frontera de entrega en `73aaac3`.
- **T2** · S1-S18 · skill `activities-hexagonal` en `.agents/skills/project/`, clonada del molde
  `profiles-hexagonal` (frontmatter + §1..§7), y su fila en la tabla de `AGENTS.md` y en el inventario
  de `.agents/skills/README.md`. Es la skill que la HU nombra y que no existía. **Hecho: `e33f539`.**
- **T3** · S7-S9, S13-S14 · dominio y persistencia: enumeración de estado, reglas de título y de hora
  de pared, fábrica de la actividad, modelo Mongoose con su índice, puerto y adaptador. **Hecho:
  `d1b4250`**, con las dos dependencias de fecha (`date-fns`, `date-fns-tz`).
- **T4** · S6, S10-S12, S15-S17 · caso de uso `CreateActivity` con reloj inyectable, traducción de
  errores, ruta y controlador, y el fake del arnés. **Hecho: `d94d5a4`**, con la composición
  corregida por el padre (L11).
- **T5** · S1-S5 · pins de aceptación: zona horaria con dos perfiles de zona distinta, los dos
  extremos del título (vacío y 61), fecha pasada con y sin advertencia, paridad de cuerpo completo del
  `404`, estado de nacimiento, campo desconocido rechazado. **Hecho: `fd2c5a2`**, con las sondas de la
  verificación independiente adoptadas como pins durables (offsets no enteros, `__proto__`, vínculo
  `REVOKED`, ausencia de toda ruta de lectura, reloj que lanza si se lo lee dos veces).
- **T6** · checks · `npm run typecheck`, `npm test` sin y con `MONGO_URL` (prefijo `chk-hu013-`),
  `npm run build`, verificación independiente si algún criterio toca riesgo alto, y revisión nativa
  por commit. **Hecho en parte:** `typecheck` limpio, **406/406** con replica set real, 337 pass + 69
  skipped sin base, `build` verde, y la verificación independiente con PASS en las doce specs. Falta
  la revisión nativa del tramo.
- **T7** · estado · corregir la frase de `docs/estado-del-proyecto.md` que dice que no hay modelo de
  actividades, y anotar el Sprint 2 como iniciado. **Hecho en este commit**: la tabla del Sprint 2
  arranca con la fila de HU-013 en 🟡 y el detalle de lo que existe y lo que falta.

## Log

- **L1** — Pedido del humano, textual: «Quiero arrancar HU-013 (crear una actividad) del backlog de la
  Plataforma de Acompañamiento para Adultos Mayores. Trabajá con ODD. … Sprint 1 backend cerrado:
  HU-001 a HU-012 implementadas, verificadas y desplegadas. `prod` = `03e677d`, pusheada, con el
  deploy de `prod.yml` disparado. 355/355 tests con replica set real, typecheck y build verdes. `main`
  = `2b9eb63`, **28 commits atrás de `prod`**. … Ojo: `AGENTS.md` está desactualizado en dos cosas —
  dice que el repo está «en reconstrucción desde cero» (falso: `backend/src` existe y compila) y que
  existe `backend/prisma/schema.prisma` (falso: `backend/prisma/` ya no está). No lo tomes como
  fuente de estado. … No hay app React Native. Todo lo que se entrega es backend; lo de pantalla queda
  como contrato. … (a) alinear `main` a `prod` por fast-forward y ramificar HU-013 desde `main`; (b)
  ramificar HU-013 desde `prod` (`03e677d`) y arrastrar la diferencia. … **HU-013 no tiene contrato
  HTTP**: no existe `docs/activities-api.md`. Cruzad siempre `docs/*-api.md` contra lo que un
  documento de estado diga que falta … Diseñá las rutas, los códigos y los cuerpos, y que yo los
  apruebe antes de implementarlos, igual que en HU-011 y HU-012. … Test-first con rojo observado de
  verdad: el rojo tiene que fallar por el defecto o por el módulo inexistente, nunca por un test mal
  escrito. Los pins de «no se distingue» comparan el cuerpo serializado completo, no el status ni el
  mensaje. … Los commits en unidades revisables … Nada de push ni merge sin que te lo pida. …»
- **L2** — Grafo de git verificado antes de opinar, y **la premisa del humano sobre la distancia era
  incorrecta**: `git merge-base main prod` = `2b9eb634…` = tip de `main`; `main..prod` = **23**
  commits (no 28) y `prod..main` = 0, o sea que `main` es ancestro estricto y el fast-forward no
  reescribe nada. `git branch --contains 03e677d` = `hu-012-reasignacion-desvinculacion`, `prod` y
  `origin/prod`; `fff25cb` (HU-011) ya está en el log de `prod`, así que la historia de las dos ramas
  locales está contenida y no queda nada colgado.
- **L3** — Decisión de rama base: **opción (a)**, ratificada por el humano en L4. Razones: `main` es
  ancestro estricto (`prod..main` vacío), `docs/flujo-de-trabajo.md:32` exige que toda tarea viva en
  una rama creada desde `main`, y (b) deja `main` atrás sin comprar nada, porque el árbol resultante
  es idéntico y cada HU futura reabriría la misma pregunta. Costo aceptado: `main` local queda por
  delante de `origin/main` hasta que el humano decida pushear. Las ramas locales de HU-011 y HU-012 se
  dejan como están.
- **L4** — Aprobación del humano, textual: «ok apruebo incia con todo» — se ejecutan la opción (a) y
  las recomendaciones P1-P10 de la propuesta: campos acotados a HU-013, hora de pared resuelta por el
  servidor con snapshot de zona, `date-fns` + `date-fns-tz`, fecha pasada como advertencia `201`,
  enumeración de tres estados escribiendo sólo `PENDING_APPROVAL`, vínculo `ACTIVE` y no `LINKED`, sin
  distinción de rol, sobre `{ activity, warnings }`, `INVALID_TITLE`, y ninguna ruta de lectura.
- **L5** — Contrato escrito antes de tocar código (T1), siguiendo el orden de HU-011 y HU-012. Se
  verificó contra `docs/` que **no existía** ningún contrato de actividades: `docs/` sólo tiene
  `auth-api.md`, `pairing-api.md` y `seniors-api.md`; `docs/estado-del-proyecto.md:497-500` dice que
  no hay modelo de actividades, que en este caso es cierto. La única mención previa a actividades es
  `docs/error-handling.md` (fila de HU-012: revocar «no toca actividades ni bitácora»), que es una
  promesa de no-efecto, no una ruta.
- **L6** — Dos decisiones de contrato que la propuesta no cubría y se agregaron en T1, marcadas para
  el humano: (i) **campo desconocido rechazado** con `400 INVALID_BODY` en vez de ignorado, para que
  `repeat` (HU-014) no parezca guardado (S15); (ii) **sin header `Location`**, porque apuntaría a la
  ruta de lectura de HU-018, que no existe.
- **L7** — Medición del tamaño de la rama y su corrección: el aviso del arnés reporta **8283 líneas en
  25 commits** desde `origin/main`, porque `origin/main` quedó en `2b9eb63` y el fast-forward de
  `main` a `03e677d` trajo los 23 commits de HU-011/HU-012 sin autoría nueva. HU-013 son **2 commits y
  387 líneas** sobre `03e677d` (el documento de feature y el contrato). El corte de entrega es
  `03e677d`, no `origin/main`: revisar el diff contra `origin/main` sería volver a revisar dos HUs ya
  aprobadas y quemadas, y con 8283 líneas ni siquiera entra en el presupuesto de lente.
- **L8** — Skill `activities-hexagonal` escrita (`e33f539`) antes del código, para que el código nazca
  con la regla delante. Al registrarla se corrigió el conteo del inventario: `AGENTS.md` decía «11
  reglas» con una tabla de 10, y `.agents/skills/README.md` decía «10 reglas propias» y «nueve
  recuperadas… y dos desde cero», que sumaban 11 sobre 10 filas. Con `activities-hexagonal` son **11
  archivos: ocho recuperadas y tres nuevas**, y los dos documentos quedan coincidiendo con el disco.
- **L9** — Revisión nativa del candidato T1-T2 (linaje `review-f44f64c649b8fbd5`, una sola lente
  `readability`, tier **medio**, 6 archivos y 570 líneas): **aprobada**, autoridad quemada. Se revisó
  `03e677d..HEAD` y **no** `origin/main..HEAD`: el default del proveedor era `2b9eb63`, o sea el diff
  de 8465 líneas que vuelve a revisar HU-011 y HU-012 (L7). El primer START con el sha abreviado fue
  rechazado con `native-start-base-ref-unresolvable` —no crea linaje ni escribe nada— y se reenvió con
  el id de 40 caracteres. Un advisory **R2-001** (WARNING, informativo, sin corrección abierta y sin
  reabrir el candidato): el contrato mandaba un título ausente o no textual a `INVALID_TITLE` mientras
  S9 y la skill lo mandaban a `INVALID_BODY`, así que dos fuentes exigían códigos distintos sobre la
  misma entrada. **Corregido**: gana `INVALID_TITLE` para los tres casos, que es el precedente de
  `INVALID_NAME` en el alta de perfiles, y `INVALID_BODY` queda para los otros campos.
- **L10** — T3 en `d1b4250`, delegado a `gentle-ai-worker` (el backstop de contexto del padre). Siete
  archivos nuevos y las dos dependencias. **Rojo observado de verdad**: la suite falló por
  `ERR_MODULE_NOT_FOUND` de `domain/activity.ts` y de `MongooseActivityRepository.ts`, no por un test
  mal escrito. **Verde verificado por el padre, no tomado del reporte del worker**: `typecheck`
  limpio, **372/372** con replica set real y 304 pass + 68 skipped sin base, las dos corridas iguales
  al reporte. Decisiones donde el contrato callaba: `resolveScheduledAt` devuelve `Date | null` en vez
  de lanzar, porque el `400` lo arma T4; el hueco de un cambio de horario se detecta por round-trip
  con `formatInTimeZone`; el enum del estado se repite literal en el modelo (shared/models no importa
  slices) con un pin que compara las dos listas. **Hallazgo al cerrar**: el arnés de tests deja basura
  `chk-*` —cada corrida deja `<base>` y `<base>-invite` sin dropear— y había **27** bases acumuladas,
  20 de HU-011/HU-012 más `chk-prod-sync`; el archivo nuevo de HU-013 sí dropea la suya. Se limpiaron
  sólo las cuatro que creó esta sesión. Es deuda del arnés, no de T3, y queda anotada para que el
  humano decida.
- **L11** — T4 en `d94d5a4`, delegado al worker. Rojo observado por las diez rutas que respondían
  `404 NOT_FOUND` y por `ERR_MODULE_NOT_FOUND` de `CreateActivity.ts`. El worker declaró un desvío que
  **el padre rechazó**: como `server.ts` quedaba fuera de sus superficies, dejó las dos deps nuevas de
  `SeniorsDependencies` como opcionales y la composición armaba el adaptador Mongoose y el de
  propiedad **dentro del router**. Eso pone la instanciación de un adaptador fuera del composition
  root, que es lo que la skill `hexagonal` prohíbe, y hace que un olvido de cableado en producción
  caiga silencioso en Mongo. Corregido: las dos deps son obligatorias, `server.ts` las instancia y el
  arnés pasa el adaptador **real** sobre el repositorio falso, así los pines de HTTP ejercitan el
  camino canónico de propiedad en vez de un doble que devuelve lo que el test quiera. Checks después
  del cambio: `typecheck` limpio, 22/22 en los dos archivos nuevos, **394/394** con replica set real,
  326 pass + 68 skipped sin base, `build` verde. También se borraron las cuatro bases `chk-hu013-*`
  que dejaron las corridas y el scratch del worker en `/tmp`.
- **L12** — Lo que HU-013 deja escrito y no implementado: la rutina de HU-018 tiene que filtrar
  `status: 'APPROVED'`; `approvedBy`/`approvedAt` y el cuidador de confianza son de HU-017; la
  dependencia `date-fns`/`date-fns-tz` (`Risk: item 5`) entra con T3 y sirve también a HU-014 y
  HU-015; y el arnés de tests sigue dejando `<base>` y `<base>-invite` sin dropear en cada corrida
  (deuda ajena a esta HU, L10).
- **L13** — Verificación independiente (`gentle-ai-verify`) sobre `b3b889b`: **PASS en S6, S7, S8, S9,
  S10, S11, S12, S13, S14, S15, S16 y S17, sin bloqueadores**, con sondas propias contra Mongo real
  (cero escrituras en los cinco caminos denegados) y una sonda de reloj que **lanza en la segunda
  lectura**, que es la forma de pinear S10 sin depender de dos lecturas del reloj. Tres observaciones,
  ninguna FAIL, y las tres eran mías: (i) la fila de `INVALID_BODY` del contrato prometía cubrir «un
  campo del tipo equivocado», pero los dos campos de la HU tienen su propio código (`title: 42` es
  `INVALID_TITLE`), así que esa cláusula quedaba muerta; (ii) un `:id` **vacío** no matchea la ruta y
  responde el `404` genérico de la app, cosa que el contrato no decía (es comportamiento preexistente
  del ruteo); (iii) el contrato no declaraba qué pasa con un `timezone` de perfil que el runtime no
  conozca —el código responde `400 INVALID_SCHEDULED_AT`, que es lo seguro, pero no estaba escrito—.
  Las tres corregidas en `docs/activities-api.md` y `docs/error-handling.md`. Las sondas del
  verificador se adoptaron como pins durables en `fd2c5a2`, con tres correcciones de tipos porque las
  había escrito sin pasar `tsc`.
- **L14** — Revisión nativa del tramo de código, y el round que no cerró. El primer intento cubrió
  `6c32f78..HEAD` (3009 líneas, lentes `risk` + `reliability`) en el linaje
  **`review-60816dc04453403f`**: el revisor `risk` excedió el tope de 120 s de stream-idle del
  proveedor y murió a los 196 s sin devolver nada, el de `reliability` no llegó a correr y el linaje
  quedó en `reviewing`. Nada se quemó. El humano eligió **revisar por commit**: T3 solo, en un
  worktree efímero en `961e9c4`, linaje **`review-c7b2750e8cbdd7ba`** (841 líneas). Ahí los dos
  revisores terminaron y el proveedor exigió refutador, que **corroboró un BLOCKER real: R3-001** —
  el `after` de `activityRepository.mongo.test.ts` dropeaba la base derivada mirando solo
  `MONGO_URL === ''`, así que apuntar `MONGO_URL` a una base real hacía fallar cada pin cerrado y aun
  así conectaba y borraba: la limpieza esquivaba el guard del propio arnés. **Corregido** (`13d43b9`
  en el worktree, traído a la rama como `84e8ecc`, 36 líneas de diff): los pines y la limpieza
  comparten una sola predica, con un pin propio. Prueba real, no lectura: un canario en
  `mearn_db-activities` **sobrevive** a una corrida con `MONGO_URL` hostil, que es exactamente lo que
  el código viejo borraba. **La revisión no pudo cerrarse**: la ruta de plan de corrección rechaza
  cuatro veces con `capture-binding-rejected` el binding que el propio STATUS emite (string y objeto,
  con el schema y los hashes vigentes), así que el linaje queda en `correction_required` y la
  corrección se reporta como aplicada y probada **sin** validación del proveedor. Es un defecto de la
  herramienta, no del candidato. El worktree `/tmp/hu013-w1` se borró; quedan **cuatro linajes
  abiertos** —`review-74e80bcf588a91d9` y `review-b4a1f8f1e9ce85b5` de HUs anteriores, más
  `review-60816dc04453403f` y `review-c7b2750e8cbdd7ba` de este round—, y abandonarlos o resetearlos
  pide autorización explícita del humano.
- **L15** — Revisión nativa de T4+T5 en un segundo worktree efímero (`/tmp/hu013-w2`), linaje
  **`review-eac73ab37dd1044c`** (2229 líneas, lentes `risk` + `reliability`): los dos revisores
  terminaron (96 s y 172 s) y el candidato quedó **aprobado y quemado**, con un advisory `R3-001`
  (WARNING, informativo) en `activitiesAuth.mongo.test.ts`: la base era un nombre **fijo** —dos
  corridas en el mismo host, o dos shards de CI, se pisaban los datos— y la limpieza vivía dentro del
  `try` después de los asserts, así que un fallo dejaba la base sembrada. **Corregido en `b4d8238`**:
  la base se deriva de `MONGO_URL` (`<base>-auth`), el guard es el mismo del arnés y la limpieza corre
  en un `after`. Verificado: con base derivada no queda residuo y con un `MONGO_URL` hostil el guard
  cierra la corrida. Era la misma clase de defecto que el BLOCKER `R3-001` de T3, y ahora está cerrada
  en los dos archivos.
- **L16** — Estado de la revisión nativa al cerrar el round, sin adornos: `review-f44f64c649b8fbd5`
  (T1/T2), `review-59cfe87f28c1c8a2` (fix del código de título) y `review-eac73ab37dd1044c` (T4/T5)
  están **aprobados y quemados**. `review-60816dc04453403f` quedó en `reviewing` por el cuelgue del
  revisor y no se usa: el humano eligió revisar por unidad y esa unidad ya está cubierta por las
  otras. **Lo único sin validación del proveedor es la corrección de T3** (`review-c7b2750e8cbdd7ba`,
  `correction_required`): el fix está en la rama (`84e8ecc`) y probado con canario, pero la ruta de
  plan de corrección rechazó cuatro veces el binding que emite su propio STATUS. Sospecha de causa,
  anotada para no repetir el gasto: el plan se declaró **después** de commitear la corrección, y el
  proveedor podría estar tratándolo como candidato ya cambiado. La próxima vez: declarar el plan
  antes de tocar el archivo.
- **L17** — Revisión nativa del delta de `b4d8238` en el linaje **`review-dd6b117b8bb179b6`**
  (73 líneas, `risk` + `reliability`): **aprobada y quemada**, con tres
  hallazgos y sólo uno refutado. `R1-001` era un CRITICAL —una URL con `%2F` podía escapar del espacio
  `chk-` y borrar otra base— y el refutador **lo refutó**; `R3-001` (que el path decodificado se
  reasignara sin normalizar, así que la base borrada no era la validada) y `R3-002` (la limpieza
  conectaba aunque el setup nunca hubiera funcionado, pagando un segundo timeout) eran **ciertos y
  míos**. Cerrados en **`546857b`** con un helper único en `backend/tests/support/mongoTestDb.ts`:
  el nombre se normaliza a **UN** segmento que empiece con `chk-`, `isolatedUrl` devuelve `null` si el
  guard rechaza, y la limpieza sólo corre si el archivo llegó a conectar. Probado caso por caso —
  barra final normaliza, segundo segmento y `%2F` rechazan, `prod` rechaza, `chk-x` aísla— y la suite
  entera sigue en **407/407** con replica set real.
- **L18** — Revisión nativa del helper, linaje **`review-25b69ad9bd8015b8`** (140 líneas, `risk` +
  `reliability`): **aprobada y quemada**, con un advisory `R3-001` que era cierto —el guard no tenía
  **pin propio**; sus rechazos se habían comprobado con una sonda de una línea que no queda—.
  Cerrado en **`96d83bb`** con `backend/tests/mongoTestDb.test.ts`: seis casos sin Mongo (un segmento
  `chk-` aceptado, barra final normalizada, segundo segmento rechazado, `%2F` rechazado, `prod`
  rechazado, URL vacía o que no parsea). Suite: **413/413** con replica set, 344 pass + 69 skipped sin
  base. Observación honesta al cerrar: en la corrida completa en paralelo quedó atrás la base derivada
  `-auth`, que en aislamiento sí se dropea; la limpieza del arnés no es del todo confiable bajo
  `node --test` y necesita UN teardown compartido. Es la misma deuda que L10, ajena a HU-013, y queda
  anotada para no confundirla con un defecto del slice.

