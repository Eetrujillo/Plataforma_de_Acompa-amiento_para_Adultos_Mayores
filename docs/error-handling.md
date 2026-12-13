# Manejo de errores — contrato del backend

Qué devuelve el backend cuando algo falla, qué se loguea del lado servidor y cómo usar el id de
request para encontrar la causa. Código: `backend/src/shared/middlewares/errorHandler.js`,
`backend/src/shared/middlewares/requestContext.js`, `backend/src/app.js` y `backend/src/server.js`.

## Forma de la respuesta

Todo error responde con este cuerpo:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "El correo no es válido" } }
```

`details` aparece **solo** cuando un error operativo lo trae cargado (por ejemplo, una validación
campo por campo). Nunca se agrega a los errores enmascarados.

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": { "email": "..." } } }
```

## Id de correlación (`X-Request-Id`)

Cada request recibe un id antes de llegar a cualquier ruta:

- Si el cliente manda `X-Request-Id` y cumple `^[A-Za-z0-9._-]{8,64}$`, se respeta tal cual.
- Si no lo manda o no cumple el patrón, se genera uno (`randomUUID`).
- El id **siempre** vuelve en el header `X-Request-Id` de la respuesta.
- En los `5xx`, el cuerpo agrega `error.requestId`. En los `4xx` **no**: el cuerpo mantiene su forma
  habitual.

```json
{ "error": { "code": "INTERNAL_ERROR", "message": "Unexpected server error", "requestId": "3f2b..." } }
```

