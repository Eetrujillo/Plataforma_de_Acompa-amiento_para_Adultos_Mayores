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

**L4** — Evidencia de las corridas y `Risk:` al cierre (T5). Ese cierre quedó en **L8**.

**L5** — Unidades de trabajo y sus commits (rama `hu-017-aprobar-actividad`, cortada de `main` en
`74a0cae`):

| Unidad | Commit | Qué dejó |
| --- | --- | --- |
| T1 | `127dfa9` | decidir una ocurrencia: dominio, `SeniorActorPort`, `PUT …/approval`, guard de dos roles, modelo, puerto y adaptador |
| T2 | `245dd9e` | reapertura al reasignar: `planApprovalReset`, `listDecided`/`resetApproval`, `ActivityApprovalResetPort`, disparo en `AssignPrimaryCaregiver` |
| T3 | `69b9fbd` | rutina del día: `dayWindow`, `ListRoutine`, `GET /:id/activities`, índice `{seniorId,status,scheduledAt}` |
| T4 | `263ce10` | contrato, códigos de error, `L14` del backlog, las dos skills, `estado-del-proyecto.md` |
| sonda | `5037d19` | la sonda de HU-013 que afirmaba el `404` del listado pasa a pinear la ruta real |

Ninguna unidad bajó de las ~400 líneas que el flujo pide como techo: los pines (12 + 15 + 10 tests,
con sus pines Mongo) y los docstrings del slice pesan más que el código de producción. Se asume y se
registra: la entrega es **una sola PR de la rama**, sin cortes artificiales, porque partirla dejaría
commits que no se sostienen solos (el puerto sin sus dos implementaciones no compila).

**L6** — Dos pines previos afirmaban que la ruta de lectura NO existía (`tests/activitiesApi.test.ts`
y `tests/activitiesHardening.test.ts`). La decisión D3/L14 trajo esa ruta a esta HU: los dos se
**reemplazaron** por el contrato nuevo (`200` con `{ date, activities }`, la ocurrencia por aprobar
fuera de la rutina, `HEAD` servido por la misma ruta) conservando todo lo demás que pineaban
(`created.status`, el estado persistido, el sobre del alta, la ausencia del `Location`, los `401`/`404`
que siguen existiendo). No es un test debilitado: es el contrato que cambió.

**L7** — Incidente de worktree: a las 13:44:31 un `checkout` externo llevó el árbol a
`chore/diseno-front-adulto-mayor` mientras otra sesión escribía `design/`. Los commits T1 y T2
quedaron intactos en su rama; el humano confirmó que el diseño corre en paralelo y que esta sesión
trabaja sólo el backend. El árbol volvió a `hu-017-aprobar-actividad` sin perder un archivo sin
seguimiento. **Defecto propio del mismo episodio**: el `git add -A` del commit T2 barrió dos documentos
de diseño (`docs/backlog-front.md`, `docs/pantallas-front.md`); se sacaron del historial con un rebase
(el árbol quedó en 5 commits, ninguno con archivos de diseño) y los dos documentos siguen en disco, sin
seguimiento, del lado del humano.

**L8** — Cierre y evidencia:

| Verificación | Resultado |
| --- | --- |
| `MONGO_URL='…:4301/chk-hu017-full?directConnection=true' npm test` | **580/580**, 0 fallos, 0 omitidos (base `74a0cae`: 543/543). La corrida final, después de la unidad de cierre de L10, quedó en **586/586** |
| `npm run typecheck` | limpio (`tsc --noEmit`) |
| `activityApprovalApi` | 12/12 |
| `activityApprovalReset` + `.mongo` | 11/11 + 4/4 |
| `activityRoutineApi` + `.mongo` | 7/7 + 3/3 |
| `drop-chk-dbs.mjs` con el mismo `MONGO_URL` | 0 bases en el plan |
| criterios del backlog | los 5 verificados por test con su `S#` en el título |

No verificado, y se dice: la pantalla del panel y la agenda del adulto mayor (HU-018), los
recordatorios locales (HU-018) y el aviso en tiempo real de la aprobación (HU-020). La revisión nativa
del candidato va en su propio paso, después de este cierre.

`Risk: item 1 (la reapertura reescribe el estado guardado de todas las ocurrencias de un perfil de hoy
en adelante: es una escritura masiva, acotada por el día local y sin borrar documentos) y item 2 (una
autorización nueva decide quién aprueba: el `OWNER` de `seniorlinks` y la sesión del adulto mayor sobre
su propio perfil; una confusión acá deja aprobar a un familiar cualquiera).`

