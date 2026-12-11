# El rol Cuidador y su red (brecha A + B3 del anteproyecto)

Rama `feat/rol-cuidador`. Fuente: *Especificación Funcional Detallada*, §1 y §2.2, que el dueño declaró
fuente de verdad (`AGENTS.md`). Hoy **no existe el rol**: la «red de cuidadores» del repo es la lista de
familiares del perfil (HU-011), y eso es otra cosa. Ver `odd/tasks/brecha-anteproyecto.md`.

## Specs

**S1 — Tres roles, una sola app de cuidadores.** El adulto mayor tiene su binario. Familiar y Cuidador
comparten **la misma cuenta y la misma app**, con el panel dividido en dos espacios con código de color y
encabezado propio:

- **Espacio Familiar** («Mis familiares a cargo»): los adultos mayores de los que el usuario es **el**
  familiar.
- **Espacio Cuidador** («Personas a quienes cuido»): los adultos mayores que **otro familiar** le asignó.
- La misma persona puede tener los dos espacios a la vez, sin segunda cuenta y sin cerrar sesión.

**S2 — Un Familiar por adulto mayor.** *«Cada perfil de Adulto Mayor está vinculado exclusivamente a un
único Familiar (quien crea el perfil). No existen sub-roles de familiares observadores ni administradores
secundarios.»* El familiar es la máxima autoridad del perfil: crea, aprueba, rechaza, asigna cuidadores y
configura. La decisión de aprobar es **suya y de nadie más** (coherente con la decisión ya tomada de que
el adulto mayor no decide desde su teléfono).

**S3 — Vinculación cuidador↔familiar por QR propio del familiar.** El familiar muestra **su código QR
personal**; el cuidador lo escanea desde su cuenta y queda en la *«Lista de Cuidadores Vinculados»* de ese
familiar. **Estar en la lista no da acceso a ningún adulto mayor.** El token es propio del familiar y no
reusa nunca el QR del adulto mayor (`L11` del backlog).

**S4 — La asignación es explícita y por adulto mayor.** El familiar entra al perfil de un adulto mayor
concreto y elige uno o varios cuidadores de su lista. Recién entonces ese adulto mayor aparece en el
Espacio Cuidador del cuidador. Sin asignación no ve el perfil, ni la rutina, ni la ubicación, ni la
bitácora.

**S5 — Regla de transición al reasignar.** *«Al retirar a un cuidador, las actividades que ya estaban
aprobadas se mantienen activas… mientras que las propuestas pendientes de aprobación del cuidador saliente
pasan a revisión del familiar.»* Es una regla del servidor: al desasignar, las ocurrencias
`PENDING_APPROVAL` creadas por ese cuidador quedan a nombre del familiar como pendientes de su decisión;
las `APPROVED` no se tocan.

**S6 — Modo Cuidador de confianza, por asignación.** El familiar puede activar un interruptor en un
cuidador **para un adulto mayor específico**: con él encendido, las actividades que ese cuidador crea se
publican directo (`APPROVED`) y el familiar recibe igual un aviso informativo. Es por (cuidador × adulto
mayor), no una etiqueta global del cuidador.

**S7 — Qué puede hacer cada uno.**

| Acción | Familiar | Cuidador asignado | Adulto mayor |
| --- | --- | --- | --- |
| Crear y editar el perfil y la ficha médica | sí | no | no |
| Crear actividades | sí, publicadas | sí, **pendientes** (o directas si es de confianza) | no |
| Aprobar / rechazar actividades | **sólo él** | no | no |
| Escribir la bitácora | sí | sí | no |
| Leer la bitácora, la rutina y la ubicación | sí | sí | la suya |
| Atender una alerta SOS | sí | sí | no |
| Asignar y desasignar cuidadores | **sólo él** | no | no |

