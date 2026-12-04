# HU-027 — Ubicación periódica y ubicación con la alerta (sólo backend)

Tercera HU del Sprint 3 con trabajo del servidor. El envío cada 30 minutos, el permiso del sistema, el
mapa y la tarjeta son del binario (otra sesión, otro worktree); lo que el servidor tiene que sostener es
lo que el backlog pide del lado del servidor: **las coordenadas adjuntas a la alerta** (o la alerta sin
ellas), **un punto de seguimiento consentido por perfil**, **la revocación del consentimiento sin perder
el vínculo ni las actividades** y **la purga a los 30 días**.

- **Rama**: `hu-027-ubicacion-seguimiento`, cortada de `hu-026-sos-recibir-atender-alerta` (toca el mismo
  modelo `sosalerts`, el mismo controlador y el mismo contrato; el PR es encadenado sobre el de HU-026).
- **Skills obligatorias**: `sos-hexagonal`, `ley-1581` (retención y revocación), `profiles-hexagonal`
  (el perfil y sus consentimientos).
- **Contrato**: `docs/location-api.md` (nuevo), `docs/sos-api.md` (la alerta con coordenadas),
  `docs/error-handling.md` (códigos nuevos).
- **Fuera de alcance**: el envío periódico del cliente, el permiso del sistema operativo, el mapa y la
  tarjeta de auxilio (HU-025, cliente).
- **Base de partida**: HU-026 en la rama anterior, suite **729/729** y `typecheck` limpio.

---

## Specs

### Del backlog (`docs/backlog.md:327-338`, verbatim)

**C1** — «Envía la ubicación cada 30 minutos mientras el dispositivo está vinculado.» → **cliente** (el
envío) + **S3** (el servidor la recibe y la guarda).
**C2** — «Adjunta las coordenadas GPS a la alerta SOS en el momento de la activación.» → **S1**.
**C3** — «Envía la alerta sin coordenadas si el GPS está desactivado o excede el tiempo límite.» →
**S1** (la alerta sin coordenadas es válida y completa).
**C4** — «Solicita el permiso de ubicación informando su uso exclusivo para SOS y seguimiento
consentido.» → **cliente** (el permiso del sistema) + **S4** (el consentimiento que el servidor guarda).
**C5** — «El seguimiento periódico se detiene al desvincular el dispositivo.» → **S3** + HU-012: el
desvínculo sube el `sessionVersion` del perfil y la sesión del dispositivo muere (`401`); el endpoint no
duplica esa regla.
**C6** — «El titular puede revocar el consentimiento de ubicación sin perder el vínculo ni las
actividades.» → **S4**.
**C7** — «Los puntos de seguimiento se purgan a los **30 días** de su captura mediante un job
programado.» → **S5**.
**C8** — «La ubicación adjunta a una alerta SOS **no** entra en esa purga: se conserva mientras exista la
alerta y se borra con ella.» → **S5**.
**C9** — «El texto de consentimiento informa esa retención, y una prueba verifica que el código y el
texto dicen el mismo plazo.» → **S6**.

### Del contrato (lo que decide este round)

**S1** — **Las coordenadas de la alerta son opcionales.** `POST /api/seniors/:id/sos` acepta un campo
`location` con la forma `{ "lat": -?n, "lng": -?n, "accuracy": n?, "capturedAt": "<ISO-8601>" }`.
Validación en UN solo lugar y UN solo código, `400 INVALID_LOCATION` con `details.field: "location"`:

| Caso | Resultado |
| --- | --- |
| `location` no es un objeto, o trae un campo que el contrato no define | `400 INVALID_LOCATION` |
| `lat` fuera de `[-90, 90]` o `lng` fuera de `[-180, 180]`, o no son números finitos | `400 INVALID_LOCATION` |
| `accuracy` presente y no es un número `>= 0` y `<= 10000` (metros) | `400 INVALID_LOCATION` |
| `capturedAt` no es un instante ISO-8601 con zona, no existe en el calendario, cae a más de **60 s** en el futuro o a más de **24 h** en el pasado | `400 INVALID_LOCATION` |
| `location` ausente | la alerta nace **sin coordenadas** y es válida (C3) |

