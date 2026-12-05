# HU-016 · Retirar (eliminar) una actividad

## Resumen

El familiar retira una actividad de la rutina. El retiro no destruye datos: marca la ocurrencia con quién y cuándo la retiró; el pasado queda como historial reversible a nivel de datos.

## Quién la usa

El familiar vinculado, desde el panel.

## Qué problema resuelve y por qué se decidió

"Un `DELETE` que **retira** la actividad de la rutina sin destruir nada, porque el pasado es historial auditable" (`odd/tasks/hu-016-eliminar-actividad.md`). Se decidió el retiro suave (soft delete) frente al borrado real por tres razones: el historial del cuidado tiene valor narrativo y clínico; un error de dedo no debe ser irreversible; y la evidencia de la operación (quién retiró) respalda el uso responsable del panel.

## Cómo está hecho

- **Ruta**: `DELETE /api/seniors/:id/activities/:activityId` (ver `docs/activities-api.md`).
- **Dominio puro** `softDelete`: escribe `deletedAt` y `deletedBy` desde el dominio, no desde el adaptador.
- **Frontera**: el "hoy" se lee en la zona horaria guardada, igual que en la edición.
- La agenda con fecha y la bitácora ignoran las retiradas.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Retiro suave en lugar de borrado físico | Preserva la historia del cuidado, permite depurar errores y deja evidencia de quién retiró. |
| `204` idempotente | Retirar dos veces la misma actividad no es un error: la segunda llamada ve que ya está retirada y responde con éxito. El panel puede reintentar con seguridad. |
| La confirmación previa "¿está seguro?" es del panel, no del servidor | El servidor no gasta un token ni un estado para confirmaciones de pantalla; el contrato lo deja como responsabilidad del cliente y así está documentado. |
| El `PATCH` de una ocurrencia pasado y las ediciones responden 404 idéntico | Un intento de editar el pasado ni siquiera revela por qué no se puede; protege la integridad del historial sin dar pistas. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-020**: una actividad retirada no genera alerta por omisión.
- **HU-015**: comparte frontera y pareja de reglas (serie + presente/futuro).
- **HU-018**: la agenda nunca muestra las retiradas.