**S8 — La autoridad no se duplica.** El servidor decide por RELACIÓN, no por rol global: para un perfil
hay **un familiar** (el vínculo `OWNER` de hoy) y **N cuidadores asignados**. Los puertos de autoridad del
repo (`SeniorActorPort`, el puerto de escritura de actividades) se extienden con la relación `CUIDADOR`
asignado, y ninguna ruta nueva inventa su propia regla.

**S9 — El cuidador que se desvincula pierde todo acceso.** Al desvincularlo de la lista del familiar, sus
asignaciones caen y el perfil desaparece de su Espacio Cuidador, con la regla de transición de S5.

## Decisión tomada sobre los datos existentes

Los perfiles con varios familiares son **datos de prueba**, dijo el dueño. Por lo tanto:

- **No hay migración y no se borra nada.** Borrar cuentas de producción es irreversible y no hace falta
  para el código: se deja lo que hay y la regla de un solo Familiar rige **de aquí en adelante**.
- Nada de este trabajo toca `seniorlinks` existentes: sólo cambia lo que se permite **crear**.

**S10 — Decidir una actividad es un acto del familiar, y de una sola ocurrencia.** La aprobación llega
con el contrato ya existente de HU-017: `PUT /api/seniors/:id/activities/:activityId/approval` con
`{ decision: 'APPROVED' | 'REJECTED' }` responde `200 { activity }`, escribe `approvedBy`/`approvedAt` y
no se deshace. Sólo se decide lo que está `PENDING_APPROVAL`; una `REJECTED` no aparece nunca en la
rutina y una `APPROVED` sí. El servidor rechaza al cuidador asignado que no es de confianza
(`403 NOT_TRUSTED_CAREGIVER`); la pantalla no le ofrece el acto.

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S3, S8, S9 | Backend: el vínculo cuidador↔familiar (`GET/POST/DELETE` de la red del familiar y su QR propio) | worker | `feat(network): the familiar gets his own linking QR and caregiver network` (`595e9f5`, montaje `ccd6a22`, contrato `f16ae49`) |
| T2 | S4, S5, S6, S8 | Backend: asignaciones cuidador×adulto mayor, la regla de transición al desasignar y el interruptor de confianza por asignación | worker | `feat(network): the caregiver is assigned to seniors explicitly, with the trust switch` (`aa0f5f8`, autoridad `53410e8`, contrato `3978192`); revisión nativa halló R4-RETRY-GAP y se corrigió (`807a144` fix, `78d9532` pin); verificación independiente PASS en S4/S5/S6/S8/S9 |
| T3 | S3, S4, S6 | Cliente: la capa de datos de la red y de las asignaciones (`/api/network/*` y `/api/seniors/:id/assignments`), con UN puerto que consumen las pantallas | worker | `feat(network): the caregiver network data layer speaks the frozen contract` (`4fde000`) — 36 tests |
| T4 | S2 | ~~Migración~~ — **no hay**: los datos viejos son de prueba y se dejan como están (L3) | — | — |
| T5 | S3 | Cliente: el QR personal del familiar (mostrar y regenerar) y el canje del cuidador escaneando ESE QR | worker | `feat(network): the familiar shows his own QR and the caregiver redeems it` (`bbcd0d7`) — incluye `adaptadorVisorCamera` propio del binario familiar; 46 tests |
| T6 | S1 | Cliente: el panel de los dos espacios («Mis familiares a cargo» y «Personas a quienes cuido») sobre una sola sesión | worker | `feat(panel): the panel shows the caregiver space beside the familiar one` (`8c0f083`) — 41 tests con pin de regresión del espacio familiar |
| T7 | S4, S6 | Cliente: la asignación de cuidadores dentro del perfil del adulto mayor, con el interruptor de confianza | worker | `feat(assignments): the familiar assigns a caregiver per senior` (`8c63848`) — 26 tests, S5 y S6 en el copy |
| T9 | S2 | Cliente: retirar de la UI la invitación de familiares secundarios — el perfil queda con su familiar y la lista de quién tiene acceso, sin invitar | worker | `feat(perfiles): the profile's network stops inviting secondary familiars` (`0b8ffb4`) — las rutas quedan, la superficie visible se va |
| T10 | S7, S10 | Cliente: aprobar y rechazar una actividad por aprobar, sólo desde el espacio familiar (`PUT …/approval`) | worker | `feat(actividades): the familiar decides the activities waiting for him` (`2da31fa`) — 20 tests nuevos; el espacio del cuidador no cablea los actos |
| T8 | S7 | Cliente: la autoridad por relación en las pantallas — aprobar sólo el familiar; el cuidador asignado lee y escribe lo suyo | worker + padre | `feat(activities): the routine hides what this reader cannot do` (`3990623`, gating de la tarjeta) + `feat(panel): the caregiver role is reachable from the familiar app` (`e839d4a`, navegador, composición y el bloque global de red) |

