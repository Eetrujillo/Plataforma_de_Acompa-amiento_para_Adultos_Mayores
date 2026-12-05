# HU-011 — Red de cuidadores por invitación y cuidador principal

Rama: `hu-011-red-cuidadores`, desde `main` (`2b9eb63`). Alcance de este round: **sólo backend**
(`/api/seniors/:id/invitations`, `/api/invitations/accept`, `/api/seniors/:id/primary-caregiver`).
La app React Native no existe en el repo: lo que vive en pantalla queda como contrato escrito.

Código: `backend/src/modules/seniors/` (el vínculo es de este slice), `backend/src/shared/models/`
(modelo de invitación y normalización de correo), contrato en `docs/seniors-api.md` y filas nuevas
en `docs/error-handling.md`.

## Specs

### Del backlog (HU-011, los 12 criterios literales de `docs/backlog.md:160-173`)

**S1** — «Un familiar ya vinculado puede incorporar a otro familiar al mismo adulto mayor.»

**S2** — «La invitación es un token propio de 32 bytes, independiente del QR del adulto mayor: en la
base queda solo su `sha256`, con `seniorId`, quién invitó, correo normalizado, vencimiento a 72 h,
`usedAt` y `revokedAt`.»

**S3** — «La respuesta al pedido de invitación es `202` siempre, exista o no una cuenta con ese
correo.»

**S4** — «El enlace se arma con `APP_URL` y viaja solo en el correo.»

**S5** — «La aceptación es atómica y exige sesión: el invitado se identifica con su propia cuenta,
nunca con la del invitado.» El segundo «invitado» del backlog es el invitador: la aceptación usa la
sesión de quien acepta, jamás la de quien invitó.

**S6** — «Usado, vencido y revocado responden el mismo `409`, sin distinguir cuál fue.»

**S7** — «Aceptar no modifica los vínculos existentes: los vínculos son aditivos.»

**S8** — «El invitador puede revocar una invitación pendiente, y el pedido de invitación tiene límite
por ventana.»

**S9** — «El nuevo familiar se identifica con su propia cuenta: no se comparte usuario ni
contraseña.»

**S10** — «Se puede asignar un cuidador principal entre los vinculados.»

**S11** — «Un familiar no vinculado no puede invitar ni asignar: responde 404, nunca 403.»

**S12** — «La incorporación queda registrada con quién la hizo y cuándo.»

### Del contrato HTTP (lo que decide este round, `docs/seniors-api.md`)

**S13** — Invitar: `POST /api/seniors/:id/invitations`, cuerpo `{ "email": "<correo>" }`. Guards
`requireSession` + `requireRole('CAREGIVER')`, y además vínculo `ACTIVE` con ese perfil: sin vínculo
responde `404 SENIOR_NOT_FOUND`, el mismo del slice, sin `details`.

**S14** — Éxito de la invitación: `202 Accepted` con `{ "expiresAt": "<iso>" }`, y el mismo `202`
byte a byte exista o no una cuenta con ese correo. Un correo con forma inválida es `400
INVALID_EMAIL` **antes** de tocar nada: no revela si la cuenta existe.

**S15** — Pendientes: `GET /api/seniors/:id/invitations` responde `200` con
`{ "invitations": [ { "id", "email", "invitedBy", "createdAt", "expiresAt" } ] }`, sólo las que
cumplen `usedAt: null`, `revokedAt: null` y vigentes. Es el soporte observable de S8 («revocar una
pendiente» exige poder verla y tener su `id`).

**S16** — Revocar: `DELETE /api/seniors/:id/invitations/:invitationId` fija `revokedAt` y responde
`204`. Una invitación inexistente, ya usada o ya revocada responde `404 NOT_FOUND`: no hay nada
pendiente que revocar.

**S17** — Aceptar: `POST /api/invitations/accept`, cuerpo `{ "token": "<43 caracteres base64url>" }`.
Guards `requireSession` + `requireRole('CAREGIVER')`, **sin** exigir vínculo previo: el invitado
todavía no lo tiene. El correo de la sesión tiene que ser el correo normalizado de la invitación.

