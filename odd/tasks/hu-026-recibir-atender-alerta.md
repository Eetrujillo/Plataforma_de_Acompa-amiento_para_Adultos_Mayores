# HU-026 — Recibir y atender la alerta SOS (sólo backend)

Segunda HU del Sprint 3 con trabajo del servidor. La alarma sonora, el banner rojo, el mapa y el
silenciado son del binario del familiar/cuidador (otra sesión, otro worktree); lo que el servidor
tiene que sostener es lo que el backlog pide del lado del servidor: **el «Atendida» con quién y
cuándo**, **el detalle legible** (nombre del adulto mayor + hora exacta) y **un canal en tiempo real
AUTENTICADO** donde ninguna alerta llega a un cuidador ajeno.

- **Rama**: `hu-026-sos-recibir-atender-alerta`, cortada de `main` en **`c616104`**.
- **Skills obligatorias**: `sos-hexagonal` (la que gobierna este slice), `profiles-hexagonal` §1 (la
  propiedad del perfil y la etiqueta `OWNER`), `jwt-security` (la sesión del handshake), `ley-1581`
  (§ retención de la ubicación — no entra acá, entra en HU-027).
- **Contrato**: `docs/sos-api.md` (se amplía) y `docs/error-handling.md` (código nuevo si aparece).
- **Fuera de alcance**: las coordenadas GPS (HU-027), el push FCM (D1), las pantallas, y la entrega
  por WebSocket al panel del cuidador (es del otro worktree; acá se publica el contrato del evento).
- **Base de partida**: HU-024 en `main`, suite **707/707** y `typecheck` limpio.

---

## Specs

### Del backlog (`docs/backlog.md:316-326`, verbatim)

**C1** — «Emite alarma sonora y despliega un banner rojo destacado en menos de 10 segundos.» →
**cliente** (alarma y banner) + **S5** (el evento llega en el momento de la escritura, no por
sondeo).
**C2** — «Detalla el nombre del adulto mayor y la hora exacta de activación.» → **S1**.
**C3** — «Mantiene la alerta roja fija hasta que un familiar la marque como atendida.» → **S2**, **S3**.
**C4** — «Al marcar "Atendida" silencia la alarma, quita el banner y guarda quién la atendió y
cuándo.» → **S2** (silenciar y quitar el banner son del cliente; quién y cuándo son del servidor).
**C5** — «Muestra la ubicación recibida en un mapa interactivo centrado en la posición, con su marca
de tiempo.» → **HU-027** (D2: la alerta de esta HU no lleva coordenadas).
**C6** — «Muestra "Ubicación no disponible" si el SOS llegó sin coordenadas, sin romper la alerta.» →
**HU-027** (D2).
**C7** — «El canal en tiempo real exige autenticación: ninguna alerta de un adulto llega a un
cuidador ajeno.» → **S5**, **S6**.
**C8** — «Si el familiar no tiene la app abierta, la alerta llega igual por FCM: el canal en tiempo
real acelera, no reemplaza.» → **D1** (límite declarado, ver abajo).

### Del contrato (lo que decide este round)

**S1** — **El detalle de la alerta.** La hora exacta de activación ya viaja en la alerta
(`activatedAt`, de HU-024) y el **nombre** no se copia en `sosalerts`: su fuente única es el perfil
(`GET /api/seniors/:id`, HU-007, que ya devuelve `fullName`). Copiarlo en la alerta crearía un
segundo origen que se queda viejo cuando el perfil cambia. El panel compone perfil + alerta; el
evento del canal (S5) lleva la alerta con la misma forma que el `GET`.

**S2** — **«Atendida»: `POST /api/seniors/:id/sos/attend`, sin cuerpo, idempotente.** Escribe en UNA
sola escritura condicional sobre la alerta `ACTIVE` del perfil: `status: 'ATTENDED'`,
`attendedBy` = **la sesión** (nunca el cuerpo) y `attendedAt` = **el reloj del servidor leído una
sola vez**. Responde `200 { alert }` con la alerta ya atendida (los dos campos incluidos). Si no hay
alerta abierta —porque ya la atendió otro, o porque nunca hubo— responde `200 { alert: null }`: es
la misma forma de «no hay emergencia» que el `GET`, no un error, y no escribe nada. Un `null` de la
escritura condicional **no es conflicto y no se relee**: la alerta cerrada deja de ser «la abierta del
perfil», así que la respuesta del que llega segundo es `null` en los dos desenlaces —«atendida por
otro» y «nunca hubo»— y no hay respuesta perdida que recuperar (la diferencia con HU-017/HU-019, donde
el perdedor tenía que devolver la decisión del ganador).

