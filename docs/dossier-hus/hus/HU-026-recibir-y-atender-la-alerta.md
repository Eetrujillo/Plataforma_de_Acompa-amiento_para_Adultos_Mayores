# HU-026 · Recibir y atender la alerta SOS (canal autenticado en tiempo real)

## Resumen

Cuando el adulto mayor dispara la alerta SOS, el familiar la recibe en su teléfono en tiempo real. Puede marcarla como atendida (con quién y cuándo). El canal por el que llega la alerta está autenticado: ninguna alerta llega a un cuidador ajeno.

## Quién la usa

El familiar vinculado, desde su aplicación. El servidor ejecuta la atención y el envío por el canal.

## Qué problema resuelve y por qué se decidió

"Un canal en tiempo real **AUTENTICADO** donde ninguna alerta llega a un cuidador ajeno" (`odd/tasks/hu-026-recibir-atender-alerta.md`, criterio del proyecto). La urgencia se sabe al instante o no sirve: una alerta que se consulta "cuando se acuerde uno" no es una alerta. Y además la identidad del que escucha se verifica: un ataque que suplantara un cuidador no puede recibir alertas de una persona que no es su vínculo.

## Cómo está hecho

- **Módulo**: `sos`.
- **Ruta**: `POST /api/seniors/:id/sos/attend` — idempotente: atender ya atendida es un éxito sin efectos, y recibe quién atendió y cuándo.
- **Canal en tiempo real**: Socket.IO sobre el mismo servidor web (HTTP), con un **handshake que exige el token JWT** — la misma verificación de firma y de versión de sesión que el guard HTTP — y una sala por conjunto de vínculos.
- **Evento `sos-alert`** con la misma representación que la respuesta HTTP, publicado tras una escritura exitosa.
- La audiencia de la sala se calcula al momento de publicar: quien se acaba de desvincular no recibe el siguiente evento (probado).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Reutilización del guard del HTTP para el canal | Ya existe un mecanismo verificado de identidad; duplicarlo para el socket habría sido introduce dos versiones de la misma seguridad. El canal que una vez filtró alertas entre cuidadores sin auth es lección incorporada como regla dura del flujo de trabajo. |
| La sala es por vínculos, calculada en el momento de publicar | Si dependiera de "quién está conectado", un familiar que entró antes de un cambio no estaría: se calcula audiencia fresca en cada publicación. |
| El evento sale tras una escritura exitosa, no antes | Se envía la alerta cuando el sistema ya está seguro de que la alerta es real y legible en la base; no se emite "optimista" y se corrige después. |
| El canal no reemplaza la lectura | La ruta `GET …/sos` sigue siendo la fuente de verdad; si el canal falla, la app refresca por lectura. Un canal es una optimización del aviso, no una autoridad. |
| Notificaciones móviles vía puerto `PushNotifierPort` | La infraestructura de notificaciones (Firebase Cloud Messaging) entrará cuando exista el proyecto cloud; hoy el adaptador de consola sirve para desarrollo. El cambio es de adaptador, el caso de uso no se toca. |

## Estado

Servidor implementado y probado (atención, canal autenticado, audiencia, idempotencia). Notificación push real pendiente del proyecto de nube.

## Con qué se conecta

- Consume la alerta de **HU-024**.
- Usa la sesión y la versión de sesión de **HU-003** y la audiencia de vínculos de **HU-005/HU-011/HU-012**.
- El mismo `io` y el patrón de audiencia alimenta el aviso de desconexión de **HU-028**.
