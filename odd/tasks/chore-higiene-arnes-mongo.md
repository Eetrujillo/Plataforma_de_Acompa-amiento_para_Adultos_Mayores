# chore — Higiene del arnés de pruebas y del estado declarado

Rama: `chore/arnes-mongo-teardown`, desde `hu-013-crear-actividad` (`964e8e7`). El corte de
referencia sigue siendo `03e677d` (= `main` = `prod`). Alcance: **sólo documentación y arnés de
pruebas**; ninguna línea de `backend/src/` de producción.

Se ramifica desde `964e8e7`, no desde `03e677d`, por una razón concreta: el guard de las bases vive
en `backend/tests/support/mongoTestDb.ts`, que nace en HU-013. Ramificar desde `03e677d` obligaría a
escribir un helper competidor en un archivo que HU-013 ya creó, con conflicto garantizado al
integrar. El diff del chore se mide igual `964e8e7..HEAD`.

## Specs

- **S1** — `AGENTS.md` no puede afirmar que el repo está en reconstrucción. Texto falso a corregir:
  «El repo está en **reconstrucción desde cero**. El commit `b3a6b0a` redujo el árbol de 241 a 12
  archivos: sobrevive el despliegue y el modelo de datos, y se borró todo el código fuente.» y
  «- **No existe todavía:** `backend/package.json`, `backend/src/`, ni el proyecto React Native.
  **La aplicación no compila.**»
- **S2** — `AGENTS.md` no puede nombrar `backend/prisma/schema.prisma` como archivo existente. Texto
  falso a corregir: «workflow de deploy, `backend/prisma/schema.prisma` (6 modelos, referencia de
  datos a traducir a Mongoose)». El directorio `backend/prisma/` no existe y Prisma está descartado
  (§Stack). El estado real se lee en `docs/estado-del-proyecto.md`.
- **S3** — Un único punto del arnés dropea base de prueba, y **sólo** la base derivada de este
  archivo: nunca la base nombrada en `MONGO_URL`, nunca una base que no reconstruya exactamente
  `isolatedUrl(MONGO_URL, sufijo)`.
- **S4** — El guard es uno solo: un segmento de path que empieza con `chk-`. Ningún `.mongo.test.ts`
  define su propia derivación ni su propia validación.
- **S5** — Después de una corrida completa de `npm test` con `MONGO_URL`, ninguna base `chk-*` creada
  por el arnés sobrevive en el host: ni la derivada, ni la del padre.
- **S6** — Sin `MONGO_URL`, los pines `.mongo.test.ts` se saltean con motivo y `npm test` sigue
  verde: **348 pass + 70 skipped** (los 344+69 de la rama más los cinco pins que agrega esta unidad).
- **S7** — El comportamiento observable de los pines no cambia: mismos asserts, **418/418** con
  replica set (los 413 de la rama más los cinco pins de esta unidad).

## Tasks

- **T1** · S1-S2 · `AGENTS.md`: reemplazar el bloque de estado por el estado real y quitar el path de
  Prisma.
- **T2** · S5 · causa raíz del caso abierto de L18 (`<base>-auth` sobrevive en paralelo, se dropea en
  aislamiento). Evidencia o pin; sin inventar causa.
- **T3** · S3-S4 · teardown único en `backend/tests/support/mongoTestDb.ts` con predicado puro de
  propiedad y sus pins en `mongoTestDb.test.ts` (RED primero).
- **T4** · S3-S4-S6-S7 · adopción en los 11 `.mongo.test.ts`; suite completa con replica set y sin
  base; `typecheck`; chequeo diferencial contra `964e8e7`.
- **T5** · S5 · inventario y script de limpieza de las bases existentes, con dry-run. La ejecución
  pide autorización explícita del humano.

## Log

### L1 — pedido original del humano (verbatim)

