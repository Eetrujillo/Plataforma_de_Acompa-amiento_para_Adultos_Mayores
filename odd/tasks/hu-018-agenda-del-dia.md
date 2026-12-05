# HU-018 — Ver la agenda del día y recibir recordatorios locales (sólo backend)

Séptima HU del Sprint 2 y la primera que **no agrega superficie de servidor**: la agenda del día es la
ruta de la rutina que HU-017 ya sirve y los recordatorios son locales al dispositivo.

- **Rama**: `hu-018-agenda-del-dia`, cortada de `main` en **`d19a0ba`** (el merge de HU-019).
- **Skills**: `senior-ui-wcag` y `mobile-notifications-push` son del binario del adulto mayor y **no se
  tocan acá**. Lo que gobierna este round es `activities-hexagonal` (§9, la rutina).
- **Contrato**: `docs/activities-api.md`, § «La rutina del día» — sin códigos de error nuevos.
- **Fuera de alcance**: los siete criterios de la HU son de pantalla o de notificaciones locales
  (texto ≥ 20 pt, «Hoy no tienes actividades», alarma exacta de Android 12+, segundo aviso a los 10
  minutos programado en el dispositivo). Corren en el worktree del front.

---

## Specs

### Del backlog (los siete criterios de `docs/backlog.md:235-243`)

**C1** — «Lista únicamente las actividades de hoy, ordenadas por hora, con fuentes ≥ 20pt.» → **S1**
(el servidor ya sirve sólo el día y en orden) + cliente (tipografía).

**C2** — «Diferencia claramente "Pendiente" de "Completada" por texto, ícono y forma, no solo por
color.» → **S2**: el servidor tiene que **poder** distinguirlas sin ambigüedad; la forma es del cliente.

**C3** — «Muestra "Hoy no tienes actividades" si la agenda está vacía.» → **S3**.

**C4** — «Programa en el dispositivo una notificación local con sonido a la hora exacta de cada
actividad.» → **cliente**.

**C5** — «Emite un segundo aviso 10 minutos después si la actividad sigue pendiente.» → **cliente**.

**C6** — «Los recordatorios funcionan sin conexión; el segundo aviso se programa en el dispositivo, no
en el servidor.» → **cliente**, y es una restricción de diseño que se respeta: este round **no**
agrega ninguna programación de avisos al servidor.

**C7** — «Declara y verifica el permiso de alarmas exactas de Android 12+.» → **cliente**.

### Del contrato (lo que este round decide)

**S1** — **La agenda es la ruta de la rutina, sin endpoint nuevo.** `GET
/api/seniors/:id/activities?date=YYYY-MM-DD` ya devuelve sólo las ocurrencias `APPROVED` no retiradas
de un día local, en orden de hora (HU-017/S14) — y con `?date` ausente, el hoy del perfil. Este round
**no** agrega una segunda ruta de lectura: dos lecturas de la misma agenda es cómo se llega a dos
definiciones de «hoy».

**S2** — **La distinción «Pendiente» / «Completada» la lleva `completedAt`, no un estado nuevo.** Una
ocurrencia confirmada viaja con su marca y una pendiente no gana la clave (HU-019/S9, serialización
aditiva). No se agrega `PENDING | COMPLETED | EXPIRED` al JSON: `status` ya dice si la actividad está
aprobada, que es otra cosa que haberse hecho, y un segundo campo de estado derivado del reloj volvería
a abrir la pregunta de quién es la fuente de verdad (S1 de HU-019). «Vencida» es de HU-020 y tampoco
es un campo guardado.

**S3** — **El día vacío es `200` con `activities: []`, nunca `404`.** Es la forma que el cliente
convierte en «Hoy no tienes actividades»; un `404` obligaría al cliente a tratar un día sin rutina como
un error y a distinguirlo de un perfil ajeno, que es justo lo que el `404` uniforme del slice evita.

**S4** — **Cero cambios de comportamiento en este round.** Si el pin nuevo encuentra que la rutina no
devuelve `completedAt` o que el día vacío no es `200`, se corrige; si no, el round es evidencia y
contrato, no código.

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Pin de paridad: la rutina distingue completada de pendiente por `completedAt` | S2 | inline · commit 1 |
| T2 | Nota de contrato: la agenda del día y `completedAt` en la serialización de la rutina | S1, S2, S3 | inline · commit 1 |

No hay T3 de código: el servidor ya cumplía S1 y S3 desde HU-017.

## Log

**L1** — pedido del humano, verbatim (los dos mensajes de este round):

> dale merge y pr

> pero solo del back ten en ceunta que en paralelo se esta haciedo el front

**L2** — decisiones de este round: la agenda es la ruta de la rutina (S1); la distinción
Pendiente/Completada se lee de `completedAt` y no de un estado nuevo (S2); el día vacío es `200` con
arreglo (S3); el round es de evidencia y contrato si no aparece un defecto (S4).

**L3** — resultado: `node --test backend/tests/activityRoutineApi.test.ts` → 8/8, sin cambios de
código de producción. El pin nuevo pasó a la primera, así que no hubo rojo que observar: no es un
cambio de comportamiento, es la evidencia de uno que ya existía (`docs/activities-api.md`, § «La rutina
del día»).
