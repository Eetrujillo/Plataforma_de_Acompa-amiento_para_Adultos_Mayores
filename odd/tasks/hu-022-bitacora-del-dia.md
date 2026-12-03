# HU-022 — Ver la bitácora del día con avance e historial (sólo backend)

Cierra el par de la bitácora: HU-021 abrió la escritura y esta HU abre la **lectura** —las notas del
día y el avance— más los resúmenes acumulados. El detalle de un día pasado ya lo sirve la rutina de
HU-017, así que no se duplica.

- **Rama**: `hu-022-bitacora-del-dia`, cortada de `main` en **`ec971770b0a23d7ecd5ed26a372bba3d42bf59a1`**
  (el merge de HU-021).
- **Skills obligatorias**: `bitacora-hexagonal` (HU-021), `activities-hexagonal` §9 y §10 (la rutina y
  la marca) y `soft-delete`.
- **Contrato**: `docs/logbook-api.md` (secciones nuevas) y `docs/error-handling.md` (un código nuevo).
- **Fuera de alcance**: las pantallas (barra, resúmenes) corren en el worktree del front.

---

## Specs

### Del backlog (`docs/backlog.md:268-274`, verbatim)

**C1** — «Muestra las notas del día, visibles también para el adulto mayor.» → **S1**, **S6**.
**C2** — «Muestra el avance del día como barra e indicador numérico ("3 de 5 completadas").» → **S2**,
**S3**.
**C3** — «Excluye las tareas Vencidas del conteo de completadas.» → **S4**.
**C4** — «Despliega resúmenes semanales y mensuales de cumplimiento acumulado.» → **S2**, **S5**.
**C5** — «Permite seleccionar cualquier día pasado y ver el detalle de sus actividades.» → **S7**.

### Del contrato (lo que decide este round)

**S1** — **Las notas del día**: `GET /api/seniors/:id/logbook?date=YYYY-MM-DD` →
`{ date, notes: [ … ] }`, con cada nota serializada igual que en el alta (`id`, `seniorId`, `date`,
`content`, `createdBy`, `createdAt`) y en orden de `createdAt` **ascendente** —el orden en que el
familiar las escribió, que es el de la línea de tiempo—. `date` es opcional y sin ella es el hoy del
perfil; inválida es el mismo `400 INVALID_DATE` de siempre, juzgado antes de la autoridad. Es la
lectura que HU-022 debe al adulto mayor (**la R2 del round anterior**): su guard es
`requireSession` + `requireActivityActor`, **nunca** `requireCaregiver`.

**S2** — **El avance, en una sola ruta para los tres alcances**:
`GET /api/seniors/:id/progress?period=day|week|month&date=YYYY-MM-DD` →
`{ period, from, to, summary: { total, completed, expired, pending } }`.
`period` es enumeración cerrada con **default `day`**; cualquier otro valor es `400 INVALID_PERIOD`
con `details.field: "period"`, juzgado antes de la autoridad. `from` y `to` son el primer y el último
día **del rango**, en la zona del perfil, en la forma `YYYY-MM-DD` (inclusivo en los dos extremos:
un día suelto es `from === to`, una semana son siete días y un mes son los del calendario). Una ruta y
no tres: el día, la semana y el mes son el mismo cálculo con otro rango, y tres rutas se
desincronizarían en el redondeo.

**S3** — **Las cuatro cifras se derivan al leer y suman exacto**. Sobre las ocurrencias del rango que
la agenda sirve —`APPROVED` y no retiradas, la misma definición de la rutina—:
`total` son todas; `completed` las que tienen `completedAt` (HU-019); `expired` las que `isOmitted`
marca vencidas (HU-020, la MISMA función, con la ventana de 30 minutos sobre el reloj leído una vez);
`pending` es `total - completed - expired`. Invariante que se pinea: `completed + expired + pending
=== total`. Nada se escribe y no se agrega ningún campo guardado: es el mismo criterio derivado de
HU-019 y HU-020.

**S4** — **Una vencida no cuenta como completada, y tampoco como pendiente.** No es un `if` aparte
sino una consecuencia de S3: `isOmitted` exige que la marca esté ausente, así que los dos conjuntos
son disjuntos por construcción y el pendiente es el resto. Se documenta porque el criterio lo pide
explícito y porque un lector del panel tiene que poder confiar en que «5 de 5» no incluye una vencida.

**S5** — **Los rangos los calcula el servidor**: `week` es la semana ISO (lunes a domingo) que
contiene el día pedido y `month` el mes calendario de ese día, los dos resueltos en el `timezone` del
perfil con `dayWindow`, para que el borde sea el mismo de la rutina. **No** hay un rango arbitrario
`from`/`to`: el alcance es la enumeración, así un pedido no puede pedir un año de historia y el
contrato no promete paginación que nadie implementó.

