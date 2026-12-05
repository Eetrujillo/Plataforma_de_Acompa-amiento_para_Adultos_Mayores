# HU-012 — Reasignación y desvinculación del dispositivo

Rama: `hu-012-reasignacion-desvinculacion`, desde `hu-011-red-cuidadores` (`fff25cb`), porque HU-012
edita los archivos que HU-011 creó o tocó (`seniorRoutes.ts`, `SeniorController.ts`,
`SeniorRepositoryPort.ts`, `MongooseSeniorRepository.ts`, `seniors-api.md`, `error-handling.md`,
`estado-del-proyecto.md`, los fakes del arnés). Alcance de este round: **sólo backend**. La app React
Native no existe en el repo (`docs/estado-del-proyecto.md` §14), así que el modal y el aviso en
pantalla quedan como contrato escrito.

Código: `backend/src/modules/seniors/` (el vínculo es de este slice) y `backend/src/modules/pairing/`
(la relación con el dispositivo es de este slice: `MongoosePairingSeniorWriter` es el único escritor
de `linkStatus`). Contrato en `docs/seniors-api.md`, `docs/pairing-api.md` y `docs/error-handling.md`.

**Frontera de la unidad de entrega**: la rama está apilada sobre `hu-011-red-cuidadores` (`fff25cb`),
y ese commit es el corte del slice. El diff rama-vs-`origin/main` incluye HU-011 (4439 líneas) y **no**
es una unidad revisable: la entrega son los commits de HU-012 sobre `fff25cb`, y el candidato de
revisión nativa es cada uno de ellos por separado.

## Specs

### Del backlog (HU-012, los cinco criterios literales de `docs/backlog.md:175-181`)

**S1** — «Solicita confirmación explícita mediante modal antes de desvincular.»

**S2** — «Invalida el token del dispositivo y revoca el estado de vinculación en el backend.»

**S3** — «La app del adulto mayor avisa al detectar la desvinculación y vuelve a la pantalla de
vinculación.»

**S4** — «Reasignar el perfil a otro familiar conserva las actividades y la bitácora, y corta el
acceso del anterior.»

**S5** — «Desvincular no borra el perfil ni sus datos históricos.»

### Del contrato HTTP (lo que decide este round)

**S6** — Desvincular el dispositivo: `DELETE /api/seniors/:id/device`, con `requireSession` +
`requireRole('CAREGIVER')` y además un vínculo `ACTIVE` con ese perfil. Sin vínculo responde el mismo
`404 SENIOR_NOT_FOUND` del slice, sin `details`. Éxito: `204` sin cuerpo. Efectos, en este orden:
(i) `sessionVersion++` del adulto mayor, que mata el JWT del dispositivo; (ii) `linkStatus:
'LINKED' → 'PENDING'` con escritura condicional sobre `linkStatus: 'LINKED'`. No revoca ningún
vínculo de familiar y no toca actividades ni bitácora.

**S7** — Desvincular a un familiar: `DELETE /api/seniors/:id/caregivers/:caregiverId`, mismos guards
y mismo `404`. Éxito: `204` sin cuerpo. Efecto: `SeniorLink.status: 'ACTIVE' → 'REVOKED'` sobre el
par `(seniorId, caregiverId)`. Revocar es desactivar, nunca borrar (`profiles-hexagonal` §2): el
documento del vínculo queda y sólo cambia `status`.

**S8** — Idempotencia e intentos sobre lo ya revocado: reintentar cualquiera de las dos rutas sobre
un recurso que **existe y ya está en el estado final** responde `204` sin cuerpo, sin efectos
nuevos. Un `caregiverId` que nunca tuvo vínculo con ese perfil, o un perfil sin vínculo con quien
pide, responde `404 NOT_FOUND`. Un `caregiverId` que no es `24` hex no llega al driver: mismo `404`.

