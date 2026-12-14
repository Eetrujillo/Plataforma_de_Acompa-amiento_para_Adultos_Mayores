# P22 — Centro de alertas SOS en el binario familiar (HU-026, lado cliente)

Ronda sobre `feat/bitacora-front`. El servidor de HU-026 está cerrado y su contrato es
`docs/sos-api.md`; el canal realtime ya existe en `backend/src/modules/sos/infrastructure/SosRealtime.ts`
(Socket.IO sobre el mismo servidor HTTP, sin CORS). `docs/pantallas-front.md` §5 deja P22 como la
pantalla del panel de alertas con mapa. Gobierna `.agents/skills/project/sos-hexagonal/SKILL.md` (§8 el
«Atendida» y el canal realtime) y `docs/pantallas-front.md` §1 (RG-1..RG-6).

## Specs

**S1 — El centro muestra LA alerta abierta del perfil, y la dice el servidor.** `GET
/api/seniors/:id/sos` responde `{ alert: null }` o `{ alert: { id, seniorId, status: 'ACTIVE',
activatedAt, reportedAt, location?, attendedBy?, attendedAt? } }`. `alert: null` se muestra como «sin
emergencia», no como error. No hay ruta de historial: la pantalla nunca promete una lista de alertas
pasadas (`docs/sos-api.md:258` y el módulo `sos`, que sólo sirve la abierta).

**S2 — El canal realtime la actualiza sin que el familiar toque nada.** El servidor emite
`sos:alert` con `{ kind: 'activated' | 'attended', alert }` a las salas de los cuidadores vinculados
—el cliente no se suscribe a nada: la audiencia la calcula el servidor con los vínculos `ACTIVE`—.
Con `activated` la alerta aparece de inmediato; con `attended` la pantalla deja de mostrarla.

**S3 — La autenticación del socket es la de la sesión, y su caída no rompe la pantalla.** El
handshake lleva el token en `auth: { token }` (el servidor también acepta `Authorization: Bearer`); un
handshake rechazado contesta `UNAUTHORIZED`. Si el canal no conecta, el centro sigue leyendo por HTTP y
lo dice en pantalla: el aviso de emergencia no puede depender de un socket vivo.

**S4 — «Atendida» es un `POST` sin cuerpo.** `POST /api/seniors/:id/sos/attend` no admite ningún
campo —mandar uno es `400 INVALID_BODY`— y responde `200` con el sobre de la alerta ya `ATTENDED`, o
`{ alert: null }` cuando no había nada abierto. La pantalla muestra el sobre que llega y no inventa el
estado nuevo.

**S5 — Un perfil que no es de la red de uno es «no encontrado».** El `404 SENIOR_NOT_FOUND` uniforme
se muestra con su mensaje del sobre, nunca como «sin permiso» (RG-2).

**S6 — La ubicación se muestra como texto; el mapa NO es de esta ronda.** La alerta puede traer
`location: { lat, lng, accuracy?, capturedAt? }` y la pantalla la muestra como coordenadas legibles. El
mapa (`react-native-maps` sobre teselas de OpenStreetMap, `AGENTS.md:44`) llega en su propia unidad,
porque exige dependencia nativa, configuración de Android y una decisión de proveedor de teselas: nada
de eso se cuela acá.

**S7 — El push de FCM no entra en esta ronda, y se declara.** El servidor no tiene hoy ninguna
colección ni ruta que registre un token de dispositivo (`docs/sos-api.md:258`; el adaptador es
`ConsolePushNotifier`). Sin esa ruta no hay push que consumir: la pantalla depende del realtime y del
refresco por HTTP, y el push queda como deuda con su propia HU.

**S8 — Las cuatro estados y la accesibilidad del binario familiar.** Carga con texto, vacío («sin
emergencia» es un éxito, no un error), error con UNA salida y éxito (RG-4); todo control declara
`accessibilityRole`, `accessibilityLabel` y `accessibilityHint` (RG-6); los textos son del contrato,
en español neutro y sin códigos ni ids (RG-1, RG-2).

**S9 — El token del socket no se guarda ni se escribe en ningún lado.** Sale de la bóveda del Keystore
en el momento de conectar y no se loguea, ni en el socket ni en la pantalla (RG-3).

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S2, S3, S9 | Puerto de realtime compartido (`mobile/src/compartido/realtime/`): conexión autenticada por token, las dos secuencias (`sos:alert`, `device:disconnected`) detrás de un puerto angosto con reconexión, y su doble para los tests. `socket.io-client` es JavaScript puro: no toca Android | worker | `feat(realtime): the caregiver's channel lives behind a port` |
| T2 | S1, S4, S5, S8 | Pantalla del centro de alertas en el binario familiar: lee `GET …/sos`, escucha la secuencia, muestra la alerta abierta con su hora y ubicación en texto, y ofrece «Atendida» con el `POST` sin cuerpo | worker | `feat(sos): the caregiver sees and attends the open alert` |
| T3 | S6 | Mapa de la alerta con `react-native-maps` sobre teselas OSM — **diferida**: dependencia nativa, configuración Android y decisión de teselas | — | — |

Riesgo: T1 agrega una dependencia JavaScript pura (`socket.io-client`), sin binario nativo ni cambio
en Android; T2 es UI sobre un contrato cerrado. No hay migración ni contrato nuevo consumido por otros.
El riesgo alto no aplica (`Risk: none`). La deuda manual sigue siendo la del binario: probar en
dispositivo con el servidor realtime vivo.

## Log

**L3** — cierre. Evidencia: `npx jest` en `mobile/` → 89 suites, **981 casos en verde**; `typecheck`
y `lint` limpios. Commits: `feat(realtime): the caregiver's channel lives behind a port` (819f282) y
`feat(sos): the caregiver sees and attends the open alert` (ab3ba98). Decisiones que la spec no
nombraba y que quedaron tomadas: el puerto entrega el estado del canal al suscribirse (una pantalla que
entra tarde no adivina); un `attend` que vuelve `{ alert: null }` muestra «sin emergencia» **sin** el
aviso de atendida, porque nada prueba que se atendiera; la tarjeta sólo se pinta con `status ACTIVE`, así
un sobre `ATTENDED` suelto no finge una emergencia; el estado inicial del canal es «reconectando».

**Deuda declarada, no resuelta:** la entrada al centro de alertas se cableó al final en la tarjeta del
panel (`alAbrirAlertas`), **después** de la implementación — para ese cableado de ~40 líneas no se
observó RED, a diferencia del resto del tramo. Quedan como deuda manual: la prueba en dispositivo con
el servidor realtime vivo, el mapa (T3) y el push de FCM (S7), que necesita una ruta de registro de
token que el servidor no tiene.

**L1** — pedido del humano, verbatim:

> trabaja en oreden todo lo que este pendiente hay que que terminar pero ten en cuenta cono estamos trabajando

**L2** — decisiones de esta ronda: el mapa se separa porque `react-native-maps` exige rebuild nativo y
una decisión de proveedor de teselas que ningún documento resuelve (ni hay clave de Google en el
repo); el push de FCM se declara deuda porque el servidor no tiene ruta de registro de token; y
`socket.io-client` entra sin tocar Android porque es JavaScript puro. La audiencia del canal la calcula
el servidor con los vínculos: el cliente no se suscribe a ninguna sala.