**S18** — Forma del token: no cumplir `/^[A-Za-z0-9_-]{43}$/` es `400 VALIDATION_ERROR` (la forma es
pública, no revela nada). Todo lo demás —token desconocido, `usedAt` presente, `revokedAt` presente,
vencido, o sesión de otra persona— responde el **mismo** `409 INVITATION_NOT_USABLE`, byte a byte.

**S19** — Éxito de la aceptación: `201 Created` con el perfil por la proyección pública
(`toPublicSenior`) y el vínculo creado: `{ "senior": {...}, "link": { "seniorId", "caregiverId",
"role", "invitedBy", "createdAt" } }`. Nunca ficha médica.

**S20** — Cuidador principal: `PUT /api/seniors/:id/primary-caregiver`, cuerpo
`{ "caregiverId": "<24 hex>" }`, responde `200` con `{ "primaryCaregiverId": "<24 hex>" }`. El
vínculo objetivo pasa a `role: 'OWNER'` y el anterior vuelve a `'FAMILY'`, en una sola escritura
atómica. Un `caregiverId` sin vínculo `ACTIVE` con ese perfil responde `404 NOT_FOUND`, nunca 403.

**S21** — El principal es **etiqueta, no privilegio** (`profiles-hexagonal §2`, HU-005 S1/S2): los N
familiares siguen teniendo permisos equivalentes y ninguno queda en solo lectura. Asignar principal
no cambia ninguna autorización; la regla se pinea con un test, porque un `OWNER` con más permisos
reabriría una HU cerrada.

**S22** — La aceptación es atómica y falla cerrada: primero se reclama la invitación con una
escritura condicional (`usedAt: null`, `revokedAt: null`, vigente) y sólo el pedido que gana sigue;
después se escribe el vínculo con `addCaregiverLink`, que ya es idempotente y no revoca a nadie
(S7). Si la escritura del vínculo falla **después** del reclamo, la invitación queda usada y el
pedido responde `500`: se recupera invitando de nuevo, igual que el canje de HU-009 (S18). Un
vínculo `REVOKED` existente **no** se reactiva: reactivarlo es decisión explícita de HU-012.

**S23** — Un token por par `(seniorId, correo normalizado)`: emitir revoca la pendiente anterior de
ese mismo par antes de crear la nueva, con la forma de `pairing-generator §3`. Invitar al mismo
correo dos veces no da dos tokens vivos.

**S24** — Límite por ventana en el pedido de invitación, con la forma de los throttles vigentes
(`Map` en memoria por proceso, reloj inyectado, claves normalizadas, poda): por cuidador invitador y
por IP, `429 TOO_MANY_REQUESTS` con `retryAfterSeconds`. Config nueva por `readPositiveInt`:
`INVITE_TOKEN_TTL_MINUTES` (4320), `INVITE_THROTTLE_MAX` (10), `INVITE_THROTTLE_WINDOW_MINUTES`
(60), `INVITE_IP_MAX_ATTEMPTS` (20), `INVITE_IP_WINDOW_MINUTES` (15), declaradas en `env.ts`, en
`backend/env.sample` y en el `env.sample` de la raíz.

**S25** — El correo es un tipo propio del `EmailSenderPort` (`sendCaregiverInvitationEmail`), nunca
un reuso de `sendVerificationEmail` (`email-adapter` regla 5). El enlace se arma con `APP_URL` y no
consulta headers; viaja sólo en el correo (S4).

## Tasks

- **T1** · S13-S16, S20-S21, S24 · inline · contrato: `docs/seniors-api.md` (las cinco rutas y sus
  cuerpos), `docs/error-handling.md` (filas de `INVALID_EMAIL` e `INVITATION_NOT_USABLE`), los dos
  `env.sample`. Sin código de producción; se revisa antes de implementar.
- **T2** · S2, S18, S23 · inline · dominio: `domain/caregiverInvitation.ts` (forma y hash del token,
  TTL, los cuatro estados que colapsan en un solo veredicto, normalización del correo) y el modelo
  `shared/models/CaregiverInvitation.ts` con sus índices. Tests primero (rojo observado).