**S9** — El vínculo del principal no se revoca en el acto: responde `409 CURRENT_OWNER` y no escribe
nada, porque la etiqueta se transfiere primero con `PUT /api/seniors/:id/primary-caregiver`. Con un
`OWNER` siempre activo — el alta lo crea, la asignación lo promueve sin degradar a nadie antes, la
reactivación es siempre `FAMILY` y el principal no se revoca —, revocar un `FAMILY` no puede dejar el
perfil sin vínculos activos. La regla es por documento: sin conteos, sin deshacer y sin transacción
(L9-L10), porque contar vínculos de varios documentos con una escritura compensatoria cambiaba una
carrera angosta por una clase más amplia de peligros (L8). Un perfil sin vínculos queda huérfano para
siempre: ninguna ruta crea un vínculo desde cero, porque la invitación de HU-011 exige un invitador ya
vinculado.

**S10** — Revocar a un familiar no borra nada más: ni el perfil, ni la ficha médica, ni la evidencia
de consentimiento de la Ley 1581, ni las actividades o la bitácora del perfil (S5). Tampoco toca el
vínculo del dispositivo: desvincular a un familiar y desvincular el dispositivo son operaciones
distintas y ninguna implica la otra.

**S11** — Reactivar un vínculo `REVOKED` deja de estar prohibido, y sólo ocurre en un lugar: la
aceptación de una invitación (HU-011), que es un acto explícito del invitado con su propia sesión.
`addCaregiverLink` pasa a reactivar el vínculo existente del par (`status → 'ACTIVE'`, `role →
'FAMILY'`, `invitedBy` del nuevo invitador, `createdAt` intacto) en vez de devolverlo sin cambios.
Sin esta decisión, revocar a un familiar lo bloquearía para siempre: la aceptación falla cerrada con
`409` cuando el vínculo no queda `ACTIVE`.

**S12** — El «token del dispositivo» es el JWT que devuelve `POST /api/pairing/redeem`; no se
introduce ningún almacén nuevo de credenciales. Invalidarlo es subir `sessionVersion` del adulto
mayor, la misma maquinaria de HU-004: el `sv` viejo deja de coincidir (`authMiddleware.ts:62`) y
toda sesión previa de ese usuario queda cerrada. No hay token de dispositivo hasheado en la base
porque nunca existió.

**S13** — `linkStatus` vuelve a `'PENDING'` al desvincular. El enum sigue siendo `PENDING|LINKED`:
`GeneratePairingQr` ya exige `PENDING` para emitir, así que el panel puede generar un QR nuevo sin
tocar la máquina de estados. No se agrega `UNLINKED`.

**S14** — Quién puede: cualquier familiar con vínculo `ACTIVE` con el perfil, sin distinción de
`role`. El principal es etiqueta, no privilegio (`profiles-hexagonal` §2, HU-005 S2): darle
exclusividad para revocar a otros reabriría una HU cerrada. Lo que sí es propio del principal es que
su propio vínculo no se revoca en el acto (S9): transferir la etiqueta es un pedido aparte y
explícito. Un perfil ajeno o inexistente responde `404`, nunca `403`.

**S15** — Reasignar no es una ruta nueva: es la composición de S7 (cortar el acceso del anterior, que
ocurre en el acto) con la superficie ya aprobada de HU-011 (el nuevo familiar entra aceptando una
invitación, o `PUT /:id/primary-caregiver` si ya estaba vinculado). No es atómico y no crea vínculos
sin aceptación.

**S16** — S3 es mitad servidor y mitad cliente. El servidor cierra su mitad con S6/S12: el token
viejo deja de valer. El `401` resultante es el genérico de siempre, a propósito
(`authMiddleware.ts:5`): no se agrega un código que distinga «te desvincularon» de «sesión vencida»,
porque eso cambia la semántica del auth y abre un oráculo nuevo. La mitad cliente (el aviso y la
vuelta a la pantalla de vinculación) queda documentada como contrato y **pendiente**, sin app.

**S17** — El modal de S1 es de cliente y no se implementa acá; el servidor no exige una confirmación
extra. La evidencia de consentimiento de la Ley 1581 que escribe el canje queda con el último valor
(comportamiento vigente de `MongoosePairingSeniorWriter`): no se agrega historial de evidencia.