La ventana se juzga contra el MISMO reloj leído una sola vez por pedido (el de `reportedAt`). La
serialización es aditiva: `alert.location` aparece **sólo** cuando existe, con los cuatro campos.
**La ubicación se fija al CREAR** (D2): un reenvío que mueve la hora **no** la reescribe — la coordenada
pertenece al primer toque que originó la emergencia, y el seguimiento de S3 cubre el resto.

**S2** — **Los puntos viven en colección propia.** `locationpoints`
(`backend/src/shared/models/LocationPoint.ts`): `seniorId`, `lat`, `lng`, `accuracy?`, `capturedAt` (del
cliente), `recordedAt` (del servidor). `timestamps: false`. Índices: `{ seniorId: 1, capturedAt: -1 }`
(la lectura del perfil) y `{ capturedAt: 1 }` (la purga por fecha de captura). Nunca guarda el token del
dispositivo ni ningún dato de sesión.

**S3** — **`POST /api/seniors/:id/location`**: guard `requireSession` + `requireActivityActor` y
autoridad fina **`SENIOR_SELF`** — el punto lo manda el teléfono del adulto mayor; un familiar vinculado
recibe `403 LOCATION_SENIOR_ONLY` y nada se escribe. Cuerpo OBLIGATORIO con la misma forma de S1
(`lat`, `lng`, `accuracy?`, `capturedAt` obligatorio), un código para todo: `400 INVALID_LOCATION`, y un
campo que el contrato no define es `400 INVALID_BODY` con `details.field`. La ventana de `capturedAt`
es **60 s en el futuro y 30 días en el pasado**: un punto más viejo que la retención se rechaza con
`INVALID_LOCATION` en vez de guardarse para que la purga lo borre enseguida. Responde `201 { location }`
con los seis campos, `recordedAt` del reloj del servidor leído una vez. `404 SENIOR_NOT_FOUND` uniforme
para ajeno, inexistente o mal formado. Sin consentimiento vigente (S4) responde `403
LOCATION_CONSENT_REQUIRED` y no escribe.

**S4** — **El consentimiento de ubicación es un dato del perfil y se puede revocar.** Campos nuevos en el
perfil del adulto mayor: `locationConsent: { grantedAt: Date | null, revokedAt: Date | null }` (los dos
`null` mientras nunca se otorgue). Dos rutas, las dos con la MISMA autoridad de S3 (`SENIOR_SELF`):

- `POST /api/seniors/:id/location-consent` (cuerpo vacío) → `200 { locationConsent }` con `grantedAt`
  del reloj del servidor y `revokedAt: null`. Idempotente: si ya estaba otorgado y vigente **conserva**
  el `grantedAt` original (el momento del consentimiento es historia y no se reescribe).
- `DELETE /api/seniors/:id/location-consent` → `200 { locationConsent }` con `revokedAt` del reloj del
  servidor, y **borra los puntos de seguimiento de ese perfil** en la misma operación: la finalidad
  desapareció y la Ley 1581 no admite conservar el dato sin ella. **NUNCA** toca el vínculo, las
  actividades, la bitácora ni la alerta —el `location` de un SOS no es un punto de seguimiento (C8)—.
  Idempotente: revocar lo ya revocado responde lo mismo sin escribir ni volver a borrar.

**S5** — **La purga a 30 días es un job explícito, no un barrido escondido.** Constante
`LOCATION_RETENTION_DAYS = 30` en el dominio; `PurgeLocationPoints` es un caso de uso con reloj
inyectado que borra `capturedAt < now - 30 días` y devuelve cuántos borró;
`backend/scripts/purge-location-points.mjs` lo dispara con `MONGO_URL` (por defecto sólo informa el plan;
`--apply` ejecuta), y el contrato documenta la línea de cron. **La ubicación de una alerta NO entra en la
purga**: vive en `sosalerts` y se borra con la alerta (un pin lo exige).