**S3** — **Quién atiende: las TRES relaciones** (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`), la
misma autoridad que la lectura de HU-024 y por la misma razón: atender una emergencia exige verla, y
los permisos de los familiares vinculados son equivalentes salvo el acto de decidir actividades
(L14). No se exige `OWNER`: la etiqueta de cuidador de confianza no cambia ninguna autorización. Un
perfil ajeno, inexistente, mal formado o el de una sesión `SENIOR` que no es la suya es el mismo
`404 SENIOR_NOT_FOUND` uniforme.

**S4** — **Atendida una alerta, la siguiente presión es una alerta NUEVA.** El índice único parcial
sólo cubre `status: 'ACTIVE'`, así que la alerta atendida libera el perfil: no se reabre el
documento viejo (perdería `attendedBy`/`attendedAt`, que son historia) — se inserta otro. La regla
de la hora sigue viviendo en UN solo lugar (`ReportSos.keepOrMove`) y la creación sigue contando con
el `E11000`.

**S5** — **El canal en tiempo real, autenticado por sesión y con la audiencia calculada por el
servidor.** Socket.IO sobre el mismo `http.Server`. El handshake exige el JWT de sesión (la misma
verificación que el guard HTTP: firma **y** `sv` contra el usuario) y el socket se une a la sala de
SU usuario (`user:<id>`). La audiencia de una alerta **no la elige el cliente**: el servidor la
calcula de `seniorlinks` (`ACTIVE`) al publicar — el adulto mayor y todos sus familiares vinculados
— y emite el evento `sos:alert` a esas salas, con el sobre `{ kind, alert }` (`kind`:
`activated` | `attended`). Desvincular a un familiar lo saca de la audiencia del siguiente evento,
sin protocolo de suscripción que alguien pueda falsificar.

**S6** — **La entrega es del transporte, no del caso de uso.** El evento lo publica el controlador
después de una escritura exitosa, con el MISMO puerto y el MISMO mapeo de serialización del HTTP
(`toSosAlertResponse`), y **nunca rompe la respuesta**: si el canal falla, se registra un `warn` y el
`201`/`200` sale igual, porque la alerta ya está persistida y el panel la sigue viendo por `GET`.
Los casos de uso no conocen sockets.

**S7** — **Nada más se toca**: ni el perfil, ni `seniorlinks`, ni actividades, ni la bitácora, ni el
consentimiento. Atender una alerta escribe una sola fila de `sosalerts`.

## Límites declarados

**D1** — **Sin FCM en este tramo.** Un envío push necesita el token de dispositivo del familiar, y el
repo no tiene ninguna colección ni ruta que lo registre: esa pieza nace con el cliente que la produce
(la app del familiar, otro worktree). Publicar acá un emisor que nadie alimenta sería código muerto
que no se puede verificar. Queda declarado y **no se marca la casilla C8 del backlog**.
**D2** — **Sin coordenadas**: `location` es HU-027. La alerta sin coordenadas sigue siendo válida y
completa para esta HU.
**D3** — **El panel puede seguir consultando `GET …/sos`**: el canal acelera, no reemplaza la lectura
(HU-024/D2 sigue vigente como respaldo).

## Tasks

| ID | Qué | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Dominio + puerto + adaptador del «Atendida»: `ATTENDED`, la escritura condicional y su `null` sin relectura | S2, S4 | `modules/sos/{domain,application,infrastructure}` | 1 |
| T2 | Caso de uso `AttendSos`, controlador y ruta `POST /:id/sos/attend` + pins HTTP y Mongo | S2, S3, S4, S7 | `modules/sos`, `modules/seniors/infrastructure/seniorRoutes.ts` | 1 |
| T3 | Canal realtime: verificación de sesión compartida con el guard, audiencia por vínculos, servidor Socket.IO y puerto del notificador + pins de socket | S5, S6 | `shared/middlewares`, `modules/seniors/infrastructure`, `modules/sos/infrastructure`, `server.ts`, `app.ts` | 2 |
| T4 | Contrato `docs/sos-api.md`, `docs/error-handling.md`, skill `sos-hexagonal` y anexo del backlog | S1-S7, D1-D3 | `docs/`, `.agents/skills/project/sos-hexagonal/` | 3 |

## Log

**L1** — pedido del humano, verbatim (recorte del pedido del round):

> **HU-026 · Recibir y atender la alerta SOS** (`docs/backlog.md:316-326`)
> Lo que el servidor tiene que sostener: detalle de la alerta (nombre del adulto mayor + hora exacta de
> activación), «Atendida» con QUIÉN y CUÁNDO, la ubicación recibida si existe, y un canal en tiempo real
> AUTENTICADO (ninguna alerta llega a un cuidador ajeno).
> Estado hoy: la alerta nace y se queda `ACTIVE`; `attendedBy`/`attendedAt` existen en el modelo pero
> nadie los escribe; no hay `location`; no hay socket ni push.

**L2** — **decisión del humano** sobre el canal realtime (pregunta 1 del round), verbatim:

> como mejor sea pero ten en cuenta que solo tocas backend nada de las pantallas y que trabajans en un
> worktree

Se resuelve con **S5**: Socket.IO en el backend, autenticado por sesión y con la audiencia calculada
por el servidor; la pantalla y su cliente WebSocket son del otro worktree.

**L3** — **decisión del humano** sobre FCM (pregunta 2), verbatim:

> eso esta en la info pero si si le tine e que llegar la a alerta

La alerta **tiene que llegar**, y llega por el canal de S5 a la app abierta. El push con la app
cerrada queda como **D1** porque no existe ningún registro de token de dispositivo en el repo: el
envío no tendría destinatario que probar. La casilla C8 del backlog **no se marca** y el límite se
reporta al humano con esa razón.

**L4** — **decisión del humano** sobre la deuda de HU-024 (pregunta 4), verbatim: `Repair --preflight
(b)`. Los dos linajes `escalated` se inspeccionan en sólo lectura; **no** se implementa la
preservación del offset del cliente en `activatedAt` y el contrato sigue diciendo instante en UTC.

**L5** — decisiones propias del round (con su alternativa descartada): `POST …/sos/attend` en vez de
`PUT` porque es una acción sobre la alerta abierta y no el reemplazo de un recurso; `200 { alert:
null }` en vez de `404` o `409` porque «no había nada que atender» es el estado normal que el `GET`
ya modela así; las tres relaciones atienden en vez de exigir `OWNER` porque las etiquetas no cambian
autorizaciones (L14); la audiencia se calcula en el servidor al publicar en vez de aceptar
suscripciones del cliente porque el criterio C7 es justamente que el cliente no pueda pedir una
alerta ajena.

**L6** — evidencia del cierre de los tres commits: `npx tsc -p tsconfig.json --noEmit` limpio; suite
completa con replica set local (`chk-hu026`) **725/725, 0 fail, 0 skip** (base HU-024 en `main` = 707 +
los pines nuevos); `node scripts/drop-chk-dbs.mjs` sin bases `chk-*` en el plan; sin `location`, sin FCM
(D1) y sin tocar archivos de otros worktrees (`design/`, `docs/backlog-front.md`,
`docs/pantallas-front.md`, `mockup-de-adulto-mayor/`). Tramos: `4fd7b95` (Atendida), `39a8686` (canal
realtime) y el tramo de contrato/skill/backlog. El tamaño del round (≈1700 líneas) supera el corte de
~400 líneas por revisión: la frontera entre tramos está en los tres commits, y la revisión nativa se
pide por rango `committedOnly` sobre `main`.

**L7** — evidencia de T3 (canal realtime, S5/S6), rama `hu-026-sos-recibir-atender-alerta`, sin
commit (revisión pendiente):
- **RED** observado antes de implementar: `node --test tests/sosRealtime.test.ts
  tests/sosNotifier.test.ts` cae con `ERR_MODULE_NOT_FOUND` en los cinco módulos nuevos
  (`SosNotifierPort`, `SeniorSosAudiencePort`, `SosRealtime`, `SafeSosNotifier`,
  `SeniorSosAudienceAdapter`) — 2/2 archivos del round en fallo.
- **GREEN** focal: `node --test tests/sosRealtime.test.ts tests/sosNotifier.test.ts` →
  **8/8 pass, 0 fail** (pines: handshake sin token → `CONNECT_ERROR UNAUTHORIZED`; el vinculado
  recibe `kind: 'activated'` con la MISMA envoltura del `GET`; el familiar de OTRO adulto
  conectado a la vez no recibe nada; tras `POST …/sos/attend` llega `kind: 'attended'` con
  `attendedBy` de la sesión y `attendedAt` igual al del HTTP; tras la revocación del vínculo el
  siguiente evento ya no llega y el exvinculado responde `404` al atender).
- Intermedio: `node --test tests/sosAttend.test.ts tests/sosApi.test.ts tests/authLogin.test.ts`
  (los pines que comparten el guard refactorizado y el mapeo) → **48/48 pass, 0 fail**.
- Suite completa: `MONGO_URL='mongodb://127.0.0.1:4301/chk-hu026?directConnection=true' npm test`
  → **725 pass, 0 fail, 0 skipped** (base HU-024 en `main` = 707 + pines ya commiteados de
  T1/T2 [4fd7b95] + 8 nuevos de esta unidad; sin `MONGO_URL` la misma suite da 602 pass y 123
  skipped, que es la forma en que se corrió la base histórica).
- `npx tsc -p tsconfig.json --noEmit` → **limpio** (exit 0).
- Cierre: `MONGO_URL='mongodb://127.0.0.1:4301/chk-hu026?directConnection=true'
  node scripts/drop-chk-dbs.mjs` → "0 bases en el plan. Nada se borró" — no quedó ninguna `chk-*`.
- No se tocó ningún archivo fuera de las superficies listadas; sin `git add`/commit alguno.

**L8** — revisión nativa del round (linaje `review-3680bd2b5fd6c22a`, `baseRef` `c616104`, `committedOnly`,
lentes `risk`, `resilience`, `readability`, `reliability`, 30 archivos, tier `high` por escalado del
ítem 5, presupuesto de corrección 200).

- **R3-001 (CRITICAL, inferencial, del candidato) — cierto y corregido dos veces.** El `activated` se
  publicaba desde el registro que escribió `ReportSos`, después de un `await`: un «Atendida» podía
  cerrar esa misma alerta en el medio y el evento viejo llegaba después del cierre, volviendo a mostrar
  la emergencia ya atendida. Primera corrección (`8db541d`): el canal relee la alerta abierta al
  publicar y no entrega una activación que ya no está abierta. **El validador dirigido la rechazó y
  tenía razón**: la comprobación iba ANTES de leer la audiencia, así que esa ventana seguía abierta.
  Segunda corrección: la comprobación es la **última lectura del camino** y no hay ningún `await` entre
  ella y el `emit` síncrono (en Node el hilo es uno solo), con el pin que reproduce el orden exacto que
  el validador señaló —audiencia retenida, alerta cerrada en el medio— y que con la primera versión daba
  `['activated', 'attended']` y con la segunda `['attended']`.
- **El linaje quedó `escalated`** (`targeted_validator_rejected`, hallazgo R3-001): la autoridad está
  consumida y no se reintenta ni se libera por cuenta propia. La corrección real está en el árbol; la
  revisión del candidato corregido va por un **linaje nuevo**, no por esta autoridad.
- **Hallazgos no bloqueantes** (se corrigen en un commit posterior, nunca re-ejecutando la revisión):
  R1-001 refutado (el handshake no revalida la sesión socket por socket); R2-001 la línea vieja del
  documento que hablaba de «la relectura»; R2-002/R3-003 el comentario del pin de `sosNotifier` promete
  un pin HTTP que no está y `failNext` quedó sin uso; R2-003 el `catch` silencioso del controlador
  duplica el del envoltorio seguro; R3-002 las aserciones negativas del canal esperan sólo el evento
  ajeno; R4-001 el `publish` espera una lectura de Mongo en el camino de la respuesta; R4-002 el
  handshake no registra el error real de la sesión.
- **Verificador independiente: no disponible.** `gentle-ai-verify` falló con un error de
  autenticación del proveedor antes de entregar informe; no se reintenta (regla de verificador
  no disponible) y la verificación se sostiene con la suite propia y la revisión nativa.