## Tasks

- **T1** · S6-S16 · contrato: `docs/seniors-api.md` (las dos rutas, cuerpos y errores),
  `docs/pairing-api.md` (la nota «estos QR sólo vinculan» y el cruce con la desvinculación),
  `docs/error-handling.md` (fila del `409`), `docs/estado-del-proyecto.md` (fila HU-012 y §14). Sin
  código de producción. **Hecho: `1efa9e0`.**
- **T2** · S7-S10, S14 · revocar el vínculo de un familiar: transición de dominio, caso de uso, puerto
  y adaptador Mongoose, ruta y controlador. **Hecho: `4e4085d`.**
- **T3** · S2, S6, S8, S12-S13 · desvincular el dispositivo: escritura condicional de `linkStatus` en
  el slice `pairing`, subida de `sessionVersion`, caso de uso, ruta y controlador. **Hecho:
  `465f99d`.**
- **T4** · S11 · reactivación explícita en la aceptación, con los pins de HU-011 reescritos y la skill
  `profiles-hexagonal` alineada. **Hecho: `0888687`.**
- **T5** · checks · `npm run typecheck`, `npm test` con y sin `MONGO_URL`, `npm run build`,
  verificación independiente (**Risk: item 1 + item 3**) y revisión nativa. **Hecho en parte:** los
  tres comandos en verde y el verificador independiente corrido; la revisión nativa abrió cuatro
  CRITICAL sobre el deshacer compensatorio, corregidos en `3e52be2` (ver L8-L11). Los commits
  `f6c5876` y `3e52be2` son esa corrección.

## Log

- **L1** — Pedido del humano, textual: «Quiero arrancar HU-012 (reasignación y desvinculación del
  dispositivo) del backlog de la Plataforma de Acompañamiento para Adultos Mayores. Trabajá con ODD.
  … Sprint 1, backend: HU-001 a HU-011 cerradas, verificadas y con revisión nativa aprobada. HU-011
  (red de cuidadores por invitación) vive en la rama `hu-011-red-cuidadores`: 12 commits sobre `main`
  (`2b9eb63`), 312/312 tests con replica set real, 265 pass + 48 skipped sin base, typecheck y build
  verdes. Esa rama NO está pusheada ni mergeada. Nada de este repo se pushea sin que yo lo pida. …
  (a) mergear `hu-011-red-cuidadores` a `main` y ramificar HU-012 desde `main`; (b) ramificar HU-012
  desde `hu-011-red-cuidadores` y arrastrar las dos juntas. … HU-012 tampoco tiene contrato HTTP: …
  así que acá sí hay que diseñar las rutas y que yo las apruebe antes de implementarlas, igual que en
  HU-011. … Test-first con rojo observado de verdad … Los pin de "no se distingue" comparan el cuerpo
  serializado completo, no el status ni el mensaje. … Nada de push ni merge sin que te lo pida.»
- **L2** — Grafo de git verificado antes de opinar: `git merge-base main hu-011-red-cuidadores` =
  `2b9eb634aa4c5d222895ac94de027b3426a65150` = tip de `main`; HU-011 está 12 adelante y **0 atrás**;
  `git diff main hu-011 --shortstat` = 38 archivos, +4439/−45; `git diff main
  fix/pairing-lockout-advisories` vacío (esa rama ya está contenida en `main`). La premisa del humano
  sobre el estado de `main` era correcta.
- **L3** — Decisión del humano sobre la rama base: **opción (b)**, ramificar desde
  `hu-011-red-cuidadores`. Razón registrada: HU-012 edita nueve archivos que HU-011 creó o modificó,
  y desde `main` todos conflictúan. Costo aceptado: rama apilada, el merge order es HU-011 primero,
  y el candidato de revisión nativa es cada commit de HU-012, nunca el diff rama-vs-`main` (4439
  líneas exceden el presupuesto de lente de 2850).