## Tabla de status y código

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | falta un campo o no cumple su regla; en el canje del QR de vinculación del adulto mayor, un token de vinculación malformado, vencido o invalidado (el mismo mensaje genérico en los tres casos); en el canje del QR personal de la red de cuidadores (T1/S3), un token malformado, vencido o invalidado — también el mismo mensaje genérico en los tres casos, indistinguible del QR de vinculación en forma, distinto en texto; en la aceptación de una invitación de otro familiar, un token que no tiene la forma de 43 caracteres base64url (HU-011) |
| `400` | `EMAIL_ALREADY_REGISTERED` | el correo ya tiene cuenta |
| `400` | `INVALID_JSON` | el cuerpo no es JSON válido (`entity.parse.failed`) |
| `400` | `SENIOR_ID_REQUIRED` | falta `seniorId` en la emisión del QR de vinculación o no tiene forma de id de Mongo (24 hex) |
| `401` | `UNAUTHORIZED` | falta o no sirve el token de sesión, o credenciales inválidas en el login (en el SOS cubre las tres rutas: activar, leer y atender, HU-024/HU-026) |
| `403` | `EMAIL_NOT_VERIFIED` | la cuenta existe pero no confirmó el correo |
| `403` | `FORBIDDEN` | el rol de la sesión no tiene permiso sobre la ruta (guard `requireRole`) |
| `403` | `NOT_TRUSTED_CAREGIVER` | decidir una actividad (HU-017): la sesión es de un familiar **vinculado** que no es el cuidador de confianza, es decir no tiene `role: 'OWNER'`. No es un `404` porque quien pide ya sabe que el perfil existe —está en su red de cuidadores y puede leerlo—; el `404` uniforme protege los perfiles ajenos, y el mensaje no nombra quién sí puede decidir. No se escribe nada. La confirmación del cumplimiento (HU-019) reusa **el mismo código** con un mensaje propio, porque el cliente muestra el error junto al control que se tocó . Desde T2/S8 el CUIDADOR ASIGNADO recibe también este `403` al decidir o confirmar (aprobar y confirmar son del familiar, S7), y por el mismo motivo no es un `404`: ya puede leer el perfil por su asignación |
| `403` | `SOS_SENIOR_ONLY` | activar una alerta SOS (HU-024, `POST /api/seniors/:id/sos`): la sesión es de un familiar **vinculado** al perfil —aunque sea el cuidador de confianza (`OWNER`)—. La presión sostenida es del adulto mayor con su propia sesión, y un cuidador no puede disparar una alarma en un teléfono ajeno. No es un `404` porque quien pide ya sabe que el perfil existe —está en su red de cuidadores y puede leer la alerta con el `GET`—, y el mensaje no nombra quién sí puede activar. No se escribe nada; la LECTURA del SOS no tiene este error: las tres relaciones leen |
| `403` | `LOCATION_SENIOR_ONLY` | el punto de seguimiento y el consentimiento de ubicación (HU-027: `POST /api/seniors/:id/location`, `POST`/`DELETE /api/seniors/:id/location-consent`): la sesión es de un familiar **vinculado** al perfil —aunque sea el cuidador de confianza—. El punto lo manda el teléfono del adulto mayor y el consentimiento es SUYO: la ubicación periódica no es un dato que un cuidador pueda escribir por él. Mismo criterio que `SOS_SENIOR_ONLY`: no es un `404` porque quien pide ya sabe que el perfil existe, el mensaje no nombra quién sí puede, y no se escribe nada |
| `403` | `LOCATION_CONSENT_REQUIRED` | enviar un punto de seguimiento sin consentimiento vigente (HU-027, `POST /api/seniors/:id/location`): el perfil no tiene un consentimiento de ubicación — nunca otorgado o revocado —. Respuesta ÚNICA para los dos estados (la Ley 1581 no admite conservar el dato sin la finalidad: sin consentimiento el punto no existe y no se escribe nada); el mismo `403` que la revocación reinstala al borrar los puntos |
| `404` | `NOT_FOUND` | ruta o recurso inexistente; en el canje del QR, un token bien formado que la base no conoce (*pairing token not found*); en el canje del QR personal de la red de cuidadores (T1/S3), un token bien formado que la base no conoce; en HU-011, una invitación inexistente, ya usada o ya revocada que se quiere revocar, y un `caregiverId` sin vínculo activo al asignar el cuidador principal; en HU-012, un `caregiverId` que nunca tuvo vínculo con ese perfil al desvincularlo; en la desvinculación de la red de cuidadores (T1/S9, `DELETE /api/network/caregivers/:caregiverId`), un `caregiverId` mal formado, que nunca estuvo en la lista de ese familiar, o que no está en la lista de quien pide — el `404` uniforme, byte a byte en los tres casos; en las asignaciones de T2 (`DELETE /api/seniors/:id/assignments/:caregiverId`, `PUT /api/seniors/:id/assignments/:caregiverId`), un par que nunca tuvo asignación, ya desasignado/desvinculado o un id mal formado — el mismo `404 NOT_FOUND` («El cuidador no está asignado a este perfil») byte a byte en todos los casos; en `POST /api/seniors/:id/assignments` (T2/S4), un cuidador que no está en la red T1 de quien asigna, un id mal formado o una cuenta que no existe — el mismo `404 NOT_FOUND` («El cuidador no está en tu red») byte a byte en los tres casos |
| `404` | `SENIOR_NOT_FOUND` | perfil inexistente, ajeno, mal formado o de otro rol: respuesta idéntica en los cuatro casos. El «Atendida» del SOS (HU-026) responde exactamente el mismo 404 uniforme — ajeno, inexistente, mal formado, o la sesión `SENIOR` de otro adulto —, y nada se escribe |
| `404` | `ACTIVITY_NOT_FOUND` | actividad inexistente, mal formada, de otro perfil o de un perfil al que la sesión no está vinculada: respuesta idéntica en los cuatro casos, y nunca distingue «no existe» de «no es tuya» (HU-015). El `DELETE` de una actividad (HU-016) reusa este mismo código para inexistente, mal formada y ajena, sin códigos nuevos y sin distinguir los casos. El `PUT …/approval` (HU-017) agrega un quinto caso con el mismo cuerpo: una ocurrencia **retirada** no se decide, porque aprobar no resucita nada. El `PUT`/`DELETE …/completion` (HU-019) hace lo mismo con la misma ocurrencia retirada: una marca de cumplimiento sobre algo que la API ya no muestra es el mismo `404`, byte a byte |
| `409` | `CONFLICT` | el estado actual impide la operación; en el canje del QR, el token ya fue canjeado o el perfil del token ya no es del mismo familiar (*pairing token already used*: la respuesta jamás confirma que el id exista); en el canje del QR personal de la red de cuidadores (T1/S3), un token ya canjeado o el perdedor de la carrera del reclamo atómico (*network token already used*) |
| `409` | `NETWORK_SELF_LINK` | canjear el QR personal de la red de cuidadores (T1/S3) con la sesión del PROPIO familiar: el canje es para un cuidador distinto. No quema el QR — otro cuidador puede canjearlo después — y el mensaje no delata nada que la sesión no sepa |
| `409` | `NETWORK_ALREADY_LINKED` | canjear el QR personal de la red de cuidadores (T1/S3) cuando el par cuidador↔familiar ya tiene un vínculo activo: no se crea un segundo vínculo y no se escribe nada. Tampoco quema el QR: el estado es persistente y reintentarlo da el mismo error. Con un vínculo desvinculado (S9) el canje vuelve a funcionar: la re-vinculación es un vínculo nuevo |
| `409` | `ASSIGNMENT_ALREADY_ACTIVE` | asignar (T2/S4, `POST /api/seniors/:id/assignments`) a un cuidador que ya tiene una asignación `ACTIVE` en ese perfil: no se escribe nada, la asignación es persistente y el reintento da el mismo error — el mismo criterio del `409 NETWORK_ALREADY_LINKED` de la red |
| `409` | `ACTIVITY_EDIT_CLOSED` | la edición de una actividad (HU-015) no tiene ninguna ocurrencia de hoy en adelante que actualizar: la serie entera es historia, o el `endsAt` / los días elegidos no alcanzan el día de hoy. No se escribe nada |
| `409` | `ACTIVITY_ALREADY_DECIDED` | decidir una actividad (HU-017): la ocurrencia ya está `APPROVED` o `REJECTED` con el **otro** signo. `PENDING_APPROVAL → APPROVED\|REJECTED` es la única transición, y reescribir `approvedBy` / `approvedAt` destruiría el registro de quién la dio y cuándo. No se escribe nada; el camino de vuelta a «por aprobar» es reasignar al cuidador de confianza, no un segundo `PUT`. Repetir el **mismo** signo no es este error: es un `200` idempotente |
| `409` | `ACTIVITY_NOT_APPROVED` | confirmar o deshacer el cumplimiento (HU-019) de una ocurrencia que no está `APPROVED`: `PENDING_APPROVAL` y `REJECTED` responden lo mismo y no se escribe nada. La rutina sólo sirve lo aprobado, así que el cliente no puede tocar lo que no vio, y confirmar lo rechazado contradiría la auditoría de la decisión. Lo que sí hace transitar `status` sigue siendo aprobar, no confirmar |
| `409` | `ACTIVITY_DAY_CLOSED` | confirmar o deshacer (HU-019) una ocurrencia que **no** es del día local de hoy, leído en el `timezone` que la ocurrencia guardó al crearse. El pasado es el historial que el retiro suave protege, y reescribirlo dejaría a HU-020 sin forma de clasificar lo viejo. No se escribe nada. La ventana de 10 s del «Deshacer» **no** es este error: es política del cliente y el servidor no la valida |
| `409` | `ACTIVITY_COMPLETION_CONFLICT` | la marca de cumplimiento (HU-019) cambió de signo **dos** veces entre la lectura y la escritura condicional del mismo pedido, así que la relectura vuelve a ver algo que escribir. Es el único desenlace que el contrato no enumera y no se adivina: se responde honesto y el cliente repite, porque confirmar y deshacer son idempotentes |
| `409` | `SENIOR_ALREADY_LINKED` | el perfil es anterior a HU-005 y no tiene `linkStatus` (estado desconocido: falla cerrado). **Un perfil ya vinculado NO da este error**: se le puede emitir un QR y el canje adopta el teléfono nuevo (`docs/pairing-api.md` § «La adopción del teléfono nuevo») |
| `409` | `CURRENT_OWNER` | desvincular al cuidador principal: el `OWNER` no se revoca —es lo que mantiene el perfil administrable—, así que la etiqueta se transfiere primero con `PUT /api/seniors/:id/primary-caregiver`; no se escribe nada (HU-012) |
| `409` | `INVITATION_NOT_USABLE` | la invitación de otro familiar está usada, vencida, revocada, no existe, o la sesión no es la persona invitada: mismo status, código y mensaje en los cinco casos (HU-011) |
| `413` | `PAYLOAD_TOO_LARGE` | el cuerpo supera los `100kb` (`entity.too.large`) |
| `429` | `TOO_MANY_REQUESTS` | se superó el límite de reenvíos de verificación (3 por hora), el límite de pedidos de recuperación de contraseña (3 por hora, HU-004), el límite de fallos de login por IP (`LOGIN_IP_MAX_ATTEMPTS` por ventana) o el límite de intentos del canje por IP (`REDEEM_IP_MAX_ATTEMPTS`, default 20, por ventana de `REDEEM_IP_WINDOW_MINUTES`, default 15; HU-009), o el límite de invitaciones de otro familiar por cuidador (`INVITE_THROTTLE_MAX`, default 10, por ventana de `INVITE_THROTTLE_WINDOW_MINUTES`, default 60) y por IP (`INVITE_IP_MAX_ATTEMPTS`, default 20, por `INVITE_IP_WINDOW_MINUTES`, default 15; HU-011) |
| `429` | `ACCOUNT_LOCKED` | la cuenta está bloqueada por intentos fallidos de login (5, 15 minutos) o el perfil del canje está bloqueado por intentos fallidos del QR (`REDEEM_MAX_ATTEMPTS`, default 5; `REDEEM_LOCKOUT_MINUTES`, default 15; HU-009). En los dos casos `details.retryAfterSeconds` trae los segundos restantes y el intento bloqueado no se cuenta |
| `400` | `WEAK_PASSWORD` | la contraseña no cumple la regla (mínimo 8 caracteres, con al menos una letra y un dígito) |
| `400` | `TERMS_NOT_ACCEPTED` | la bandera de consentimiento `acceptedTerms` falta o no es `true` (registro del familiar, canje del QR del adulto mayor y canje del QR personal de la red de cuidadores; Ley 1581) |
| `400` | `INVALID_EMAIL` | el correo no tiene formato válido (registro, reenvío de verificación, recuperación de contraseña o invitación de otro familiar, HU-011) |
| `400` | `INVALID_BODY` | falta un campo del cuerpo, no es texto o no es del tipo esperado (en el alta de seniors, `details.field` marca el campo); en la creación de una actividad (HU-013) es el cuerpo que no es un objeto y el que trae un campo que la ruta no define —`description`, `status`, `createdBy` se rechazan así en vez de ignorarse—, porque los campos que esa ruta sí define tienen su propio código (`title`, `localDateTime` y, desde HU-014, `repeat`). En la decisión de una actividad (HU-017) es el mismo caso: el único campo del contrato es `decision`, así que un `status` en el cuerpo se rechaza acá y no se toma como una petición de estado. En la confirmación del cumplimiento (HU-019) la ruta define **sólo** el `completedAt` opcional del toque offline (desde HU-029), que tiene su propio código (`INVALID_COMPLETED_AT`): un `status` u otro campo del cuerpo se rechaza acá con `details.field`, y un cuerpo vacío o `{}` es la norma — sin el campo, la marca la pone el servidor con su reloj. En la nota de bitácora (HU-021) ocurre lo mismo con **cualquier** campo fuera del contrato de esa ruta, que sólo define `content` y `date`: un `createdAt`, un `createdBy`, un `seniorId` o un `id` son los ejemplos del caso, y todos se rechazan con `details.field` (la hora y el autor los pone el servidor: silenciarlos haría creer que la nota quedó con los que mandó). En la alerta SOS (HU-024, `POST /api/seniors/:id/sos`) la ruta define `activatedAt` — con su propio código (`INVALID_ACTIVATED_AT`) — y, desde HU-027, el `location` opcional — con el suyo (`INVALID_LOCATION`) —: un `status`, un `reportedAt` o un `id` en el cuerpo se rechazan acá en vez de ignorarse — un `status` aceptado haría creer que la alerta quedó en el estado que el cuerpo mandó. En el punto de seguimiento (HU-027, `POST /api/seniors/:id/location`) el cuerpo ENTERO es el punto, así que lo que rompe la medición va con `INVALID_LOCATION`, y un campo que el contrato del punto no define — un `reportedAt`, un `id` — es este `400`. En el consentimiento de ubicación (HU-027, `POST /api/seniors/:id/location-consent`) la ruta no define NI UN campo — el momento del consentimiento lo fija el servidor con su reloj —, así que un `grantedAt` del cliente es este `400` con `details.field`. En el «Atendida» (HU-026, `POST /api/seniors/:id/sos/attend`) la ruta **no define ni un campo** — quién atiende lo pone la sesión y cuándo el reloj del servidor —, así que cualquier campo en el cuerpo (un `attendedAt` es el ejemplo del caso) se rechaza con `details.field` en vez de aceptarse, y el cuerpo vacío o ausente es la norma |
| `400` | `INVALID_NAME` | el nombre del perfil senior falta, no es texto o queda con menos de 3 caracteres tras normalizar (máximo 120) |
| `400` | `INVALID_TIMEZONE` | la zona horaria no es una zona IANA válida |
| `400` | `INVALID_BLOOD_TYPE` | el grupo sanguíneo no está en la enumeración cerrada (`A+ A- B+ B- AB+ AB- O+ O-`); si el campo falta o no es texto, la respuesta es `INVALID_BODY` con `details.field` |
| `400` | `INVALID_ALLERGIES` | las alergias tienen más de 20 ítems, o un ítem queda vacío o con más de 80 caracteres |
| `400` | `INVALID_CONDITIONS` | ídem para las condiciones |
| `400` | `INVALID_MEDICATIONS` | ídem para la medicación |
| `400` | `INVALID_EMERGENCY_CONTACT` | el contacto de emergencia necesita nombre de 3 a 120 caracteres y teléfono de 6 a 20 con `+`, dígitos, espacios o guiones |
| `400` | `INVALID_TITLE` | el título de la actividad falta, no es texto, queda vacío después de normalizar o supera los 60 caracteres contados en puntos de código; `details.field` marca `title` (HU-013) |
| `400` | `INVALID_SCHEDULED_AT` | la hora de la actividad falta, no es texto, no tiene la forma `YYYY-MM-DDTHH:mm`, la fecha no existe en el calendario o la hora de pared no existe en la zona del perfil (el hueco de un cambio de horario). Un `Z` o un offset explícito también son este error: la zona la pone el servidor con el `timezone` del perfil, no el cliente; `details.field` marca `localDateTime` (HU-013) |
| `400` | `INVALID_REPEAT` | la regla de repetición de una actividad (HU-014) no es válida: un `repeat` que no es un objeto, un `type` que no es `ONCE`, `DAILY` o `WEEKLY`, `WEEKLY` sin `daysOfWeek` o con un arreglo vacío, un día repetido, fuera del rango `1..7` (ISO-8601, `1` = lunes … `7` = domingo) o que no es entero, `DAILY` o `WEEKLY` sin exactamente uno de `endsAt` o `maxOccurrences`, `endsAt` que no tiene la forma `YYYY-MM-DD`, es anterior a la fecha local de la primera ocurrencia o queda a más de 3 660 días de calendario de ella, `maxOccurrences` fuera de `1..366`, `daysOfWeek` / `endsAt` / `maxOccurrences` acompañando a `ONCE` (no se ignoran), o una regla cuyos días elegidos caen todos en el hueco de un cambio de horario y no generan ninguna ocurrencia; `details.field` marca `repeat` |
| `400` | `INVALID_DECISION` | la decisión de una actividad (HU-017) falta, no es texto o no es `APPROVED` ni `REJECTED`: la enumeración es cerrada y no hay un tercer valor que signifique «deshacer» —el camino de vuelta a «por aprobar» es reasignar al cuidador de confianza—. `details.field` marca `decision`; un `status` en el cuerpo no es este error, es `INVALID_BODY` |
| `400` | `INVALID_DATE` | la fecha pedida para la rutina del día (HU-017) o para la lectura de omisiones (HU-020) no es un día de calendario `YYYY-MM-DD`: otra forma, una fecha que no existe (`2026-02-30`), un valor vacío o un parámetro repetido. Se juzga antes de resolver la autoridad, así que un pedido mal formado no consulta la colección ni el vínculo. Desde HU-021 la misma validación y el mismo código aplican a la `date` **del cuerpo** de la nota de bitácora (`POST /api/seniors/:id/logbook`), y desde HU-022 a la `date` **de la query** de las dos lecturas (`GET …/logbook`, `GET …/progress`), las tres también antes de la autoridad —la `date` ausente no es este error: es el hoy del perfil—; `details.field` marca `date` |
| `400` | `INVALID_PERIOD` | el alcance del avance de la bitácora (HU-022, `GET /api/seniors/:id/progress`) no es `day`, `week` ni `month`: otro texto, un valor vacío o un parámetro repetido. La enumeración es cerrada y el default —`day`— es sólo del campo ausente, no de un valor roto que se adivine. Se juzga antes de la autoridad, con la misma regla del `INVALID_DATE`: un pedido mal formado no consulta la agenda ni la relación. `details.field` marca `period` |
| `400` | `INVALID_NOTE` | el contenido de la nota de bitácora (HU-021) falta, no es texto, queda vacío después de normalizar o supera los 1000 caracteres contados en puntos de código. Es un solo código para el vacío y el pasado el límite: para el cliente el problema es el mismo campo. `details.field` marca `content` |
| `400` | `INVALID_ACTIVATED_AT` | la hora de activación del SOS (HU-024, `POST /api/seniors/:id/sos`) no es plausible: no es texto, no tiene la forma de un instante ISO-8601 con zona (`Z` u offset explícito), la fecha o la hora no existen en el calendario, o cae fuera de la ventana — no más de 60 segundos en el futuro ni más de 24 horas en el pasado respecto del reloj del servidor, con los dos bordes inclusivos —. Es un solo código para la forma rota y la ventana rota, porque para el cliente el problema es el mismo campo. La forma se juzga antes de la autoridad y la ventana contra el reloj leído una sola vez por pedido; la hora **ausente** no es este error: el servidor usa su reloj. `details.field` marca `activatedAt` |
| `400` | `INVALID_COMPLETED_AT` | el `completedAt` OPCIONAL del toque offline (HU-029, `PUT /api/seniors/:id/activities/:activityId/completion`) no valida: no es texto, no tiene la forma de un instante ISO-8601 con zona, la fecha o la hora no existen en el calendario, o cae fuera de la ventana — no más de 60 segundos en el futuro ni más de 24 horas en el pasado respecto del reloj del servidor, bordes inclusivos —. Es la segunda excepción declarada del repo y usa la MISMA regla y el MISMO validador compartido (`isActivationInstant`) que `INVALID_ACTIVATED_AT`, con un solo código para forma y ventana. La forma se juzga antes de la autoridad — un perfil ajeno responde este `400`, no el `404` — y la ventana contra el reloj leído una sola vez por pedido. El campo **ausente** no es este error: la ruta vuelve al comportamiento de HU-019 y la marca la pone el servidor. `details.field` marca `completedAt` |
| `400` | `INVALID_LOCATION` | una coordenada GPS de la HU-027 no valida. Es el validador ÚNICO del repo (`parseGeoPoint`, `backend/src/shared/domain/geoPoint.ts`) con un solo código y el mismo `details.field: "location"` en los dos usos. En la alerta SOS (`POST /api/seniors/:id/sos`, S1): el `location` OPCIONAL no es un objeto o es un arreglo, trae un campo que el contrato de `location` no define, tiene `lat`/`lng` fuera de `[-90, 90]` / `[-180, 180]` o no finitos, una `accuracy` fuera de `0..10000` metros, o un `capturedAt` sin zona, inexistente en el calendario o fuera de su ventana — no más de 60 s al futuro ni más de 24 h al pasado, bordes inclusivos —. Tiene código PROPIO y no es `INVALID_BODY`: una forma rota de las coordenadas no es un campo que la ruta ignore. En el punto de seguimiento (`POST /api/seniors/:id/location`, S3, HU-027): el MISMO validador con la ventana de la RETENCIÓN — 30 días al pasado, de modo que un punto que la ventana acepta siempre sobrevive su primer corte de purga — y `capturedAt` obligatorio: su ausencia es el mismo código. Ver `docs/location-api.md` |
| `400` | `INVALID_TOKEN` | el enlace de verificación de correo o de restablecimiento de contraseña no sirve: vencido, ya usado, inexistente o malformado (respuesta idéntica en los cuatro casos, sin `details`) |
| `500` | `INTERNAL_ERROR` | error inesperado, o error de Mongoose o del driver sin traducción |
| `503` | `DATABASE_NOT_READY` | la base no acepta escrituras: replica set sin iniciar (las transacciones de Mongoose necesitan un replica set; `rs0` es solo el nombre que fija este compose) |
| `503` | `DATABASE_UNAVAILABLE` | el driver no pudo contactar la base |
| `503` | `PAIRING_QR_UNAVAILABLE` | no se pudo codificar la imagen del QR de vinculación: no se creó ninguna credencial y el QR anterior sigue vigente |
| `503` | `NETWORK_QR_UNAVAILABLE` | no se pudo codificar la imagen del QR personal de la red de cuidadores (T1/S3): no se creó ninguna credencial, no se invalidó ningún token y el QR anterior sigue vigente |

