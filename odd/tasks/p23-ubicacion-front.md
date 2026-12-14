# P23 — Ubicación en el binario del adulto mayor (HU-027, lado cliente)

Ronda sobre `feat/bitacora-front`. El servidor de HU-027 está cerrado y su contrato es
`docs/location-api.md`. Gobierna `.agents/skills/project/ley-1581/SKILL.md` (consentimiento y
retención) y `.agents/skills/project/senior-ui-wcag/SKILL.md` con `docs/pantallas-front.md` §2
(SN-1..SN-14).

**Quién puede, y por eso todo esto es del binario senior:** las tres rutas son actos del adulto mayor
con su propia sesión. Un familiar vinculado —aunque sea el cuidador de confianza— recibe `403
LOCATION_SENIOR_ONLY`. El cliente del familiar no tiene nada que hacer acá.

## Specs

**S1 — El consentimiento se otorga y se revoca desde el teléfono, sin escribir credenciales.**
`POST /api/seniors/:id/location-consent` con cuerpo **vacío** (la ruta no define ni un campo; mandar
uno es `400 INVALID_BODY`) responde `200 { locationConsent: { grantedAt, revokedAt } }`.
`DELETE …/location-consent` responde el mismo sobre con `revokedAt` fijado. El instante lo pone el
servidor: el cliente no manda ni elige cuándo.

**S2 — Antes de otorgar, el adulto mayor lee para qué se usa su ubicación.** El consentimiento se
explica en texto legible (≥ 20pt, AA, sin jerga) **antes** del botón que lo otorga, y la pantalla dice
con qué finalidad y que puede revocarlo cuando quiera. Sin texto que explique la finalidad no se
otorga: la Ley 1581 no admite un permiso que el titular no entendió.

**S3 — Revocar corta el envío en el mismo acto.** Después del `DELETE`, el teléfono deja de enviar
puntos: el servidor ya borró los de ese perfil y responde `403 LOCATION_CONSENT_REQUIRED` al
siguiente. La pantalla muestra el estado vigente que devuelve el sobre, no uno optimista.

**S4 — El punto de seguimiento es del cliente y su cuerpo ES el punto.** `POST
/api/seniors/:id/location` con exactamente `{ lat, lng, accuracy?, capturedAt }` —`accuracy` sólo
cuando existe, `capturedAt` el instante real de la captura— responde `201 { location: { id, seniorId,
lat, lng, accuracy?, capturedAt, recordedAt } }`. Un campo de más (`id`, `seniorId`, `reportedAt`) es
`400 INVALID_BODY`, y una medición inválida o fuera de la ventana (no más de 60 s al futuro, no más de
30 días al pasado) es `400 INVALID_LOCATION` con `details.field: "location"`.

**S5 — El envío periódico es cada 30 minutos y no inventa nada si no hay permiso del sistema.** Sin
permiso de ubicación del teléfono no hay medición: la pantalla lo dice y ofrece la acción de
habilitarlo; no se envía un punto con coordenadas falsas ni con la última conocida. El intervalo es
una constante nombrada, no un número suelto.

**S6 — El SOS lleva las coordenadas del toque, y sigue siendo válido sin ellas.** `POST …/sos` acepta
`location` OPCIONAL (mismo validador y mismo `INVALID_LOCATION`): si el teléfono no dio coordenadas a
tiempo, la alerta sale igual y lo que no se bloquea nunca es el SOS (SN-10). El `location` de una
alerta **no** es un punto de seguimiento y revocar el consentimiento no lo toca.

**S7 — El muro del binario senior se mide en la pantalla nueva.** Texto ≥ 20pt con títulos ≥ 28pt,
`allowFontScaling` intacto, táctiles ≥ 48×48 con ≥ 8px de separación, contraste 4,5:1 medido, un solo
control primario, sin gestos ocultos, y el SOS siempre visible y nunca detrás de un modal ni de un
permiso del sistema.

**S8 — Nada de la ubicación se guarda en el cliente ni se loguea.** Las coordenadas viajan y se
muestran; no se persisten en MMKV plano, no se escriben en consola y el token sigue sólo en el
Keystore (RG-3).

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S3, S7 | Puerto de ubicación + pantalla de consentimiento del binario senior: explica la finalidad, otorga y revoca, y muestra la pareja de instantes que devuelve el servidor | worker | `feat(ubicacion): the senior grants and revokes his location consent` |
| T2 | S4, S5, S7, S8 | Envío periódico cada 30 minutos mientras la app está viva, con el permiso del sistema informado y el `403 LOCATION_CONSENT_REQUIRED` apagando el envío | worker | `feat(ubicacion): the senior's phone sends the tracking point every half hour` |
| T3 | S6 | Las coordenadas del toque viajan en el `POST …/sos`: opcionales, acotadas en el tiempo, y el SOS nunca espera por ellas | worker | `feat(sos): the alert carries the coordinates of the press, when there are any` |

**Deuda declarada (no se afirma):** el envío con la app cerrada (servicio en primer plano o headless)
no entra acá: exige trabajo nativo de Android que este entorno no puede comprobar, y la prueba de
dispositivo con GPS real queda como deuda manual del binario, igual que el resto del muro senior.

Riesgo: es front puro sobre un contrato cerrado y no toca Android nativo. No hay migración, ni
contrato nuevo, ni concurrencia (`Risk: none`). Lo único delicado es no bloquear jamás el SOS: T3 lo
pinea con una prueba en la que la medición no llega.

## Log

**L1** — pedido del humano, verbatim:

> trabaja en oreden todo lo que este pendiente hay que que terminar pero ten en cuenta cono estamos trabajando

**L2** — decisiones de esta ronda: P23 es trabajo del binario senior —no del familiar— porque las tres
rutas de HU-027 son `SENIOR_SELF` y el vinculado recibe `403 LOCATION_SENIOR_ONLY`; el envío con la app
cerrada se declara deuda nativa en vez de fingirse; y el SOS nunca espera una medición (S6) porque
SN-10 prohíbe que la emergencia dependa de otra cosa.

**L5** — decisión del dueño del producto sobre la cadencia del envío, verbatim:

> habíamos definido que cada 10 minutos se enviara la ubicación

El intervalo pasó de 30 a 10 minutos (`INTERVALO_ENVIO_UBICACION_MS`, `ubicacion/dominio/envio.ts`) y
se corrige el criterio de HU-027 con él. La batería es la razón por la que no se baja más sin medir:
cada envío enciende el GPS y gasta batería, y la cadencia es del cliente (D3).