- **T3** · S2, S6, S8, S22-S23 · inline · persistencia: `CaregiverInvitationRepositoryPort` +
  adaptador Mongoose (crear revocando la pendiente anterior, reclamar atómico, revocar, listar
  pendientes) y escritura atómica del principal entre los vínculos. Doce pins contra Mongo real con
  prefijo `chk-*`.
- **T4** · S1, S3-S7, S9, S12, S22 · inline · aplicación: `InviteCaregiver` (202 siempre, throttle,
  enlace y correo), `AcceptCaregiverInvitation` (atómico, binding con la sesión, vínculo aditivo),
  `RevokeCaregiverInvitation`, `AssignPrimaryCaregiver`.
- **T5** · S13-S20, S24 · inline · HTTP: controlador y rutas, guards, montaje, composición en
  `seniors/index.ts` y `server.ts`, config nueva en `env.ts`.
- **T6** · docs · `profiles-hexagonal` (el principal como etiqueta y la invitación como única
  escritura de vínculos por HTTP), `docs/estado-del-proyecto.md` (fila HU-011), `email-adapter` (el
  tipo de correo nuevo).
- **T7** · checks · `npm run typecheck`, `npm test` con y sin `MONGO_URL`, `npm run build`,
  verificación independiente (**Risk: item 2**) y revisión nativa.

## Log

