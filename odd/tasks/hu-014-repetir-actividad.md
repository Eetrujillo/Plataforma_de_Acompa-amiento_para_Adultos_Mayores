# HU-014 — Repetir una actividad

Segunda HU del Sprint 2. Extiende el slice `activities` de HU-013 con repetición: una sola vez, todos
los días o días sueltos de la semana, siempre con fin o tope de ocurrencias.

- **Rama**: `hu-014-repetir-actividad`, cortada de `main` en **`e4423a7`**.
- **Skills obligatorias**: `activities-hexagonal` (reglas del slice, ya escrita) y
  `activities-scheduler` (la crea esta HU; no existía).
- **Contrato**: `docs/activities-api.md` (se extiende en T1) y `docs/error-handling.md`.
- **Estado**: cerrada del lado servidor. Los criterios de pantalla siguen sin cliente que los consuma.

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
  implementar. **Hecho: `00c3d0f`.**
- **T2** · S19 · skill `activities-scheduler`: clonada del molde `activities-hexagonal` (frontmatter +
  §1..§7), con la regla de repetición, la hora de pared, los topes y la frontera de lo que no hace.
  Más su fila en `AGENTS.md` y en `.agents/skills/README.md`. **Hecho: `e9a0b8c`** (179 líneas).
- **T3** · S5-S12, S15, S17 · dominio y persistencia: `repeat` en `domain/activity.ts` (validación
  normalizada de la regla y expansión de ocurrencias con la hora de pared resuelta día por día, con
  `date-fns` + `date-fns-tz`) y `seriesId` / `repeat` / índice en `shared/models/Activity.ts`. Los
  tests de la regla y de la expansión (`backend/tests/activityRepeat.test.ts` y
  `activityOccurrences.test.ts`) van con esta tarea, test-first. **Hecho: `afcba13`** (38 tests).
- **T4** · S13, S14 · aplicación y HTTP: `CreateActivity` acepta y valida `repeat`, escribe N
  ocurrencias y arma el sobre con o sin `occurrences`; `ActivityController` traduce `INVALID_REPEAT`.
  **Hecho: `d8687b6`** (el controlador, por error de alcance mío, quedó en T5: ver L8).
- **T5** · S1-S16 · tests: regla de repetición (los tres tipos, S2 y S4 por separado), expansión y
  hora de pared a través de un DST, ocurrencia omitida, sobre de respuesta en los dos casos, y pin
  contra Mongo del índice por serie y del `404` uniforme. **Hecho: `271734f`** (12 casos y el arreglo
  del controlador).
- **T6** · S1-S19 · verificación criterio por criterio, suite completa con replica set
  (`directConnection=true`), `typecheck` y cierre del documento. **Hecho: ver L10.**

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

- **L5** — Unidades de trabajo y evidencia: `eab06ee` abre este documento; `00c3d0f` es T1 (contrato:
  `docs/activities-api.md` +136/−12 y `docs/error-handling.md` +14/−1, con `INVALID_REPEAT` y la
  sección de advertencias); `e9a0b8c` es T2 (skill `activities-scheduler`, 179 líneas, más su fila en
  `AGENTS.md` y en el inventario de skills, conteo 11 → 12).

- **L6** — Frontera de entrega del primer tramo: estos tres commits suman **508 líneas** sobre
  `e4423a7`, pasado el corte de ~400. El tramo es sólo documentación y contrato —no cambia
  comportamiento—, así que se revisa como unidad propia y el código de T3 a T5 va en commits aparte,
  con sus tests al lado.

- **L7** — T4 tardó tres intentos, los tres por infraestructura del subagente y no por el código: un
  timeout por alcance demasiado ancho, y dos errores de red (uno de ellos con el trabajo ya escrito en
  el árbol, que es el que se commiteó). Al corregir los contratos obligatorios (`newSeriesId` y
  `createMany`) el `typecheck` incluye `tests/**`, así que el mismo pase tuvo que sumar el generador a
  seis literales y `createMany` al doble `Repo`: siete cambios mecánicos, sin tocar aserciones.
  El primer pase completo dejó **tres pins de HU-013 en rojo** que afirmaban que `repeat` era un campo
  desconocido (`INVALID_BODY`); el padre los corrigió a `INVALID_REPEAT` con `details.field: "repeat"`
  en `activitiesApi`, `createActivity` y `activitiesHardening`, que es el cambio de contrato que S5
  introduce. `d8687b6`.

- **L8** — T5 encontró un hueco **de producción**, y el defecto fue mío: al angostar el alcance de T4
  saqué el controlador de la superficie permitida, así que `CreateActivity` devolvía `occurrences`
  pero `ActivityController` armaba el sobre sin ellas y 4 de los 12 tests HTTP no podían pasar. El
  padre lo arregló en el mismo commit (`271734f`): `occurrences` se copia sólo cuando el caso de uso
  la produce, mapeada con el mismo `toActivityResponse` de nueve campos, y el sobre de una sola vez
  queda byte a byte igual. Ningún test se debilitó: la aserción era la del contrato.