**S6** — **El texto dice el mismo plazo que el código.** `docs/location-api.md` informa la retención de
**30 días** y `docs/pairing-api.md` (el consentimiento que el adulto mayor ve al vincular) dice lo mismo;
un pin lee los dos documentos y exige que el número coincida con `LOCATION_RETENTION_DAYS`. Si el plazo
cambia en el código y no en el texto, la prueba falla.

## Límites declarados

**D1** — **Sin scheduler dentro del proceso**: la purga es un script idempotente que dispara un cron
externo. El proyecto no tiene scheduler y HU-022 ya declaró ese límite; agregar un `setInterval` al
backend sería un barrido escondido en otra HU.
**D2** — **La ubicación de la alerta se fija al crear**: el reenvío no la reescribe.
**D3** — **El envío cada 30 minutos es del cliente**: el servidor recibe, valida y guarda el punto; no
programa envíos.

## Tasks

| ID | Qué | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Coordenadas de la alerta: validador único, modelo, adaptador, serialización y `POST …/sos` con `location` + pins | S1 | `modules/sos/`, `shared/models/SosAlert.ts` | 1 |
| T2 | Puntos de seguimiento: modelo, puerto, adaptador, caso de uso `RecordLocation`, ruta y pins (HTTP + Mongo) | S2, S3 | `modules/location/` (slice nuevo), `shared/models/LocationPoint.ts` | 2 |
| T3 | Consentimiento: campos del perfil, puertos, `POST`/`DELETE …/location-consent`, bloqueo de S3 y borrado al revocar + pins | S4 | `modules/location/`, `modules/seniors/` | 3 |
| T4 | Purga: constante, caso de uso, puerto, script, pin del documento (S6) + pins | S5, S6 | `modules/location/`, `backend/scripts/` | 4 |
| T5 | Contrato `docs/location-api.md`, `docs/sos-api.md`, `docs/error-handling.md`, skill y anexo del backlog | S1-S6, D1-D3 | `docs/`, `.agents/skills/project/` | 5 |

## Log

**L1** — pedido del humano, verbatim (recorte del pedido del round):

> **HU-027 · Ubicación periódica y ubicación con la alerta** (`docs/backlog.md:327-338`)
> Coordenadas adjuntas a la alerta en la activación (o la alerta SIN coordenadas si el GPS falla o vence
> el tiempo), seguimiento periódico, y **purga a los 30 días** de los puntos de seguimiento —la ubicación
> de una alerta NO se purga: se borra con la alerta—.

**L2** — **decisión del humano** sobre el alcance (pregunta del round), verbatim: `Completa, con
revocación de consentimiento`. Entra S4 completo: campos del consentimiento en el perfil, las dos rutas
(`POST`/`DELETE …/location-consent`), el bloqueo del envío sin consentimiento y el borrado de los puntos
al revocar.

**L3** — **decisión del humano** sobre el mecanismo de purga: «como mejor te parezca desde que cumpla con
lo que se dice en el proyecto de las tecnologías». Se resuelve con **S5/D1**: caso de uso + script
idempotente que un cron externo dispara, porque el stack del proyecto no tiene scheduler y HU-022 ya
declaró ese límite. Alternativas descartadas: índice TTL de Mongo (purga el motor, pero no es un «job»
observable ni se puede probar el conteo, y su granularidad es de 60 s) y `setInterval` en el backend (un
barrido escondido que muere con el proceso).