```text
# Continuar HU-013 (crear una actividad) — Plataforma de Acompañamiento para Adultos Mayores

   Trabajá con ODD y en español rioplatense. No ejecutes nada hasta que yo apruebe: primero
   devolveme el plan y las preguntas.

   ## Estado real del repo (verificado, no lo asumas distinto)

   - Rama `hu-013-crear-actividad`, **21 commits** sobre `03e677d`, 33 archivos, ~3780 líneas.
     Árbol limpio. **Nada pusheado.**
   - `03e677d` es `prod` y es también la punta de `main` local: al arrancar hice fast-forward
     de `main` (`2b9eb63`) a `prod`, que era su ancestro estricto. **`origin/main` sigue en
     `2b9eb63`**, así que `main` local está 23 commits adelante del remoto.
   - `git diff origin/main..HEAD` mide ~11500 líneas e **incluye HU-011 y HU-012 ya quemadas**.
     El corte de esta HU es `03e677d`. Nunca revises contra `origin/main`.
   - **`AGENTS.md` está desactualizado y no es fuente de estado**: dice «reconstrucción desde
     cero» (falso, `backend/src` existe y compila) y nombra `backend/prisma/schema.prisma`
     (falso, no existe). Es también la deuda #2 de abajo.
   - Checks al cerrar: `typecheck` limpio, **413/413** con replica set real, 344 pass + 69
     skipped sin base, `build` verde.

   ## Lo que ya está entregado — NO lo rehagas

   `POST /api/seniors/:id/activities` sobre la colección `activities`:

   - Slice nuevo `backend/src/modules/activities/{domain,application,infrastructure}`, modelo en
     `backend/src/shared/models/Activity.ts`, ruta declarada en
     `seniors/infrastructure/seniorRoutes.ts` (sub-recurso del perfil), composición en
     `seniors/index.ts` + `server.ts`.
   - Contrato: `docs/activities-api.md` (nuevo) + filas en `docs/error-handling.md`.
   - Skill: `.agents/skills/project/activities-hexagonal/SKILL.md`, registrada en la tabla de
     `AGENTS.md` y en `.agents/skills/README.md`.
   - Documento de feature: `odd/tasks/hu-013-crear-actividad.md` con **S1-S18, T1-T7 y L1-L18**.
     **Leelo completo hasta `## Log`, y después el Log.** Es la memoria del round.
   - T1 (contrato), T2 (skill), T3 (dominio y persistencia), T4 (caso de uso y HTTP), T5 (pins),
     T6 (checks y verificación independiente) y T7 (estado del proyecto) están **hechas**.

   ## Decisiones que NO se reabren sin pedido explícito

   - El cliente manda hora de pared `YYYY-MM-DDTHH:mm` **sin zona**; el servidor la resuelve
     contra el `timezone` IANA del perfil y guarda el instante UTC **y** el snapshot de zona.
     Sin campo para elegir zona. Hueco de DST → `400 INVALID_SCHEDULED_AT`; hora ambigua →
     primera ocurrencia, no es error.
   - Fecha pasada **no** se rechaza: `201` con `warnings: [{ code: 'SCHEDULED_IN_PAST' }]` y
     `warnings` siempre arreglo. Es «avisa», no «rechaza».
   - Sobre `{ activity, warnings }`, a propósito distinto del cuerpo plano de seniors. Sin header
     `Location` (apuntaría a la lectura de HU-018, que no existe).
   - Propiedad por vínculo `ACTIVE` con `loadAccessibleSenior`, **sin** mirar `linkStatus`: un
     perfil `PENDING` sí puede tener actividades. Cualquier rol alcanza, no sólo `OWNER`.
   - Estado `PENDING_APPROVAL | APPROVED | REJECTED`, pero HU-013 escribe **sólo** el primero.
     `approvedBy`/`approvedAt`, el cuidador de confianza y las transiciones son de HU-017. La
     rutina de HU-018 tendrá que filtrar `status: 'APPROVED'`.
   - Campo desconocido → `400 INVALID_BODY` con `details.field`, no ignorado.
   - Un título ausente o no textual también es `INVALID_TITLE` (no `INVALID_BODY`), como
     `INVALID_NAME` en el alta de perfiles.
   - Dependencias nuevas: `date-fns` + `date-fns-tz` (`Risk: item 5`).

   ## Estado de la revisión nativa — esto es lo que importa

   **Siete linajes aprobados y quemados**: `review-f44f64c649b8fbd5` (T1/T2),
   `review-59cfe87f28c1c8a2` (fix del código de título), `review-eac73ab37dd1044c` (T4+T5),
   `review-dd6b117b8bb179b6` (fix de base de test), `review-25b69ad9bd8015b8` (helper del guard),
   `review-91c65fd5765ef812` (pin del guard), `review-f23f45f07fa75415` (URL malformada).

   **Cuatro linajes abiertos, ninguno se toca sin mi autorización explícita** (abandonar o
   resetear es destructivo y pide confirmación aparte):
   - `review-74e80bcf588a91d9` y `review-b4a1f8f1e9ce85b5`: de HUs anteriores.
   - `review-60816dc04453403f`: quedó en `reviewing` porque el revisor `risk` se colgó en el
     tope de 120 s de stream-idle. Superado por los otros; no lo uses.
   - `review-c7b2750e8cbdd7ba`: **en `correction_required`**. El BLOCKER `R3-001` de T3 está
     corregido en `84e8ecc` y probado con canario, pero la ruta de plan de corrección rechazó
     cuatro veces con `capture-binding-rejected` el binding que emite su propio STATUS. **Ese
     es el único contenido de la rama sin sello del proveedor.**

   ## Deudas abiertas, y los tres candidatos para esta sesión

   1. **Reportar el defecto de la ruta de corrección** con trazas sanitizadas. Sospecha de
      causa ya anotada en L16: el plan se declaró *después* de commitear la corrección. Es lo
      único que impide cerrar T3 con sello.
   2. **`chore/` de higiene**: (a) corregir las dos afirmaciones falsas de `AGENTS.md`; (b) un
      **teardown único** para los archivos `.mongo.test.ts`. Hoy el arnés deja la base `<base>`
      y a veces `<base>-invite` / `<base>-auth`: hay **23 bases `chk-*`** en el Mongo del compose,
      de HU-011, HU-012 y `chk-prod-sync`. Limpié sólo las que creó esta sesión. En L18 quedó
      anotado un caso **sin explicación cerrada**: la base derivada `-auth` sobrevive en la
      corrida completa en paralelo pero se dropea en aislamiento.
   3. **HU-014 (repetir una actividad)**, si preferís avanzar en vez de pagar deuda. Ojo: hereda
      `date-fns`/`date-fns-tz` y la decisión de qué es «la misma hora local» a través de un cambio
      de horario. Necesita su contrato HTTP aprobado antes de implementarse, igual que HU-013.

   ## Trampas verificadas en esta HU (no las redescubras)

   - **El `baseRef` por defecto del proveedor es `origin/main`, no el corte de la rama.** Da un
     candidato de ~8465 líneas con HUs ya quemadas. Pasá siempre `baseRef` **completo de 40
     caracteres** + `committedOnly: true`. Un sha abreviado rebota con
     `native-start-base-ref-unresolvable` (no crea linaje ni escribe nada).
   - **Para revisar un commit del medio**: `git worktree add --detach /tmp/w <sha>` y pasá ese
     directorio como `workspaceRoot`; la autoridad es independiente. Borralo después.
   - **Declará el plan de corrección ANTES de tocar el archivo**, no después de commitear.
   - Un revisor puede morir en el **tope de 120 s de stream-idle** (no es el timeout general):
     no se relanza igual; se cambia el alcance o `GENTLE_PI_REVIEW_RELAY_IDLE_TIMEOUT_MS`.
   - Los `collectBindings` de grupo se pueden pasar como **objeto** además de string; transcribir
     el string a mano ya produjo un JSON inválido una vez.
   - Mongo de trabajo: `MONGO_URL='mongodb://127.0.0.1:4301/chk-<algo>?directConnection=true'`,
     servicio `mongo` del compose, replica set `rs0`. El arnés se **niega** a otra base que no
     empiece con `chk-` y cada archivo deriva su propia base (corren en paralelo).
   - `gentle-ai` no está en el PATH: el switch de RDD se consulta por el facade.
   - Acotá **cada** comando con `timeout`; un verificador colgado 30 minutos ya pasó dos veces.

   ## Reglas duras del proyecto

   - Un recurso ajeno responde **`404`**, nunca `403`: un `403` confirma que el id existe. Los
     pins de «no se distingue» comparan el **cuerpo serializado completo**, no el status ni el
       mensaje.
   - La propiedad de un perfil vive en `seniorlinks`, no en el perfil. `linkStatus` sólo lo escribe
     el slice `pairing`.
   - Los tokens se guardan sólo como `sha256`; el valor en claro viaja en el correo o en el QR.
   - El adulto mayor nunca escribe credenciales. Sin PIN.
   - Nada de push ni merge sin que te lo pida. El push a `prod` dispara el deploy por SSH y lo
     confirmo yo.
   - Commits en unidades revisables sobre la rama, tests y docs junto al comportamiento.

   ## Qué espero de tu primera respuesta

   El plan, la decisión de por dónde empezamos de los tres candidatos (recomendame uno), y las
   preguntas abiertas con su costo. Sin código. Y si vas a tocar la revisión nativa, decime
   primero qué candidato y con qué alcance.

 Un aviso antes de que la uses: la sesión nueva va a arrancar con el contexto limpio pero el
 worktree es el mismo, así que el recordatorio de RDD va a saltar igual y va a pedir revisar el
 último candidato. Decile desde el principio cuál es el corte (03e677d) o vas a gastar el primer
 ciclo en el default tramposo de origin/main.