Un JSON inválido y un cuerpo demasiado grande se traducen a `400`/`413` antes de caer en el `500`
enmascarado. Las fallas de Mongoose o del driver que no están en la tabla se responden como `500 INTERNAL_ERROR`.

El canal en tiempo real de la alerta SOS (HU-026) no introduce ningún código HTTP: su handshake usa
la misma regla de sesión del guard HTTP, y una conexión sin sesión válida se rechaza con
`Error('UNAUTHORIZED')`. Ese rechazo no es una respuesta HTTP — no hay socket que ofrecer —, vive
sólo en el transporte.

## Advertencias: no son errores

Un `201` de las rutas de actividades puede traer `warnings`, un arreglo que habla del **pedido** y no
del recurso. No es un status: una advertencia nunca cambia el `201` ni el estado del recurso, así que
no vive en la tabla de arriba. `warnings` está **siempre** presente —nunca ausente, nunca `null`, `[]`
cuando no hay nada que avisar— y el contrato de cada código está en `docs/activities-api.md`.

| `code` | Cuándo | HU |
| --- | --- | --- |
| `SCHEDULED_IN_PAST` | el instante agendado es estrictamente anterior al reloj del servidor: la actividad se crea igual | HU-013 |
| `OCCURRENCE_SKIPPED` | una ocurrencia de la serie cae en una hora de pared que **no existe** en el `timezone` del perfil (el hueco de un cambio de horario): esa ocurrencia se omite y el resto de la serie se crea igual. La primera ocurrencia no se omite nunca; si su hora no existe, es `INVALID_SCHEDULED_AT` | HU-014 |

