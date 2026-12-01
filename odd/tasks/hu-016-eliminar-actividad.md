# HU-016 — Eliminar una actividad

Cuarta HU del Sprint 2. Cierra el ciclo de vida del slice `activities`: un `DELETE` que **retira** la
actividad de la rutina sin destruir nada, porque el pasado es historial auditable.

- **Rama**: `hu-016-eliminar-actividad`, cortada de `main` en **`1c4207a`** (merge de HU-015).
- **Skills obligatorias**: `activities-hexagonal`, `activities-scheduler` (ya existen) y `soft-delete`
  (**la crea esta HU**, como `activities-scheduler` la creó HU-014).
- **Contrato**: `docs/activities-api.md` (sección nueva) y `docs/error-handling.md`.
- **Estado**: abierta.

---

## Specs

### Del backlog (HU-016, los tres criterios literales de `docs/backlog.md:209-213`)

**S1** — «Solicita confirmación antes de eliminar.»

**S2** — «La retira de la rutina y cancela los recordatorios futuros.»

**S3** — «Conserva los registros históricos pasados para auditoría.»

### Del contrato HTTP (lo que decide este round)

**S4** — La ruta es `DELETE /api/seniors/:id/activities/:activityId`, con los mismos dos guards que la
creación y la edición (`requireSession`, `requireCaregiver`) y el vínculo `ACTIVE` que resuelve el caso
de uso. `:activityId` puede ser cualquier ocurrencia: lo que se retira es la **serie**.

**S5** — La eliminación es **suave**: cada ocurrencia afectada gana `deletedAt` (el reloj del servidor,
leído una sola vez) y `deletedBy` (la sesión). **Ningún documento se destruye** y `status` no se toca —
las transiciones son de HU-017. Es la única forma de que S3 se cumpla sin depender de copias.

**S6** — Se retiran las ocurrencias cuya **fecha local** —leída en el `timezone` guardado en la
ocurrencia, el snapshot de HU-013— es **hoy o posterior**. Las de días anteriores no se tocan: son el
historial de S3. Es la misma frontera de día que la edición (HU-015 S7), y por la misma razón: el día
es la unidad en que el adulto mayor vive la rutina.

**S7** — La respuesta es **`204` sin cuerpo**, y reintentar es **otro `204` sin efectos nuevos**:
`deletedAt` y `deletedBy` se escriben una sola vez y no se reescriben. Es el precedente del slice
`seniors` (HU-012: «reintentar sobre lo ya revocado es otro `204`»), no una excepción nueva.

**S8** — El `:activityId` mal formado, inexistente o de otro perfil responde el mismo
`404 ACTIVITY_NOT_FOUND` serializado de HU-015. El perfil ajeno sigue siendo el
`404 SENIOR_NOT_FOUND` del slice, byte a byte igual al de la creación.

**S9** — Una actividad retirada **ya no se puede editar**, y una serie con ocurrencias retiradas
**tampoco**: `PATCH` sobre cualquiera de ellas responde el mismo `404 ACTIVITY_NOT_FOUND`, sin escribir
nada. Es la línea de HU-015 que esta HU cambia, y queda escrita como criterio propio.

**S10** — La lectura de la serie para editar **incluye las ocurrencias retiradas**: sus marcas son la
señal de que la serie se retiró, y el caso de uso la rechaza en bloque (S9). Filtrarlas es de quien
arma la rutina del día (HU-018). Lo que se retiró no vuelve por una edición.

**S11** — `docs/activities-api.md` documenta la ruta, la frontera del día, el `204` idempotente, el
efecto de auditoría y qué NO se toca; `docs/error-handling.md` anota que el `DELETE` reusa
`ACTIVITY_NOT_FOUND` y no agrega códigos.

**S12** — La skill `soft-delete` documenta la regla del proyecto: cuándo se borra en duro y cuándo se
retira, qué campos lleva el retiro (`deletedAt`, `deletedBy`), qué lecturas filtran y qué no, la
frontera de día y el precedente del `204` idempotente.

**S13** — S1 es un criterio de **pantalla**: el panel confirma antes de mandar el pedido. No hay
cliente React Native todavía, así que el servidor no tiene token de confirmación; queda escrito para
que la pantalla no lo olvide y para que un `DELETE` a mano no se considere accidental.

### Lo que esta HU deja anotado, sin cambiar

- HU-015 borra **en duro** el excedente al editar una serie (`applySeriesEdit(deleteMany)`). Es
  deliberado —esa ocurrencia nunca ocurrió— y no se cambia acá; queda escrito para que la próxima HU de
  historial sepa que hay dos clases de baja.
- Los recordatorios locales son de HU-018 y viven en el dispositivo: el servidor cumple S2 garantizando
  que ninguna ocurrencia de hoy en adelante queda visible para el cliente.

---

## Tasks

