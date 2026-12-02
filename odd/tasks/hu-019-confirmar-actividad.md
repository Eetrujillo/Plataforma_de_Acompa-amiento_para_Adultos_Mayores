# HU-019 — Confirmar una actividad cumplida (sólo backend)

Sexta HU del Sprint 2 y la primera que escribe **cumplimiento**. Hasta hoy una ocurrencia sabía si
estaba aprobada (`status`) y si estaba retirada (`deletedAt`), pero no si se hizo.

- **Rama**: `hu-019-confirmar-actividad`, cortada de `main` en **`e33ef78`** (SHA completo
  `e33ef78382de67657260015900d688b2171e8935`).
- **Skills obligatorias**: `activities-hexagonal` y `soft-delete` (ya existen en
  `.agents/skills/project/`). `senior-ui-wcag` y `mobile-storage-mmkv` son del binario del adulto
  mayor y no se tocan en este round.
- **Contrato**: `docs/activities-api.md` (sección nueva) y `docs/error-handling.md` (códigos nuevos).
- **Fuera de alcance**: las pantallas del adulto mayor corren en `.worktrees/diseno-binarios`
  (rama `chore/diseno-front-adulto-mayor`). Los criterios 1 y 4 del backlog son de cliente y **no se
  implementan ni se verifican acá**; `S2` es lo único que el servidor tiene que soportar de ellos.
- **Estado**: cerrada del lado servidor. T1, T2, T3, el contrato y la corrección de la revisión
nativa están en la rama; la revisión nativa aprobó y quedó quemada (linaje
`review-1444b47d331c3b77`).

---

## Specs

### Del backlog (HU-019, los cuatro criterios literales de `docs/backlog.md:245-251`)

Los criterios, tal como están escritos, y qué parte toca este round:

**C1** — «Cambia visualmente la tarjeta a "Completada" de inmediato al tocar, antes de la respuesta del
servidor.» → **cliente**. El servidor sólo tiene que aceptar el pedido que llega después.

**C2** — «Habilita "Deshacer" durante 10 segundos.» → **S2**: el servidor tiene que aceptar la vuelta
dentro de esa ventana.

**C3** — «Registra la marca de tiempo exacta (`completedAt`) del toque.» → **S1**.

**C4** — «El control cumple 48x48 CSS px y tiene etiqueta de accesibilidad.» → **cliente**.

### Del contrato (lo que decide este round)

**S1** — **La marca la pone el servidor, leyendo el reloj una sola vez.** Confirmar una ocurrencia le
escribe `completedAt` (instante UTC) y sella `updatedAt` con **el mismo** instante, tomado del reloj
inyectado del caso de uso —nunca de `timestamps` de Mongoose, como todo el slice—. El `completedAt`
del cuerpo **se rechaza**: `400 INVALID_BODY` con `details.field`. Motivo: el reloj del teléfono no es
una fuente de verdad y una marca que el cliente elige no es evidencia; el «toque» que el servidor
puede certificar es el instante en que llegó el pedido. La consecuencia se asume y se documenta: la
confirmación tardía offline de HU-020 va a necesitar una regla propia (ventana declarada y validada),
y esta HU **no** la anticipa aceptando el campo.

**S2** — **Deshacer es una escritura del servidor, no una ventana del servidor.** `DELETE` del
sub-recurso borra `completedAt` (`$unset`, la clave deja de existir: la ocurrencia vuelve a la forma de
una que nunca se confirmó) y sella `updatedAt`. La ventana de 10 segundos es política del cliente (C2)
y **no** se valida acá: el servidor acepta deshacer en cualquier momento del día local de la
ocurrencia (S4), y rechaza deshacer lo de un día anterior con el mismo `409` con el que rechaza
confirmarlo. Motivo: el contrato no puede depender de un reloj de UI, y una ventana server-side de 10 s
convertiría un reintento de red en un error visible.