Notas de implementación del cliente (verificadas en el árbol del 04148c9):

- Los dos espacios se separan **sin tocar la sesión**: `GET /api/seniors` devuelve sólo los perfiles donde
  la sesión es el familiar (`seniorlinks` ACTIVE, `MongooseSeniorRepository.listSeniorsForCaregiver`), y los
  asignados llegan únicamente por `GET /api/network/assignments`. La sesión familiar no lleva `role` y no
  hace falta que lo lleve.
- El panel del binario familiar no usa react-navigation: `FlujoPanelFamiliar` es un `useState<Vista>` con
  renders condicionales, y los puertos se atan una sola vez en `familiar/navegador/composicion.ts` y bajan
  por props. Una pantalla nueva = componente + gancho + entrada en la unión `Vista`.
- El lector de QR vive en el binario del adulto mayor (`src/adulto/vinculo/adaptadorVisionCamera.tsx`) y
  **no se puede importar**: `RaizFamiliar.tsx` prohíbe importar `src/adulto/`. Se reusa el PATRÓN (pantalla
  presentacional con el visor inyectado por puerto), con un adaptador propio del binario familiar.
- La aprobación de actividades (P19) todavía no existe en el binario familiar: la pantalla sólo muestra el
  estado. El gating de S7 se limita a lo que existe hoy — el cuidador no crea perfiles, no emite QR de
  vinculación, no administra la red, no edita ni retira actividades y no confirma cumplimiento.

Riesgo: **alto** por los tres primeros ítems — contrato nuevo que consumen los dos binarios, permisos y
datos existentes (migración). Exige revisión nativa por unidad y despliegue confirmado.

## Log

**L1** — pedido del dueño, verbatim: *«dale con lo del cuidador luego vamos con el deploy con todo»*.

**L3** — decisión del dueño, verbatim: *«solo son pruebas si quieres puedes eliminar la cuentas»*. Se
interpreta sin destruir nada: **no se borran cuentas de producción** (sería irreversible y no hace falta)
y **no hay migración**; la regla de un Familiar por adulto mayor aplica a los vínculos nuevos.

**L6** — decisiones del dueño al cerrar la ronda, verbatim de las opciones que eligió: «Mergear las dos
ramas ahora», «PRs encadenados», «Retirar la invitación de familiares secundarios», «Deployar esta sesión».
La tercera abre **T9** (S2 en la UI): el servidor ya rige un Familiar por adulto mayor para los vínculos
nuevos, y la pantalla deja de ofrecer invitar más.

**L5** — cierre del cliente (branca `chore/scaffold-rn-doble-binario`, worktree `.worktrees/adulto-mayor`): suite
completa **981/981 en 87 suites**, `tsc --noEmit` en 0 y `eslint .` limpio. Los 968 de la ronda base bajan a 961 con
la retirada de la invitación (T9: se van diez tests, entran cinco de ausencia y permanencia) y suben a 981 con
la aprobación (T10: veinte tests nuevos). Lo que quedó **fuera** y por qué:

