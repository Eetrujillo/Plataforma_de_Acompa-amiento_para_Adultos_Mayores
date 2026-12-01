# HU-016 — Eliminar una actividad

Cuarta HU del Sprint 2. Cierra el ciclo de vida del slice `activities`: un `DELETE` que **retira** la
actividad de la rutina sin destruir nada, porque el pasado es historial auditable.

- **Rama**: `hu-016-eliminar-actividad`, cortada de `main` en **`1c4207a`** (merge de HU-015).
- **Skills obligatorias**: `activities-hexagonal`, `activities-scheduler` (ya existen) y `soft-delete`
  (**la crea esta HU**, como `activities-scheduler` la creó HU-014).
- **Contrato**: `docs/activities-api.md` (sección nueva) y `docs/error-handling.md`.
- **Estado**: abierta.

---

## Specs

### Del backlog (HU-016, los tres criterios literales de `docs/backlog.md:209-213`)

**S1** — «Solicita confirmación antes de eliminar.»

**S2** — «La retira de la rutina y cancela los recordatorios futuros.»

**S3** — «Conserva los registros históricos pasados para auditoría.»

### Del contrato HTTP (lo que decide este round)

**S4** — La ruta es `DELETE /api/seniors/:id/activities/:activityId`, con los mismos dos guards que la
creación y la edición (`requireSession`, `requireCaregiver`) y el vínculo `ACTIVE` que resuelve el caso
de uso. `:activityId` puede ser cualquier ocurrencia: lo que se retira es la **serie**.

**S5** — La eliminación es **suave**: cada ocurrencia afectada gana `deletedAt` (el reloj del servidor,
leído una sola vez) y `deletedBy` (la sesión). **Ningún documento se destruye** y `status` no se toca —
las transiciones son de HU-017. Es la única forma de que S3 se cumpla sin depender de copias.

**S6** — Se retiran las ocurrencias cuya **fecha local** —leída en el `timezone` guardado en la
ocurrencia, el snapshot de HU-013— es **hoy o posterior**. Las de días anteriores no se tocan: son el
historial de S3. Es la misma frontera de día que la edición (HU-015 S7), y por la misma razón: el día
es la unidad en que el adulto mayor vive la rutina.

**S7** — La respuesta es **`204` sin cuerpo**, y reintentar es **otro `204` sin efectos nuevos**:
`deletedAt` y `deletedBy` se escriben una sola vez y no se reescriben. Es el precedente del slice
`seniors` (HU-012: «reintentar sobre lo ya revocado es otro `204`»), no una excepción nueva.

**S8** — El `:activityId` mal formado, inexistente o de otro perfil responde el mismo
`404 ACTIVITY_NOT_FOUND` serializado de HU-015. El perfil ajeno sigue siendo el
`404 SENIOR_NOT_FOUND` del slice, byte a byte igual al de la creación.

**S9** — Una actividad retirada **ya no se puede editar**: `PATCH` sobre ella responde el mismo
`404 ACTIVITY_NOT_FOUND`, porque para la API la actividad no existe. Es la única línea de HU-015 que
esta HU cambia, y queda escrita como criterio propio.

**S10** — La lectura de la serie para editar **excluye las ocurrencias retiradas** (HU-015 S9), así que
un `PATCH` nunca resucita una ocurrencia que se retiró. Lo que se retiró no vuelve por una edición.

**S11** — `docs/activities-api.md` documenta la ruta, la frontera del día, el `204` idempotente, el
efecto de auditoría y qué NO se toca; `docs/error-handling.md` anota que el `DELETE` reusa
`ACTIVITY_NOT_FOUND` y no agrega códigos.

**S12** — La skill `soft-delete` documenta la regla del proyecto: cuándo se borra en duro y cuándo se
retira, qué campos lleva el retiro (`deletedAt`, `deletedBy`), qué lecturas filtran y qué no, la
frontera de día y el precedente del `204` idempotente.

**S13** — S1 es un criterio de **pantalla**: el panel confirma antes de mandar el pedido. No hay
cliente React Native todavía, así que el servidor no tiene token de confirmación; queda escrito para
que la pantalla no lo olvide y para que un `DELETE` a mano no se considere accidental.

### Lo que esta HU deja anotado, sin cambiar

- HU-015 borra **en duro** el excedente al editar una serie (`applySeriesEdit(deleteMany)`). Es
  deliberado —esa ocurrencia nunca ocurrió— y no se cambia acá; queda escrito para que la próxima HU de
  historial sepa que hay dos clases de baja.
- Los recordatorios locales son de HU-018 y viven en el dispositivo: el servidor cumple S2 garantizando
  que ninguna ocurrencia de hoy en adelante queda visible para el cliente.

---

## Tasks

| ID | Qué | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Documento de tarea, espejo en Engram y lista visible | — | doc | `docs(odd): open the HU-016 work unit` |
| T2 | Retiro suave en el dominio + puerto + adaptador + caso de uso + ruta, con tests | S5-S10 | worker | `feat(activities): retire an activity without destroying its history` |
| T3 | Pines HTTP y Mongo de S2, S3, S7, S8 y S9 | S2, S3, S7-S9 | worker | `test(activities): pin the retirement over HTTP and against Mongo` |
| T4 | Contrato, errores y la skill `soft-delete` | S11-S13 | worker | `docs(activities): document the retirement` |
| T5 | Cierre con la evidencia y la disposición de revisión | — | doc | `docs(odd): close the HU-016 work unit` |

---

## Log

**L1** — Pedido del humano, textual: «si sigue con la otra HU». La siguiente en `docs/backlog.md`
después de HU-015 es **HU-016 · Eliminar una actividad**.

**L2** — Por qué retiro suave y no borrado: S3 pide «conserva los registros históricos pasados para
auditoría», y un `deleteMany` sobre el pasado no se reconstruye. Además HU-019/HU-022 van a leer esos
documentos para el avance y el historial de cumplimiento.

**L3** — Por qué la frontera es otra vez el día local: es la misma regla de la edición, y evita dos
definiciones de «presente» en el mismo slice. Una ocurrencia de hoy ya cumplida se retira de la rutina
pero su documento queda con su marca, así que el historial de hoy no se pierde.

**L4** — Por qué el `204` idempotente y no un `409` en el reintento: el slice `seniors` ya decidió que
revocar dos veces es `204` sin efectos nuevos (HU-012 S8). Un `409` acá obligaría al panel a tratar el
reintento como error cuando el estado ya es el que pidió.