**L5** — Evidencia de cada unidad de trabajo, con su commit:

| Unidad | Commit | Diff | Qué entrega |
| --- | --- | --- | --- |
| T1 | `127dfa9` *feat(activities): let the senior or the trusted caregiver decide an activity* | 23 archivos, +1 397 / −7 | `SeniorActorPort`, `domain/approval.ts`, `DecideActivity`, `PUT …/approval`, `approvedBy`/`approvedAt` en el modelo y en el `ActivityRecord`, `requireAnyRole` en el guard compartido, `activityApprovalApi.test.ts` |
| T2 | `882e1b0` *feat(activities): reopen approvals when the trusted caregiver changes* | 19 archivos, +1 903 / −2 | `domain/approvalReset.ts`, `ActivityApprovalResetPort` (declarado en `seniors`, implementado en `activities`), `ActivityApprovalResetAdapter`, el disparo desde `AssignPrimaryCaregiver`, `activityApprovalReset.test.ts` + `.mongo.test.ts` + `-Api.test.ts` |
| T3 | `90f5c76` *feat(activities): serve the approved routine of a local day* | 14 archivos, +1 246 / −29 | `domain/routine.ts`, `ListRoutine`, `GET …/activities?date=`, el método `listRoutine` del puerto con su índice `{ seniorId, status, scheduledAt }`, `activityRoutineApi.test.ts` + `.mongo.test.ts` |

**Nota de tamaño.** Las tres unidades superaron el objetivo de ~400 líneas por unidad (1 397, 1 903 y
1 246 líneas agregadas), y el motivo es identificable en cada diff: el pin de comportamiento domina el
commit —`activityApprovalApi.test.ts` son 573 de las 1 397 líneas de T1 (41 %); los tres archivos del
reset suman 918 de las 1 903 de T2 (48 %); y los dos de la rutina, 840 de las 1 246 de T3 (67 %)— y el
resto es el docstring de contrato que el slice usa en cada archivo nuevo (los casos de uso y los módulos
de dominio abren con 20-40 líneas que citan su `S#` y su porqué). Se registra el límite tal como quedó:
**la rebanada es la HU, no un número de líneas**, y no se hicieron cortes artificiales para llegar al
objetivo. La entrega es **una sola PR de la rama** `hu-017-aprobar-actividad`, con las tres unidades como
commits revisables en orden y la revisión nativa sobre la candidata completa; partir T2 o T3 habría
dejado estados intermedios donde el reset escribe sobre un puerto sin su test, o la rutina lee un índice
que todavía no existe.

**L6** — Dos conflictos de contrato encontrados al integrar, y cómo se resolvieron:

1. **`backend/tests/activitiesApi.test.ts:279`** (era `:278` en `main`) — el pin de «Criterio 5/S17»
   afirmaba que `GET /api/seniors/:id/activities` respondía `404 NOT_FOUND` «porque el listado es de
   HU-018». La decisión **S14** volvió ese pin obsoleto: la ruta existe desde T3. Se cambió la
   expectativa a `200` con el cuerpo comparado entero —`{ date: '2025-12-31', activities: [] }`, el hoy
   del perfil con el reloj fijo del arnés— y el comentario del archivo dice ahora qué se pinea. **No es
   un test debilitado**: la aserción pasó de mirar «no hay sobre de actividades» a comparar el sobre
   completo con `deepEqual`, y el criterio que estaba en juego —«no aparece en la rutina hasta la
   aprobación»— ahora se verifica por el mecanismo que de verdad lo implementa (el filtro
   `status: 'APPROVED'`), no por la ausencia de ruta. El camino de que una aprobada **sí** aparece está
   pineado en `activityRoutineApi.test.ts:202`, y la rechazada que no aparece en el mismo archivo
   (`:236`).
