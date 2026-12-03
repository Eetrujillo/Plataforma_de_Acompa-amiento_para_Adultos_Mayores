# HU-021 — Registrar una nota en la bitácora (sólo backend)

Primera HU del slice nuevo de **bitácora**: hasta hoy el repo tiene cuentas, perfiles, vínculos,
dispositivos y actividades, pero ningún lugar donde un familiar escriba lo que pasó. Esta HU abre la
colección y la escritura; la lectura del día, el avance y el historial son HU-022.

- **Rama**: `hu-021-nota-bitacora`, cortada de `main` en **`2d8a5684d0e3f86d26058272dbe1f74a10ba4783`**.
- **Skills obligatorias**: la nueva `.agents/skills/project/bitacora-hexagonal/` (se crea en este
  round) y `.agents/skills/project/profiles-hexagonal` (§1, la propiedad del perfil) y
  `activities-hexagonal` §2 (la hora de pared y el `timezone` del perfil, para la fecha).
- **Contrato**: `docs/logbook-api.md` (documento nuevo) y `docs/error-handling.md` (un código nuevo).
- **Fuera de alcance**: las pantallas (`caregiver-ui`) y la lectura del día (`GET`, que es HU-022). El
  cliente corre en el worktree del front.

---

## Specs

### Del backlog (`docs/backlog.md:260-267`, verbatim)

**C1** — «Registra una nota de texto del familiar asociada al adulto mayor y a una fecha.» → **S1**,
**S2**, **S6**.
**C2** — «La hora se asigna automáticamente en el servidor: el cliente no la puede imponer.» → **S3**.
**C3** — «Rechaza notas vacías y por encima del límite de caracteres definido.» → **S4**.
**C4** — «El límite de la nota es de 1000 caracteres, validado en el servidor y no solo en el
cliente.» → **S4**.
**C5** — «Solo los familiares vinculados pueden escribir en la bitácora de ese adulto.» → **S5**.

### Del contrato (lo que decide este round)

**S1** — **Colección propia, en su slice.** La nota vive en `logentries`
(`backend/src/shared/models/LogEntry.ts`), no dentro del documento del perfil: una bitácora crece sin
límite y el perfil se lee entero en cada panel, así que embeberla convertiría una nota más en un
documento cada vez más pesado. El slice es `backend/src/modules/logbook/` con la misma estructura
`domain/ application/ infrastructure/` del resto, y el sub-recurso cuelga del perfil porque la nota es
del adulto mayor, no del familiar que la escribió.

**S2** — **La ruta**: `POST /api/seniors/:id/logbook`, cuerpo `{ "content": "…" }` y `date`
**opcional**. Respuesta `201` con el sobre `{ note: { id, seniorId, date, content, createdBy,
createdAt } }`. `date` es el día local al que se asocia la nota, en la forma exacta `YYYY-MM-DD`, y
también sale en el sobre. `POST` y no `PUT` porque una nota **se agrega**: dos pedidos iguales son dos
notas distintas, y la respuesta es la que acabó de crearse.

**S3** — **La hora la pone el servidor y el cliente no la puede imponer.** `createdAt` es un instante
UTC tomado del reloj inyectado —una sola lectura por pedido, como todo el slice— y `createdBy` sale de
la **sesión**, nunca del cuerpo. `createdAt`, `createdBy`, `id` y `seniorId` en el cuerpo son `400
INVALID_BODY` con `details.field`, no campos ignorados: silenciarlos haría creer al panel que la nota
quedó con la hora que mandó.

**S4** — **El contenido se normaliza antes de contarse**: espacios colapsados y extremos recortados con
`collapseSpaces`, **después** se cuenta, en puntos de código (`Array.from`), igual que el título de una
actividad (HU-013/S3). Regla: entre **1 y 1000** caracteres. Vacío, sólo espacios o pasado el límite es
`400 INVALID_NOTE` con `details.field: "content"`. Un solo código para los dos casos: para el cliente
el problema es el mismo campo. El límite y la normalización viven en el **dominio**, no en el
controlador ni en el modelo: es la regla del criterio y tiene que valer para cualquier transporte.

**S5** — **Sólo un familiar vinculado escribe.** Dos capas, como el resto del repo: el guard de rol
(`requireSession` + `requireRole('CAREGIVER')`, así una sesión `SENIOR` no escribe la bitácora de nadie)
y la autorización fina del caso de uso por `loadAccessibleSenior` — el camino canónico de HU-005, que
exige un vínculo `ACTIVE` y responde el `404 SENIOR_NOT_FOUND` uniforme para un perfil ajeno,
inexistente o mal formado. **Cualquier** rol de vínculo escribe, no sólo el `OWNER`: el criterio dice
«los familiares vinculados», y el reparto de `profiles-hexagonal` §1 sigue vigente.

**S6** — **La fecha es un día local, y su default es el hoy del perfil.** `date` sigue la misma forma y
la misma validación que la rutina (`isCalendarDay`, `400 INVALID_DATE` con `details.field: "date"`,
juzgada **antes** de la autoridad). Sin `date` se usa el hoy del perfil con `todayInZone` sobre su
`timezone` y el mismo instante del reloj que sella `createdAt`. Se guarda el **texto** `YYYY-MM-DD`
—el día local es la unidad de la bitácora, y es lo que HU-022 va a leer— más el `timezone` del perfil
como snapshot, para que el día siga siendo interpretable si el perfil cambia de zona después.