**S3** — **Sólo una ocurrencia `APPROVED` se confirma o se deshace.** `PENDING_APPROVAL` y `REJECTED`
responden `409 ACTIVITY_NOT_APPROVED` sin escribir nada. Motivo: la rutina sólo sirve `APPROVED`
(E-HU-017/S14), así que el cliente no puede tocar lo que no vio; y confirmar lo rechazado
contradiría la auditoría de la decisión (HU-017/S4). Aprobar sigue siendo lo único que transita
`status`: la confirmación no lo toca, ni en un sentido ni en el otro.

**S4** — **La frontera es el DÍA LOCAL del perfil, y sólo el de hoy.** Se confirma y se deshace
únicamente la ocurrencia cuyo día local —`scheduledAt` leído en el `timezone` que la ocurrencia guardó
al crearse (el snapshot de HU-013/S7)— coincide con el día local de `now` en esa misma zona. Un día
anterior responde `409 ACTIVITY_DAY_CLOSED` sin escribir. Motivo: es la misma frontera que ya usan la
edición (HU-015/S7), el retiro (HU-016/S6) y la reapertura (HU-017/S15), y el pasado es el historial
que HU-016/S3 protege: confirmar ayer reescribiría un registro cerrado y dejaría a HU-020 («Vencida» a
los 30 minutos) sin forma de clasificarlo. La comparación se hace con `todayInZone`, la MISMA función
de la rutina, para que no existan dos definiciones de «hoy».

**S5** — **La marca no se reescribe y las dos operaciones son idempotentes.** Confirmar lo ya
confirmado responde `200` con el `completedAt` que ya estaba —sin segunda escritura y sin mover el
instante del primer toque—; deshacer lo no confirmado responde `200` con la ocurrencia sin marca.
Motivo: es la misma forma de la decisión de HU-017/S11 (repetir el mismo signo no reescribe la
auditoría), aplicada a un dato que también es evidencia.

**S6** — **Un `null` de la escritura condicional no es un conflicto: se relee y se responde por lo que
ganó.** La escritura es una sola y condicional (`status: 'APPROVED'`, `deletedAt` ausente, y
`completedAt` ausente al confirmar o presente al deshacer). Si el filtro no matchea, el caso de uso
**vuelve a leer** y responde: `200` con el ganador si ganó la misma dirección, `404 ACTIVITY_NOT_FOUND`
si la retiraron, `409 ACTIVITY_NOT_APPROVED` si el estado dejó de ser `APPROVED`, `409
ACTIVITY_DAY_CLOSED` si el día cerró. Es el defecto crítico que encontró la revisión de HU-017: asumir
el conflicto desde el `null` rompe la idempotencia y responde el código equivocado en una carrera.

**S7** — **Quién confirma**: la sesión del adulto mayor sobre su propio perfil (`SENIOR_SELF`) o un
familiar vinculado con `role: 'OWNER'` (`TRUSTED_CAREGIVER`), con el mismo puerto angosto de autoridad
que la decisión (`SeniorActorPort`, HU-017/S7). Un familiar vinculado sin la etiqueta recibe `403
NOT_TRUSTED_CAREGIVER` —no `404`: quien pide ya sabe que el perfil existe—; un perfil ajeno,
inexistente o mal formado sigue siendo el `404 SENIOR_NOT_FOUND` de siempre; y una ocurrencia
inexistente, mal formada, de otro perfil o retirada es el mismo `404 ACTIVITY_NOT_FOUND` byte a byte
que el de la edición.

**S8** — **La ruta**: `PUT /api/seniors/:id/activities/:activityId/completion` confirma (cuerpo vacío
o `{}`) y `DELETE` de la misma ruta deshace. `PUT`/`DELETE` porque las dos operaciones son idempotentes
sobre el sub-recurso «marca de cumplimiento», igual que `PUT …/approval` (HU-017/S8). Respuesta `200`
con `{ "activity": … }` en las dos, para que el cliente reciba la verdad del servidor después del
`DELETE` —el `204` de HU-016 es porque ahí el recurso sale de la API; acá no sale nada—. Los guards son
`requireSession` + `requireActivityActor` (los dos roles reales), y la autorización fina la resuelve el
caso de uso (S7).

**S9** — **La serialización es aditiva.** `completedAt` aparece en el JSON **sólo** cuando existe, con
el mismo criterio de `approvedBy`/`approvedAt` (HU-017/S10): una ocurrencia sin confirmar sigue
serializando exactamente los nueve campos de HU-013, y ningún sobre gana claves con `null`.