```

### L2 — el humano elige el candidato 2 y responde P1 (verbatim)

```text
dale y el mongo actual es del local
```

### L3 — evidencia del inventario real, medida contra el compose (no contra el reporte)

`docker compose exec mongo mongosh` sobre `127.0.0.1:4301`, bases que empiezan con `chk-`:
**20, no 23**. Familia observada: la base padre de cada corrida (`chk-hu011-suite`, `chk-hu012-*`,
`chk-prod-sync`) más su gemela `-invite`. **No hay ninguna `-auth` ahora**, lo que confirma que el
caso de L18 es intermitente y no un residuo fijo.

Causa estructural ya localizada por lectura (no por experimento): la familia `-invite` proviene de
`caregiverInvitation.mongo.test.ts`, cuyo `after()` hace `clean()` + `disconnect()` **sin
`dropDatabase`**; las colecciones quedan vacías pero la base y sus índices sobreviven. La base padre
sobrevive porque `passwordResetRepository.mongo.test.ts` conecta a `MONGO_URL` directo y tampoco
dropea. El caso `-auth` es distinto: ese archivo **sí** dropea, así que su supervivencia no está
explicada por esta causa (T2).

### L4 — T2: el `-auth` no reproduce, y el mapa causal queda cerrado

Experimento propio, `backend/tests/*.test.ts` completo, dos corridas con bases distintas
(`chk-chore-full1`, `chk-chore-full2`) y `activitiesAuth.mongo.test.ts` en aislamiento
(`chk-chore-iso`):

| Corrida | Resultado | Supervivientes |
| --- | --- | --- |
| full #1 | 413/413 pass, 24,5 s | `chk-chore-full1`, `chk-chore-full1-invite` |
| full #2 | 413/413 pass, 24,5 s | `chk-chore-full2`, `chk-chore-full2-invite` |
| aislamiento | 1/1 pass | ninguna |

**Ninguna `-auth` sobrevivió en 2 de 2 corridas completas.** Pero eso NO era «no existe»: era una
carrera que en estas dos corridas no cayó del lado malo. Ver L6, donde la causa quedó identificada
con evidencia de código y reproducida.

Causa estructural de la mitad restante del desorden, ahora medida y no supuesta:

- la base **padre** sobrevive porque `passwordResetRepository.mongo.test.ts` conecta a `MONGO_URL`
  pelado y su `after()` no dropea;
- la familia **`-invite`** sobrevive porque `caregiverInvitation.mongo.test.ts` deriva `-invite` y su
  `after()` hace `clean()` + `disconnect()` sin `dropDatabase`.

Los archivos que sí dropeaban no dejaron nada. Eso cierra el mapa: el litter no era un misterio de
concurrencia, era limpieza ausente en dos archivos y en el padre.

### L5 — T5: inventario real antes de tocar nada

`backend/scripts/drop-chk-dbs.mjs` (nuevo, dry-run por defecto) sobre el compose local, con la
suite quieta: **23 bases `chk-*`** — `chk-hu011-suite`, ocho `chk-hu012-*`, `chk-prod-sync`, cada una
con su gemela `-invite`, más las que dejó el experimento de L4. Las `-invite` están vacías (3
colecciones, 0 documentos); las padres tienen 1 `users` + 1 `password_reset_tokens`, que es
exactamente la firma de `passwordResetRepository` escribiendo en la base padre.

La ejecución del borrado queda pendiente de autorización explícita, con `--only` sobre la lista.

### L6 — la causa real del `-auth`, y por qué mi «no reproduce» era una carrera

El worker de T4 la encontró al chocar con el requisito de lista vacía: su primera corrida dejó
`chk-worker-t4a-auth` con `users` y `seniorlinks`, sólo el índice `_id_` y 0 documentos, y la
reprodujo fuera del repo con un probe contra `chk-worker-t4a-t4probe2`. Mecanismo, con referencias:

- `Connection.close()` limpia el `$init` de cada modelo (`mongoose/lib/connection.js:1223-1226`).
- `openUri` vuelve a lanzar `model.init()` en cada conexión (`mongoose/lib/connection.js:1085-1088`).
- El `connect()` **del propio teardown** re-crea colecciones e índices EN PARALELO al `dropDatabase`.
  Esas escrituras llegan después del borrado y la base reaparece vacía.
- Los archivos cuyo `after` corre con la conexión del archivo todavía abierta no lo sufrían, porque
  `init()` devuelve el `$init` cacheado.

Esto cierra L18 y corrige L4: la causa estructural de los dos archivos sin limpieza era cierta, pero
el `-auth` era esto, no una hipótesis sobre `R3-001`. Arreglo en el helper: el teardown espera el
`init()` de todos los modelos registrados antes de dropear.

### L7 — T4: los 11 archivos a un solo régimen

Un solo guard, una sola derivación, un solo punto que borra. Sufijos conservados: `-assign`,
`-invite`, `-redeem`, `-pairing`, `-device`, `-pairing-reader`, `-race`, `-seniors`, `-activities`,
`-auth`; y uno nuevo, `-reset`, para `passwordResetRepository`, que era el que escribía en la base
padre. Los `deleteMany` previos al drop se fueron: eran redundantes.

Conteos: 418 tests (413 de la rama + 4 pins del predicado + 1 pin del teardown), sin base 348 pass +
70 skipped, con replica set 418/418, y **lista de supervivientes vacía** en dos corridas completas
con bases distintas.

Nota de proceso: el commit `25e931d` se armó con `git add AGENTS.md` en el mismo turno que la
edición del archivo, así que la edición llegó después del `add` y `AGENTS.md` quedó fuera de ese
commit. Entró en `bc2bc02`, al cerrar T4.

Deuda aceptada a propósito, para que no quede invisible: el `after()` de
`passwordResetRepository.mongo.test.ts` ya no tiene el `if (connecting === null) return;` que tenía
antes de este cambio, así que con Mongo caído paga un `connect` de 10 s en una corrida que ya está
en rojo. `activitiesAuth` sí lo conserva (`connectedOnce`). En una suite sana el comportamiento es
idéntico y ningún test debería fijar esa diferencia, así que no se cambia sin verificación propia.

### L8 — T5 ejecutado: 23 bases borradas, 0 sobrevivientes

El humano delegó la decisión («te la dejo a tu criterio y continuas»). Criterio aplicado: **A**, borrar
todo `chk-*`. La razón por la que `chk-prod-sync` entra y no se salva: el dry-run mostró su firma
completa — 2 colecciones, 1 `users` + 1 `password_reset_tokens`, 2 documentos —, que es exactamente la
misma firma de las demás bases padres y de ningún modo un espejo de producción. El nombre sugiere algo
que el contenido desmiente.

Ejecución con `backend/scripts/drop-chk-dbs.mjs --apply --only='^chk-'`: 23 bases borradas, y la
consulta posterior al host devuelve **cero** bases `chk-*`. El script sólo dropea lo que empieza con
`chk-` y se niega a correr sin `--only` explícito, así que no hubo margen para tocar otra cosa.

## Frontera de entrega

La rama nace de `964e8e7` (punta de `hu-013-crear-actividad`), y **ese es el corte**: `git diff
964e8e7..HEAD` es la unidad completa. Medición final: **9 commits, 685 líneas insertadas, 18
archivos**.

Cuidado con la medición por `origin/main`: el runtime reporta «12339 líneas en 53 commits» porque
`origin/main` sigue en `2b9eb63`, 23 commits atrás de `main`. Ese número arrastra HU-011, HU-012 y
HU-013 enteras; no es esta unidad y no se usa para revisar.
