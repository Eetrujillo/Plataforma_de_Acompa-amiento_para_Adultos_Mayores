# HU-015 — Editar una actividad

Tercera HU del Sprint 2. Hace editable el slice `activities` de HU-013/HU-014: un `PATCH` que
reescribe las ocurrencias **presentes y futuras** de una serie, deja intacto el pasado y no toca el
estado de ninguna ocurrencia.

- **Rama**: `hu-015-editar-actividad`, cortada de `main` en **`05ed499`** (merge de HU-014).
- **Skills obligatorias**: `activities-hexagonal` y `activities-scheduler` (las dos ya existen).
- **Contrato**: `docs/activities-api.md` (sección nueva), `docs/error-handling.md` (códigos y
  advertencias).
- **Estado**: abierta.

---

## Specs

### Del backlog (HU-015, los tres criterios literales de `docs/backlog.md:203-207`)

**S1** — «Actualiza la información para las ocurrencias presentes y futuras.»

**S2** — «Preserva intacto el historial de cumplimiento de días pasados.»

**S3** — «Mantiene el estado "Completada" si la tarea de hoy ya estaba marcada.»

### Del contrato HTTP (lo que decide este round)

**S4** — La ruta es `PATCH /api/seniors/:id/activities/:activityId`, con los mismos dos guards que la
creación (`requireSession`, `requireCaregiver`) y el vínculo `ACTIVE` que resuelve el caso de uso. El
`:activityId` puede ser cualquier ocurrencia de la serie: la unidad que se edita es la **serie**, no
el documento.

**S5** — El cuerpo acepta **sólo** `title`, `localDateTime` y `repeat`, todos opcionales, y exige al
menos uno. Campo desconocido es `400 INVALID_BODY` con `details.field`; cuerpo vacío o que no es
objeto es `400 INVALID_BODY` sin `details`. Un campo ausente **no se toca**.

**S6** — Los valores se validan con las funciones de HU-013/HU-014, una sola vez y en el mismo orden
de prelación: `title` → `400 INVALID_TITLE`; `localDateTime` → `400 INVALID_SCHEDULED_AT`; `repeat` →
`400 INVALID_REPEAT`. Ningún `400` consulta la base.

**S7** — La frontera entre historia y presente es el **día local del perfil**, no el instante: una
ocurrencia cuya fecha local es anterior a hoy es historia y no se lee para escribir, ni siquiera para
contar. Las de hoy y las futuras son editables. «Hoy» se calcula con el `timezone` guardado en la
ocurrencia (el snapshot de HU-013, que no se recalcula) y con el reloj del servidor leído **una sola
vez** por pedido.

**S8** — La serie se re-expande desde su **primera ocurrencia** (el ancla): la hora de pared y el
`repeat` guardados, o los del cuerpo si vienen. Un `localDateTime` nuevo mueve el ancla. La
re-expansión es la misma función de HU-014, así que `endsAt`, `maxOccurrences`, los días elegidos y el
hueco de un cambio de horario se comportan igual que al crear.

**S9** — La reconciliación **conserva identidad**: empareja primero por día local y después por orden
cronológico, escribe esas ocurrencias **en el mismo documento** (mismo `id`) y sólo inserta lo que
sobra y borra lo que falta. Editar el título de una serie no cambia ni un `id` ni un instante.

**S10** — La edición **nunca escribe `status`**: ni lo crea, ni lo transita, ni lo vuelve a
`PENDING_APPROVAL`. Una ocurrencia de hoy ya completada sigue completada porque su documento no se
reemplaza y su marca de cumplimiento no se toca. Es la mitad de S3 que este round puede cumplir; la
otra mitad —que exista la marca— es de HU-019.

**S11** — Una ocurrencia con evidencia de cumplimiento **no se borra nunca**: si su día deja de
pertenecer a la serie, se conserva como historia. El borrado filtra `completedAt` ausente, que hoy
siempre se cumple (el campo no existe todavía) y que HU-019 heredará sin tocar este código.

