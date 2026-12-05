# HU-020 · Alerta por omisión de actividades

## Resumen

El familiar puede consultar, para un día dado, qué actividades aprobadas del adulto mayor no se marcaron como cumplidas tras su hora más un margen de gracia configurable. Es la lista de "vencidas".

## Quién la usa

El familiar, desde el panel, para el día en curso u otro día.

## Qué problema resuelve y por qué se decidió

El cuidado por comprometido a reaccionar: si la pastilla de las 8 no se marca a las 8:30, el familiar debe enterarse. El sistema "clasifica la agenda del día en **Pendiente / Completada / Vencida** y expone el conjunto de actividades omitidas" (`odd/tasks/hu-020-alerta-omision.md`). Se decidió calcular la omisión en el servidor (sigue lecturas, no inventa estados) y no falsificar notificaciones.

## Cómo está hecho

- **Módulo**: `activities`.
- **Ruta**: `GET /api/seniors/:id/omissions?date=YYYY-MM-DD` (ver `docs/activities-api.md`).
- **Margen de gracia configurable**: `OMISSION_GRACE_MINUTES` es una constante del dominio del servidor (`OMISSION_GRACE_MINUTES = 30` en `backend/src/modules/activities/domain/omission.ts`): minutos que se le dan al adulto mayor después de la hora antes de declarar la omisión. El anteproyecto preveía veinte minutos ajustables por el familiar; la implementación actual los fijó en treinta como constante de dominio (ver la sección de alineamiento del `README.md` del dossier).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Sin instalación de canales en este paso | "El backend hoy no tiene tiempo real y fingir un push es mentir la entrega": la entrega de la alerta (por el canal autenticado o notificaciones) se suma cuando la fase de entrega está lista; no se inventa una promesa que el sistema no sostiene. (La entrega real de avisos llega con el canal de HU-026/HU-028.) |
| Lectura idempotente: no marca "avisado" | El punto es un dato, no un suceso: se le puede preguntar dos veces y responde igual. El aviso visual del panel no depende de una marca persistida. |
| Margen de gracia configurable, no fijo | Un laboratorio no es leve igual para todos: la gracia se ajusta por configuración sin cambios de código. |
| Una actividad retirada no genera omisión |Coherencia con el soft-delete de HU-016: lo retirado no es parte de la rutina. |

## Estado

Servidor implementado y probado. La entrega como notificación al teléfono del familiar queda ligada al canal en tiempo real.

## Con qué se conecta

- Lee ausencias de marcas de **HU-019** sobre actividad aprobada de **HU-017**.
- Comparte módulo y sesión con la agenda (**HU-018**) y la bitácora (**HU-022**).