| ID | Qué | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Documento de tarea, espejo en Engram y lista visible | — | doc | `docs(odd): open the HU-016 work unit` |
| T2 | Retiro suave en el dominio + puerto + adaptador + caso de uso + ruta, con tests | S5-S10 | worker | `feat(activities): retire an activity without destroying its history` |
| T3 | Pines HTTP y Mongo de S2, S3, S7, S8 y S9 | S2, S3, S7-S9 | worker | `test(activities): pin the retirement over HTTP and against Mongo` |
| T4 | Contrato, errores y la skill `soft-delete` | S11-S13 | worker | `docs(activities): document the retirement` |
| T5 | Cierre con la evidencia y la disposición de revisión | — | doc | `docs(odd): close the HU-016 work unit` |

---

## Log

**L1** — Pedido del humano, textual: «si sigue con la otra HU». La siguiente en `docs/backlog.md`
después de HU-015 es **HU-016 · Eliminar una actividad**.

**L2** — Por qué retiro suave y no borrado: S3 pide «conserva los registros históricos pasados para
auditoría», y un `deleteMany` sobre el pasado no se reconstruye. Además HU-019/HU-022 van a leer esos
documentos para el avance y el historial de cumplimiento.

**L3** — Por qué la frontera es otra vez el día local: es la misma regla de la edición, y evita dos
definiciones de «presente» en el mismo slice. Una ocurrencia de hoy ya cumplida se retira de la rutina
pero su documento queda con su marca, así que el historial de hoy no se pierde.

**L4** — Por qué el `204` idempotente y no un `409` en el reintento: el slice `seniors` ya decidió que
revocar dos veces es `204` sin efectos nuevos (HU-012 S8). Un `409` acá obligaría al panel a tratar el
reintento como error cuando el estado ya es el que pidió.

**L5** — Dos cambios derivados que el padre autorizó, los dos consecuencias del contrato nuevo y no del
worker:
- `tests/activityTimezones.test.ts`: su clase local `Repo` tenía que implementar `retire`; se le agregó
  un stub inerte porque ese archivo pina la resolución de zonas del alta.
- `tests/activitiesHardening.test.ts`: su sonda afirmaba que el `DELETE` de una ocurrencia era el `404`
  genérico del fallback. Ahora la ruta existe: se sacó del arreglo de `results` y se le dio su propio
  bloque (sin sesión `401`, con sesión `404 ACTIVITY_NOT_FOUND`). El arreglo de códigos bajó a
  `slice(0, 4)` porque el `PATCH` y el `HEAD` de la colección no serializan cuerpo.

**L6** — Para los pines (T3) el rojo no era aplicable —el comportamiento ya estaba implementado y no se
revierte código fuente para fabricarlo—, así que se probó al revés: **mutación** sobre una copia del
backend en `/tmp`, una por hallazgo esperado. Quitar el filtro `deletedAt: {$exists: false}` del
`updateMany` hizo fallar sólo el pin de idempotencia; quitar el `deletedAt: null` de `listSeries` hizo
fallar sólo el de S10; quitar la guarda de `deletedAt` en `UpdateActivity` hizo fallar S9 y S10 HTTP;
quitar la frontera de día hizo fallar los pines de frontera. Ningún pin ajeno se movió.

**L7** — Verificación, criterio por criterio:

| S# | Cómo se verificó |
| --- | --- |
| S1/S13 | criterio de pantalla sin cliente: queda escrito en el contrato (`docs/activities-api.md`) que la confirmación es del panel y que el servidor no tiene token |
| S2 | `activitiesRetirementApi.test.ts`: tras el `204`, ninguna ocurrencia de hoy en adelante queda visible |
| S3 | pin HTTP de que la cantidad de documentos no cambia + pin Mongo de que el pasado conserva `updatedAt` y `status`; los ids del pasado siguen |
| S5 | pin Mongo: `deletedAt` = reloj inyectado, `deletedBy` = sesión, `updatedAt` = `deletedAt`, `status` intacto |
| S6 | `activityRetirement.test.ts` y `activityRetirement.mongo.test.ts`: la frontera es el día local del snapshot; el 13 no se toca y el 14 sí |
| S7 | pin HTTP con dos `DELETE` y reloj avanzado + pin Mongo con dos `retire` distintos: el primer `deletedAt` no se reescribe |
| S8 | los tres 404 de actividad con el mismo `res.text` y el perfil ajeno byte a byte contra el `POST` de HU-013 |
| S9 | pin HTTP: `PATCH` sobre una retirada da `404 ACTIVITY_NOT_FOUND` y no escribe |
| S10 | pin Mongo: `listSeries` oculta las retiradas y `findById` las devuelve; pin HTTP: el `PATCH` posterior no la resucita |
| S11 | `docs/activities-api.md` y `docs/error-handling.md` |
| S12 | skill `soft-delete` + inventario en `.agents/skills/README.md` y `AGENTS.md` |

Corridas: `npx tsc --noEmit` limpio; `npm test` **sin** Mongo → **543 casos, 460 pasan, 0 fallan, 83
saltados**; con replica set local (`?directConnection=true`) → **543/543, 0 saltados**; cero bases
`chk-*` en el plan de borrado.

