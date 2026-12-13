# HU-022 · Bitácora del día, avance e historial

## Resumen

El familiar (y el adulto mayor) pueden leer las notas de un día, y consultar el avance de cumplimiento de la rutina por día, semana o mes. El pasado queda consultable como historial.

## Quién la usa

El familiar, desde el panel. El adulto mayor puede consultar las notas en su aplicación.

## Qué problema resuelve y por qué se decidió

Cierra el par de la bitácora: es la **lectura** de lo que HU-021 abrió para escribir. Y añade la mirada longitudinal: "¿cómo ha ido el cumplimiento esta semana? ¿qué días se saltó la caminata?". Ese dato es el que se muestra a un médico o a un apoyo profesional, y por eso se decidió computar el avance desde la zona del perfil del propio adulto mayor, nunca desde la del familiar que consulta.

## Cómo está hecho

- **Rutas** (ver `docs/logbook-api.md`):
  - `GET /api/seniors/:id/logbook?date=` → notas del día.
  - `GET /api/seniors/:id/progress?period=day|week|month&date=` → avance de cumplimiento.
- **Índice** `{seniorId, date, createdAt}` para la lectura por día ordenada.
- El detalle de un día pasado se sirve con la misma ruta (parámetro de fecha), sin ruta extra.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Orden de las notas explícito por `createdAt` | El orden de la bitácora es parte del sentido de la narrativa; se fijó en el contrato y se probó, no se lo deja a la voluntad de la base de datos. |
| El periodo inválido se rechaza antes de la autorización | Preguntar "¿puedo leer esto?" con un `period=annum` no tiene sentido: el error de forma se resuelve primero, con `400 INVALID_PERIOD`. |
| Avance computado desde la zona del perfil | El "día" del adulto mayor no es el del familiar (que puede viajar o vivir en otra zona); la medición se centra en la persona cuidada. |
| Los tres periodos (día/semana/mes) y no más | Suficiente para el seguimiento real; añadir granularidades introduce consultas caras y sin demanda comprobada. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- Lee las notas de **HU-021**, las marcas de **HU-019** y las omisiones de **HU-020**.
- Esta lectura es la que se comparte con un profesional externo (soporte histórico del cuidado).
