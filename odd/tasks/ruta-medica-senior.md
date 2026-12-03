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

**S4** — **La relación se resuelve con el puerto que ya existe, no con un `if` en el controlador.**
`SeniorActorPort` (`SENIOR_SELF | TRUSTED_CAREGIVER | CAREGIVER`) ya resuelve esto para la rutina y la
decisión, implementado en el slice `seniors`. `GetSeniorMedicalRecord` pasa a pedir el actor (id y rol)
además del `seniorId`, y traduce la relación: `SENIOR_SELF` → lectura permitida; cualquier relación de
familiar → la misma lectura por vínculo de hoy; `null` → `404`.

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
| T1 | Caso de uso: actor (id/rol) + relación, con el `404` uniforme | S3, S4, S5 | `backend/src/modules/seniors/application/` | ✅ `GetSeniorMedicalRecord` resuelve la relación con `SeniorActorPort` y traduce: `SENIOR_SELF` por id, familiar por el camino de `loadAccessibleSenior`, `null` → `seniorNotFoundError()` |
| T2 | Controlador y ruta con `requireActivityActor` | S2 | `backend/src/modules/seniors/infrastructure/` | ✅ ruta con `requireSession + requireActivityActor`; el controlador pasa `actorId`/`actorRole` de la sesión, sin regla propia |
| T3 | Pines HTTP de los ocho casos | S6, S7 | `backend/tests/` | ✅ `backend/tests/seniorMedicalRead.test.ts`: cinco pruebas que cubren los ocho pines; RED observado (403 en pines 1-3) antes del cambio |
| T4 | Contrato actualizado | S8 | `docs/seniors-api.md` | ✅ encabezado y § ficha médica describen la regla de S3 con el `404` byte a byte |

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
