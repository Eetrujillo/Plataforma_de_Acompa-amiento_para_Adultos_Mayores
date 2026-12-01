# HU-017 — Aprobar la actividad y cuidador de confianza

Quinta HU del Sprint 2. Es la que **transita** el estado que HU-013 sólo supo crear: hasta hoy
`status` nacía `PENDING_APPROVAL` y ninguna ruta lo movía.

- **Rama**: `hu-017-aprobar-actividad`, cortada de `main` en **`74a0cae`** (merge de HU-016).
- **Skills obligatorias**: `activities-hexagonal` y `profiles-hexagonal` (ya existen).
- **Contrato**: `docs/activities-api.md` (secciones nuevas) y `docs/error-handling.md`.
- **Estado**: abierta.

---

## Specs

### Del backlog (HU-017, los cinco criterios literales de `docs/backlog.md:214-221`)

**S1** — «Una actividad creada por un familiar queda en estado "por aprobar" hasta que el adulto mayor
o el cuidador de confianza la acepte.»

**S2** — «El cuidador de confianza es un familiar designado y no puede ser cualquier vinculado.»

**S3** — «Una actividad rechazada no aparece en la rutina del adulto mayor.»

**S4** — «La aprobación queda registrada con quién la dio y cuándo.»

**S5** — «Reasignar o desvincular al cuidador de confianza deja las actividades en "por aprobar", no
las borra.»

### Del contrato HTTP (lo que decide este round)

**S6** — **Quién es el cuidador de confianza**: el familiar con `role: 'OWNER'` en `seniorlinks`, que es
el **cuidador principal** que HU-011 ya designa con `PUT /api/seniors/:id/primary-caregiver` y del que
sólo puede haber uno activo. No se agrega campo, ni etiqueta paralela, ni migración. La consecuencia se
asume y se documenta: una etiqueta que era informativa pasa a autorizar el acto de aprobar, y ninguna
otra autorización de `seniorlinks` cambia (`profiles-hexagonal` §2 sigue vigente: los N familiares
conservan permisos equivalentes sobre todo lo demás).

**S7** — **Quién decide**: una sesión `CAREGIVER` con vínculo `ACTIVE` y `role: 'OWNER'`, o una sesión
`SENIOR` cuyo id sea el del perfil del path. Un familiar vinculado que no es el de confianza recibe
`403 NOT_TRUSTED_CAREGIVER` —no `404`: quien pide ya sabe que el perfil existe, porque está vinculado,
y el `404` uniforme protege los perfiles ajenos, no la etiqueta interna—. Un perfil ajeno,
inexistente o con id mal formado sigue siendo el mismo `404 SENIOR_NOT_FOUND` de siempre, y una sesión
`SENIOR` sobre un perfil que no es el suyo recibe ese mismo `404`: nunca se confirma que exista.

**S8** — **La ruta de decisión**: `PUT /api/seniors/:id/activities/:activityId/approval` con cuerpo
`{ "decision": "APPROVED" | "REJECTED" }`. `PUT` porque la operación es idempotente: repetir la misma
decisión responde `200` con el mismo cuerpo y **no escribe nada** (`approvedAt` no se mueve). Respuesta
`200` con `{ "activity": … }`.

**S9** — **El registro**: la ocurrencia decidida gana `approvedBy` (el id de la sesión, nunca el
cuerpo) y `approvedAt` (el reloj del servidor, leído **una sola vez** por pedido). Se escriben también
al rechazar: es la misma decisión con el signo opuesto, y sin el autor el rechazo no sería auditable.
Los dos nombres son los que el contrato ya prometía (`docs/activities-api.md:307`).

**S10** — **La serialización**: una ocurrencia `PENDING_APPROVAL` sigue serializando exactamente los
nueve campos de HU-013; una ocurrencia decidida **suma** `approvedBy` y `approvedAt`. Es el criterio
del slice para `occurrences` (HU-014/S13) y para `seriesId`/`repeat` (HU-015/S13): un campo que no
existe no aparece con `null`, así que ningún sobre ya pineado cambia de forma.

**S11** — **Una decisión no se reescribe**: `PENDING_APPROVAL → APPROVED|REJECTED` es la única
transición. Intentar el signo contrario sobre una ocurrencia ya decidida responde
`409 ACTIVITY_ALREADY_DECIDED` y no escribe: reescribir `approvedBy`/`approvedAt` destruiría el
registro de S4. El camino de vuelta a «por aprobar» es el cambio de cuidador de confianza (S5), no un
segundo `PUT`.

**S12** — **Una ocurrencia retirada no se decide**: responde `404 ACTIVITY_NOT_FOUND`, igual que la
edición (HU-016/S9). Aprobar no resucita nada.

**S13** — **Los estados son por ocurrencia, no de la serie**: la decisión toca exactamente una
ocurrencia. Se explicita porque la HU no dice otra cosa y porque es la decisión que el slice venía
diciendo que no existía; la consecuencia se asume: una serie `DAILY` de 30 días se decide ocurrencia
por ocurrencia, y la rutina de HU-018 sólo muestra las que ya están `APPROVED`.

**S14** — **La rutina** (`GET /api/seniors/:id/activities?date=YYYY-MM-DD`) devuelve **sólo**
`APPROVED` y no retiradas de ese **día local** —resuelto contra el `timezone` del perfil, la misma
frontera de día del slice—, ordenadas por hora. Sin `date` es hoy en la zona del perfil. `date`
inválida responde `400 INVALID_DATE`. Pueden leerla las tres relaciones de S7 (el adulto mayor, el de
confianza y cualquier otro vinculado), porque mirar no decide. Respuesta
`{ "date": "YYYY-MM-DD", "activities": [ … ] }`.