**S10** — **El guardián del borrado ahora muerde, y eso es un criterio de esta HU.** La ocurrencia
confirmada **no se borra** en la fase de borrado de `applySeriesEdit`: el filtro ya traía
`completedAt: { $exists: false }` desde HU-016/S11 y hasta hoy no descartaba nada porque el campo no
existía. Desde esta HU descarta, y el pin lo prueba contra el modelo real (no con el driver crudo). No
se paga de paso la otra mitad del advisory (el guardián no cubre las actualizaciones) y no se cambia
la fase de borrado en sí: ver S12.

**S11** — **La reapertura no borra la marca.** `resetApproval` (HU-017/S15, el cambio de cuidador de
confianza) devuelve `status` a `PENDING_APPROVAL` y quita `approvedBy`/`approvedAt`, y **no** toca
`completedAt`: lo que se reabre es la DECISIÓN, no el hecho de que la actividad se hizo. Queda pineado,
porque el doble en memoria reconstruye el documento campo por campo y sin la marca el doble y el
adaptador divergirían en silencio.

**S12** — **Límite declarado: la edición de la serie todavía reprograma una ocurrencia confirmada de
hoy.** El guardián cubre el borrado, no el `updateOne` de la fase de actualización: una ocurrencia
confirmada de hoy que siga en la serie se reescribe con la hora nueva y conserva su `completedAt`. No
se corrige acá (es el advisory abierto de HU-016 y toca la edición, no la confirmación), y se documenta
tal cual para que la próxima HU no lo descubra como defecto nuevo. El pasado no corre este riesgo: la
edición nunca incluye días anteriores (HU-015/S7).

---

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | El plan del cumplimiento en el dominio puro (`domain/completion.ts`) y su pin unitario | S1, S3, S4, S5 | inline · commit `8db54b9` |
| T2 | Persistencia: puerto, modelo, adaptador, dobles en memoria; pins `.mongo.test.ts` del guardián y de la reapertura | S1, S5, S10, S11 | inline · commit `b5f459a` |
| T3 | Caso de uso + controlador + rutas + composición; pins HTTP; contrato y skills | S2, S6, S7, S8, S9, S12 | inline · commit `b6af34b` |
| T4 | Contrato, códigos de error y skill §10 (segunda mitad de T3) | S1-S9, S12 | inline · commit `bcd1da1` |
| T5 | Corrección de la revisión nativa: la idempotencia manda sobre la frontera de día | S5, S4 | inline · commit `7b6b048` |
| T6 | Pin del filtro real que el advisory R3-002 dejó sin probar | S7 | inline · commit `1dc89a0` |

Ruta `inline` en las tres: es **una sola** unidad de comportamiento (confirmar y deshacer comparten
plan, caso de uso y ruta) con tramos encadenados por la regla de los ~400 líneas, no unidades
independientes que un worker pueda tomar en paralelo.

---

## Log

**L1** — pedido original del humano, verbatim:

