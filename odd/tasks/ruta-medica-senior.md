# Ficha médica legible por el adulto mayor (R3)

Cambio de backend pequeño y **sensible**: hoy la ficha médica exige rol `CAREGIVER`, así que el adulto
mayor no puede ver sus propios datos —ni su contacto de emergencia— y dos pantallas suyas (tarjeta
médica y botón Llamar) están bloqueadas. Este round abre esa lectura **sin** aflojar el `404` uniforme
ni la autorización por vínculo.

- **Rama**: `fix/ruta-medica-senior`, cortada de `main` en `8c1c272` (worktree
  `.worktrees/ruta-medica-senior`, para no tocar el árbol donde corre la otra sesión).
- **Contrato**: `docs/seniors-api.md` § ficha médica y § autorización; `docs/error-handling.md`.
- **Skills**: `profiles-hexagonal` (propiedad por vínculo, `404` uniforme) y `jwt-security` (claims de
  sesión).
- **Estado**: implementado en el worktree (sin commit); validación verde, ver L3.

---

## Specs

**S1** — **Hoy**: `GET /api/seniors/:id/medical` lleva `requireSession` + `requireCaregiver`
(`seniorRoutes.ts:34`), así que una sesión `SENIOR` recibe `403 FORBIDDEN` antes de llegar al caso de
uso. La consecuencia: el adulto mayor no puede ver su propia ficha, y las pantallas que dependen de
ella quedan 🔴.

**S2** — **Después**: la ruta lleva `requireSession` + `requireActivityActor` —el
`requireAnyRole(['CAREGIVER', 'SENIOR'])` ya compuesto, el mismo que abrió la rutina y la decisión—, y
la autorización fina la resuelve el **caso de uso**. No se agrega un guard nuevo ni se duplica la regla
en el controlador.

**S3** — **La regla del caso de uso, en una frase: la ficha la lee quien es dueño del perfil o quien
está vinculado a él.** Concretamente:
- sesión `SENIOR` → sólo su propio perfil (`actorId === seniorId`); cualquier otro perfil, inexistente
  o mal formado es el `404 SENIOR_NOT_FOUND` de siempre;
- sesión `CAREGIVER` → cualquier vínculo `ACTIVE`, como hoy (la etiqueta `OWNER` **no** hace falta:
  leer la ficha no es decidir, y ese criterio ya está fijado en `profiles-hexagonal`);
- cualquier otro caso → el mismo `404`, byte a byte. Nunca un `403` que confirme que el id existe.

**S4** — **Una regla, un dueño.** La relación NO se resuelve con el puerto `SeniorActorPort`: la
primera versión lo usaba y además volvía a verificar el vínculo en el caso de uso, lo que costaba 5
consultas donde antes había 2 y dejaba la regla protegida por redundancia sin pin individual (la
revisión lo probó: borrar una de las dos verificaciones no rompía ningún test). La forma final:

- el rol de la sesión es el que resuelve el servidor (`CAREGIVER | SENIOR`), y un `sub` de sesión
  `SENIOR` **es** el id del perfil (firmado por el canje del QR);
- rama `SENIOR` → el perfil es legible si y sólo si `actorId === seniorId`, sin I/O extra y sin tocar
  la base para averiguar si el id existe;
- rama `CAREGIVER` → la única vía es `loadAccessibleSenior` (vínculo `ACTIVE`, sin exigir `OWNER`),
  que también devuelve el documento que la proyección necesita;
- cualquier otra cosa → `seniorNotFoundError()` sin I/O.

**S5** — **La proyección no cambia.** Sigue saliendo de `toSeniorMedicalRecord`: los mismos campos, ni
uno más, y ningún dato del documento fuera de la proyección. Abrir la lectura a otro rol **no** abre
campos nuevos.

**S6** — **Los pines obligatorios**, cada uno con su efecto observable completo (status, cuerpo y que
no se escriba nada):
1. `SENIOR` sobre su propio perfil → `200` con la ficha;
2. `SENIOR` sobre el perfil de otro → `404 SENIOR_NOT_FOUND` idéntico al de un id inexistente;
3. `SENIOR` con un id malformado → el mismo `404`;
4. `CAREGIVER` vinculado → `200` (comportamiento de hoy, **sin regresión**);
5. `CAREGIVER` sin vínculo → el mismo `404`;
6. sin sesión → `401`;
7. rol que no es ni `CAREGIVER` ni `SENIOR` → `403` del guard, sin llegar al caso de uso;
8. la lectura **no escribe**: el documento queda igual después de cada caso.

