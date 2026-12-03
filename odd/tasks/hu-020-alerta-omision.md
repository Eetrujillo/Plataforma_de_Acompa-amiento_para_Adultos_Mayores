# HU-020 — Alerta de omisión a los 30 minutos (sólo backend)

Octava HU del Sprint 2. Clasifica la agenda del día en **Pendiente / Completada / Vencida** y expone el
conjunto de actividades omitidas, que es lo que el panel del familiar necesita para avisar. No emite
push ni abre sockets en este round (decisión L2/D3).

- **Rama**: `hu-020-alerta-omision`, cortada de `main` en **`1eb222442250324b68e7ce07f35cfba9e09af568`**
  (el merge de HU-018).
- **Skills obligatorias**: `activities-hexagonal` (§9 la rutina, §10 la marca, §11 lo que agrega esta
  HU) y `soft-delete`.
- **Contrato**: `docs/activities-api.md` (sección nueva) y `docs/error-handling.md` (sin códigos
  nuevos: reusa `INVALID_DATE`, `SENIOR_NOT_FOUND`, `UNAUTHORIZED`, `FORBIDDEN`).
- **Fuera de alcance**: el envío real del aviso (push/Socket.IO) y el refresco del panel son de la
  entrega de alertas; el cliente corre en el worktree del front.

---

## Specs

### Del backlog (`docs/backlog.md:252-258`, verbatim)

**C1** — «Clasifica cada tarea como Pendiente, Completada o Vencida.» → **S1**, **S2**.
**C2** — «Marca "Vencida" automáticamente si pasan 30 minutos sin confirmación.» → **S3**.
**C3** — «Emite un único aviso al familiar por cada actividad vencida.» → **S4** (unicidad por
construcción) + **límite declarado D3** (la emisión es de la HU de alertas).
**C4** — «Anula el aviso si una confirmación tardía (offline) demuestra que sí se realizó a tiempo.» →
**S5**.
**C5** — «El panel se actualiza en menos de 10 segundos tras recibir una confirmación.» → **límite
declarado D4** (el servidor entrega el conjunto por HTTP; el refresco es del cliente, sin socket en
este round).

### Del contrato (lo que decide este round)

**S1** — **La clasificación es derivada al leer y no se guarda.** El estado de cada ocurrencia de la
agenda es una función pura de `scheduledAt`, `completedAt` y del reloj del servidor: **Completada** si
tiene la marca (HU-019), **Vencida** si no la tiene y ya pasaron `OMISSION_GRACE_MINUTES = 30`,
**Pendiente** en el resto. No se escribe nada, no hay barrido, no hay cron y **no se agrega un campo de
estado** al documento ni al JSON de la ocurrencia: los contratos ya pineados de HU-013/017/019 no
cambian ni un byte. Motivo: un campo guardado que depende del reloj obliga a un escritor periódico y a
decidir qué pasa si el proceso se cae; derivarlo no tiene ese estado intermedio. Consecuencia asumida:
si el reloj del servidor va mal, la clasificación va mal; la misma dependencia que ya tienen la
frontera de día y la ventana de la rutina.

**S2** — **La ruta**: `GET /api/seniors/:id/omissions?date=YYYY-MM-DD` devuelve
`{ date, graceMinutes, omissions: [ … ] }`. `graceMinutes` sale de la constante del dominio —es la
regla del servidor, y el cliente la muestra en vez de repetir el 30—. Cada elemento de `omissions` se
serializa con el MISMO mapeo del slice (`toActivityResponse`): los campos de HU-013 más `approvedBy`,
`approvedAt` y `completedAt` cuando existen. Una segunda ruta de lectura y no un parámetro de la rutina
porque la agenda del adulto mayor y la alerta del familiar son dos lecturas con propósitos distintos, y
mezclarlas obligaría a la app del adulto a entender el concepto de omisión.

**S3** — **La regla de los 30 minutos**: una ocurrencia está omitida si y sólo si (a) pertenece al día
local pedido, (b) `status === 'APPROVED'`, (c) no está retirada, (d) no tiene `completedAt` y (e)
`now - scheduledAt >= 30 minutos`. El borde es **inclusivo**: a los 30 minutos exactos ya venció. El
cálculo del instante es aritmética de milisegundos sobre `scheduledAt` —un plazo—, no una hora de pared:
la zona ya se usó al agendar y al resolver el día.

**S4** — **Un aviso por actividad vencida es unicidad por construcción.** El conjunto se deriva del día
y no se acumula: cada ocurrencia aparece **una sola vez**, siempre la misma, y no hay nada que
deduplicar ni contador que se pueda desincronizar. Repetir la lectura devuelve exactamente el mismo
conjunto. El servidor **no emite** el aviso en este round (D3): entrega la fuente que el panel y la
entrega de alertas consumen.

**S5** — **La confirmación tardía anula el aviso porque saca la ocurrencia del conjunto**, no porque
borre un aviso. Al escribirse `completedAt` (HU-019, que acepta deshacer y confirmar dentro del día
local), la ocurrencia deja de cumplir (d) y desaparece de la siguiente lectura. No hay endpoint de
cancelación: la cancelación es el mismo hecho que la confirma. Una confirmación de un día anterior sigue
rechazándose (HU-019/S4), así que el conjunto de un día pasado es estable para siempre —que es lo que
HU-022 va a querer leer.