**S6** — **Quién lee**: las tres relaciones —el adulto mayor sobre su perfil, el cuidador de confianza
y cualquier familiar vinculado—, con `SeniorActorPort` (la relación, no sólo el vínculo) y los guards
`requireSession` + `requireActivityActor`. Un perfil ajeno, inexistente, mal formado o el de una sesión
`SENIOR` que no es la suya es el `404 SENIOR_NOT_FOUND` uniforme. Es la corrección de la R2 que dejó
anotada la sesión del front: con `requireCaregiver` el binario del adulto mayor recibe `403`.

**S7** — **El detalle de un día pasado no necesita ruta nueva**: `GET /api/seniors/:id/activities?date=`
ya devuelve la agenda de cualquier día local, con `completedAt` (HU-019) para distinguir lo cumplido.
Este round lo **pinea** —un día pasado con una completada, una vencida y una pendiente— y **no**
duplica la lectura. Las vencidas de un día pasado se leen con `GET …/omissions?date=` (HU-020).

**S8** — **Las notas no se editan ni se retiran** en este round (S7 de HU-021 sigue vigente): la
lectura sólo devuelve lo que existe. El `POST` de HU-021 no cambia.

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Dominio puro: `resolvePeriod`, `ProgressSummary`, la agregación y su invariante + pins | S2, S3, S4, S5 | inline · commit 1 |
| T2 | Persistencia: lectura de notas por día (índice `{seniorId, date, createdAt}`) y lectura de rango + pin Mongo | S1, S3, S5 | inline · commit 2 |
| T3 | Casos de uso `ListNotes` y `GetProgress`, controladores, rutas y composición + pins HTTP | S1, S2, S6, S7 | inline · commit 3 |
| T4 | Contrato en `docs/logbook-api.md`, `INVALID_PERIOD` en `docs/error-handling.md` y skill `bitacora-hexagonal` §lectura | S1-S8 | inline · commit 4 |

Una sola unidad de comportamiento —leer la bitácora y su avance— encadenada por la regla de las ~400
líneas, igual que los dos rounds anteriores.

## Log

**L1** — pedido del humano, verbatim:

> dale tu

**L2** — decisiones de este round: lectura de notas con `date` opcional y orden de escritura (S1); una
sola ruta de avance para día, semana y mes con `period` cerrado (S2); cifras derivadas con invariante
(S3); la vencida fuera de completadas y de pendientes (S4); rangos calculados por el servidor, sin
`from`/`to` libres (S5); lectura para los dos roles —la R2 del front— (S6); el detalle del día pasado
se reusa de la rutina y se pinea (S7); las notas siguen sin edición ni retiro (S8).

**L3** — revisión nativa (linaje `review-82f68689595d7b27`, `baseRef` `ec97177` completo,
`committedOnly: true`, lentes `risk`, `readability`, `reliability`, 2202 líneas, tier `medium`,
presupuesto de corrección 200).

- **Fallo de generación del relay** en el primer intento de grupo: la lente de confiabilidad agotó su
  presupuesto de salida razonando (56 909 tokens, `stopReason: length`) sin emitir veredicto. No es un
  hallazgo: `prepared_reviewers` quedó en 0 y nada se admitió. La salida fue STATUS fresco y **un slot
  por llamada** (`gentle_review_capture`, un binding exacto), que funcionó para las tres lentes.
- **R3-001 (CRITICAL, inferencial, del candidato) — refutado con evidencia, no con prosa.** La lente de
  confiabilidad afirmó que `GetProgress` puede responder `400 INVALID_DATE` a un rango válido porque un
  perfil con zona IANA válida puede tener un día local sin 00:00. **Es falso**: `dayWindow` resuelve el
  hueco del cambio de horario al PRIMER instante del día con `fromZonedTime` —lo documenta en su propio
  contrato— y sólo devuelve `null` para una fecha que no es de calendario (ya validada) o una zona que
  el runtime no conoce. Comprobado a mano contra `America/Santiago 2026-09-06`, `America/Havana
  2026-03-08`, `Asia/Beirut 2026-03-29` y `Pacific/Apia 2011-12-30`: las cuatro devuelven ventana. El
  refutador corroboró el hallazgo y el plan de corrección se pagó en **`9746b3d`** con lo que sí faltaba:
  un pin que ejercita las tres fronteras (semana que termina en el día del salto, mes que lo contiene y
  el día suelto, donde el `from` ES el día sin 00:00) y un comentario que cita el contrato de
  `dayWindow` en vez de afirmarlo. El validador dirigido aprobó la corrección.
- **Aprobada y quemada** (`gentle-ai.review-acknowledged/v1`) sin corrección pendiente, con cuatro
  advisories de lectura pagados en un commit posterior: la skill anunciaba `listByWindow` (método que se
  quitó por no tener consumidor), `resolvePeriod` prometía lanzar por día de calendario y sólo valida la
  forma, el header del pin Mongo anunciaba una lectura de rango inexistente, y la tabla del backlog
  mandaba C5 a S8 cuando el detalle de un día pasado es S7.

**L4** — verificación final del round: `typecheck` limpio; suite completa con replica set **667/667**,
0 fail, 0 skip (658 antes de esta HU); cero bases `chk-*` residuo.