- **L1** — Pedido del humano, textual: «Leé, en este orden, antes de proponer nada: 1.
  odd/tasks/hu-009-canje-qr.md — sobre todo L1 a L9 (decisiones y advisories). 2. docs/backlog.md —
  la sección HU-011 completa y su contexto del Sprint 1. 3. docs/estado-del-proyecto.md — la tabla de
  HUs y la sección 14. 4. docs/pairing-api.md, docs/seniors-api.md, docs/auth-api.md. 5. Las skills
  obligatorias: .agents/skills/project/profiles-hexagonal y pairing-generator. (…) Quiero arrancar
  HU-011: red de cuidadores por invitación (token propio de 32 bytes por correo, sólo sha256 en la
  base, vencimiento 72h, 202 siempre, aceptación atómica con sesión, revocación, cuidador principal,
  404 nunca 403). Los 12 criterios de aceptación están literales en docs/backlog.md. Reglas: - Antes
  de escribir una línea, decime qué vas a hacer y esperá mi OK. - No inventes rutas ni endpoints.
  Cruzad siempre el contrato en docs/*-api.md antes de implementar algo que un documento de estado
  diga que falta: en HU-010 el estado afirmaba que faltaba un endpoint de regeneración y era falso, la
  ruta ya estaba asignada en el contrato. - Trabajá con ODD: documento de feature en odd/tasks/,
  test-first con rojo observado, commits en unidades revisables sobre rama propia. - Nada de push ni
  merge sin que te lo pida.»
- **L2** — Corrección al humano sobre su primera pregunta: la elección «¿mergeamos
  fix/pairing-lockout-advisories a main o ramificamos desde la rama de fixes?» no se aplicaba.
  `git diff main fix/pairing-lockout-advisories` da vacío, `git merge-base` devuelve `483c618` (la
  punta de la rama de fixes) y `git log -1 --format=%P 2b9eb63` da `62ac691 483c618`: el merge ya
  existía en `main` y `PairingLockoutPort` ya estaba en `main`. El humano confirmó después que
  pusheó el merge: `origin/main...main` es `0 0`.
- **L3** — Cruce de contrato antes de diseñar, con el precedente de HU-010 en la mano: HU-011 **sí**
  carece de contrato, verificado en los tres documentos. `docs/seniors-api.md` tiene cinco rutas y
  ninguna es de invitación; su sección de pendientes dice literalmente que el dominio modela el
  vínculo `FAMILY` y el repositorio sabe escribirlo, «pero no hay un contrato HTTP que lo use».
  `pairing-api.md` aclara que sus QR sólo vinculan. En código no hay ruta de invitación y
  `status: 'REVOKED'` no se escribe en ningún lugar del backend. Conclusión: las rutas de S13-S20 son
  diseño nuevo y se revisan como contrato antes de implementarse (T1).
- **L4** — Decisiones que se cerraron con evidencia en vez de pregunta: **correo verificado** no
  necesita guarda extra, porque `Login.ts:185` responde `403 EMAIL_NOT_VERIFIED` con
  `emailVerifiedAt === null` y toda sesión de cuidador ya viene confirmada; **cuidador principal** es
  etiqueta y no privilegio (S21), porque `profiles-hexagonal §2` y HU-005 S1/S2 ya decidieron que
  `role` es informativo y que nadie manda más.
- **L5** — Cuatro decisiones que el humano delegó («dale con lo que procede») y que quedan acá para
  poder revertirlas barato mientras el round sólo tenga documentos: **(a)** la aceptación exige que
  el correo de la sesión sea el correo normalizado de la invitación, y el desajuste responde el mismo
  `409` genérico para no confirmar que el token existe; la consecuencia —quien se registró con otro
  correo no puede aceptar— se resuelve re-invitando, sin tocar la base. **(b)** Un token desconocido
  colapsa en el mismo `409` que usado, vencido y revocado, a diferencia del `404` del canje de QR: un
  enlace de correo se reenvía, así que nada debe distinguir «nunca existió» de «ya se usó».
  **(c)** Emitir revoca la pendiente anterior del mismo par `(seniorId, correo)` (S23). **(d)** El
  correo de invitación se envía siempre que el pedido sea válido, exista o no cuenta: el `202`
  uniforme y el throttle son el freno, y el invitado se registra con ese correo y después abre el
  enlace.
- **L6** — `Risk: item 2` (tokens de invitación, binding con la sesión, autorización de quién invita
  y de quién asigna). No item 1: no hay migración ni borrado. No item 3: son rutas nuevas que pide el
  backlog, no el cambio de un contrato existente.
- **L7** — Implementación de T2 a T5 en cuatro unidades, test-first con rojo observado en cada una:
  `ae9e9ad` (dominio del token, modelo, traslado de la regla de correo a `shared/domain/text.ts`),
  `6cf42e0` (repositorio de invitaciones y escritura atómica del principal, con quince pins contra
  Mongo real), `5f41ad3` (los cinco casos de uso, el correo propio del puerto, las cinco rutas, la
  config y el montaje). Rojos: `ERR_MODULE_NOT_FOUND` en el dominio y en el repositorio, 12 de 12
  fallos de ruta en el archivo HTTP antes de existir las rutas. Verdes: `typecheck` limpio; **306/306**
  con replica set real; **260 pass + 46 skipped** sin base.
- **L8** — Decisiones que tomaron los workers y el padre aceptó, registradas para poder revertirlas:
  el enlace es `${APP_URL}/accept-invitation?token=…` (página del panel, análoga a `/verify-email`),
  y por eso se corrigió el comentario de `env.sample` que decía `/invitations/accept`; el límite por
  IP del invitador usa `LoginIpThrottle.check` + `recordFailure` porque el puerto no expone otro
  método de consumo — la semántica es «un cupo por intento aceptado» y el nombre del método es el
  único costo, no se amplió un puerto de un slice ya aprobado; y la aceptación lee el perfil con el
  vínculo recién escrito y, si ese vínculo estaba `REVOKED` (S22), con el del invitador, de modo que
  si los dos estuvieran revocados la respuesta es `500` con la invitación usada: es el borde que
  HU-012 tiene que cerrar, no una decisión de esta HU.
- **L9** — Frontera de entrega registrada: 4094 líneas autoradas en cinco commits, muy por encima del
  slice de ~400. La rama no se publica ni se mergea (decisión del humano); cuando se publique, la
  forma de entrega —tres o cuatro PRs encadenados por unidad, o uno solo asumiendo el costo de
  revisión— se decide ahí. `Risk: item 2`.
- **L10** — Verificación independiente (`Risk: item 2`): **PASS en S1-S25**, sin bloqueantes, sobre
  Mongo real y la pila Express real. Evidencia fuerte: el documento guardado tiene `tokenHash` y el
  token crudo no aparece en la base, en la respuesta ni en los logs; los cinco casos de la aceptación
  devuelven un cuerpo byte-idéntico; una sesión ajena deja la invitación pendiente y la persona
  correcta después recibe `201`; 8 reclamaciones simultáneas dejan un ganador; el 202 es idéntico con
  y sin cuenta y no hay ni una consulta a la cuenta; los cuatro intentos sin vínculo dan `404` y nunca
  `403`; tras el swap del principal los dos siguen leyendo la ficha médica. La primera corrida se colgó
  30 minutos en un `bash` sin reporte (misma incidencia que HU-009 L6) y se relanzó con sondas
  acotadas por `timeout`. El nodo de Mongo del arnés usó bases `chk-*` y se borraron al terminar.
- **L11** — Revisión nativa `review-f7b84555462dbfcb` sobre `6cf42e0..HEAD` (2897 líneas, lentes
  `risk` + `resilience`), escalada por item 2: **aprobada y quemada**, sin corrección. Seis advisories
  no bloqueantes, todos WARNING: `R1-001` y `R4-003` (una aceptación sobre un vínculo `REVOKED` previo
  responde `201` con la proyección pública leída con el vínculo del invitador, y consume la invitación
  sin dejar acceso: exposición de un vistazo y éxito enmascarado), `R1-002` (el límite por IP se
  registra antes de verificar el vínculo, así que un cuidador autenticado puede gastar el cupo de una
  IP compartida con `404`s), `R4-001` (el reclamo y el vínculo se escriben antes de leer el perfil: si
  esa lectura falla, `500` con vínculo activo e invitación usada), `R4-002` (si el envío del correo
  falla, la pendiente anterior ya quedó revocada y los contadores consumidos) y `R4-004` (**el `now`
  se captura antes de la lectura asíncrona y se reusa en el reclamo: una invitación que vence durante
  la lectura puede reclamarse con la hora vieja**). `R4-004`, `R1-001`/`R4-003` y `R1-002` son las que
  valen trabajo posterior; ninguna se corrigió acá, porque cambiar el candidato después de quemar la
  autoridad deja la aprobación cubriendo otro contenido.
- **L12** — Cobertura de revisión incompleta, registrada por honestidad: el candidato `3d68068..6cf42e0`
  (dominio y persistencia, 847 líneas) **no** se revisó de forma nativa. Lo que lo cubre hoy son los
  quince pins contra Mongo real y la verificación independiente; ninguna de las dos es una revisión.
- **L13** — Hardening de los advisories de L11, por pedido del humano («dale»), en tres unidades con
  rojo observado cada una: `R4-004` (el veredicto y el reclamo leen cada uno su hora; antes una
  invitación que vencía durante la lectura se reclamaba con la hora vieja), `R1-001`/`R4-003` (el
  perfil se lee SÓLO con el vínculo de la sesión que acepta; un vínculo `REVOKED` previo o una lectura
  propia vacía responden el mismo `409` con la invitación consumida, adiós al `201` leído con el
  vínculo del invitador y al `500` de ese borde) y `R1-002` (la propiedad del perfil se verifica antes
  de leer o registrar los límites, así que un `404` no gasta el cupo de una IP compartida). Commit
  `007739d`; **310/310** con base. `R4-001` queda mitigado por el mismo cambio; `R4-002` sigue abierto.
- **L14** — Revisión nativa del candidato de hardening (`review-b4a1f8f1e9ce85b5`, 248 líneas):
  **no se completó**. El lens `risk` falló dos veces con `Stream ended without finish_reason` (42 s y
  46 s, con 24 k y 27 k caracteres de razonamiento y cero texto), y el proveedor reofreció el mismo
  slot las dos veces. Misma causa, mismo síntoma: no se reintentó más. El linaje queda en estado
  `reviewing` con autoridad preparada y sin veredicto; su disposición (abandonar o dejarlo) es del
  humano, porque RESET y ABANDON son destructivos y requieren autorización explícita.
- **L15** — Revisión nativa del candidato de dominio y persistencia (`review-bdf3ed2b3a9c867f`, 847
  líneas, en un worktree temporal sobre `6cf42e0`): encontró un **CRITICAL** y el refutador lo
  sostuvo — `R3-001`, `issueInvitation` hacía `updateMany` + `create` fuera de transacción, así que
  dos emisiones simultáneas del mismo par podían dejar **dos tokens vivos**, contra S23. El comentario
  del puerto argumentaba que el daño era nulo («los dos suman a la misma persona»); era falso, el daño
  es que un token superado sigue sirviendo después de re-invitar. Corrección: índice parcial único
  sobre `(seniorId, email)` limitado a las filas pendientes, más un reintento acotado en el adaptador
  (commit `01e2c73`). El plan de corrección se declaró en 45 líneas y el cambio real midió 105: el
  proveedor lo aceptó igual y pidió validación dirigida.
- **L16** — El validador dirigido **rechazó la corrección** con `R3-REG-001`, y tenía razón: el
  reintento trataba cualquier duplicate-key como la carrera del par, pero un `tokenHash` repetido
  también choca contra su índice único, y en ese caso el segundo barrido revocaba una invitación viva
  recién creada y el pedido igual fallaba, dejando el par con **cero** tokens vivos. Arreglado en
  `ef6297c`: el reintento discrimina por `keyPattern` y sólo el índice del par califica. Pin nuevo
  (dos emisiones simultáneas del mismo par con el mismo hash): con el reintento viejo deja `0`
  pendientes y el pin falla; con el arreglo deja `1`. El linaje queda **escalado** y es terminal: no
  admite otra corrección, y el candidato final necesita una revisión nueva si se quiere cobertura.
  Checks: `typecheck` limpio, **312/312** con replica set real, 265 pass + 48 skipped sin base.
- **L17** — Estado de cobertura al cerrar el round: el candidato de hardening y el de dominio y
  persistencia **no** tienen revisión nativa aprobada. Lo que hay es verificación independiente PASS
  más estas dos revisiones (una sin veredicto por falla del proveedor, otra escalada). No se reporta
  como aprobado lo que no lo está.
- **L18** — Cobertura nativa del candidato final, en slices porque el rango completo (`2b9eb63..HEAD`,
  4462 líneas, 38 paths) fue rechazado por el proveedor con `lens_context_budget_exceeded` sin crear
  autoridad. Resultado por slice:
  - **Casos de uso + HTTP** (`6cf42e0..5f41ad3`, 2850 líneas): `review-5ad91127c0d72e08`, dos
    CRITICAL `deterministic` — `R1-001` y `R4-001`, los dos sobre la aceptación leyendo el perfil con
    el vínculo del invitador cuando el vínculo de la sesión estaba `REVOKED` (el 201 falso). Era el
    mismo defecto que `007739d` ya había corregido en la rama: la corrección se aplicó al candidato
    (86 líneas, `AcceptCaregiverInvitation` + el pin que afirmaba el 201), el validador dirigido la
    **aprobó** y la autoridad se quemó. Advisory `R4-002` sigue informativo.
  - **Hardening y los dos fixes de concurrencia** (`5f41ad3..HEAD`): `review-bf0107d9456f810e`,
    **aprobada y quemada**. Dos advisories no bloqueantes: `R4-001` **refutado** (el reintento puede
    dejar el par en cero si el segundo `create` falla tras revocar; el refutador lo descartó) y
    `R4-002` informativo (el límite por IP ya no cubre la lectura de propiedad, así que ids al azar se
    pueden sondear sin cupo).
  - **Dominio y persistencia** (`3d68068..6cf42e0`, 847 líneas): sin aprobación propia. Su linaje
    `review-bdf3ed2b3a9c867f` quedó **escalado** (el validador rechazó la primera corrección), y el
    `R3-001` que encontró más su corrección final (`ef6297c`) caen dentro del slice de hardening que sí
    se aprobó. Ningún archivo del candidato final queda sin una revisión aprobada que lo cubra, pero
    este slice **no** tiene veredicto como unidad: se dice así y no se presenta como aprobado.
  - **Linaje colgado** `review-b4a1f8f1e9ce85b5` (estado `reviewing`): sigue sin veredicto por la falla
    de transporte del proveedor. Abandonarlo es destructivo y necesita autorización explícita; queda a
    la espera de la decisión del humano.
