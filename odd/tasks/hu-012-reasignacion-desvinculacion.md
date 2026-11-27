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

**S9** — El último vínculo activo no se revoca: si `DELETE /api/seniors/:id/caregivers/:caregiverId`
dejaría el perfil con cero vínculos `ACTIVE`, responde `409 LAST_CAREGIVER` y no escribe nada. Un
perfil sin vínculos queda huérfano para siempre: ninguna ruta crea un vínculo desde cero, porque la
invitación de HU-011 exige un invitador ya vinculado.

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
exclusividad para revocar reabriría una HU cerrada. Revocar el vínculo del `OWNER` deja el perfil sin
principal y eso se permite; lo que no se permite es dejarlo con cero vínculos (S9). Un perfil ajeno o
inexistente responde `404`, nunca `403`.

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
  `docs/error-handling.md` (fila `LAST_CAREGIVER`), `docs/estado-del-proyecto.md` (fila HU-012 y
  §14). Sin código de producción; se revisa antes de implementar.
- **T2** · S7-S10, S14 · revocar el vínculo de un familiar: transición de dominio, `revokeCaregiverLink`
  en el puerto y su adaptador Mongoose, caso de uso `RevokeCaregiverLink`, ruta y controlador.
  Tests primero, rojo observado.
- **T3** · S2, S6, S8, S12-S13 · desvincular el dispositivo: escritura condicional de `linkStatus` en
  el slice `pairing`, subida de `sessionVersion`, caso de uso, ruta y controlador. Tests primero.
- **T4** · S11 · reactivación explícita en la aceptación: `addCaregiverLink` reactiva el par revocado
  y se actualizan el comentario del puerto, la skill `profiles-hexagonal` y los pins de HU-011.
- **T5** · checks · `npm run typecheck`, `npm test` con y sin `MONGO_URL`, `npm run build`,
  verificación independiente (**Risk: item 1 + item 3**) y revisión nativa por commit.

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
