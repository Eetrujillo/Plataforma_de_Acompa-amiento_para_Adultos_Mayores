# HU-019 · Confirmar una actividad cumplida

## Resumen

El adulto mayor marca una actividad de hoy como hecha ("la cumplí"). El familiar de confianza puede deshacer esa marca el mismo día; el pasado no se toca.

## Quién la usa

El adulto mayor, con un toque en su agenda. El familiar de confianza (cuidador principal) en casos justificados.

## Qué problema resuelve y por qué se decidió

"Primera HU que escribe **cumplimiento**. Hasta hoy el sistema no sabía si se hizo" (`odd/tasks/hu-019-confirmar-actividad.md`). Toda la propuesta del producto se sostiene en saber si la rutina se cumple: las alertas por omisión (HU-020), el avance (HU-022) y la propia confianza en la alerta SOS (HU-026) necesitan esta marca. Y corresponde al adulto mayor hacerla: el producto no organiza a la persona, la acompaña.

## Cómo está hecho

- **Rutas**: `PUT` y `DELETE` sobre `/api/seniors/:id/activities/:activityId/completion` (ver `docs/activities-api.md`).
- **Reloj inyectado**: la marca se escribe con el reloj del caso de uso, no con el reloj automático de la biblioteca de persistencia ("como en todo el slice") para que la hora registrada sea la del dominio, probado con relojes congelados.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Solo la ocurrencia aprobada del día local de hoy | Se marca lo que corresponde a HOY para esa persona (con su zona horaria); nada de marcar "por adelantado" ni lo de otras fechas. |
| Idempotente y no reescribible en el día | Dos toques no dejan dos marcas; y una vez marcada hoy, la hora no se mueve (quién la marcó antes queda como evidencia). |
| `409 ACTIVITY_DAY_CLOSED` para el pasado | El pasado es historial: no se abre a reescritura. |
| `409 ACTIVITY_COMPLETION_CONFLICT` por carrera | Si dos actores marcan o deshacen a la vez, la segunda escritura condicional falla con un error claro; no hay estado ambiguo. |
| Deshojar solo hoy | El deshacer es un correctivo de la cerrar del día; el pasado pertenece a la bitácora y al historial médico. |

## Estado

Servidor implementado y probado. Detalles de la pantalla (botón grande, feedback visual) van para el cliente móvil.

## Con qué se conecta

- **HU-017** (solo se marca una actividad aprobada) y la agenda de **HU-018**.
- **HU-020**: la omisión se define por falta de esta marca.
- **HU-022**: el avance del día/semana/mes se computa con estas marcas.