**S12** — Las ocurrencias nuevas nacen con la fábrica de HU-013, es decir `PENDING_APPROVAL`: la
edición no tiene parámetro para pedir otro estado. Cuando HU-017 gobierne la aprobación, su regla
decide si una ocurrencia nueva hereda el estado de la serie.

**S13** — Si después de re-expandir no queda **ninguna** ocurrencia de hoy en adelante, la respuesta
es `409 ACTIVITY_EDIT_CLOSED` y no se escribe nada. Una serie que ya es toda historia no se edita:
cambiarla exigiría reescribirla.

**S14** — El `:activityId` mal formado, inexistente, de otro perfil o de un perfil al que no se está
vinculado responde el **mismo** `404 ACTIVITY_NOT_FOUND` serializado. El perfil ajeno sigue siendo el
`404 SENIOR_NOT_FOUND` del slice, byte a byte igual al de HU-013.

**S15** — La respuesta es `200` con `{ activity, occurrences, warnings }`: `occurrences` son las
ocurrencias **de hoy en adelante** después de la edición, en orden cronológico, serializadas con los
mismos nueve campos de HU-013; `activity` es `occurrences[0]`; `warnings` es siempre un arreglo. Las
ocurrencias de días pasados no se devuelven: el cliente ya las tiene y el contrato dice que no
cambian.

**S16** — Las advertencias son las de HU-013/HU-014 sobre el resultado: `SCHEDULED_IN_PAST` si la
primera ocurrencia editable es anterior al reloj, `OCCURRENCE_SKIPPED` si la re-expansión omitió un
día sin hora de pared. Ninguna es un `400`.

**S17** — Al pasar a `ONCE`, la ocurrencia conservada **pierde** `seriesId` y `repeat` (vuelve a tener
la forma de un documento de HU-013). Al pasar de `ONCE` a `DAILY`/`WEEKLY`, todas las ocurrencias
comparten un `seriesId` nuevo. El JSON no expone ninguno de los dos campos, igual que en HU-014.

**S18** — La zona horaria no se reescribe: la ocurrencia conserva el snapshot con el que nació aunque
el perfil haya cambiado de zona, y la edición resuelve los instantes nuevos contra ese snapshot.

**S19** — `docs/activities-api.md` documenta la ruta, el cuerpo, la frontera del día, la
reconciliación y el sobre; `docs/error-handling.md` suma `ACTIVITY_NOT_FOUND`,
`ACTIVITY_EDIT_CLOSED` y la nota de que la edición no transita estados.

**S20** — Las skills `activities-hexagonal` (frontera: la edición ya existe) y `activities-scheduler`
(qué lee HU-015 de lo guardado) se actualizan donde dicen lo contrario.

---

## Tasks

| ID | Qué | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Documento de tarea, espejo en Engram y lista visible | — | doc | `docs(odd): open the HU-015 work unit` |
| T2 | Contrato HTTP y de errores | S19 | inline | `docs(activities): document the edit contract` |
| T3 | Planificador de la edición en el dominio + tests | S7-S11, S17 | inline | `feat(activities): plan the series edit in the domain` |
| T4 | Puerto, adaptador Mongoose, caso de uso, controller y ruta + tests | S4-S14, S16, S18 | inline | `feat(activities): edit a series in place` |
| T5 | Pines HTTP y Mongo de los tres criterios | S1-S3, S14, S15 | inline | `test(activities): pin the edit over HTTP and against Mongo` |
| T6 | Skills y cierre con la evidencia | S20 | inline | `docs(skills): teach the slice the edit surface` |

---

## Log

**L1** — Pedido del humano, textual: «dale con la siguiente HU». La siguiente en
`docs/backlog.md` después de HU-014 es **HU-015 · Editar una actividad** (Sprint 2).

**L2** — Decisión de repositorio, textual: «Integrar HU-014 en main y cortar desde main». `main` estaba
en `e4423a7` con la rama `hu-014-repetir-actividad` cerrada y aprobada pero sin integrar. Se hizo
`git merge --no-ff` → `05ed499` (`merge: bring HU-014 repetition into main`) y la rama de esta HU se
cortó de ahí, que es lo que exige `docs/flujo-de-trabajo.md` §2.