**L8** — Revisión nativa: **no hace falta**. `gentle_review_run` sobre el tramo (`baseRef` =
`1c4207a20d3c63144ad1e626ca09071df677f933`, `committedOnly`) devolvió `risk: medium` y
`reviewDue: false` con motivo `under_budget` — 23 archivos, 2 232 líneas, y ningún ítem de alto riesgo
declarado: no hay dato que no se reconstruya (el retiro se revierte con un `$unset`), no hay contrato
que otros consuman roto y los once pines muerden cuando se muta el código. En HU-015 sí se escaló al
ítem 1 porque aquella edición **borraba** documentos; esta no borra ninguno.

**L9** — La rama queda lista para integrar (`hu-016-eliminar-actividad`, 4 commits sobre `main`
`1c4207a`). El push, el PR y el merge son decisiones del humano, igual que la promoción a `prod`.

**L11** — Revisión nativa pedida explícitamente por el humano (el `assess` la había declarado no
debida): linaje **`review-c948fa6c212de9a1`**, tier `medium`, lentes `risk` + `readability` +
`reliability`, tres revisores y un refutador. Encontró **dos CRITICAL que son un solo defecto real y
mío**: la guarda del retiro miraba sólo la ocurrencia del path, así que un `PATCH` sobre una ocurrencia
**pasada que quedó viva** re-expandía la serie y **creaba ocurrencias nuevas**: la actividad retirada
reaparecía. Valió la corrida.

Corrección en `94b1949` (101 + / 98 − = **199 líneas de diff**, presupuesto congelado 200): la serie
retirada **no se edita en bloque** —una sola guarda sobre `current`— y la lectura de la serie
**devuelve también las retiradas**, para que el plan las vea y la edición se niegue; filtrarlas es de
la rutina de HU-018, no del repositorio. Tres pines nuevos o reescritos lo sostienen: el `PATCH` a la
ocurrencia pasada viva da `404` y el repositorio no gana ninguna ocurrencia viva, ni en Mongo ni por
HTTP. Suite después de la corrección: **543/543** con replica set local, `typecheck` limpio, cero
bases `chk-*`. El comentario obsoleto de `RetireActivity` se corrigió en un commit posterior.

**L12** — La **captura del plan de corrección** volvió a fallar, igual que en HU-015: cuatro intentos
entre las dos HUs, con **dos formas de binding** (cadena serializada exacta y objeto) y **STATUS
fresco**, todos con «collectBinding is missing or stale for current STATUS». No es staleness: el
`request_hash` y la revisión del binding son los mismos antes y después. Es el mismo defecto de handoff
del huésped que dejó a HU-015 sin recibo, así que el linaje queda en `correction_required`, **sin
veredicto y sin quemar**, y no se reintenta más sin evidencia nueva. La corrección está commiteada y
verificada; lo que no existe es la aprobación nativa.

**L13** — El humano pidió el recibo igual, así que se abrió un **linaje nuevo sobre el árbol ya
corregido**, **`review-71aac2a83d7679cf`** (tier `medium`, lentes `risk` + `readability` +
`reliability`). El primer intento del grupo cayó por un segundo defecto del proveedor: el revisor de
`reliability` agotó su presupuesto de salida razonando (54 493 tokens, `stopReason: length`) y no emitió
veredicto; el grupo no admitió nada (`prepared_reviewers: 0`). Con la decisión del humano de reintentar
una vez, la segunda corrida salió entera y el linaje terminó **aprobado y quemado**:

- `outcome: closed`, `native-approved-acknowledgement-completed`
- `authority.burn_evidence`: **`gentle-ai.review-acknowledged/v1`**
- `delivery`: política ordinaria del repositorio — la aprobación **no** autoriza entrega

Tres revisores y un refutador sin hallazgos que corregir. Quedaron **dos advisories no bloqueantes**, y
los dos se corrigieron en un commit posterior —nunca re-ejecutando la revisión de esta candidata—:
`R2-001` (el docblock de `RetireActivity` seguía describiendo la lectura filtrada de antes de la
corrección) y `R2-002` (un comentario del pin HTTP decía que el `DELETE` apuntaba al 15 cuando apunta al
14, que es justamente el caso fuerte: pasado y vivo).

**L14** — Cierre: la rama `hu-016-eliminar-actividad` queda con siete commits más el de los advisories,
**aprobada por la revisión nativa** y verde en **543/543**. El push, el PR, el merge a `main` y la
promoción a `prod` siguen siendo decisiones del humano; la aprobación nativa no las autoriza.

**L10** — La revisión nativa encontró dos veces el mismo defecto (R1-001 riesgo, R3-001
confiabilidad): **resurrección del retiro por `PATCH`**. La guarda sólo miraba la ocurrencia objetivo,
así que un `PATCH` a una ocurrencia **pasada y viva** de una serie ya retirada pasaba, y como
`listSeries` ocultaba las retiradas el plan no las veía e **insertaba** ocurrencias nuevas: la
actividad reaparecía editando el pasado. Decisión: la serie retirada **no se edita en bloque** (si
alguna ocurrencia tiene `deletedAt`, `404` sin escribir) y la **lectura de la serie no filtra**, porque
el plan necesita saber que se retiró y filtrar es de la rutina (HU-018). Es más fuerte que S10: ocultar
no impedía escribir, sólo escondía el síntoma. Corregido en este commit, con los tres pines reescritos.