**S15** — **El reset de S5**: al reasignar el cuidador principal, toda ocurrencia **no retirada** de ese
perfil cuyo **día local sea hoy o posterior** vuelve a `PENDING_APPROVAL` y pierde `approvedBy` y
`approvedAt`. Lo de días anteriores **no se toca**: es historial (HU-015/S8, HU-016/S3). Alcanza a lo
decidido por cualquier aprobador, incluido el adulto mayor: un cambio de designación reabre la
decisión para el nuevo de confianza. Se implementa como **una escritura del slice `seniors` hacia
`activities`** por un puerto angosto (el reparto de `AccessibleSeniorPort`), no como recálculo al leer:
el recálculo duplicaría la regla de confianza en cada lector, haría que la rutina de ayer dependa de la
designación de hoy y dejaría el estado guardado mintiendo sobre lo que el adulto mayor aprobó.

**S16** — **Desvincular** al de confianza pasa por transferir la etiqueta primero: `DELETE
/api/seniors/:id/caregivers/:caregiverId` del `OWNER` responde `409 CURRENT_OWNER` desde HU-012 y no se
toca. Entonces el único camino real es `PUT primary-caregiver` (que resetea por S15) y después el
`DELETE` del vínculo ya degradado, que no tiene nada nuevo que resetear. La HU no agrega un disparador
en la revocación: sería un `updateMany` que no cambia nada o, peor, que reabriera todo cuando se
desvincula a un familiar cualquiera.

**S17** — Lo que esta HU **no** toca: la edición y el retiro siguen sin escribir `status`; una serie con
ocurrencias retiradas sigue respondiendo `404` en la edición; `createMany` y `applySeriesEdit` siguen
sin transacción (advisory abierto, no se paga acá); `completedAt` sigue sin existir.

### Errores nuevos (`docs/error-handling.md`)

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| 400 | `INVALID_DECISION` | `decision` ausente o fuera de la enumeración; `details.field: 'decision'` |
| 400 | `INVALID_DATE` | `?date` que no es `YYYY-MM-DD` de calendario; `details.field: 'date'` |
| 403 | `NOT_TRUSTED_CAREGIVER` | sesión `CAREGIVER` vinculada pero sin `role: 'OWNER'` |
| 409 | `ACTIVITY_ALREADY_DECIDED` | la ocurrencia ya está `APPROVED`/`REJECTED` con el otro signo |

---

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Decidir una ocurrencia: dominio, puerto, adaptador, ruta `PUT …/approval`, guardia de dos roles | S1, S2, S6-S13 | inline | `feat(activities): let the senior or the trusted caregiver decide an activity` |
| T2 | Reabrir la decisión al reasignar el cuidador de confianza (puerto `seniors` → `activities`) | S5, S15, S16 | inline | `feat(activities): reopen approvals when the trusted caregiver changes` |
| T3 | Rutina del día: `GET /api/seniors/:id/activities?date=` con sólo `APPROVED` | S3, S14 | inline | `feat(activities): serve the approved routine of a local day` |
| T4 | Documentación, skills y decisiones `L14` del backlog | S6, S15, S17 | inline | `docs(activities): close the approval contract and record L14` |
| T5 | Cierre: suite completa, `typecheck`, pines Mongo, `drop-chk-dbs`, `Risk:` | todas | inline | — |

---

## Log

**L1** — Pedido original del humano (verbatim, sesión de HU-017):

> Continuamos con la siguiente HU del backlog. Leé AGENTS.md y docs/flujo-de-trabajo.md
> antes de tocar nada, y trabajá con el flujo ODD que ya está en el arnés.
>
> ### La HU: HU-017 · Aprobar la actividad y cuidador de confianza · `nueva`
>
> - Una actividad creada por un familiar queda en estado "por aprobar" hasta que el adulto
>   mayor o el cuidador de confianza la acepte.
> - El cuidador de confianza es un familiar designado y no puede ser cualquier vinculado.
> - Una actividad rechazada no aparece en la rutina del adulto mayor.
> - La aprobación queda registrada con quién la dio y cuándo.
> - Reasignar o desvincular al cuidador de confianza deja las actividades en "por aprobar",
>   no las borra.
>
> … `status` es enumeración cerrada `PENDING_APPROVAL | APPROVED | REJECTED`; hasta hoy
> NINGUNA ruta lo escribe … Los estados son POR OCURRENCIA, no de la serie …
> "Escribir `status` requiere decidir si la aprobación de una ocurrencia arrastra a la serie;
> escribilo como criterio propio y documentalo, no lo dejes implícito."
> "Reasignar o desvincular al cuidador de confianza tiene que dejar las actividades en
> `PENDING_APPROVAL` … elegí una y escribí el porqué."

**L2** — `docs/flujo-de-trabajo.md` §0 obliga a no inventar criterios: tres preguntas con el humano
antes de escribir, en un solo cuestionario. Respuestas textuales:

1. «El cuidador principal (role: 'OWNER') de HU-011» → **S6**.
2. «Todas las de hoy y futuro, sin mirar quién aprobó» → **S15**.
3. «Agregar también la ruta GET de la rutina» → **S14** (la ruta `GET` entra en esta HU en vez de
   esperar a HU-018; la pantalla sigue siendo de HU-018).

**L3** — Decisiones propias del round, con su motivo, para que no se lean como requisitos heredados:
`PUT …/approval` idempotente y no reescribible (S8, S11); `403` para el vinculado que no es el de
confianza y `404` uniforme para el resto (S7); los estados por ocurrencia (S13); el reset por escritura
y no por recálculo (S15); ningún disparador de reset en la revocación, porque el `OWNER` no se revoca
(S16).

**L4** — Evidencia de las corridas y `Risk:` al cierre (T5).