**L4** — decisiones propias del round: la ubicación de la alerta es un objeto opcional con un solo código
`INVALID_LOCATION` (S1); se fija al crear y el reenvío no la reescribe (D2); el punto de seguimiento es
del adulto mayor y no de un familiar (`LOCATION_SENIOR_ONLY`, S3); un solo código para «no hay
consentimiento vigente» (`LOCATION_CONSENT_REQUIRED`, S4); revocar **borra** los puntos (la finalidad
desapareció) y nunca toca el vínculo ni las actividades (C6); la ventana del punto es 60 s al futuro y 30
días al pasado, es decir la misma retención (S3).

**L5** — evidencia al cierre de los cinco commits: RED observado antes de escribir los documentos — `node --test tests/locationRetentionDoc.test.ts` con los textos sin escribir: 2 fails («docs/location-api.md» sin crear, ENOENT; el consentimiento de `docs/pairing-api.md` sin la sección de la retención, assertion) —. GREEN: los 2 pines del texto en verde; `npx tsc -p tsconfig.json --noEmit` limpio; suite completa
`MONGO_URL='mongodb://127.0.0.1:4301/chk-hu027?directConnection=true' npm test` = **775 tests: 775 pass, 0 fail**; los 2 nuevos son los del texto S6/C9 (`locationRetentionDoc`; el pin C5 de la desvinculación ya venía del commit anterior); `MONGO_URL=… node scripts/drop-chk-dbs.mjs` después: 0 bases chk- sobrevivieron (reporte del script: «0 bases en el plan»; las derivadas ya quedó creadas y limpiadas por el teardown del arnés).

**L6** — T1+T2 implementados (test-first). RED observado antes de la implementación: con el código
existente, `POST …/sos` con `location` respondía `400 INVALID_BODY` (10 fails en `sosLocation`), la ruta
`…/location` no existía (`404 NOT_FOUND`, 10 fails en `locationPoints`) y el adaptador/modelo de los
puntos no existía (`ERR_MODULE_NOT_FOUND` en el pin Mongo). Después del GREEN: los tres archivos nuevos
en verde (24 tests), `npx tsc -p tsconfig.json --noEmit` limpio, y suite completa
`MONGO_URL='mongodb://127.0.0.1:4301/chk-hu027?directConnection=true' npm test` = **753 tests: 752 pass,
1 fail** — la base era 729/729. El único fail es un pin PREEXISTENTE de HU-024 que S1 reemplaza:
`tests/sosApi.test.ts:204-217` recorre `['status','location','reportedAt','id']` exigiendo que `location`
sea `INVALID_BODY` («la ruta sólo define activatedAt»); con HU-027/S1 `location` es un campo del contrato
y responde `400 INVALID_LOCATION` con `details.field: "location"`. El pin no está en las superficies de
edición de esta unidad: corrección propuesta al padre — quitar `'location'` del array del loop (una
línea), ya cubierto por los 9 casos `INVALID_LOCATION` de `tests/sosLocation.test.ts`.
`node scripts/drop-chk-dbs.mjs` corrido después: 0 bases chk- sobrevivieron.

