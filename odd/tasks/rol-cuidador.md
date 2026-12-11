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

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S3, S8, S9 | Backend: el vínculo cuidador↔familiar (`GET/POST/DELETE` de la red del familiar y su QR propio) | worker | `feat(network): the familiar gets his own linking QR and caregiver network` (`595e9f5`, montaje `ccd6a22`, contrato `f16ae49`) |
| T2 | S4, S5, S6, S8 | Backend: asignaciones cuidador×adulto mayor, la regla de transición al desasignar y el interruptor de confianza por asignación | worker | `feat(network): the caregiver is assigned to seniors explicitly, with the trust switch` (`aa0f5f8`, autoridad `53410e8`, contrato `3978192`); revisión nativa halló R4-RETRY-GAP y se corrigió (`807a144` fix, `78d9532` pin); verificación independiente PASS en S4/S5/S6/S8/S9 |
| T3 | S1, S2, S7 | Cliente: los dos espacios del panel, la aprobación sólo del familiar y el gating por relación |
| T4 | S2 | ~~Migración~~ — **no hay**: los datos viejos son de prueba y se dejan como están (L3) |

Riesgo: **alto** por los tres primeros ítems — contrato nuevo que consumen los dos binarios, permisos y
datos existentes (migración). Exige revisión nativa por unidad y despliegue confirmado.

## Log

**L1** — pedido del dueño, verbatim: *«dale con lo del cuidador luego vamos con el deploy con todo»*.

**L3** — decisión del dueño, verbatim: *«solo son pruebas si quieres puedes eliminar la cuentas»*. Se
interpreta sin destruir nada: **no se borran cuentas de producción** (sería irreversible y no hace falta)
y **no hay migración**; la regla de un Familiar por adulto mayor aplica a los vínculos nuevos.

**L2** — el anteproyecto (§1, §2.2) es la fuente: un familiar por adulto mayor, el cuidador es un rol
aparte con cuenta propia, la lista de cuidadores no da acceso y la asignación es explícita.
