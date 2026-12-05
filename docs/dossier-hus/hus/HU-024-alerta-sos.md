# HU-024 · Alerta SOS por presión sostenida

## Resumen

El adulto mayor mantiene presionado un botón unos segundos y la alerta de emergencia queda registrada en el servidor, con su hora de activación. Solo puede existir **una** alerta abierta por adulto mayor: la segunda activación mientras hay una abierta no la duplica.

## Quién la usa

El adulto mayor dispara la alerta. El familiar la detecta (y las coordinaciones con la HU-026 la llevan a su teléfono en tiempo real).

## Qué problema resuelve y por qué se decidió

"La alerta llega al servidor con su hora de activación y puede leerse" (`odd/tasks/hu-024-sos-presion-sostenida.md`, criterio del backlog). Para una primera entrega se decidió que la **persistencia y legibilidad** del aviso de emergencia fuera sólida y verificada, y no prometer la entrega instantánea a un canal que aún no existía: ni obrar de más (notificar en falso) ni de menos (no poder responder la pregunta "¿hay una emergencia abierta?").

## Cómo está hecho

- **Módulo nuevo**: `sos`.
- **Rutas** (ver `docs/sos-api.md`): `POST /api/seniors/:id/sos` con `activatedAt` opcional en formato ISO-8601, y `GET /api/seniors/:id/sos` de lectura.
- **Colección** `sosalerts` con escritura condicional.
- **Índice único parcial** `{seniorId, status}` solo sobre las alertas activas: hace imposible, a nivel de base de datos, tener dos alertas abiertas.
- La presión sostenida y su cancelación son de la aplicación móvil; el servidor recibe la activación.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| La alerta queda persistida y legible: "ni push, ni socket, ni correo" en este paso | Honestidad de entrega: la persistencia es lo verificable con pruebas; la entrega aparece en HU-026 sobre esa base. |
| Índice único parcial para la alerta activa única + traducción del conflicto de base a `null` | "No hay segunda abierta" es una garantía del motor y no una pensionado leída antes de escribir (leer-decidir-escribir permitía carreras); la carrera de dos SOS simultáneos al mismo senior queda cerrada por la base. |
| La hora de activación llega del cliente y se preserva en dos formatos | El teléfono del adulto mayor puede ser tocado sin conexión: la alerta reenvía su hora original. El servidor respeta esa hora (no la sustituye por la hora de llegada) para que la línea de tiempo sea la real. |
| Aceptación de presionado por un solo botón, cancelable en 3 segundos | El adulto mayor tiene temblores: un toque corto accidental no debe activar; pero cancelButton en la pantalla, no en el servidor, por rapidez. |

## Estado

Servidor implementado y probado (la cancelación es de pantalla).

## Con qué se conecta

- **HU-026** construye sobre esta alerta el canal en tiempo real y la atención.
- **HU-027**: la ubicación del momento de la alerta viaja embebida con el SOS.