> Repo: /home/trujillo/Proyectos/Plataforma_de_Acompa-amiento_para_Adultos_Mayores
>
> Continuamos con la siguiente HU del backlog, SÓLO LA PARTE DEL BACKEND: las pantallas corren en
> paralelo en otro worktree (.worktrees/diseno-binarios, rama chore/diseno-front-adulto-mayor) y no se
> tocan. Leé AGENTS.md, docs/flujo-de-trabajo.md y docs/arnes-defectos-conocidos.md antes de tocar
> nada, y trabajá con el flujo ODD del arnés.
>
> ## Punto de partida
> - `main` = `prod` = `e33ef78`, integrado y con el deploy disparado.
> - `npm test` con replica set local (127.0.0.1:4301, rs0): 589/589. `npm run typecheck`: limpio.
> - Sprint 2 al día del lado servidor: HU-013..HU-017 cerradas sobre
>   `backend/src/modules/activities/`. Contrato en `docs/activities-api.md`.
> - `status` es por ocurrencia (`PENDING_APPROVAL | APPROVED | REJECTED`), la rutina
>   (`GET /api/seniors/:id/activities?date=`) devuelve sólo APPROVED no retiradas del día local del
>   perfil, y el cuidador de confianza es `role: 'OWNER'` de seniorlinks.
>
> ## La HU: HU-019 · Confirmar una actividad cumplida · `repo 018` — sólo el backend
> Criterios literales de `docs/backlog.md`:
> - Cambia visualmente la tarjeta a "Completada" de inmediato al tocar, antes de la respuesta del
>   servidor.            (cliente — fuera de este round)
> - Habilita "Deshacer" durante 10 segundos.        (cliente; el server tiene que aceptarlo)
> - Registra la marca de tiempo exacta (`completedAt`) del toque.
> - El control cumple 48x48 CSS px y tiene etiqueta de accesibilidad.   (cliente — fuera)
>
> Skills: `activities-hexagonal` y `soft-delete` (las dos ya existen en .agents/skills/project/).
> Las de la HU (`senior-ui-wcag`, `mobile-storage-mmkv`) son del binario del adulto mayor, no de
> este round: leelas sólo si te sirven para entender qué espera el cliente.
>
> ## Lo que ya está decidido y no hay que reabrir
> - La frontera de "presente" es el DÍA LOCAL del perfil (snapshot `timezone` de la ocurrencia),
>   no el instante.
> - Editar y retirar nunca escriben `status`; aprobar es lo único que lo transita.
> - `completedAt` NO EXISTE todavía, y hay una consecuencia que no podés pasar por alto: el guardián
>   del borrado de `applySeriesEdit` YA filtra `completedAt: { $exists: false }` y hoy no descarta
>   nada porque el campo no existe (hay un pin que lo prueba). Al crearlo, ese guardián empieza a
>   morder: una ocurrencia cumplida deja de poder borrarse. Escribilo como criterio propio y
>   pinealo; es exactamente el advisory abierto que HU-016 dejó anotado ("el guardián del borrado no
>   cubre actualizaciones").
> - HU-020 depende de esto: "Vencida" a los 30 minutos y la confirmación tardía offline sólo se
>   pueden clasificar si `completedAt` tiene semántica cerrada.
>
> ## Trampas conocidas del slice
> - Decidí y documentá como criterio propio: ¿se puede desmarcar (el "Deshacer" de 10 s es del
>   cliente, pero el server tiene que aceptar la vuelta)? ¿Se puede confirmar una ocurrencia de un
>   día pasado, y qué pasa con el historial? ¿Una ocurrencia `PENDING_APPROVAL` o `REJECTED` se puede
>   confirmar? No lo dejes implícito.
> - El reloj se lee UNA vez por pedido y `updatedAt` se sella con el reloj inyectado, nunca con
>   `timestamps` de Mongoose (precedente de todo el slice).
> - Un `null` de una escritura condicional no es un conflicto: se relee y se responde por lo que
>   ganó (es el defecto crítico que encontró la revisión de HU-017).
> - No pagues de paso los advisories abiertos: `createMany`/`applySeriesEdit` escriben en fases sin
>   transacción, y la desvinculación del cuidador de confianza reabre por escritura, no por
>   recálculo.
>
> ## Entrega esperada
> 1. `odd/tasks/hu-019-<slug>.md` con specs `S#` citando los criterios literales, tareas y log.
> 2. Rama `hu-019-<slug>` cortada de `main`, commits por unidad de trabajo (~400 líneas).
> 3. Tests primero: rojo observado, después verde. Pines HTTP contra el arnés real y
>    `*.mongo.test.ts` para la persistencia nueva.
> 4. `docs/activities-api.md`, `docs/error-handling.md` y la skill que corresponda actualizados.
> 5. Cierre con `Risk:` explícito y la evidencia de las corridas.
> 6. Revisión nativa POR TRAMO desde el principio (una rama grande no entra en el presupuesto del
>    revisor): un linaje por commit de riesgo, `baseRef` con el SHA completo.
>
> ## Deuda anotada (no bloquea, elegí si la pagás)
> - T2 (reapertura) y T3 (rutina) de HU-017 no tienen recibo nativo propio: sus linajes quedaron
>   pendientes porque la rama entera excede el presupuesto. Tienen verificación independiente
>   (17 specs PASS).
> - HU-015 sigue sin recibo (`review-9341b6c81030ffb1`) por el defecto del plan de corrección.
> - `docs/backlog.md` marca sólo las cinco casillas de HU-017: HU-013..HU-016 están integradas y
>   sus casillas siguen vacías.
> - `docs/estado-del-proyecto.md` conserva cifras de `62ac691`. dale

**L2** — decisiones que este round toma y no estaban escritas (se registran acá porque el backlog no
las fija): la marca la pone el servidor y el `completedAt` del cuerpo se rechaza (S1); deshacer es una
escritura y la ventana de 10 s es del cliente (S2); sólo `APPROVED` (S3); sólo el día local de hoy
(S4); idempotencia sin reescritura (S5); relectura en vez de conflicto (S6); autoridad = adulto mayor o
`OWNER` (S7); `PUT`/`DELETE …/completion` con `200 { activity }` (S8); la reapertura no borra la marca
(S11); la edición de hoy todavía reprograma una ocurrencia confirmada, como límite declarado (S12).

**L3** — revisión nativa (linaje `review-1444b47d331c3b77`, `baseRef` `e33ef78` completo,
`committedOnly: true`, lentes `risk`, `resilience`, `reliability`, 2278 líneas, tier `medium`,
presupuesto de corrección 200).

- **R3-001 (CRITICAL, determinista, del candidato) — corregido en `7b6b048`.** `planCompletion`
  juzgaba el día local ANTES de preguntar si había algo que escribir, así que un reintento de red de
  una confirmación o un deshacer ya exitosos que cruzaba la medianoche del adulto mayor respondía
  `409 ACTIVITY_DAY_CLOSED` en vez del `200` idempotente de S5. Rojo observado primero en
  `activityCompletion.test.ts` (`actual: 'DAY_CLOSED'`, `expected: 'IDEMPOTENT'`), después verde. La
  frontera de día ahora sólo rechaza lo que sí se escribe: si la marca ya está como el pedido la
  quiere, no hay escritura que cerrar. Documentado en `docs/activities-api.md` (§ Idempotencia) y en
  la skill §10. El validador dirigido rechazó después el plan tal como se escribió: aprobado.
- **R3-002 (WARNING, advisory) — pagado en el mismo round.** El pin de Mongo afirmaba cubrir la
  ocurrencia retirada y no sembraba `deletedAt`; el único caso con retiro concurrente usa el doble
  en memoria, que corta antes del filtro real. Se agregó el pin que siembra una ocurrencia retirada y
  llama a `writeCompletion`: `null` y ninguna escritura. Es lo que prueba el
  `deletedAt: { $exists: false }` del adaptador.
- **R4-IDEMPOTENCY-DAY (WARNING, advisory)** — es el MISMO defecto que R3-001, emitido por la lente
  de resiliencia sobre la copia previa a la corrección; queda cerrado por `7b6b048`.
- Aprobación: `review.acknowledge-approved` consumió la autoridad (`burn_evidence
  gentle-ai.review-acknowledged/v1`). La revisión nunca autoriza entrega: commit y push siguen siendo
  decisiones del humano.

**L4** — evidencia de las corridas de este round:

- `npm run typecheck`: limpio.
- `npm test` sin `MONGO_URL`: 625 tests, 522 pass, 0 fail, 103 skipped.
- `npm test` con `MONGO_URL=mongodb://127.0.0.1:4301/chk-hu019?directConnection=true`: **625/625**,
  0 fail, 0 skipped.
- `scripts/drop-chk-dbs.mjs`: 0 bases `chk-*` en el plan; el arnés no dejó residuo.
- Recorte de commits: 2311 líneas sobre `origin/main` en 5 commits, por encima de la guía de ~400.
  El corte por tramo es T1 (dominio) / T2 (persistencia) / T3+T4 (HTTP y contrato) / T5-T6
  (corrección y pin del advisory); la forma de entrega (un solo PR de la HU o commits encadenados) se
  decide al publicar.
