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
