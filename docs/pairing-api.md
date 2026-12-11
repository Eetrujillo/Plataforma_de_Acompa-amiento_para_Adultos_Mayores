# Pairing API — contrato del QR de vinculación

Cómo el familiar emite el QR de un perfil y cómo el teléfono del adulto mayor lo canjea (HU-008 a HU-010,
rework QR-only de L9). **No existe un código legible por una persona**: la credencial es un token
opaco de 32 bytes en base64url (43 caracteres) que viaja únicamente dentro del QR. No se muestra en
pantalla, no se dicta, no se tipea. Este contrato es seguridad, no comodidad.

## POST /api/pairing/qr — HU-008 (emisión) y HU-010 (regeneración)

Requiere sesión de un usuario con rol `CAREGIVER`. Desde la revinculación del teléfono (HU-010/S1)
**el perfil no tiene que estar pendiente**: emitir sobre un perfil vinculado es el camino del adulto
mayor que extravía o cambia de teléfono — el familiar pide el QR nuevo y el teléfono viejo sigue
funcionando hasta que el nuevo canjea (ver «La adopción del teléfono nuevo» abajo).

```http
POST /api/pairing/qr
{ "seniorId": "507f1f77bcf86cd799439011" }
```

```http
201 Created

{
  "expiresAt": "2026-11-06T23:10:00.000Z",
  "seniorId": "507f1f77bcf86cd799439011",
  "qrCodeDataUrl": "data:image/png;base64,..."
}
```

El token **no viaja en la respuesta**: la única copia en claro está dentro de `qrCodeDataUrl`. El
payload del QR es un sobre con el token, sin URL y sin datos del adulto mayor:

```json
{ "type": "senior-pairing", "token": "«43 caracteres base64url»" }
```

| `error.code` | Status | Cuándo |
| --- | --- | --- |
| `SENIOR_ID_REQUIRED` | 400 | Falta `seniorId` o no tiene forma de id de Mongo (24 hex). |
| `SENIOR_NOT_FOUND` | 404 | El perfil no existe, es de otro familiar o es una cuenta `CAREGIVER`. |
| `SENIOR_ALREADY_LINKED` | 409 | El perfil es anterior a HU-005 y no guarda `linkStatus`: es un estado desconocido y no se emite una credencial sobre él. Un perfil `LINKED` emite normalmente (S1). |
| `PAIRING_QR_UNAVAILABLE` | 503 | No se pudo codificar la imagen del QR. |

`PAIRING_QR_UNAVAILABLE` significa que **no hay credencial**: el pedido se arma completo (token y
imagen) antes de tocar la base, así que no se invalidó ningún token vigente y se puede reintentar.
La emisión no devuelve un `201` con `qrCodeDataUrl: null`: sin imagen no hay nada que mostrar.

La respuesta de emisión lleva `Cache-Control: no-store`: el QR es una credencial viva y no se cachea
en intermediarios ni en disco.

## Vigencia

24 horas por defecto (`PAIRING_TTL_MINUTES`, default `1440`, la constante
`PAIRING_TOKEN_TTL_MINUTES` de `domain/pairingToken.ts`). Se calcula al emitir y se devuelve en
`expiresAt`: el cliente muestra esa fecha, no un número escrito a mano.

## Invalidación de tokens previos

Al emitir para un perfil, **todos** los tokens anteriores no usados de ese perfil quedan marcados
con `invalidatedAt` **antes** de crear el nuevo. Consecuencias deliberadas:

- Un token reemplazado no se puede canjear y responde igual que uno vencido: quien tiene el QR no
  puede deducir si venció o si alguien pidió otro.
- `usedAt` significa "canjeado"; `invalidatedAt`, "reemplazado". Son hechos distintos y se guardan
  distinto.
- Si la creación del token nuevo falla, el anterior ya quedó inválido (falla cerrado): el familiar
  pide otro, nadie queda con un QR viejo vivo.
- Un fallo **del codificador** ocurre antes de la invalidación (ver `PAIRING_QR_UNAVAILABLE`).

Nota sobre la concurrencia: dos emisiones simultáneas para el mismo perfil pueden dejar dos tokens
vivos, porque `invalidar → crear` son dos escrituras y no hay transacción. El caso lo cierra el
canje de HU-009: sólo uno de los dos puede canjear — el reclamo es de un solo uso y condicional —,
así que en cuanto se canjea el primero, el segundo QR simplemente deja de servir (y si el perfil
estaba `LINKED`, la adopción de abajo es quien decide). Endurecerlo sería una escritura condicional
única, anotada como posible para HU-009.