**S7** — **Riesgo declarado de este cambio**: es una apertura de autorización (item 2 de riesgo del
arnés). Por eso el pin 2 y el 5 comparan el **cuerpo serializado completo**, no sólo el código: un
`404` que se distinga del otro filtraría la existencia del perfil.

**S8** — **La documentación se corrige en el mismo cambio**: `docs/seniors-api.md` deja de decir que un
`SENIOR` recibe `403` en esa ruta y pasa a describir la regla de S3. Un contrato que miente sobre quién
puede leer es peor que el bug.

---

## Tasks

| ID | Qué | Specs | Ruta | Estado |
| --- | --- | --- | --- | --- |
| T1 | Caso de uso: actor (id/rol) + relación, con el `404` uniforme | S3, S5 | `backend/src/modules/seniors/application/` | ✅ `GetSeniorMedicalRecord` con UNA regla por rama de rol (`R3-F2`, review de `b547bc4`): `SENIOR` → propio id sin I/O extra; `CAREGIVER` → la única vía `loadAccessibleSenior` (vínculo `ACTIVE`, que también devuelve el documento); el resto → `404`. Ya NO consume el puerto `SeniorActorPort`: la doble verificación era redundancia y el review la refutó por mutación. La interpretación inicial de S4 quedó reemplazada por esta decisión; S3/S5 se cumplen igual |
| T2 | Controlador y ruta con `requireActivityActor` | S2 | `backend/src/modules/seniors/infrastructure/` | ✅ ruta con `requireSession + requireActivityActor`; el controlador pasa `actorId`/`actorRole` de la sesión por el helper `sessionActor(req)` (`R3-F6`): el `401` del sin-sesión vive UNA sola vez y `sessionCaregiverId` delega en él. Sin regla propia |
| T3 | Pines HTTP de los ocho casos | S6, S7 | `backend/tests/` | ✅ `backend/tests/seniorMedicalRead.test.ts`: seis pruebas que cubren los ocho pines, más `R3-F5` (`findRoleCalls === 0` prueba que el guard cortó antes del caso de uso) y `R3-F7` (404 byte a byte ENTRE roles `SENIOR`/`CAREGIVER`). RED observado (~403 en pines 1-3) antes del cambio. Gemelo Mongo `backend/tests/seniorMedicalRead.mongo.test.ts` (`R3-F3`/`R3-F4`): documento crudo de `users` sin escrituras y `findSeniorProfileById` contra Mongoose (perfil SENIOR encontrado; `_id` de `CAREGIVER` con ficha válida ignorado) |
| T4 | Contrato actualizado | S8 | `docs/seniors-api.md` | ✅ encabezado y § ficha médica describen la regla de S3 con el `404` byte a byte. `R3-F1`: la viñeta del guard `403 FORBIDDEN` quedó como caso propio separado — el `404` uniforme ya no incluye el caso del guard, que era una contradicción dentro del mismo párrafo |

---

## Log

**L1** — acuerdo con la sesión de backend, verbatim (su respuesta):

> `GET /api/seniors/:id/medical`: no lo toco ni lo tengo planeado. Es tuyo (R3). Si lo abrís a
> `SENIOR`, ojo con el mismo criterio que usamos en la bitácora: guard `requireAnyRole([CAREGIVER,
> SENIOR])` o el `requireActivityActor` ya compuesto, y la autorización fina en el caso de uso, que es
> donde responde el `404` uniforme.

**L2** — decisiones de este round: la etiqueta `OWNER` no hace falta para leer (leer no es decidir);
la proyección no gana campos; el contrato se corrige junto con el código, no después.

**L3** — implementación T1-T4 (worker, `ruta-medica-senior`): la ruta `GET …/medical` pasa a
`requireSession + requireActivityActor`; el caso de uso resuelve la relación con el
`SeniorActorPort` del slice y las tres relaciones leen (`SENIOR_SELF` por
`findSeniorProfileById`, familiar por `loadAccessibleSenior`); `null` → `404 SENIOR_NOT_FOUND`
uniforme. Pines en `backend/tests/seniorMedicalRead.test.ts`: RED observado contra el código de hoy
(pines 1-3 recibían `403`), luego GREEN. El pin 7 (rol ajeno) resuelve la sesión con un rol
externo al dominio desde el lector de sesión — puerto `SessionUserReaderPort`, `role: string` —
porque `UserRole` está cerrado a los dos roles y el JWT no decide el rol
(`docs/arnes-defectos-conocidos.md`, rama `403` del guard). Validación observada desde `backend/`:
`npm run typecheck` verde; `npm test` 672 pruebas, 561 pass / 111 skip sin `MONGO_URL` (los
suites `.mongo.test.ts` se saltan solos) y 672 pass / 0 fail con
`MONGO_URL=mongodb://127.0.0.1:4301/chk-ruta-medica-senior?directConnection=true` — con el
`replicaSet=rs0` del compose los suites Mongo fallan por DNS (`getaddrinfo EAI_AGAIN mongo`): el
replica set anuncia el hostname `mongo`, que no resuelve fuera de la red de compose;
`directConnection=true` lo esquiva sin tocar el replica set. `drop-chk-dbs.mjs` al cierre: 0 bases
`chk-*` sobrevivientes. Sin commits: los cambios quedan en el árbol del worktree.

