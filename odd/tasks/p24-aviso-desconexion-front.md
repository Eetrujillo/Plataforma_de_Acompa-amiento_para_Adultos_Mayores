# P24 — Aviso de desconexión del dispositivo (HU-028, lado cliente)

Ronda sobre `feat/bitacora-front`. El servidor de HU-028 está cerrado: el latido se **deriva** de la
actividad que el teléfono ya envía, el detector es una lectura con regla y el aviso sale por realtime
(`device:disconnected` con `{ seniorId, lastSeenAt }`) y por push. Gobierna
`.agents/skills/project/device-hexagonal/SKILL.md` y `docs/pantallas-front.md` §1 (RG-1..RG-6).

El puerto realtime compartido ya existe (`mobile/src/compartido/realtime/`) con las dos secuencias: esta
pantalla sólo consume `device:disconnected`, que ya viaja a las salas de los cuidadores vinculados.

## Specs

**S1 — El aviso lo dispara el servidor; el cliente sólo lo muestra.** El familiar recibe
`device:disconnected` con `seniorId` y `lastSeenAt`, y ve el aviso de ESE perfil. El cliente no decide
qué es una desconexión: la regla —umbral inclusivo, sólo perfiles vinculados, sin repetir con
`silenceNotifiedAt`— la aplica el servidor al leer.

**S2 — El aviso dice lo que pasó, con la hora del servidor.** Muestra `lastSeenAt` formateado en la
zona del PERFIL (RG-5) y en texto que dice qué hacer, no qué falló (RG-1). No muestra ids ni códigos.

**S3 — El aviso no borra ni ensucia el panel.** Es una banda sobre el panel del familiar: la lista de
perfiles sigue ahí y sigue siendo usable. Descartarlo lo quita de la vista y no lo rearma el mismo
evento; un evento nuevo del mismo perfil lo vuelve a mostrar.

**S4 — Sin canal no hay aviso, y eso no es un error del panel.** Si el realtime está caído, el panel
funciona igual (los perfiles se leen por HTTP) y simplemente no llega el aviso: el estado del canal se
dice, no se disfraza de fallo del panel.

**S5 — El token no se toca.** El aviso no lee, no escribe ni guarda credenciales: el socket ya está
autenticado con el token de la bóveda (RG-3).

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1..S5 | Aviso de desconexión en el panel del familiar: escucha `device:disconnected` por el puerto realtime, muestra la banda con `lastSeenAt` en la zona del perfil, se descarta y vuelve a aparecer con un evento nuevo | worker | `feat(device): the panel says when a phone stopped checking in` |

Riesgo: front puro sobre un puerto y un evento que ya existen; no hay contrato nuevo, ni migración, ni
concurrencia (`Risk: none`).

## Log

**L1** — pedido del humano, verbatim:

> trabaja en oreden todo lo que este pendiente hay que que terminar pero ten en cuenta cono estamos trabajando

**L2** — decisiones de esta ronda: el aviso va como banda del panel y no como pantalla propia porque
`docs/pantallas-front.md` no especifica una pantalla P24 con criterios y el evento no lleva un recurso
que leer; el descarte es del cliente y no se persiste, porque el servidor ya no repite el aviso
(`silenceNotifiedAt`) y volver a guardar estado local duplicaría esa regla.