## POST /api/pairing/redeem — HU-009 (público)

El teléfono del adulto mayor no tiene sesión todavía: el token del QR es la credencial.

```http
POST /api/pairing/redeem
{ "token": "«43 caracteres base64url»", "acceptedTerms": true }
```

```http
201 Created

{
  "token": "<jwt>",
  "senior": { "id": "...", "email": "senior+...@seniors.local", "fullName": "Rosa Pérez",
              "role": "SENIOR", "phone": null, "caregiverId": "...", "emailVerified": true,
              "createdAt": "...", "linkStatus": "LINKED", "timezone": "America/Bogota" }
}
```

El cuerpo lleva `token` más `acceptedTerms: true` — la bandera de consentimiento (Ley 1581): sin
ella el canje responde `400 TERMS_NOT_ACCEPTED` antes de mirar la base (§4 de la skill `ley-1581`).
El resto del cuerpo no importa para la ficha: el canje **no acepta datos de la ficha**
(`fullName`, `phone`) ni campos de evidencia (`acceptedTermsAt`, `termsVersion`, `ipAddress`). El
perfil ya existe y lo administra el familiar, así que canjear un QR nunca edita ni crea un senior;
y la evidencia la arma el servidor con el reloj, `TERMS_VERSION` y la IP del pedido — el cliente
no la inventa.

El objeto `senior` conserva los campos que la app publicada ya consume (`toPublicUser`) y suma
`linkStatus` y `timezone`. No pierde campos: se agregó, no se reemplazó.

| `error.code` | Status | Cuándo |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Token con forma inválida, vencido o invalidado. Mismo mensaje genérico en los tres casos. |
| `NOT_FOUND` | 404 | El token está bien formado pero la base no lo conoce. |
| `CONFLICT` | 409 | Ya fue canjeado, o el perfil del token ya no es del mismo familiar. |
| `SENIOR_ALREADY_LINKED` | 409 | El token ya se canjeó y el reintento llegó fuera de la ventana de recuperación (ver «Reintento del canje tras una respuesta perdida» abajo). |
| `TOO_MANY_REQUESTS` | 429 | Se superó el límite de intentos del canje por IP (`REDEEM_IP_MAX_ATTEMPTS`, default 20, por ventana móvil de `REDEEM_IP_WINDOW_MINUTES`, default 15). También cuentan los intentos con token desconocido; el intento bloqueado no se cuenta. El límite es por proceso: con más de una réplica del backend es N por ventana por réplica. |
| `ACCOUNT_LOCKED` | 429 | Cinco fallos consecutivos del canje sobre el mismo perfil lo bloquean `REDEEM_LOCKOUT_MINUTES` (default 15 minutos). `details.retryAfterSeconds` trae los segundos restantes, y el intento que dispara el bloqueo ya responde 429. El intento bloqueado no se cuenta. |

Los mensajes del canje viven en `backend/src/modules/pairing/application/pairingMessages.ts`, el
mismo módulo que concentra los de la emisión. Están en inglés porque los consume la app móvil y no
se muestran en el panel del cuidador: `pairing token is invalid or expired`,
`pairing token not found`, `pairing token already used`. `SENIOR_ALREADY_LINKED` sí está en
español porque también lo muestra el panel.

## Canje de un solo uso (atómico)

El reclamo es una escritura condicional: `usedAt: null`, `invalidatedAt: null` y vigente, en una
sola operación. Solo el pedido que gana la carrera sigue; el otro recibe el mismo 409 genérico. Sin
esto, dos pedidos simultáneos con el mismo QR vinculaban dos veces (el mismo defecto que HU-004
corrigió para el token de reseteo).

Antes de reclamar, el canje valida que el perfil siga existiendo y que **siga siendo del dueño del
token**. Un perfil ajeno responde igual que un token consumido, para no confirmar que el id existe.
Si la escritura del perfil falla **después** del reclamo, el token ya quedó quemado (falla cerrado) y
el familiar genera otro.

La transición `PENDING → LINKED` y la evidencia del consentimiento viajan en la MISMA escritura
condicional: `acceptedTermsAt` (reloj del servidor), `termsVersion` (`TERMS_VERSION`, default
`1.0`) y `ipAddress` (la IP del pedido, sólo cuando es una IP válida — `evidenceIp`). O el perfil
queda vinculado con evidencia, o no queda nada. Quién escribe `LINKED` vive en los detalles de
`docs/seniors-api.md`.