Editar una actividad (HU-015) no agrega advertencias propias: reusa las dos de arriba sobre el
resultado de la edición, y su frontera de día —lo anterior a hoy es historia y no se toca— no se avisa
porque es el contrato, no una anomalía.

Retirar una actividad (HU-016) tampoco: responde `204` sin cuerpo y sin `warnings`. Acá el cuerpo
vacío es el contrato, no una advertencia omitida.

Decidir una actividad y leer la rutina (HU-017) no agregan advertencias propias: la decisión responde
`200` con `{ activity }` y la rutina `200` con `{ date, activities }`, ninguno de los dos con el
arreglo. La advertencia de fecha pasada es un dato del **alta** y de la **edición**; que a una
ocurrencia ya agendada se le pase la hora no se avisa de nuevo desde la rutina.

## Lo que nunca llega al cliente

El cliente **no** recibe stack, rutas de archivo, query, ni mensajes internos de Mongoose o del driver.
Un error no operativo se enmascara como `500 INTERNAL_ERROR` con el mensaje genérico
`Unexpected server error`.

Del lado servidor se loguea, **solo para los `5xx`**:

```js
logger.error('[error]', {
  requestId, method, url, status, code, durationMs,
  error // el error completo, con stack
})
```

Los `4xx` operativos no se loguean como error.

## Caídas del proceso

`unhandledRejection` y `uncaughtException` se manejan igual:

1. Se loguea el nombre, el mensaje y el stack del error.
2. Se ejecuta el mismo apagado ordenado que con `SIGINT`/`SIGTERM`: cerrar Socket.IO, cerrar el
   servidor HTTP y desconectar Mongoose.
3. El proceso sale con código `1`.
4. Un watchdog de `5s` fuerza la salida con `1` si el apagado no termina; una segunda caída durante
   el apagado también sale de inmediato con `1`.

Así el proceso no queda vivo en un estado indeterminado y la caída deja rastro.

## Cómo lo usa quien opera

1. La persona usuaria reporta el incidente con el `error.requestId` que vio en pantalla.
2. Se busca ese id en los logs del backend:

```bash
docker compose logs backend | grep <id>
```

La línea `[error]` trae método, ruta, status, código, duración y el error completo con stack, que es
lo que permite ubicar la causa sin adivinar.