2. **`backend/tests/activityTimezones.test.ts` y `backend/tests/caregiverInvitationFlow.test.ts`** — los
   fixtures rompían con las dependencias nuevas: el `ActivityRepositoryPort` ganó `listRoutine`,
   `decide`, `listDecided` y `resetApproval`, y `AssignPrimaryCaregiver` ganó `activityApprovals` y
   `clock` **obligatorios**. Se agregaron los cuatro métodos al `Repo` de `activityTimezones.test.ts`
   (`:60-78`) devolviendo vacío, y en `caregiverInvitationFlow.test.ts` (`:177`) la composición arma el
   adaptador **real** del reset sobre `InMemoryActivityRepository` en vez de dejar la dependencia
   opcional. **Tampoco es un debilitamiento**: los métodos agregados son stubs inertes en archivos que
   pinean otra cosa (la resolución de zonas y el flujo de invitaciones), y ninguno de los dos diffs quita
   una aserción. Al revés: la dependencia es obligatoria justamente para que una composición que olvide
   el reset **rompa el arranque** en vez de saltearlo en silencio, y el comportamiento del reset se pinea
   en sus tres archivos propios.

**L7** — Incidente de worktree, registrado porque explica el estado del árbol y no porque haya cambiado
el alcance. A las **13:44:31** un `checkout` externo llevó el árbol de `hu-017-aprobar-actividad` a
`chore/diseno-front-adulto-mayor` mientras esta sesión escribía `design/`. El `git reflog` lo deja
trazado: `74a0cae` (12:50:49, corte de la rama) → `127dfa9` (13:19:11) → `882e1b0` (13:42:45) →
`checkout` a `chore/diseno-front-adulto-mayor` (13:44:31) → commit `869145c` de esa otra rama (13:48:27) →
`checkout` de vuelta a `hu-017-aprobar-actividad` (13:55:59) → `90f5c76` (14:01:59).

- Los commits **1 y 2** (`127dfa9`, `882e1b0`) quedaron intactos: los dos se habían creado antes del
  `checkout`, y volver a la rama los trajo tal como estaban. T3 se commiteó sobre ellos después del
  regreso, así que la historia de `hu-017-aprobar-actividad` es lineal y no hereda ningún commit de la
  otra rama (el material de diseño que quedó dentro del commit 2 es otra cosa: ver el último punto).
- El humano confirmó que el **diseño corre en paralelo** en `chore/diseno-front-adulto-mayor` y que esta
  sesión trabaja **sólo el backend**. El árbol volvió a `hu-017-aprobar-actividad` **sin perder los
  archivos sin seguimiento** (`design/` y `.worktrees/` siguen ahí, sin seguimiento, y no se tocaron).
- Consecuencia que queda a la vista: dentro del commit 2 entraron dos documentos del trabajo de diseño —
  `docs/backlog-front.md` (198 líneas) y `docs/pantallas-front.md` (439)—, que no son superficie de
  HU-017 ni se editaron después. Se dejan como están para no reescribir un commit ya revisado ni pisar
  trabajo de la otra rama; queda anotado por si el diseño los quiere reubicar en su propia rama.

**L9** — T5 pagó los dos huecos que dejó la revisión independiente del candidato.

1. **La escritura condicional de `decide` no tenía pin propio.** Todos los pines de aprobación corrían
   sobre el doble en memoria, que *espeja* la condición pero no la ejecuta: `activityApprovalApi.test.ts`
   decía «la persistencia real vive en `activityApproval.mongo.test.ts`» y **ese archivo nunca existió**
   (tampoco `activityApproval.test.ts`); esa referencia muerta es la evidencia del hueco. Nuevo pin
   `backend/tests/activityApprovalDecide.mongo.test.ts` (S9, S11, S12) contra Mongo real, con
   `isolatedUrl`/`teardownTestDb` y el prefijo `chk-hu017-`: `decide` escribe `status`, `approvedBy`,
   `approvedAt` y `updatedAt` con el reloj de la decisión y no toca el resto del documento; dos
   decisiones simultáneas de signo opuesto dejan **un ganador** y la otra recibe `null` sin pisar el
   registro; el signo contrario —y el mismo signo— sobre una ocurrencia ya decidida devuelve `null`
   sin mover `approvedAt`; una ocurrencia retirada, la de otro perfil y un id mal formado no se deciden;
   y tras la reapertura la ocurrencia vuelve a poder decidirse (el único camino de vuelta es el cambio
   de cuidador de confianza, no un segundo `PUT`).
   - **El pin tiene dientes, verificado por mutación** sobre una copia del árbol fuera del worktree:
     quitar `status: 'PENDING_APPROVAL'` del filtro hace fallar los dos pines de S11; quitar
     `deletedAt: { $exists: false }` hace fallar el de S12; quitar `timestamps: false` hace fallar
     cuatro de los cinco. Las tres mutaciones se revirtieron descartando la copia.
   - Del archivo del verificador **no se copió** su tercer pin (el filtro guardado de la rutina, S14):
     es de T3 y ya está pineado en `activityRoutine.mongo.test.ts`. El resto se adaptó al estilo del
     repo (docstring con el `S#`, `isolatedUrl`/`teardownTestDb`, sin nombres `zz-`). Su aserción de
     `updatedAt` **no** necesitaba el `updateOne` extra del `timestamps: true` del alta —a diferencia
     del helper de `activityApprovalReset.mongo.test.ts`— porque el `$set` de `decide` escribe
     `updatedAt` con el reloj de la decisión y `timestamps: false` lo deja quieto.