## La adopción del teléfono nuevo (revinculación)

Un perfil `LINKED` no bloquea el canje: si el token del QR sigue vigente y sin usar, el canje sobre
un perfil vinculado **adopta el teléfono nuevo** en la misma escritura condicional del slice:

- `sessionVersion` del adulto mayor sube exactamente uno: el JWT que el teléfono viejo obtuvo en su
  canje deja de valer EN ESE ACTO (el guard compara el claim `sv` contra `sessionVersion`, la misma
  maquinaria de `DELETE /api/seniors/:id/device` y de HU-004). **El teléfono viejo muere cuando el
  nuevo canjea, no antes**: emitir el QR y arrepentirse no toca el dispositivo ni la sesión, y el
  adulto mayor nunca queda sin teléfono por una emisión que nadie usó.
- `linkStatus` queda en `LINKED`: el vínculo no se desarma ni se vuelve a crear.
- La respuesta es la misma de un canje normal (`201` con `token` + `senior`), con el JWT nuevo
  llevando el `sv` subido.
- El token se quema como en cualquier canje (un solo uso) y el consentimiento de la Ley 1581 no se
  re-escribe: la evidencia del vínculo previo queda intacta.

Si el familiar ya desvinculó a mano (`DELETE /api/seniors/:id/device`) entre la lectura y la
escritura del canje, la adopción no matchea: el token ya quedó quemado (falla cerrado) y el familiar
emite otro QR sobre el `PENDING` que quedó.

El `409 SENIOR_ALREADY_LINKED` del canje queda sólo para el reintento de un token YA canjeado que
llega fuera de la ventana de recuperación (ver abajo): su mensaje no cambió.

## Reintento del canje tras una respuesta perdida (REDEEM_RECOVERY_MINUTES)

Si la respuesta `201` nunca llegó al teléfono —conexión caída, app cerrada—, el reintento con el
MISMO token vuelve a responder `201` con una sesión nueva de `SENIOR` mientras el perfil esté
`LINKED`, siga del mismo familiar y el reintento llegue dentro de `REDEEM_RECOVERY_MINUTES`
(default 15) desde `usedAt`. Es el replay de la recuperación (D15.3): no crea vínculo, no escribe
evidencia, no toca contadores — el token ya estaba quemado y así queda, y el reintento pasa por
el mismo límite por IP y el mismo bloqueo por perfil (un perfil bloqueado responde `429` aunque el
token sea recuperable); fuera de la ventana recibe el `409` de siempre.

## El consentimiento de ubicación que el adulto mayor ve al vincular

El texto que la app del adulto mayor muestra al canjear el QR de vinculación (HU-009) informa el
uso de la ubicación y — por orden de la Ley 1581 (skill `ley-1581`) — el **mismo plazo de retención
que aplica el código**: los puntos de seguimiento se guardan **30 días** desde su captura y después
se purgan (el job de `docs/location-api.md`); la ubicación adjunta a una alerta SOS **no** es un
punto de seguimiento: se conserva mientras exista la alerta y se borra con ella. El número de los
días vive en UNA sola constante del backend (`LOCATION_RETENTION_DAYS`) y un pin
(`backend/tests/locationRetentionDoc.test.ts`) lee los dos documentos y compara lo que este texto
dice con esa constante: si el plazo cambia en el código y no acá, la
prueba falla.

El adulto mayor NO escribe credenciales y no otorga el consentimiento de ubicación en el canje: se
otorga desde su app con su propia sesión (`POST /api/seniors/:id/location-consent`, HU-027) y se
puede revocar en cualquier momento, borrándose los puntos del titular sin que se pierdan las
actividades. Lo que el canje sí registra es el consentimiento general de términos con su evidencia
(`acceptedTermsAt`, `termsVersion`, `ipAddress`).

## Límite de intentos del canje

Con un token de 32 bytes el espacio de búsqueda deja de ser el problema —el viejo código de 6
dígitos tenía 10^6 combinaciones y ya no existe—, así que el límite queda como defensa en
profundidad:

- **Por perfil (bloqueo persistido):** 5 fallos consecutivos bloquean los canjes de ese perfil.
  Umbral `REDEEM_MAX_ATTEMPTS` (default 5) y ventana `REDEEM_LOCKOUT_MINUTES` (default 15). El
  contador y la fecha viven en el propio documento del adulto mayor (`redeemFailedAttempts` /
  `redeemLockedUntil`), contados por el adaptador en una escritura atómica con la misma forma del
  bloqueo de login. Un canje exitoso limpia la racha, y un bloqueo ya vencido la reinicia.
- **Por IP (en memoria, por proceso):** `REDEEM_IP_MAX_ATTEMPTS` (default 20) intentos fallidos
  por ventana móvil de `REDEEM_IP_WINDOW_MINUTES` (default 15). Cuenta también los intentos con
  token desconocido, para que el endpoint no sea un oráculo de qué QR existe. La ventana es móvil
  con reloj inyectado y el intento bloqueado no se registra. El almacenamiento es del proceso:
  con más de una réplica del backend el límite real es N por ventana por réplica.
- Los bloqueos no extienden la ventana (contar los rechazos la haría eterna) y un intento
  bloqueado nunca quema un QR todavía usable.

## GET /api/seniors — HU-005

Requiere sesión de `CAREGIVER`. Devuelve sólo los perfiles del familiar con un vínculo `ACTIVE`
(los `PENDING` y los `LINKED` incluidos), con `{ "seniors": [ ... ] }`. El contrato completo está en
`docs/seniors-api.md`: el listado ya existía y esta HU no lo cambia. La ruta vive bajo
`/api/seniors`, no bajo `/api/pairing`.

## Lo que este contrato NO cubre todavía

- Escaneo del QR en el teléfono del adulto mayor: HU-009. La pantalla de escaneo, la validación
  local del sobre, el consentimiento en pantalla y el guardado cifrado del token de dispositivo
  (MMKV) son de la app; el endpoint de canje ya existe y el contrato es el de arriba.
- Desvinculación del dispositivo (HU-012): estos QR **sólo vinculan**. Desvincular es
  `DELETE /api/seniors/:id/device`, documentado en `docs/seniors-api.md` porque el perfil es el
  recurso. Ese pedido sube `sessionVersion` del adulto mayor —el JWT que devolvió el canje deja de
  valer— y devuelve `linkStatus` a `PENDING`. Y desde la revinculación (S1) desvincular a mano ya no
  es el único camino: el familiar puede emitir un QR sobre un perfil vinculado y el canje del nuevo
  adopta el dispositivo, matando el teléfono viejo en ese acto (ver «La adopción del teléfono
  nuevo» arriba). La desvinculación a mano queda para retirar el teléfono **sin** vinculador nuevo.
- El modal de confirmación y el aviso en pantalla al detectar la desvinculación son del cliente
  (HU-012). El servidor garantiza la mitad que le toca: el token viejo ya no sirve. La respuesta que
  recibe el teléfono es el `401 UNAUTHORIZED` genérico de siempre, a propósito: no hay un código que
  distinga «me desvincularon» de «mi sesión venció».

## El QR personal del familiar (red de cuidadores) — T1/S3 del rol cuidador

Además del QR de vinculación del adulto mayor (arriba), el familiar tiene un **QR personal** para su
«Lista de Cuidadores Vinculados». Es OTRA credencial y OTRA colección (`network_tokens`): **nunca reusa
el token ni el QR del adulto mayor** (`L11` del backlog), y el sobre del QR es de otro tipo
(`caregiver-network`, no `senior-pairing`) para que la app pueda rechazar un QR ajeno antes de usar el
valor. Las reglas del token son las de la skill `pairing-generator`: 32 bytes base64url (43
 caracteres), sólo `sha256` en la base, vigencia de 24 horas y una sola copia en claro — dentro de la
imagen. Estar en la lista NO da acceso a ningún adulto mayor (S8): eso llega con la asignación (T2).

Contrato (rutas bajo `/api/network`, todas con sesión + rol `CAREGIVER`):

```http
POST /api/network/qr            # emitir y REgenerar: el MISMO POST
GET  /api/network/caregivers    # la lista del familiar
GET  /api/network/familiars     # la lista del cuidador
DELETE /api/network/caregivers/:caregiverId   # desvincular (S9)
POST /api/network/redeem        # el cuidador canjea el QR con su sesión
```

La emisión responde `201` con `{ familiarId, expiresAt, qrCodeDataUrl }` y `Cache-Control: no-store`;
el token NO viaja en la respuesta. Emitir de nuevo invalida los QR previos no usados de la cuenta:
un solo QR vigente por familiar. Un fallo del codificador responde `503 NETWORK_QR_UNAVAILABLE` y no
toca nada — se puede reintentar.

