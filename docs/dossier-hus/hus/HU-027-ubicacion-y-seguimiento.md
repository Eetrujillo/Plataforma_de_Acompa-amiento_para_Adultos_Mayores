# HU-027 · Ubicación del adulto mayor, con consentimiento y retención

## Resumen

Con el consentimiento previo del adulto mayor, el teléfono envía periódicamente su ubicación —el anteproyecto fija la cadencia en **cada treinta minutos** (secciones 5.2, 5.4 y 5.6)—, y la del momento exacto de la alerta viaja también pegada a la alerta SOS. El familiar puede verla. Los puntos de seguimiento se **purgan a los 30 días**; el punto pegado a una alerta de emergencia no entra en esa purga. El titular puede revocar el consentimiento en cualquier momento.

## Quién la usa

El adulto mayor envía la ubicación desde su teléfono; el familiar la consulta en el mapa del panel.

## Qué problema resuelve y por qué se decidió

En una emergencia, saber dónde está la persona es la información que decide la respuesta (a qué hospital llevarla, a qué barrio ir). Pero la ubicación es uno de los datos más sensibles de la Ley 1581 de 2012 (Colombia): se decidió entonces que la ubicación será **unan ventaja opt-in granular** ("los puntos de seguimiento se purgan a los **30 días**... la ubicación adjunta a una alerta SOS **no** entra en esa purga", `odd/tasks/hu-027-ubicacion-seguimiento.md`), con consentimiento revocable, retención acotada y solo el punto de emergencia conservado sin plazo porque sostiene la evidencia de la urgencia.

## Cómo está hecho

- **Módulo nuevo**: `location` (aparte de `sos`, porque las reglas del dato son distintas).
- **Colección** `locationpoints` con índice por `(seniorId, capturedAt)` para consultas, y por `capturedAt` para la purga.
- **Rutas** (ver `docs/location-api.md`): `POST /api/seniors/:id/location` (enviar punto); `POST /api/seniors/:id/location-consent` y su `DELETE` (otorgar/revocar).
- **Purga**: caso de uso `PurgeLocationPoints` con reloj inyectado, expuesto también como script en `backend/scripts/` para que un programador de tareas del sistema (cron) lo dispare.
- La ubicación de la emergencia va embebida en la creación del SOS (`POST /api/seniors/:id/sos`).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Retención en una sola constante del dominio (`LOCATION_RETENTION_DAYS = 30`) compartida por la purga y la ventana de aceptación de puntos | Una sola definición evita que el plazo se disocie: un punto más viejo que 30 días se rechaza al enviarlo, no se guarda "para purgarlo luego". |
| Una prueba lee el texto de los contratos y exige que diga el mismo plazo que la constante | El documento para humanos y el código no se reconcilian a mano: una prueba los llamado a coincidir, de modo que cambiar uno sin el otro rompe la prueba. |
| Revocar el consentimiento borra **solo los puntos de seguimiento** de ese perfil, no los de la alerta SOS | El compartimiento consentido se retira porque la persona lo pide; la evidencia de la emergencia se conserva con su justificación legal independiente. |
| Sin índice TTL ni barrido interno: "la purga es un script idempotente que dispara un cron" | La eliminación el la retención es una decisión operativa (el despliegue decide cuándo); un barrido interno del proceso añadiría concurrencia dentro del servidor sin beneficiar a la familia. Lo comprobado es que el script puede ejecutarse sin cometer daen dos veces seguidas. |
| Un solo código `400 INVALID_LOCATION` para toda la validación del punto | La ubicación es un par (latitud, longitud) con rangos fijos; el detalle del fallo no le sirve al emisor, y un error único hace el contrato más simple. |
| Desvincular el dispositivo detiene el latido y por tanto la ubicación, y sube la versión de sesión | Coherencia del ciclo de vida: sin vínculo, no hay segumiento ni credenciales de envío. |

## Estado

Servidor implementado y probado. Pantalla del mapa pendiente del cliente móvil.

## Con qué se conecta

- Requiere el vínculo y el consentimiento de **HU-009** (canje) y aporta consentimiento revocable propio.
- Registra el latido que **HU-028** lee (también lo marca el envío de ubicación).
- La emergencia con ubicación va con **HU-024**.
- Desvincular el teléfono (**HU-012**) detiene el seguimiento.