2. **Reasignar al mismo `OWNER` borraba las aprobaciones de hoy.** `PUT …/primary-caregiver` con el que
   **ya** era el `OWNER` respondía `200` y reabría todas las ocurrencias de hoy en adelante: un reintento
   del cliente destruía el registro de S4 sin que nadie hubiera cambiado de cuidador. Ahora
   `AssignPrimaryCaregiver` lee el rol previo del objetivo con el puerto que ya existía
   (`findActiveCaregiverRole`) y, si ya era `OWNER`, devuelve el mismo `200 { primaryCaregiverId }`
   **sin reabrir nada**. Pin nuevo en `activityApprovalResetApi.test.ts` (`S15: reasignar al mismo
   cuidador de confianza no reabre lo ya decidido`): las dos ocurrencias conservan `status`,
   `approvedBy`, `approvedAt` y `updatedAt`, `activityRepo.resetCalls === 0`, `seniorRepo.findRoleCalls
   === 1` y el total de documentos no cambia. El caso contrario —cambio real a otro familiar— sigue
   reabriendo con `resetCalls === 1`.
   - **Desvío respecto de la indicación del traspaso, con su motivo.** El pedido decía leer el rol
     *después* de la asignación exitosa. No puede ser: `assignPrimaryCaregiver` **escribe** `OWNER` en
     ese mismo vínculo, así que leído después `findActiveCaregiverRole` devolvería siempre `'OWNER'` y
     **ninguna** reasignación volvería a reabrir nada (el pin de S5/S15 del cambio real falla). La
     lectura va **antes** de promover, dentro del camino exitoso del mismo modo: un `404` no reabre ni
     escribe una sola ocurrencia, y sobre un objetivo sin vínculo `ACTIVE` la lectura devuelve `null`.
   - **Consecuencia asumida y documentada** en el docstring del caso de uso: la reapertura acompaña un
     **cambio** de cuidador de confianza, no un pedido idempotente. Si un cliente necesitara reabrir las
     decisiones sin cambiar de designación, no tiene ruta para pedirlo.

**Pendiente que este round NO puede pagar** (fuera de su superficie de escritura):
`docs/activities-api.md:515-527` sigue diciendo que reasignar «reabre» sin distinguir si la designación
cambió; hay que agregarle esa condición. `backend/tests/activityTimezones.test.ts:69` sigue citando el
inexistente `activityApproval.test.ts` como el pin del dominio.

**L9** — Verificación independiente (`gentle-ai-verify`, plan de `assess` con `escalate` del ítem 2):
los diecisiete specs quedaron `PASS` con `archivo:línea` y corridas propias (87/87 pedidos, 7/7 pines
Mongo, 154/154 preexistentes, 16 sondas propias), y el guard `requireRole` → `requireAnyRole` quedó
idéntico al de `74a0cae` (mismo 401, mismo 403, mismo mensaje). Devolvió dos cosas que se pagaron:

1. **Hueco de cobertura**: la escritura condicional de `decide` sobre Mongoose no la ejercía ningún
   test propio —todos corrían sobre el doble en memoria—. Se agregó
   `backend/tests/activityApprovalDecide.mongo.test.ts` (S9/S11/S12) con comprobación por mutación:
   sin `status: 'PENDING_APPROVAL'` en el filtro caen los dos pines de S11, sin `deletedAt: { $exists:
   false }` cae el de S12, sin `timestamps: false` caen cuatro de cinco.
