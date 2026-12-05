# HU-017 · Aprobar la actividad y cuidador de confianza

## Resumen

La actividad pasa de "pendiente de aprobación" a "aprobada" cuando la confirma el adulto mayor o el familiar con el rol de **cuidador de confianza** (el cuidador principal). Solo las aprobadas (y no retiradas) forman la rutina visible del día.

## Quién la usa

- El **adulto mayor**, desde su teléfono: aprueba la actividad propuesta.
- El **cuidador principal**, desde el panel: puede aprobar en nombre del adulto mayor (por ejemplo, si este acaba de ser vinculado o no ha entrado hoy).

## Qué problema resuelve y por qué se decidió

"Es la que **transita** el estado que HU-013 solo supo crear" (`odd/tasks/hu-017-aprobar-actividad.md`). La doble puerta (crear → aprobar) es una decisión de consentimiento y de dignidad: el adulto mayor no recibe órdenes impuestas en su agenda, sino propuestas que él valida. El rol de cuidador de confianza viene de la red de cuidadores (HU-011): del conjunto de vinculados, **uno solo** activo es el principal.

## Cómo está hecho

- **Ruta**: `PUT /api/seniors/:id/activities/:activityId/approval` (ver `docs/activities-api.md`).
- **La rutina del día** se expone por `GET /api/seniors/:id/activities?date=YYYY-MM-DD` y muestra solo aprobadas sin retirar.
- **Puerto angosto entre módulos**: las actividades no recalcuan permisos; reciben la respuesta de "¿qué puede hacer este actor?" por el puerto compartido `AccessibleSeniorPort` (`odd/tasks/hu-017-aprobar-actividad.md`).
- **Índice** `{seniorId, status, scheduledAt}` para la consulta del día.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| La aprobar es idempotente y no reescribible | Aprobar lo ya aprobado no cambia nada y no es error; desaprobar no es posible (se retira la actividad en su lugar, HU-016). |
| Transferencia del cargo de cuidador principal con filtro escritura condicional | Un cambio de dueño concurrente no deja el sistema con dos dueños: la segunda escritura ya no encuentra el estado anterior. Se lo documentó como punto mejorado en el panel de advisories del proyecto. |
| `403 NOT_TRUSTED_CAREGIVER` al familiar que no es el principal | Distingue la autorización refinada de este endpoint frente al patrón general: no es un 404 (el recurso existe y el actor está vinculado), es un permiso más fino que se niega con su código propio. |
| La cuota de un único cuidador principal vive en la base (índice y filtro) | Asegura del lado de los datos que nunca haya dos principales activos, incluso con escrituras concurrentes. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- El rol de `OWNER` lo nombra **HU-011** y lo resetea **HU-012** (al desvincular al principal).
- Alimenta la agenda del día (**HU-018**) y al confirmar el cumplimiento (**HU-019**).