**L7** — T3+T4 implementados (test-first). RED observado antes de la implementación: las 11 pruebas de
`tests/locationConsent.test.ts` fallaban con `404 NOT_FOUND` (las rutas `…/location-consent` no
existían), `tests/locationPoints.test.ts` no compilaba por la ausencia de `LOCATION_CONSENT_REQUIRED`
en `locationMessages.ts`, `tests/locationPointRepository.mongo.test.ts` fallaba con `repo
.deletePointsOfSenior is not a function` y `tests/purgeLocationPoints.test.ts` con
`ERR_MODULE_NOT_FOUND` (`PurgeLocationPoints.ts` no existía). Implementación: el consentimiento es un
subdocumento opcional del perfil (`shared/models/User.ts`, sin default; ausente/`null` = nunca
otorgado), con puerto propio del slice (`LocationConsentPort`) y adaptador sobre `users`
(`SeniorLocationConsentAdapter.ts`, mismo guard hex que el repositorio de seniors); dos rutas con la
MISMA autoridad del punto (S3), idempotentes por lectura y sin escritura en el 403/404; `POST` conserva
el `grantedAt` original o lo fija nuevo tras revocar (limpiando `revokedAt`), `DELETE` borra los puntos
de SÓLO ese perfil (nuevo puerto `deletePointsOfSenior` en el adaptador y en el doble del arnés) y
nunca toca vínculo/actividades/bitácora/alertas (pin por snapshot byte-idéntico de `sosalerts` con su
`location`, C8); un DELETE sobre «nunca otorgado» responde `{ grantedAt: null, revokedAt: null }` sin
escribir (decisión propia, pineada). `RecordLocation` exige consentimiento VIGENTE después de la
autoridad y antes del reloj (`403 LOCATION_CONSENT_REQUIRED`, código único, nada escrito). S5: la
retención vive en `domain/locationRetention.ts` (`LOCATION_RETENTION_DAYS = 30`, UNA definición que
comparten la purga y la ventana del punto); `PurgeLocationPoints` con reloj inyectado, corte estricto
(un punto EXACTAMENTE a 30 días sobrevive, el mismo borde que hace válido el punto en S3 y lo pinea el
test con el doble); `backend/scripts/purge-location-points.mjs` con forma de `drop-chk-dbs.mjs`,
exige `MONGO_URL`, lista el plan por defecto y sólo borra con `--apply` (más `--force` para host no
local), función exportada ejercitada por el pin — sin proceso hijo — y sin scheduler ni TTL (D1).
Verificación: `npx tsc -p tsconfig.json --noEmit` limpio; los cuatro archivos del unit en verde (32
tests) con `MONGO_URL='mongodb://127.0.0.1:4301/chk-hu027?directConnection=true'`; suite completa
`MONGO_URL='mongodb://127.0.0.1:4301/chk-hu027?directConnection=true' npm test` = **772 tests: 772
pass, 0 fail** (base antes del unit: 753 pass, 0 fail — 19 pruebas nuevas, y el pin de `sosApi` que
L6 dejaba pendiente ya llegó corregido en el commit de T2); `node scripts/drop-chk-dbs.mjs` después:
0 bases chk- sobrevivieron. El pin del secuenciador del texto de consentimiento (S6) queda para T5.

**L8** — revisión nativa del round. La revisión del candidato completo **no se pudo abrir**: `review.start`
devolvió `lens_context_budget_exceeded` (44 rutas, 4416 líneas) y la autoridad no se creó, así que el
proveedor pide cortes más chicos. Se revisó el corte de mayor riesgo, la **purga** (`review-25321f1aa6e87d51`,
base `f0f9bd3`, lentes `risk`, `resilience`, `reliability`, tier `medium`).

- **R3-001 y R4-PURGE-URI (CRITICAL, deterministas, del candidato) — ciertos y corregidos** (`6f76d68`):
  el script validaba `MONGO_URL` con `new URL()`, que **rechaza la cadena de un replica set** —varios
  hosts separados por comas, que es exactamente el despliegue del compose y de producción—, así que el
  job moría al arrancar y la retención de 30 días no corría nunca. Corrección: el contrato se valida por
  el esquema y los hosts se extraen a mano, con el guard de loopback sobre **todos** los hosts, y un pin
  que le pasa la cadena real del replica set, una `+srv` con credenciales y las que deben rechazarse.
- El linaje quedó en `correction_required` con `action_disposition: scope_changed` (mi commit de la
  corrección movió el árbol del candidato) y ofrece `review.recover` con sucesor
  `review-1457f1ee88d1737e`; **la recuperación pide autorización explícita del humano** y no la tomé.
- Los cortes de consentimiento, puntos y coordenadas de la alerta **no tienen revisión nativa**: la
  verificación independiente (`gentle-ai-verify`) tampoco entregó informe —timeout del proveedor— y la
  cobertura se sostiene con la suite completa y la revisión propia. Queda declarado como deuda, no como
  aprobado.
