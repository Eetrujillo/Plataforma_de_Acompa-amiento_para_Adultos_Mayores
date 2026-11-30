# HU-014 — Repetir una actividad

Segunda HU del Sprint 2. Extiende el slice `activities` de HU-013 con repetición: una sola vez, todos
los días o días sueltos de la semana, siempre con fin o tope de ocurrencias.

- **Rama**: `hu-014-repetir-actividad`, cortada de `main` en **`e4423a7`**.
- **Skills obligatorias**: `activities-hexagonal` (reglas del slice, ya escrita) y
  `activities-scheduler` (la crea esta HU; no existía).
- **Contrato**: `docs/activities-api.md` (se extiende en T1) y `docs/error-handling.md`.
- **Estado**: abierta.

---

## Specs

### Del backlog (HU-014, los cuatro criterios literales de `docs/backlog.md:195-200`)

**S1** — «Permite "Una sola vez", "Todos los días" o días específicos de la semana.»

**S2** — «Exige marcar al menos un día al elegir la opción por días.»

**S3** — «Genera las ocurrencias en la rutina del adulto mayor en los días elegidos.»

**S4** — «La repetición exige fecha de fin o cantidad máxima de ocurrencias: no se generan ocurrencias
indefinidas.»

El backlog declara además la skill `activities-scheduler`, que no existe en
`.agents/skills/project/`. Crearla es parte de esta HU, igual que `activities-hexagonal` lo fue de
HU-013.

### Del contrato HTTP (lo que decide este round)

**S5** — El cuerpo de `POST /api/seniors/:id/activities` acepta un campo **opcional** `repeat`:

| `repeat.type` | Significado |
| --- | --- |
| ausente o `"ONCE"` | una sola ocurrencia: la de `localDateTime` |
| `"DAILY"` | todos los días |
| `"WEEKLY"` | los días que diga `daysOfWeek` |

**S6** — `WEEKLY` exige `daysOfWeek`: arreglo **no vacío** de enteros ISO-8601 únicos
(`1` = lunes … `7` = domingo), en cualquier orden. Vacío, ausente, repetido, fuera de rango o con un
valor que no es entero es `400 INVALID_REPEAT` con `details.field: "repeat"`. Este es el criterio S2.
Sólo `WEEKLY` acepta `daysOfWeek`: acompañando a `DAILY` también es `INVALID_REPEAT`, porque un campo
que el tipo no usa no se ignora.

**S7** — Toda repetición (`DAILY` o `WEEKLY`) exige **exactamente uno** de `endsAt` o
`maxOccurrences`. Ninguno, o los dos, es `400 INVALID_REPEAT`. Este es el criterio S4: no hay series
abiertas.

**S8** — `endsAt` es una **fecha local** con la forma exacta `YYYY-MM-DD`, interpretada en el
`timezone` del perfil, y no puede ser anterior a la fecha local de la primera ocurrencia.
`maxOccurrences` es un entero entre `1` y `366`. Fuera de rango, o `endsAt` malformado, es
`400 INVALID_REPEAT`.

**S9** — `ONCE` (o el campo ausente) no acepta `daysOfWeek`, `endsAt` ni `maxOccurrences`: mandarlos es
`400 INVALID_REPEAT`, no se ignoran.

**S10** — Cada ocurrencia conserva la **hora de pared** de `localDateTime` en el `timezone` del
perfil; su instante UTC se resuelve contra la zona, nunca sumando 24 h al anterior. Un `DAILY` que
cruce un cambio de horario mueve el instante UTC y deja la hora de pared igual.

**S11** — `DAILY` sin `daysOfWeek` genera **todos** los días; `WEEKLY` genera sólo los días elegidos,
incluido el de la primera ocurrencia si está entre ellos. Hoy es el día de `localDateTime`.

**S12** — Todas las ocurrencias de una serie comparten `seriesId`, guardan la regla `repeat` y nacen
en `PENDING_APPROVAL`, sin excepción y sin mirar la fecha (la regla de HU-013 §5 no cambia).

**S13** — La respuesta mantiene el sobre de HU-013 cuando no hay repetición: `201` con
`{ activity, warnings }`, **byte a byte** igual, así el pin de HU-013 sigue verde. Con `DAILY` o
`WEEKLY` devuelve `201` con `{ activity, occurrences, warnings }`: `activity` es la primera
ocurrencia, `occurrences` todas en orden cronológico y `warnings` **siempre** un arreglo. Cada
ocurrencia se serializa con **exactamente** los nueve campos de HU-013 (`id`, `seniorId`, `title`,
`scheduledAt`, `timezone`, `status`, `createdBy`, `createdAt`, `updatedAt`): la serie no agrega
`seriesId` ni `repeat` al JSON, porque el panel ya sabe qué pidió y un mapper menos es un lugar menos
donde divergir.

**S14** — `SCHEDULED_IN_PAST` se evalúa sobre la **primera** ocurrencia, con el mismo reloj del
servidor leído una sola vez. Una serie con la primera fecha pasada se crea igual y advierte.