- **L4** — Estado del terreno verificado antes de diseñar: no existe token de dispositivo en el
  backend (cero matches de `deviceToken`); el «token del dispositivo» es el JWT del canje validado
  por `sv`; `status: 'REVOKED'` está definido en el modelo y el dominio pero **no se escribe en
  ningún lugar**; `linkStatus` sólo lo escribe `MongoosePairingSeniorWriter`; `listCaregiversOfSenior`
  filtra `status: 'ACTIVE'`, así que un vínculo revocado desaparece del listado; el rol `SENIOR` hoy
  no tiene ninguna ruta.
- **L5** — Aprobación del humano, textual: «dale entonces como lo panteas» — se ejecutan la opción
  (b) y las recomendaciones D1-D9 de la propuesta: `sv` bump sin almacén nuevo (S12), `linkStatus` a
  `PENDING` (S13), reasignación por composición (S15), cualquier vínculo activo puede revocar (S14),
  `409 LAST_CAREGIVER` sólo por cero vínculos (S9), `204` idempotente y `404` para lo inexistente
  (S8), reactivación explícita en la aceptación (S11), evidencia de consentimiento con el último
  valor (S17), criterio 3 partido en mitad servidor cerrada y mitad cliente pendiente (S16).
- **L6** — Verificación independiente (`gentle-ai-verify`): PASS en S2, S4-S8, S10-S17, y **FAIL en
  S9**. El adaptador era leer-decidir-escribir: dos revocaciones simultáneas de los dos vínculos
  activos del mismo perfil dejaban cero vínculos, el huérfano permanente. Reproducido contra Mongo
  real con dos sesiones.
- **L7** — Primer intento de corrección (`f6c5876`): compare-and-set + conteo posterior + deshacer
  compensatorio, con un pin de concurrencia que pineaba el conjunto cerrado de resultados seguros
  («nunca cero activos; o gana uno o se rechazan los dos»). No se pinea «exactamente un ganador»:
  depende del timing.
- **L8** — Revisión nativa sobre `fff25cb..HEAD` (linaje `review-74e80bcf588a91d9`, cuatro lentes,
  degrado alto): **cuatro CRITICAL sobre `f6c5876`**. R1-ABA: el deshacer sólo filtraba por `_id` y
  `REVOKED`, así que un deshacer viejo podía resucitar un vínculo revocado después. R3-001: cuando
  el compare-and-set devolvía `null`, la respuesta `ALREADY_REVOKED` salía de la existencia sola, y
  el perdedor informaba `204` mientras el ganador restauraba el vínculo. R3-002: un conteo dentro de
  la ventana incluía al propio objetivo, y un fallo del conteo o del deshacer dejaba el perfil sin
  vínculos. R4-001: una muerte del proceso entre la escritura y el deshacer dejaba el último vínculo
  `REVOKED` para siempre, y el reintento contestaba `204`. Diagnóstico compartido: el deshacer
  cambiaba una carrera angosta por una clase más amplia de peligros.
- **L9** — Decisión del humano sobre el diseño de la corrección, elegida en la lista de tres: **regla
  del OWNER**. El vínculo del principal no se revoca en el acto; se transfiere primero con
  `PUT /api/seniors/:id/primary-caregiver`. Con un `OWNER` siempre activo, revocar un `FAMILY` no
  puede dejar el perfil sin vínculos: la regla es por documento, sin conteos, sin deshacer y sin
  transacción. El `409` pasa a `CURRENT_OWNER`.
- **L10** — Corrección aplicada (`3e52be2`): `revokeCaregiverLink` es una escritura condicionada a
  `{ status: 'ACTIVE', role: 'FAMILY' }` y, si no matchea, UNA lectura del par que clasifica
  `NOT_LINKED` / `ALREADY_REVOKED` / `CURRENT_OWNER`. Se borran el conteo, el deshacer y los helpers
  de dominio que quedaron sin uso. `assignPrimaryCaregiver` pasa a promover antes de degradar: si el
  objetivo se revoca en el medio, no degrada a nadie y el perfil conserva su principal.