2. **Advisory que era defecto de datos**: reasignar el cuidador de confianza **al mismo** `OWNER`
   reabría todas las ocurrencias de hoy y borraba `approvedBy`/`approvedAt`. Un reintento del cliente
   destruía el registro de S4 sin que nadie hubiera cambiado de cuidador. `AssignPrimaryCaregiver`
   ahora lee el rol previo del objetivo (`findActiveCaregiverRole`) antes de promover y sólo reabre si
   la designación **cambia**; el pin nuevo lo prueba con `resetCalls === 0` y el caso de cambio real
   sigue en `resetCalls === 1`.

Desvío de la indicación del padre, pagado según el código real: la lectura del rol va **antes** de la
asignación y no después, porque `assignPrimaryCaregiver` escribe `OWNER` en ese mismo vínculo y leída
después devolvería siempre `OWNER`. Efecto lateral honesto: un `caregiverId` con forma válida pero sin
vínculo hace una lectura de rol que no escribe nada, y sigue respondiendo `404`.

**L10** — Corrección de dos derivas de documentación que la verificación detectó (fuera de la unidad
anterior): `docs/activities-api.md` decía que reasignar «reabre» sin la condición de que la
designación cambie, y el comentario del fixture de `activityTimezones.test.ts` citaba dos archivos de
test que nunca existieron.

Evidencia final de la rama, sobre `586` tests y el árbol limpio:

| Verificación | Resultado |
| --- | --- |
| `MONGO_URL='…:4301/chk-hu017-final?directConnection=true' npm test` | **586/586**, 0 fallos, 0 omitidos |
| `npm run typecheck` | limpio |
| `drop-chk-dbs.mjs` con el mismo `MONGO_URL` | 0 bases en el plan |
| revisión nativa del candidato | pendiente, en su propio paso |

**L11** — Revisión nativa del candidato (`RDD`, con `escalate` del ítem 2). Tres intentos, porque el
candidato completo no entra en el presupuesto del revisor y no hay forma de aprobarlo así:

1. Linaje `review-50ef0d8bf3285454` (rama completa, 46 archivos): **`lens_context_budget_exceeded`** —
   terminal, no se creó autoridad. La continuación que el proveedor ofrece es revisar candidatos más
   chicos.
2. Linaje `review-0801adc390a41bbb` (sólo el commit de T1, 23 archivos): las lentes `risk` y
   `reliability` corrieron (`risk` cayó una vez por transporte, `ENETUNREACH`; la re-captura del slot
   reofrecido alcanzó) y el **refuter confirmó un hallazgo CRÍTICO causado por el candidato**:
   `R3-CONCURRENT-IDEMPOTENCY`. Dos `PUT` idénticos simultáneos podían responder `409` al perdedor
   —rompiendo la idempotencia de S8— y una retirada concurrente respondía `409` en vez del `404` de
   S12, porque el `null` de la escritura condicional se interpretaba siempre como conflicto.
   **Corregido** en `DecideActivity`: ante un `null` se relee el estado y se responde por lo que ganó
   (misma decisión → `200` sin escribir; retirada → `404`; signo contrario → `409`), con tres pines
   nuevos de carrera (15 tests en `activityApprovalApi.test.ts`).
   La captura del plan de corrección falló con «collectBinding is missing or stale for current STATUS»
   —el defecto del huésped que ya estaba anotado en la deuda—, así que el recibo se sacó como en
   HU-016: linaje nuevo sobre el árbol corregido.
3. Linaje `review-78edafe43292a47c` (T1 corregido, `5031aa6`): **APROBADO**, autoridad `burned`
   (`gentle-ai.review-acknowledged/v1`). Dejó un advisory no bloqueante `R3-001` (la cabecera del pin
   citaba un archivo de test inexistente y el doble de la carrera sellaba al ganador con el instante
   del perdedor), corregido en el commit siguiente: ahora el doble sella al ganador un minuto antes y
   el pin afirma **ese** instante, así distingue «devuelve el ganador» de «reescribe».

**Gap declarado, no maquillado**: el recibo cubre el commit de T1 (la frontera de autorización y la
escritura de la decisión, que es lo que el `escalate` del ítem 2 nombra). Los commits de T2 (reapertura
masiva), T3 (rutina) y la documentación **no tienen recibo nativo propio**: la rama entera excede el
presupuesto del revisor y cada tramo necesita su linaje. Tienen la verificación independiente
(`gentle-ai-verify`: los 17 specs en `PASS`, 87/87 + 7/7 pines propios) y la suite completa en verde,
que es lo que el flujo exige para integrar; el recibo adicional es del interruptor de RDD y del humano.

