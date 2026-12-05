# HU-013 · Crear una actividad

## Resumen

El familiar programa una actividad para el adulto mayor (por ejemplo, "tomar la pastilla a las 8 a. m." o "caminar 20 minutos") con fecha, hora y descripción. La actividad nace pendiente de aprobación: la recibe el adulto mayor cuando se aprueba.

## Quién la usa

El familiar vinculado, desde el panel. El adulto mayor la recibe en su agenda.

## Qué problema resuelve y por qué se decidió

Es la primera historia del bloque de rutina diaria: "abre el modelo de actividades" (`odd/tasks/hu-013-crear-actividad.md`). Toda la propuesta de valor del producto (agenda, recordatorios, alertas por omisión, bitácora) depende de que exista una rutina registrada, y esto es su pieza fundacional.

## Cómo está hecho

- **Módulo nuevo**: `activities`, creado a propósito como módulo independiente.
- **Ruta**: `POST /api/seniors/:id/activities` como sub-recurso del perfil (ver `docs/activities-api.md`).
- **Colección** `activities` con índice por `(seniorId, scheduledAt)` para consultas eficientes por día.
- **Estado inicial** `PENDING_APPROVAL`: nace esperando la aprobación de HU-017.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El servidor resuelve la hora contra la zona horaria del perfil, no la del cliente | La autoridad de "qué hora es para esa persona" es el perfil del adulto mayor y su zona; el cliente solo dice "a las 8". Así se evita que un teléfono mal configurado corra la agenda de toda la familia. |
| Se guarda el instante universal (UTC) **más** la zona horaria original (una "copia fotográfica" de la zona al crear) | Una actividad creada hoy a las 8:00 sigue siendo "a las 8:00" dentro de un año, aunque las reglas de horario de verano cambien: se re-resuelve cada día contra la zona guardada. |
| Un horario que cae en el hueco del cambio de horario no es un error | Se rechaza o se toma la primera hora real; no se "ahorca" inventar una hora que ese día no existe. |
| Fecha en el pasado se crea con advertencia, no rechazo | El familiar puede estar registrando algo que ya pasó hoy mismo (una visita que se hizo); el servidor responde 201 con el aviso `SCHEDULED_IN_PAST`. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-014** (repetición) extiende esta creación.
- **HU-017** (aprobación) hace visible la actividad al adulto mayor.
- **HU-005**: un ajeno no vinculado recibe 404, patrón uniforme del sistema.