**S6** — **Quién lee**: las tres relaciones con el perfil —el adulto mayor, el cuidador de confianza y
cualquier familiar vinculado—, con los mismos guards que la rutina (`requireSession` +
`requireActivityActor`) y el mismo reparto: el guard deja pasar los dos roles, la autorización fina la
resuelve el `SeniorActorPort` del slice, que responde el `404 SENIOR_NOT_FOUND` uniforme. Mirar no
decide, y la omisión es información para toda la red de cuidadores.

**S7** — **El día es el mismo de la rutina**: `?date` opcional con la forma exacta `YYYY-MM-DD`;
ausente es el **hoy del perfil** (`todayInZone` sobre el `timezone` del perfil); inválida es
`400 INVALID_DATE` con `details.field: "date"` y se juzga **antes** de la autoridad, igual que en la
rutina. El intervalo es el `dayWindow` semiabierto de siempre: una sola definición de «un día» en todo
el slice.

**S8** — **El día sin omisiones es `200` con `omissions: []`**, nunca `404`: un día en que todo se
cumplió es un buen día, no un error.

## Límites declarados (no se pagan en este round)

**D1** — No hay barrido, cron ni escritura periódica: se decidió derivar (S1).
**D2** — No se agrega Socket.IO ni ninguna dependencia nueva: el backend hoy no tiene realtime y el
front se está construyendo en paralelo; un canal nuevo en esta HU cambiaría el contrato del panel por
detrás.
**D3** — El **envío** del aviso (push/FCM y el aviso en el centro de alertas) llega con la entrega de
alertas. Lo que esta HU garantiza es que existe **una** fuente de omisiones por día, estable y anulable.
**D4** — «El panel se actualiza en menos de 10 segundos» no lo cumple el servidor: lo cumple el cliente
al consultar esta ruta (o al recibir el evento de la entrega de alertas). Fingir un push en esta HU
sería prometer un canal que no existe.

---

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Dominio puro: `OMISSION_GRACE_MINUTES`, `isOmitted`, `planOmissions` + pin unitario | S1, S3 | inline · commit 1 |
| T2 | Caso de uso `ListOmissions`, controlador, ruta y composición | S2, S6, S7 | inline · commit 2 |
| T3 | Pins HTTP contra el arnés real (borde de 30 min, unicidad, anulación, día, autorización, 400) | S1-S8 | inline · commit 2 |
| T4 | Contrato en `docs/activities-api.md` y skill §11 | S1-S8, D1-D4 | inline · commit 3 |

Los cuatro tramos son **una sola** unidad de comportamiento (la clasificación derivada y su lectura), no
unidades independientes: van encadenados por la regla de las ~400 líneas.

## Log

**L1** — pedido del humano, verbatim:

> y dale con la siguirnte HU

> pero solo del back ten en ceunta que en paralelo se esta haciedno el front

**L2** — decisiones de diseño, elegidas por el humano o delegadas explícitamente a criterio del agente:

- (humano) **«Vencida» se deriva al leer, sin persistir**: función pura sobre `scheduledAt`,
  `completedAt` y el reloj, sin campo nuevo, sin barrido y sin cron (S1).
- (humano) el canal del aviso queda **a criterio del agente** («como mejor sea»); la decisión del round
  es **no abrir un canal nuevo** y no agregar dependencias (D2), entregando una fuente estable de
  omisiones por HTTP y dejando el envío para la entrega de alertas (D3).

**L3** — revisión nativa (linaje `review-333fc9479f507317`, `baseRef` `1eb2224` completo,
`committedOnly: true`, lentes `risk`, `readability`, `reliability`, 1352 líneas, tier `medium`,
presupuesto de corrección 200). **Aprobada y quemada** (`gentle-ai.review-acknowledged/v1`) sin
hallazgos bloqueantes, con cuatro advisories — todos reales y del mismo round — que se pagaron en un
commit posterior, nunca re-revisando la candidata:

- **R2-001 / R2-002 (lectura)**: al mover el `400` de la fecha al constructor compartido quedaron dos
  bloques JSDoc huérfanos sobre `export class ListRoutine` y `export class ListOmissions`, explicando
  una función que ya no existe en el archivo. Se reemplazaron por la descripción de CADA clase, que es
  lo que el lector espera encontrar ahí.
- **R2-003 / R3-001 (lectura y confiabilidad, el mismo defecto)**: la inserción de la sección de HU-020
  en `docs/activities-api.md` se comió una línea del párrafo anterior y dejó la frase «existía desde
  HU-016 y hasta hoy no poder borrarse al editar su serie», sin sujeto y sin la explicación de que el
  guardián del borrado ahora descarta. Restituida completa.

Verificación del tramo: `typecheck` limpio; `node --test` de las tres suites del slice 33/33; suite
completa con replica set **636/636**, 0 skip; cero bases `chk-*`.

**Estado**: cerrada del lado servidor, revisión nativa aprobada y quemada. Lo que queda fuera y está
declarado en D1-D4: el envío del aviso (push/centro de alertas), el canal realtime y el refresco del
panel.