El canje lleva `{ token, acceptedTerms: true }` — sin la bandera es `400 TERMS_NOT_ACCEPTED` (Ley
1581) y el QR no se quema — y responde `201` con `{ familiar: { id, fullName, linkedAt } }`. El
cuidador es SIEMPRE el de la sesión: un `caregiverId` en el cuerpo se ignora. La emisión no acepta
NINGÚN campo del cuerpo: un `seniorId` que llegue se ignora, porque el QR es de la CUENTA del
familiar, no de un perfil.

| `error.code` | Status | Cuándo |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Token malformado, vencido o invalidado (reemplazado): el mismo mensaje genérico en los tres casos. |
| `TERMS_NOT_ACCEPTED` | 400 | Falta `acceptedTerms: true`; el QR no se quema. |
| `NOT_FOUND` | 404 | Token bien formado que la base no conoce (*network token not found*). |
| `CONFLICT` | 409 | Token ya canjeado, o el perdedor de la carrera del reclamo atómico (*network token already used*). |
| `NETWORK_SELF_LINK` | 409 | El propio familiar escanea su QR: no quema el QR. |
| `NETWORK_ALREADY_LINKED` | 409 | El par ya tiene un vínculo activo: no se escribe nada y no quema el QR. |
| `NETWORK_QR_UNAVAILABLE` | 503 | No se pudo codificar la imagen: no hay credencial nueva y nada se invalidó. |

El reclamo del canje es una escritura condicional de un solo uso (misma forma que el canje del
adulto mayor): `usedAt: null`, `invalidatedAt: null` y vigente en el mismo filtro. El `usedAt`
(«canjeado») manda sobre los otros dos: el vencido y el reemplazado comparten el mismo `400`
genérico y el cliente no distingue cuál de los dos fue. Los 409 propios (`NETWORK_SELF_LINK`,
`NETWORK_ALREADY_LINKED`) se deciden ANTES del reclamo y no queman el QR: son estados persistentes.
Si la escritura del vínculo falla después del reclamo, el token ya quedó quemado (falla cerrado).

Desvincular es desactivar, nunca borrar: el documento queda `REMOVED` con su historia. Reintentar
sobre lo ya desvinculado es otro `204` sin efectos nuevos; un `caregiverId` mal formado, que nunca
estuvo en esa lista o que no está en la lista de quien pide, es el mismo `404 NOT_FOUND` uniforme.
Con un vínculo desvinculado el canje vuelve a funcionar: la re-vinculación crea un vínculo nuevo.

**Gancho T2 (S5), CONECTADO:** al desvincular, las asignaciones cuidador×adulto mayor de ese cuidador
con los perfiles de este familiar caen en el mismo acto (las `APPROVED` se mantienen; las
`PENDING_APPROVAL` del saliente pasan a decisión del familiar). La transición vive en el slice
network con el puerto que implementan las actividades; el contrato de las asignaciones está en
`docs/seniors-api.md` § Asignaciones de cuidadores.

Ver también `.agents/skills/project/pairing-generator/SKILL.md` (reglas del token) y
`.agents/skills/project/qr-adapter/SKILL.md` (payload y presentación del QR).

## El Espacio Cuidador: asignaciones de cuidadores (rol Cuidador T2)

El familiar gestiona las asignaciones por perfil como sub-recurso del PERFIL
(`docs/seniors-api.md` § Asignaciones de cuidadores, donde vive el contrato completo: alta,
desasignación con la transición S5, interruptor de confianza y errores). Del lado del CUIDADOR,
la lectura propia es:

- **`GET /api/network/assignments`** (200, requiere sesión `CAREGIVER`): los perfiles que otro
  familiar le asignó a ese cuidador — su Espacio Cuidador. Cuerpo:
  `{ "assignments": [{ "seniorId", "fullName", "trusted", "assignedAt" }] }`, en orden de
  asignación. Sin asignaciones responde `200 { "assignments": [] }`. No expone perfiles de los
  que el cuidador no fue asignado: la autoridad fina sigue por RELACIÓN en los casos de uso del
  slice de seniors (404 uniforme), no por esta lista.

Estar en la lista de cuidadores de un familiar NO da acceso a ningún adulto mayor: la asignación
explícita es la única puerta (S3/S4).