**L3** — Por qué la frontera es el día y no el instante: S3 habla de «la tarea de hoy ya estaba
marcada», y una tarea de hoy a las 08:00 con la edición a las 10:00 ya pasó. Con una frontera por
instante, S3 no podría cumplirse nunca: hoy es el único día donde lo completado y lo editable
coinciden. Por eso el corte es la fecha local del perfil.

**L4** — Por qué se conserva identidad y no se borra-y-recrea: la marca de cumplimiento de HU-019
cuelga del documento de la ocurrencia. Recrear el documento perdería el historial de hoy (S3) y el de
los días pasados (S2). De ahí que la reconciliación empareje por día, después por orden, y sólo
inserte/borre el excedente.

**L5** — `ActivityRecord` ya declara `seriesId` y `repeat` opcionales, pero el mapper de HU-014 no los
devolvía porque el JSON de una ocurrencia no los expone. La edición necesita leerlos, así que el
mapper los completa y el `toActivityResponse` del controlador sigue eligiendo nueve campos: el JSON no
cambia y el pin de HU-014 sigue verde.

**L6** — Orden de la implementación y su honestidad: el planificador del dominio (`seriesEdit.ts`) y su
pin (`activitySeriesEdit.test.ts`) se escribieron en el mismo paso, así que ahí **no** se observó un
rojo: la primera corrida fue verde (14/14). El rojo sí se observó en la capa siguiente:
`updateActivity.test.ts` corriendo antes de que existiera `UpdateActivity`, con 0 casos pasando y el
fallo de importación como evidencia.

**L7** — Dos bloqueos los resolvió el padre, no el worker, y los dos eran míos:
- el puerto creció (`findById`, `listSeries`, `applySeriesEdit`) y la clase local `Repo` de
  `tests/activityTimezones.test.ts` dejó de satisfacerlo: se le agregaron tres stubs inertes porque ese
  archivo pina la resolución de zonas del alta, no la edición;
- el pin de S16 que escribí tenía el fixture mal: con `endsAt: '2026-03-10'` inclusivo el día 10 **se
genera** —el dominio tenía razón— y con el reloj a las 12:00Z la ocurrencia de hoy ya había pasado.
  Se corrigió el fixture (`endsAt: '2026-03-09'`, reloj 05:00Z), nunca la aserción.

**L8** — Verificación, criterio por criterio:

| S# | Cómo se verificó |
| --- | --- |
| S1 | `activitiesEditApi.test.ts` (sólo las de hoy en adelante) + `updateActivity.test.ts` (pasado intacto) + `activitySeriesEdit.test.ts` |
| S2 | `activitiesEditApi.test.ts` compara el estado persistido de los días pasados antes y después |
| S3 | `activitiesEditApi.test.ts` siembra la ocurrencia de hoy en `APPROVED` y comprueba id y estado |
| S4/S14 | ruta con los dos guards, 401 sin sesión y 403 con rol `SENIOR`; los tres 404 de actividad con el mismo `res.text` |
| S5 | cuerpo vacío, campo desconocido y cuerpo que no es objeto, en el caso de uso y por HTTP |
| S6 | los cinco `400` con `details.field` y `findByIdCalls === 0` |
| S7 | frontera de día local con el reloj leído una sola vez (`clock.reads === 1`) |
| S8 | ancla movida, `endsAt` anterior, tope de serie y re-expansión idempotente |
| S9 | emparejamiento por día y por orden: ids preservados al mover de día, insertar y borrar el excedente |
| S10 | `status` sembrado en `APPROVED`/`REJECTED` sobrevive a la edición |
| S11 | pin Mongo: `completedAt` escrito con el driver crudo sobrevive al borrado, y su gemela sin marca sí se borra |
| S12 | las inserciones nacen `PENDING_APPROVAL` y heredan el título vigente (pin Mongo) |
| S13 | `409 ACTIVITY_EDIT_CLOSED` sin una sola escritura, por caso de uso y por HTTP |
| S15 | claves exactas del sobre y nueve campos por ocurrencia |
| S16 | las dos advertencias, por caso de uso |
| S17 | pasar a `ONCE` deja el documento sin `seriesId` ni `repeat` (`$unset` probado en Mongo) y `ONCE` → serie sella el `seriesId` nuevo |
| S18 | serie creada en Bogotá y perfil mudado a Madrid: el instante se resuelve contra el snapshot |
| S19 | `docs/activities-api.md` y `docs/error-handling.md` (`32eb697`) |
| S20 | las dos skills del slice (`docs(skills): teach the slice the edit surface`) |