**S15** — Si una ocurrencia de la serie cae en una hora de pared que **no existe** en esa zona (el
hueco de un cambio de horario), esa ocurrencia **se omite** y la respuesta agrega
`{ code: "OCCURRENCE_SKIPPED", message: … }`. No es un `400`: una serie larga no se rechaza entera por
un día raro. La primera ocurrencia no se omite nunca: si su hora no existe, es `INVALID_SCHEDULED_AT`
como en HU-013. Una ocurrencia omitida **no** consume el cupo de `maxOccurrences`, que cuenta
ocurrencias creadas, y la expansión lleva un tope duro interno de días candidatos (3660) para no
iterar sin fin.

**S16** — La autorización no cambia: cualquier vínculo `ACTIVE`, la misma ruta y los mismos guards, y
ajeno / inexistente / mal formado / `CAREGIVER` responden el mismo `404 SENIOR_NOT_FOUND` byte a byte.

**S17** — Modelo: `activities` suma dos campos **opcionales**, `seriesId` (`ObjectId`, compartido por
la serie; una actividad de HU-013 no lo tiene) y `repeat` (la regla normalizada). Un documento sin
ellos se lee como `ONCE`: no hay migración ni backfill. Índice nuevo `{ seriesId: 1, scheduledAt: 1 }`
para lo que HU-015 y HU-016 van a necesitar.

**S18** — Contrato y error: `docs/activities-api.md` documenta el campo, los tres tipos, la respuesta
con repetición y la advertencia; `docs/error-handling.md` agrega `INVALID_REPEAT` y
`OCCURRENCE_SKIPPED`.

**S19** — Skill `activities-scheduler` creada en `.agents/skills/project/`, con su fila en la tabla de
`AGENTS.md` y en el inventario de `.agents/skills/README.md`.

---

## Tasks

- **T1** · S5-S9, S13-S15, S18 · contrato: `docs/activities-api.md` (el campo `repeat`, la tabla de
  tipos, los dos sobres de respuesta, `INVALID_REPEAT` y `OCCURRENCE_SKIPPED`) y
  `docs/error-handling.md` (las dos filas nuevas). Sin código de producción; se revisa antes de
  implementar.
- **T2** · S19 · skill `activities-scheduler`: clonada del molde `activities-hexagonal` (frontmatter +
  §1..§7), con la regla de repetición, la hora de pared, los topes y la frontera de lo que no hace.
  Más su fila en `AGENTS.md` y en `.agents/skills/README.md`.
- **T3** · S5-S12, S15, S17 · dominio y persistencia: `repeat` en `domain/activity.ts` (validación
  normalizada de la regla y expansión de ocurrencias con la hora de pared resuelta día por día, con
  `date-fns` + `date-fns-tz`) y `seriesId` / `repeat` / índice en `shared/models/Activity.ts`. Los
  tests de la regla y de la expansión (`backend/tests/activityRepeat.test.ts` y
  `activityOccurrences.test.ts`) van con esta tarea, test-first.
- **T4** · S13, S14 · aplicación y HTTP: `CreateActivity` acepta y valida `repeat`, escribe N
  ocurrencias y arma el sobre con o sin `occurrences`; `ActivityController` traduce `INVALID_REPEAT`.
- **T5** · S1-S16 · tests: regla de repetición (los tres tipos, S2 y S4 por separado), expansión y
  hora de pared a través de un DST, ocurrencia omitida, sobre de respuesta en los dos casos, y pin
  contra Mongo del índice por serie y del `404` uniforme.
- **T6** · S1-S19 · verificación criterio por criterio, suite completa con replica set
  (`directConnection=true`), `typecheck` y cierre del documento.

---

## Log

- **L1** — Pedido del humano, textual: «vale ahora si entonces es conveniente seguir con la siguiente
  HU». Contexto: veníamos de cerrar el documento de estado contra `e4423a7`; la HU siguiente del
  Sprint 2 es HU-014.

- **L2** — Origen de las specs: `docs/backlog.md:195-200`, criterios de HU-014 copiados verbatim en
  S1-S4 sin reescribirlos.

- **L3** — Decisiones de modelado de este round, tomadas antes de escribir código: (a) las ocurrencias
  se **materializan** como documentos de `activities` agrupados por `seriesId`, en vez de guardar la
  regla y expandir al leer, porque HU-018 lista la agenda del día con el índice que ya existe y
  HU-019/HU-020 necesitan estado **por ocurrencia**; (b) el tope de `maxOccurrences` es **366** (un
  año) y es defensivo, no producto; (c) un hueco de DST omite la ocurrencia con advertencia en vez de
  rechazar la serie entera; (d) se conserva el sobre `{ activity, warnings }` sin cambios para el caso
  de una sola vez, y la repetición devuelve `occurrences` además; (e) el JSON de cada ocurrencia no
  gana campos: `seriesId` y `repeat` son persistencia, y el contrato de lectura es de HU-018.

- **L4** — Mapa del slice antes de tocar código (explorador, `e4423a7`): el cuerpo del pedido se filtra
  por lista blanca en `CreateActivity.ts:34` (`REQUEST_FIELDS`), así que `repeat` hoy es un
  `400 INVALID_BODY` deliberado; `resolveScheduledAt` (`domain/activity.ts:176`) ya devuelve `null` en
  el hueco de DST y resuelve el horario ambiguo en su primera ocurrencia; el puerto de persistencia
  tiene un solo método (`create`); y la ruta vive en `seniorRoutes.ts:63` con el controlador inyectado
  como cuarto parámetro.