**S7** — **Nada más escribe la nota**: no toca el perfil, ni `seniorlinks`, ni actividades, ni el
consentimiento. Retirar o editar una nota **no** está pedido por ninguna HU de este round y no se
inventa: si aparece, será su propia HU con la regla de retiro suave de `soft-delete`.

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Dominio puro: normalización, límite de 1000 y la fábrica de la nota + pins unitarios | S2, S4, S6 | inline · commit 1 |
| T2 | Persistencia: modelo `LogEntry`, puerto, adaptador Mongoose + pin `.mongo.test.ts` | S1, S3, S6 | inline · commit 2 |
| T3 | Caso de uso, controlador, ruta y composición + pins HTTP | S2, S3, S5, S6 | inline · commit 3 |
| T4 | Contrato `docs/logbook-api.md`, código nuevo en `docs/error-handling.md`, skill `bitacora-hexagonal` y su registro en `.agents/skills/README.md` | S1-S7 | inline · commit 4 |

Los cuatro tramos son **una sola** unidad de comportamiento (escribir una nota), encadenados por la
regla de las ~400 líneas: es lo que más se parece a la creación de una actividad (HU-013), y ahí el
reparto fue el mismo.

## Log

**L1** — pedido del humano, verbatim:

> como asi que esta pendinete lo del gh auth login que es eso

> ya quedo

> dale

Contexto: «dale» responde a la propuesta de arrancar HU-021 **con el flujo de PR antes del merge**,
una vez confirmado el login de `gh` (cuenta `Eetrujillo`, scope `repo`).

**L2** — decisiones que este round toma y el backlog no fija: colección y slice propios (S1); ruta
`POST …/logbook` con `date` opcional y sobre `{ note }` (S2); la hora y el autor son del servidor y el
cuerpo que los pide se rechaza (S3); normalización + 1000 puntos de código en el dominio con un solo
código de error (S4); cualquier vínculo `ACTIVE` escribe y el adulto mayor no (S5); la fecha es un día
local guardado como texto con snapshot de zona (S6); no hay edición ni retiro de notas en esta HU
(S7).

## Avisos para el round del front (sesión paralela, worktree `.worktrees/adulto-mayor`)

**R1** — `.worktrees/` pasó al `.gitignore` del repo principal: el worktree del front vive dentro del
árbol y un `git add -A` se lo llevaba entero (unos 17k archivos con `node_modules`). Sin efecto sobre
esta HU; se paga como higiene.

**R2** — La ruta de escritura de este round lleva `requireRole('CAREGIVER')` a propósito (S5): el
adulto mayor no escribe la bitácora. **HU-022 sí necesita leer esas notas con la sesión `SENIOR`**, así
que su ruta de lectura tiene que usar `requireAnyRole(['CAREGIVER', 'SENIOR'])` — o
`requireActivityActor`, que es el mismo guard ya compuesto — y **no** `requireCaregiver`: con
`requireCaregiver` el binario del adulto mayor recibe `403`, exactamente lo que hoy le pasa a
`GET /api/seniors/:id/medical`. La autorización fina de esa lectura es `loadAccessibleSenior`, que ya
admite la relación del adulto mayor con su propio perfil.

**R3** — `GET /api/seniors/:id/medical` **no** se toca en esta HU y no queda en su alcance: abrirlo al
rol `SENIOR` lo asume la sesión del front.

**L3** — revisión nativa (linaje `review-fada4a54f083330f`, `baseRef` `2d8a568` completo,
`committedOnly: true`, lentes `risk`, `readability`, `reliability`, 2031 líneas, tier `medium`,
presupuesto de corrección 200). **Aprobada y quemada** sin corrección obligatoria, con siete
advisories que se pagaron en un commit posterior:

- **R2-001** — `LOG_ENTRY_ID_PATTERN` y su `HEX_OBJECT_ID` no los usaba nadie: el comentario prometía
  una validación de id que el adaptador no hace. Eliminados.
- **R2-002** — el pin de S6 «probaba» el orden fecha-antes-de-autoridad sólo contando que no se
  escribió nada. **Refutado con evidencia**: la intrusa del test NO está vinculada al perfil, así que
  si la validación corriera después de la autoridad la respuesta sería `404 SENIOR_NOT_FOUND`, no el
  `400` que el test afirma; el pin sí lo prueba. Lo que sí se corrigió es el comentario, que decía lo
  contrario y sembraba la duda.
- **R2-003 / R3-001** — el pin de orden en Mongo hacía `find({ seniorId })` sin `sort` y afirmaba un
  orden: Mongo no lo garantiza. Ahora ordena por `createdAt` explícito, que además es lo que HU-022
  va a pedir.
- **R3-002** — el pin de S7 tomaba el perfil y los vínculos por referencia, así que una mutación en
  sitio habría dejado las dos fotos iguales. Ahora captura con `structuredClone`.
- **R2-004** — la fila de `INVALID_BODY` decía «los cuatro campos» donde la implementación rechaza
  **cualquier** campo fuera del contrato. Reescrita.
- **R2-005** — la fila de `soft-delete` en `.agents/skills/README.md` había perdido la referencia a
  HU-016 y el «qué lecturas filtran». Restituidas.

Verificación: `typecheck` limpio; suite completa con replica set **658/658**, 0 skip; cero bases
`chk-*`.