Corridas: `npx tsc --noEmit` limpio en cada paso; `npm test` **sin** Mongo → **517 casos, 438 pasan,
0 fallan, 79 saltados**; `npm test` **con** replica set local (`?directConnection=true`) → **517/517, 0
saltados**; `drop-chk-dbs.mjs` no encuentra ninguna base `chk-*` y `listDatabases()` sólo muestra
`admin`, `config`, `local` y `mearn_db`.

**L9** — Revisión nativa del tramo, linaje **`review-9341b6c81030ffb1`** (tier `high`, 3 166 líneas,
lentes `risk` + `resilience` + `readability` + `reliability`): **cinco hallazgos BLOCKER/CRITICAL, los
cinco ciertos y míos**, corregidos en `89295fe` (**131 líneas de diff** contra un plan declarado de 131
y un presupuesto congelado de 200):

- `R2-001` / `R3-002` (un defecto visto por dos lentes): las dos reglas de la serie —`endsAt` y tope—
  se juzgaban contra el `scheduledAt` de la ocurrencia del path y no contra la **primera** ocurrencia
  de la serie, así que acortar una serie desde un día futuro respondía `400 INVALID_REPEAT`. Ahora el
  ancla es `current[0]`, que es desde donde el dominio re-expande.
- `R2-002` / `R3-001` / `R4-001` (un solo defecto visto por tres lentes): un plan que **sólo inserta**
  —una serie entera en el pasado reprogramada hacia adelante con `localDateTime` + `ONCE`— dejaba el
  sobre sin ocurrencia y respondía `500` **después** de escribir. Ahora `applySeriesEdit` devuelve las
  ocurrencias insertadas y el caso de uso las usa cuando no hubo ninguna actualización.

Dos pines nuevos cierran esos caminos: «acortar la serie desde una ocurrencia futura se juzga contra el
ancla» y «reprogramar una serie entera en el pasado hacia adelante inserta y responde». Suite después
de la corrección: **519 casos, 519 pasan, 0 fallan, 0 saltados** con replica set local (`typecheck`
limpio, cero bases `chk-*`).

**L10** — El paso de **validación dirigida** de la corrección quedó bloqueado: `gentle_review_capture`
rechazó tres veces el binding del validador con «collectBinding is missing or stale for current
STATUS», incluido el objeto completo con `fixClassifications`, `fixFindings` y `policyContent`. No hay
veredicto del validador, así que el linaje sigue en `correction_required` y **no** está quemado: la
entrega no depende de él, pero tampoco lo doy por aprobado. El huésped ofrece además un `review.start`
sobre el árbol acumulado de la rama contra `e4423a7`, que incluiría HU-014 —ya revisada y aprobada en
su propio tramo—; no se tomó sin decisión del humano.

**L11** — Cierre decidido por el humano: «Cerrar con los tests como evidencia». HU-015 queda cerrada
del lado servidor con `npm test` en **519/519** (replica set local) y `typecheck` limpio como
everificación, el linaje `review-9341b6c81030ffb1` queda documentado en `correction_required` —sin
veredicto y sin quemar— y no se abre un segundo linaje sobre la rama entera. El push, el PR y el merge
siguen siendo decisiones del humano; nada de este cierre autoriza entrega.