**L4** — cierre de los hallazgos del review adversarial independiente de `b547bc4`
(“aprobado con hallazgos”, worker `ruta-medica-senior`):

- **F1 (contrato)**: `docs/seniors-api.md` § ficha médica — el guard `403` ya no figura dentro de
  la lista de casos que “responden el mismo `404`” (dos afirmaciones incompatibles sobre una
  ruta): es una viñeta propia (`403 FORBIDDEN` antes del caso de uso) y el `404` byte a byte cubre
  únicamente los cuatro casos de autorización fina.
- **F2 (diseño)**: `GetSeniorMedicalRecord` verificaba el vínculo ACTIVO dos veces (el puerto
  `SeniorActorAdapter` y después `loadAccessibleSenior`): 5 consultas por lectura de un cuidador
  frente a 2 antes del cambio, y la regla protegida por redundancia — el review demostró por
  mutación que borrar cualquiera de las dos comprobaciones no rompía ninguna prueba. Ahora el
  rol de sesión lo resuelve el servidor (`CAREGIVER \| SENIOR`) y la sesión `SENIOR` nace del
  canje del QR (`sub` = id del perfil): rama `SENIOR` → sii `actorId === seniorId`, `404` sin
  I/O extra; rama `CAREGIVER` → la única vía `loadAccessibleSenior`, que también devuelve el
  documento para la proyección. El caso de uso dejó de depender de `SeniorActorPort`.
- **F3 (cobertura)**: nuevo `backend/tests/seniorMedicalRead.mongo.test.ts` — la lectura de la
  ficha propia contra el repositorio Mongoose REAL compara el documento crudo de `users`
  antes/después (documento entero: `updatedAt`, `linkStatus`, `sessionVersion` incluidos).
- **F4 (cobertura)**: mismo archivo, `findSeniorProfileById` contra Mongoose — el perfil SENIOR
  real se encuentra y el `_id` de una cuenta `CAREGIVER` con ficha válida responde `null`. La
  cuenta lleva ficha a propósito: así el filtro `role: 'SENIOR'` es la única barrera y una
  mutación que lo quite rompe el pin (verificado: RED con el filtro fuera, GREEN restituido).
- **F5 (pin 7)**: la prueba del guard ya también afirma `findRoleCalls === 0` — “el caso de uso
  no corrió” se demuestra con el contador del doble, no se asume.
- **F6 (controlador)**: nuevo helper `sessionActor(req): { id, role }` en `SeniorController` —
  el texto `401` del sin-sesión existe una sola vez y `sessionCaregiverId` delega en él; la
  duplicación inline en `medical` quedó retirada.
- **F7 (identidad entre roles)**: nueva prueba — el `404` de un `SENIOR` (perfil ajeno real) y
  el de un `CAREGIVER` sin vínculo son el mismo cuerpo byte a byte; un mensaje por rol rompe la
  suite (verificado por mutación en copia).
- **Mutaciones, en copia `/tmp` (nunca en el worktree)**: (a) quitar la única comprobación de
  propiedad de la rama `SENIOR` → 2 pruebas en rojo (S6-2 y R3-F7); (b) quitar el filtro
  `role: 'SENIOR'` → 1 prueba Mongo en rojo (R3-F4); (c) dar al 404 del `CAREGIVER` un mensaje
  propio → 3 pruebas en rojo (S6-2, S6-5, R3-F7). Diffs copia-vs-worktree confirman que las
  mutaciones sólo viven en la copia.
- **Validación observada desde `backend/`**: `npm run typecheck` verde;
  `MONGO_URL='mongodb://127.0.0.1:4301/chk-r3-fix?directConnection=true' npm test` → 676 tests,
  676 pass / 0 fail / 0 skip; `drop-chk-dbs.mjs` (sin `--apply`, base `admin`) → “No hay bases
  que empiecen con chk- que coincidan. 0 bases en el plan.” Sin commits: los cambios quedan en
  el árbol del worktree. La sección Specs de esta ficha no se tocó: S4 quedó de facto
  reemplazado por la decisión de F2 y queda registrado acá, no en las specs.