- **L11** — El presupuesto de corrección congelado por el proveedor era de 200 líneas de diff y la
  corrección real mide 607 (224 adiciones, 383 borrados: borrar los pins del diseño descartado es la
  mayor parte). El plan de corrección no se puede enviar por encima del presupuesto: el linaje queda
  pendiente de liberación explícita del humano y la corrección se revisa como candidato nuevo.
- **L12** — Advisory abierto que deja esta HU, fuera del alcance de HU-012: dos
  `PUT /api/seniors/:id/primary-caregiver` simultáneos a destinos distintos pueden entrelazarse y
  dejar el perfil sin `OWNER`. No lo introduce esta HU y cerrarlo necesita serialización por perfil.
  Con la regla del OWNER, un perfil sin principal sigue siendo administrable (los `FAMILY` autorizan
  igual), pero pierde la garantía de S9 ante un `DELETE` posterior.
- **L13** — Ronda de hardening después de la aprobación, sobre los advisories **R1-001, R2-002, R3-001,
  R4-001 y R4-002** (R2-001 quedó refutado). `assignPrimaryCaregiver` pasó a leer el principal
  anterior, promover al objetivo con una escritura condicionada a su vínculo `ACTIVE` y degradar **un
  solo** documento. La regla literal de degradar al principal ajeno más antiguo leído *después* de
  promover quedó **roja en la ronda 4** del pin de concurrencia: con dos principales y una ronda que
  apunta a esos dos, cada petición degradaba la promoción de la otra. La forma que queda elige la
  víctima del conjunto anterior a la promoción y degrada sólo si esta petición cambió el rol, así que
  la carrera no puede dejar el perfil sin principal. Estado aceptado y documentado: el perfil puede
  quedar con dos principales —seguro, porque los dos autorizan y los dos están protegidos de la
  revocación— y una reasignación al principal vigente no lo repara. La skill `profiles-hexagonal` deja
  de citar `revokeLink`, que ya no existe, y el contrato de `PUT /primary-caregiver` deja de afirmar
  «una sola escritura atómica». Checks: `typecheck` limpio, **355/355** con replica set real, `build`
  verde.
- **L14** — La revisión nativa del commit de hardening (`e0a3d32`) quedó **escalada**, no aprobada,
  en el linaje `review-811f3ee1bea41a3c`: `action: stop`, `reason_code: native_stop_required`,
  `cause: unknown_causality`. El refutador **corroboró R3-001** citando el pin de concurrencia
  (`assignPrimaryCaregiverConcurrency.mongo.test.ts:58-66`, `:74-80`, `:167-173`) y dejó **R4-001 con
  causalidad desconocida**, que es lo que impidió abrir una corrección; el proveedor no entregó el
  texto de ninguno de los dos, sólo los identificadores y sus referencias de prueba. Antes de eso el
  candidato completo (`fff25cb..e0a3d32`) fue rechazado con `lens_context_budget_exceeded` —3339
  líneas ya no entran— y el primer intento del tramo murió con `ECONNRESET` en `review-risk`, que se
  resolvió con STATUS fresco y los bindings reofrecidos, sin replicar nada por transcripción.
- **L15** — Disposición del humano, textual: «dale con la a» — **se acepta la escalación** y el
  hardening queda en la rama como decisión del mantenedor, con la escalación anotada acá. No se
  revierte a `94ce445` (que sí está aprobado y quemado) y no se rehace el swap por tercera vez:
  cambiar código contra un hallazgo cuya causalidad el refutador no pudo determinar sería a ciegas.
  Queda como deuda el advisory L12: dos `PUT /primary-caregiver` simultáneos a destinos distintos
  pueden seguir dejando el perfil sin `OWNER`, y cerrarlo pide serialización por perfil. La entrega
  (commit, push, PR, merge) sigue siendo decisión del humano: nada se pusheó ni se mergeó.