- La **aprobación de actividades (P19)** llega con T10: el familiar decide sobre una ocurrencia con el
  `PUT …/approval` que el servidor ya tenía, y el espacio del cuidador asignado no cablea los actos. El
  servidor sigue siendo el que manda (`403 NOT_TRUSTED_CAREGIVER`).
- El **escaneo real del QR** no es verificable en esta máquina (sin Android SDK ni dispositivo): el
  adaptador sigue el patrón ya instalado del binario adulto y queda la verificación en hardware.
- Deuda de nombre: la pantalla por tarjeta «Red de cuidadores» sigue siendo la lista de FAMILIARES del
  perfil (HU-011), no la red de la cuenta; las tres entradas nuevas del bloque global usan nombres
  distintos para no mentir («Mi QR para vincular cuidadores», «Escanear el QR de un familiar»,
  «Mis cuidadores vinculados»). Renombrar la vieja es una decisión de producto pendiente.
- **S2** (un solo Familiar por adulto mayor) se cumple en el servidor para los vínculos nuevos, pero la UI
  de invitación de familiares secundarios de HU-011 sigue visible: retirarla es una decisión de producto.

**L4** — pedido del dueño, verbatim: *«revisa en que iba la anterior session de las cosas y revisa que quedo faltando y termina pero revisa bien que no quede nada faltando»*.

**L2** — el anteproyecto (§1, §2.2) es la fuente: un familiar por adulto mayor, el cuidador es un rol
aparte con cuenta propia, la lista de cuidadores no da acceso y la asignación es explícita.

## Entrega en PRs encadenados (L6)

La rama `chore/scaffold-rn-doble-binario` acumula 85 commits sobre `origin/main` (549ebd8). Decisión del
dueño: publicarla como **PRs encadenados**, uno por unidad de trabajo, y mergearlos en orden hasta `main`.
Cada eslabón se corta en un commit de la rama y apunta al anterior; el diff de un PR es su tramo.

| # | Rama | Tramo | Qué entra |
| --- | --- | --- | --- |
| 1 | `entrega/01-andamiaje` | ↔ `6cc0b05` | Artboards aprobados, especificación de pantallas congelada y el andamiaje React Native de dos binarios |
| 2 | `entrega/02-rutina-senior` | ↔ `d6f771f` | P11 rutina del día con recordatorios y P12 confirmar/deshacer |
| 3 | `entrega/03-familiar-y-vinculo` | ↔ `14f36c1` | P1-P3 sesión, P5/P6 panel y alta, P7 QR de vinculación, P10 canje y los dos APK |
| 4 | `entrega/04-sos-y-ficha` | ↔ `c5ccae6` | P14 SOS sostenido, P15 ficha médica y los arreglos de hardware |
| 5 | `entrega/05-recuperacion` | ↔ `d8c2f89` | Recuperación de clave (P4) |
| 6 | `entrega/06-red-y-desvinculacion` | ↔ `f709544` | P8 red del perfil, P9 desvinculación y el aviso de revocación del senior |
| 7 | `entrega/07-actividades` | ↔ `2b72f99` | P17 formulario y P18 agenda del día del familiar |
| 8 | `entrega/08-firma-release` | ↔ `48f9b38` | Firma real de los APK y el documento de estado |
| 9 | `entrega/09-ubicacion-y-revinculacion` | ↔ `0582a8d` | Lectura de ubicación y re-vinculación del teléfono nuevo |
| 10 | `entrega/10-backend-cuidador` | ↔ `04148c9` | Backend del rol Cuidador (T1/T2 de este documento) |
| 11 | `entrega/11-cliente-cuidador` | ↔ HEAD | Cliente del rol Cuidador (T3-T9 de este documento) |

Los tramos 1-8 no son de esta ronda: vienen de las rondas anteriores de la rama y se publican igual para
que la cadena llegue a `main` en eslabones revisables.