- **L9** — Detalle del reparto de `OCCURRENCE_SKIPPED` que conviene dejar escrito: con
  `maxOccurrences: 3` y una ocurrencia omitida se crean **tres** (la omitida no consume cupo, S15). El
  caso del pin usa `America/New_York`, primera ocurrencia 2026-03-07T02:30, y el 8 de marzo a las
  02:30 no existe: quedan el 7, el 9 y el 10, con una advertencia.

- **L10** — Cierre y verificación, criterio por criterio, en `271734f` + este commit:

  | S# | Cómo se verificó |
  | --- | --- |
  | S1 | `activityRepeat.test.ts` (los tres tipos) + HTTP serie diaria, semanal y una sola vez |
  | S2 | `normalizeRepeat` con `daysOfWeek` vacío, ausente y con repetidos + HTTP `INVALID_REPEAT` |
  | S3 | las ocurrencias se materializan: el pin HTTP cuenta los tres documentos del repositorio y el pin de Mongo los lee por `seriesId` en orden |
  | S4 | ninguno, los dos y fuera de rango de `endsAt`/`maxOccurrences`, por dominio y por HTTP |
  | S5 | tipo cerrado: `"ones"`/`"DIARIO"` y un `repeat` que no es objeto son `INVALID_REPEAT` |
  | S6 | días fuera de `1..7`, no enteros, repetidos, y `DAILY` con `daysOfWeek` |
  | S7 | exactamente uno de los dos fines, en las dos direcciones |
  | S8 | `endsAt` malformado, imposible (`2026-02-30`), anterior al primer día y `maxOccurrences` en `0`, `367`, `1.5` |
  | S9 | `ONCE` con cada uno de los tres campos extra |
  | S10 | `activityOccurrences.test.ts`: Madrid 2026-03-29 y Nueva York 2026-11-01, hora de pared igual e instante distinto |
  | S11 | `DAILY` 3 días consecutivos y `WEEKLY [1,3,5]` sin duplicar el día de la primera |
  | S12 | un solo `seriesId` por pedido y ninguno para una sola vez; todas `PENDING_APPROVAL` |
  | S13 | claves exactas del sobre en los dos casos y nueve campos por ocurrencia |
  | S14 | `deepEqual` a un arreglo de **un** warning de fecha pasada |
  | S15 | hueco de Nueva York omitido, contado y sin consumir cupo; la primera nunca se omite |
  | S16 | `404` serializado idéntico con y sin `repeat` |
  | S17 | pin de Mongo: `seriesId` compartido, `repeat` persistido, índice `{seriesId, scheduledAt}`, documento suelto sin las dos claves |
  | S18 | `docs/activities-api.md` y `docs/error-handling.md` (`00c3d0f`) |
  | S19 | skill `activities-scheduler` + filas en `AGENTS.md` y el inventario (`e9a0b8c`) |

  Corridas: `npm test` sin base → **470 casos, 396 pasan, 0 fallan, 74 saltados**; con replica set
  local (`?directConnection=true`) → **470/470, 0 saltados**; `npm run typecheck` limpio. Las bases
  `chk-*` quedaron en cero (`drop-chk-dbs.mjs` no encuentra ninguna).

- **L11** — Revisión nativa del tramo, linaje **`review-dfa938782b8f7759`** (tier `medium`, 23
  archivos, 2.466 líneas, lentes `risk` + `resilience` + `reliability`): **aprobada y quemada**
  (`gentle-ai.review-acknowledged/v1`). El refutador confirmó **cuatro hallazgos severity
  BLOCKER/CRITICAL, los cuatro ciertos y míos**, y la corrección está en `003c202`:
  - `R1-001` / `R3-002` / `R4-001` (un solo defecto visto por tres lentes): la guarda de 3 660 días
    **truncaba en silencio** una serie con `endsAt` lejano y respondía `201` con la serie cortada. Ahora
    el tope es una **regla del contrato**: `endsAt` a más de 3 660 días de calendario es
    `INVALID_REPEAT`, y el bucle lo mantiene sólo como invariante.
  - `R3-001`: `WEEKLY` sembraba la serie con el día del pedido aunque ese día no estuviera elegido, así
    que creaba una ocurrencia que nadie pidió (con `maxOccurrences: 1`, la única). Ahora la serie
    arranca en el primer día elegido a partir de `localDateTime`, y un día no elegido no cuenta como
    omisión.

  Corrección: 7 archivos, **193 líneas de diff** (plan declarado: 180; presupuesto congelado: 200).
  Suite después de la corrección: **474 casos, 400 pasan, 0 fallan, 74 saltan** sin base; con replica
  set local (`?directConnection=true`) **474/474, 0 saltados**; `typecheck` limpio y cero bases `chk-*`
  sobrevivientes.

- **L12** — Advisory **no bloqueante** que la revisión dejó anotado y que queda como trabajo aparte,
  nunca como razón para re-revisar este candidato: `R4-002` (**refutado** en su disposición, pero el
  texto es útil) — `createMany` usa `insertMany` sin transacción ni compensación: si la base rechaza a
  mitad de camino, la API responde `500` y queda una serie parcial; y como el `seriesId` se genera por
  pedido, un reintento del cliente crea una segunda serie. Antes se escribía un solo documento, así
  que el modo de escritura parcial lo introduce esta HU. Candidato natural para HU-015/HU-016 o para
  una unidad de idempotencia de creación.
