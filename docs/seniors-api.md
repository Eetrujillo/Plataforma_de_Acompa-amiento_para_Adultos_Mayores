# Seniors API — contrato del módulo seniors

Perfil del adulto mayor creado por el familiar que lo administra (HU-005/HU-007). El senior es
un `User` con `role: SENIOR`; no tiene correo propio ni contraseña y **no hay PIN**: se vincula
escaneando el QR que genera su familiar (HU-009). La propiedad del perfil no vive en el
documento: vive en la colección `seniorlinks` (ver «Propiedad por vínculos»).

Todas las rutas exigen `Authorization: Bearer <jwt>` de una sesión `CAREGIVER`, salvo
`GET /api/seniors/:id/medical`, que desde R3 también admite la sesión del propio adulto mayor
(ver esa sección). Sin token: `401 UNAUTHORIZED`. Con sesión de un rol que la ruta no admite:
`403 FORBIDDEN`. El guard de rol es `requireRole('CAREGIVER')` —o `requireAnyRole([...])` en la
excepción de arriba— (`backend/src/shared/middlewares/requireRole.ts`) y va siempre después del
guard de sesión.

## Propiedad por vínculos

El perfil ya no lleva `caregiverId`: la propiedad es un registro de la colección `seniorlinks`
(`backend/src/shared/models/SeniorLink.ts`, índice único compuesto `(seniorId, caregiverId)`).

| Campo | Significado |
| --- | --- |
| `seniorId` | id del adulto mayor. |
| `caregiverId` | id del familiar vinculado. |
| `role` | `OWNER` (cuidador principal) o `FAMILY` (el resto). Informativo: **no** cambia permisos. El alta crea el `OWNER` y HU-011 puede reasignarlo entre los vinculados: nadie queda en solo lectura. |
| `status` | `ACTIVE` o `REVOKED`. Solo un vínculo activo autoriza; revocar desactiva, nunca borra. |
| `invitedBy` | quién agregó el vínculo: `null` en el `OWNER` del alta, y el familiar que invitó cuando el vínculo nace de una invitación (HU-011). |
| `createdAt` | fecha del vínculo, que es también la fecha de la incorporación. |

Consecuencias:

- Un adulto mayor admite N familiares `ACTIVE` simultáneos, con permisos equivalentes: ninguno
  queda en solo lectura.
- Agregar un familiar no toca los vínculos existentes: entra como `FAMILY`, no revoca a nadie y
  nunca se duplica (el índice único lo impide; la escritura es idempotente).
- Un vínculo `REVOKED`, como un vínculo inexistente, no autoriza: la respuesta es `404`.

## POST /api/seniors — HU-007

```http
POST /api/seniors
Content-Type: application/json

{ "fullName": "Rosa Pérez", "timezone": "America/Bogota",
  "bloodType": "O+", "allergies": ["penicilina"], "conditions": ["hipertensión"],
  "medications": ["losartán"],
  "emergencyContact": { "fullName": "Ana Pérez", "phone": "+573001234567" } }
```

`timezone` es opcional: si falta, viene vacía, solo con espacios o `null`, se guarda `America/Bogota`.

```http
201 Created

{
  "id": "507f1f77bcf86cd799439011",
  "fullName": "Rosa Pérez",
  "timezone": "America/Bogota",
  "linkStatus": "PENDING",
  "createdAt": "2026-11-05T20:41:00.000Z"
}
```

La respuesta del alta es exactamente la proyección pública: sin ficha médica, sin correo
sintético y sin consentimiento.

Notas del alta:

- El `caregiverId` **nunca** viaja en el cuerpo: lo pone el servidor desde la sesión. Un cliente
  no puede crear un perfil bajo otra cuenta.
- El orden de escritura es perfil y después el vínculo `OWNER` de quien lo pidió, **sin
  transacción**. Si el vínculo no se puede escribir, la respuesta es `500` y el perfil queda sin
  vínculo: nadie lo puede listar, abrir ni reclamar (falla cerrado), y el alta se reintenta entera.
- El perfil nace `PENDING`, con `acceptedTermsAt` y `termsVersion` en `null`: el consentimiento lo
  da el titular en HU-009, no el familiar que lo administra.
- El perfil lleva un correo sintético único `senior+<uuid12>@seniors.local` y `passwordHash` nulo.

Errores (todos `400`, con `error.code` para que la pantalla marque el campo):

| `error.code` | Cuándo |
| --- | --- |
| `INVALID_NAME` | El nombre falta, no es texto o queda con menos de 3 caracteres después de normalizar (máximo 120). |
| `INVALID_TIMEZONE` | La zona no es una zona IANA válida. No se cae a Bogotá en silencio; si falta, viene vacía o solo con espacios, sí se guarda `America/Bogota`. |
| `INVALID_BLOOD_TYPE` | El grupo sanguíneo no está en la enumeración cerrada `A+ A- B+ B- AB+ AB- O+ O-` (es obligatorio). Si el campo falta o no es texto, la respuesta es `INVALID_BODY` con `details.field`. |
| `INVALID_ALLERGIES` | Una lista tiene más de 20 ítems, o un ítem queda vacío o con más de 80 caracteres. |
| `INVALID_CONDITIONS` | Ídem para las condiciones. |
| `INVALID_MEDICATIONS` | Ídem para la medicación. |
| `INVALID_EMERGENCY_CONTACT` | El nombre queda fuera de 3 a 120 caracteres, o el teléfono fuera de 6 a 20 caracteres con `+`, dígitos, espacios o guiones. |

Además, cuando un campo no es del tipo esperado (una zona que no es texto ni `null`, una lista que
no es array de textos, un contacto que no es objeto), responde `400 INVALID_BODY` con
`details.field` indicando el campo.

## GET /api/seniors — HU-005

Devuelve solo los perfiles con un vínculo `ACTIVE` con el familiar autenticado (los `PENDING` y
los `LINKED` incluidos), del más reciente al más antiguo.

```http
200 OK

{ "seniors": [ { "id": "...", "fullName": "Rosa Pérez", "timezone": "America/Bogota",
                 "linkStatus": "PENDING", "createdAt": "..." } ] }
```

Sin perfiles: `{ "seniors": [] }`, no un `404`.

## GET /api/seniors/:id — HU-005

```http
200 OK   → el mismo objeto público del alta
404      → { "error": { "code": "SENIOR_NOT_FOUND", "message": "No encontramos ese perfil" } }
```

Un perfil de **otro** familiar, un `id` inexistente, un `id` mal formado (no son 24
caracteres hexadecimales) y un `id` que corresponde a un `CAREGIVER` devuelven el **mismo**
`404`. Distinguirlos confirmaría que un id existe: es exactamente la filtración que la regla
de propiedad evita.

## GET /api/seniors/:id/medical — HU-007

```http
200 OK

{
  "bloodType": "O+",
  "allergies": ["penicilina"],
  "conditions": ["hipertensión"],
  "medications": ["losartán"],
  "emergencyContact": { "fullName": "Ana Pérez", "phone": "+573001234567" }
}
```

Esta ruta existe para que «la proyección pública excluye los campos médicos sensibles salvo para
el familiar vinculado» sea observable por HTTP no solo un deseo: el detalle
`GET /api/seniors/:id` queda intacto (el mismo objeto del alta, sin ficha), y la ficha médica se
lee por una ruta y una proyección propias (`toSeniorMedicalRecord`): exactamente los mismos cinco
campos, ni uno más — abrir la lectura a otro rol no abre campos nuevos.

**Quién puede leer (R3)**: la ficha la lee quien es dueño del perfil o quien está vinculado a él.

- sesión `CAREGIVER` → cualquier vínculo `ACTIVE` con el perfil, como siempre. La etiqueta `OWNER`
  **no** hace falta: leer la ficha no es decidir.
- sesión `SENIOR` → sólo su propio perfil (`id` de la sesión = `seniorId`).
- rol que el guard compuesto no admite (ni `CAREGIVER` ni `SENIOR`) → `403 FORBIDDEN`, ANTES de
  llegar al caso de uso: no consulta nada, no responde el `404` de la regla fina.

Cualquier otro caso de autorización fina — una sesión `SENIOR` sobre el perfil de otro, un `id`
inexistente o mal formado (no son 24 caracteres hexadecimales), o un familiar sin vínculo `ACTIVE`
— responde el mismo `404 SENIOR_NOT_FOUND`:

```http
404      → { "error": { "code": "SENIOR_NOT_FOUND", "message": "No encontramos ese perfil" } }
```

byte a byte en todos los casos: un `404` que se distinga del otro confirmaría que el perfil existe,
y eso es exactamente la filtración que la regla de propiedad evita.

## GET /api/seniors/:id/caregivers — HU-005

```http
200 OK

{ "caregivers": [ { "id": "…", "fullName": "Juan Gómez", "role": "OWNER", "linkedAt": "…" },
                   { "id": "…", "fullName": "María López", "role": "FAMILY", "linkedAt": "…" } ] }
```

Enumera los N familiares del adulto mayor (solo vínculos `ACTIVE`), del vínculo más antiguo al
más nuevo. El `role` es el informativo del vínculo. El listado solo lo ve un familiar vinculado
al perfil; en cualquier otro caso responde el mismo `404 SENIOR_NOT_FOUND`.

## Red de cuidadores por invitación — HU-011

Un familiar ya vinculado incorpora a otro familiar sin compartir credenciales (L11 del backlog). La
invitación es un token **propio**, independiente del QR del adulto mayor: el QR significa «este es su
dispositivo» y emitirlo invalida el anterior, así que nunca se reusa para sumar un familiar.

La invitación vive en su propia colección (`caregiverinvitations`) y guarda `seniorId`, `invitedBy`,
`email` normalizado, `tokenHash` (`sha256`; el token en claro nunca se guarda), `expiresAt` (72 h),
`usedAt` y `revokedAt`. El token en claro viaja **solo** en el correo; el enlace se arma con
`APP_URL`, nunca con los headers del pedido.

Los cinco pedidos de esta HU, y por qué uno vive fuera de `/api/seniors`:

| Pedido | Ruta |
| --- | --- |
| Invitar a otro familiar | `POST /api/seniors/:id/invitations` |
| Ver las invitaciones pendientes | `GET /api/seniors/:id/invitations` |
| Revocar una pendiente | `DELETE /api/seniors/:id/invitations/:invitationId` |
| Aceptar una invitación | `POST /api/invitations/accept` |
| Asignar el cuidador principal | `PUT /api/seniors/:id/primary-caregiver` |

`POST /api/invitations/accept` no cuelga de un perfil porque el invitado **todavía no está
vinculado**: no tiene forma legítima de conocer el `id` del adulto mayor, y pedírselo al cliente
sería confiar en un dato que el servidor ya tiene dentro del token.

### POST /api/seniors/:id/invitations

```http
POST /api/seniors/507f1f77bcf86cd799439011/invitations
Authorization: Bearer <jwt>
Content-Type: application/json

{ "email": "ana@example.com" }
```

```http
202 Accepted

{ "expiresAt": "2026-11-08T20:41:00.000Z" }
```

El `202` es **siempre el mismo**, exista o no una cuenta con ese correo: distinguirlos convertiría la
ruta en un verificador de cuentas. El correo se envía igual cuando la cuenta todavía no existe (la
persona se registra con esa dirección y después abre el enlace).

- El correo se normaliza (recorte y minúsculas) antes de guardarse; un formato inválido es `400
  INVALID_EMAIL` **antes** de tocar nada, así que tampoco revela si la cuenta existe.
- Un familiar sin vínculo `ACTIVE` con ese perfil recibe `404 SENIOR_NOT_FOUND`, nunca `403`: un `403`
  confirmaría que el id existe.
- Emitir revoca la invitación pendiente anterior del mismo par `(perfil, correo)`: no hay dos tokens
  vivos para la misma persona. Igual que el QR, se invalida antes de crear.
- Si el correo no puede salir, la invitación ya quedó creada y el pedido responde `500`: se
  reintenta invitando de nuevo, que revoca la anterior.
- Límite por ventana, por cuidador invitador (`INVITE_THROTTLE_MAX` por
  `INVITE_THROTTLE_WINDOW_MINUTES`) y por IP (`INVITE_IP_MAX_ATTEMPTS` por
  `INVITE_IP_WINDOW_MINUTES`): `429 TOO_MANY_REQUESTS` con `retryAfterSeconds`.

### GET /api/seniors/:id/invitations

```http
200 OK

{ "invitations": [ { "id": "665f0c…", "email": "ana@example.com", "invitedBy": "507f1f…",
                     "createdAt": "2026-11-05T20:41:00.000Z",
                     "expiresAt": "2026-11-08T20:41:00.000Z" } ] }
```

Solo las pendientes (`usedAt: null`, `revokedAt: null`, vigentes), de la más reciente a la más
antigua. Sin pendientes: `{ "invitations": [] }`, no un `404`. Existe para que la revocación sea
observable: sin el `id` no hay forma de revocar. Lo ve solo un familiar vinculado al perfil; en
cualquier otro caso, el mismo `404 SENIOR_NOT_FOUND`.

### DELETE /api/seniors/:id/invitations/:invitationId

```http
204 No Content
```

Fija `revokedAt` y no borra nada. Una invitación inexistente, ya usada o ya revocada responde `404
NOT_FOUND`: no hay nada pendiente que revocar, y distinguir «nunca existió» de «ya se usó» sería
información sobre otra persona. Un familiar sin vínculo con el perfil recibe el mismo `404
SENIOR_NOT_FOUND` de siempre.

Revocar no toca el vínculo de nadie: dar de baja a un familiar ya vinculado es HU-012.

### POST /api/invitations/accept

```http
POST /api/invitations/accept
Authorization: Bearer <jwt>
Content-Type: application/json

{ "token": "«43 caracteres base64url»" }
```

```http
201 Created

{
  "senior": { "id": "…", "fullName": "Rosa Pérez", "timezone": "America/Bogota",
              "linkStatus": "LINKED", "createdAt": "…" },
  "link": { "seniorId": "…", "caregiverId": "…", "role": "FAMILY",
            "invitedBy": "…", "createdAt": "…" }
}
```

Exige sesión, y **la cuenta que acepta es la de la sesión**, nunca la del invitador: no se comparte
usuario ni contraseña. El correo de la sesión tiene que ser el correo normalizado de la invitación;
si no coincide, la respuesta es el mismo `409` genérico, para no confirmar que el token existe.

El `senior` sale de la proyección pública (`toPublicSenior`): no viaja la ficha médica.

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | el token no tiene la forma de 43 caracteres base64url. La forma es pública, así que decirlo no revela nada. |
| `409` | `INVITATION_NOT_USABLE` | el token está usado, vencido, revocado, no existe, o la sesión no es la persona invitada. **Mismo status, mismo código y mismo mensaje en los cinco casos.** |
| `401` / `403` | `UNAUTHORIZED` / `FORBIDDEN` | sin sesión, o con sesión de otro rol. |

A diferencia del canje del QR, que responde `404` a un token que la base no conoce, acá un token
desconocido cae en el mismo `409`: un enlace de correo se reenvía, se copia y se reescribe, y nada
debe distinguir «nunca existió» de «ya se usó».

Lo que la aceptación **no** hace:

- No modifica los vínculos de otros familiares. El vínculo es aditivo para quien no estaba: se
  agrega `FAMILY` y no se revoca a nadie.
- No toca la ficha médica, ni `linkStatus`, ni la evidencia de consentimiento del titular.
- **Nunca lee el perfil con la autorización de otro cuidador.** La lectura se hace sólo con el
  vínculo de la sesión que acepta. Si ese vínculo no queda `ACTIVE` —una escritura que no lo dejó
  activo— o la lectura propia no devuelve nada, la respuesta es el mismo `409 INVITATION_NOT_USABLE`
  y la invitación queda consumida: la aceptación falla cerrada, nunca responde `500` ni un `201` con
  un perfil que la sesión no puede abrir, y se recupera invitando de nuevo.

Lo que sí hace, y es el único lugar donde pasa: si el par `(seniorId, caregiverId)` ya tenía un
vínculo `REVOKED` —porque a ese familiar se lo desvinculó en HU-012—, la aceptación lo **reactiva**
con `status: 'ACTIVE'`, `role: 'FAMILY'`, `invitedBy` del nuevo invitador y su `createdAt` original.
Se reactiva el documento existente, nunca se crea otro, y el detalle está en «Reactivar un vínculo
revocado».

Es atómica y falla cerrada: primero se reclama la invitación con una sola escritura condicional
(`usedAt: null`, `revokedAt: null`, vigente) y solo el pedido que gana sigue; después se escribe el
vínculo. Si el vínculo falla **después** del reclamo, la invitación queda usada y la respuesta es
`500`: se recupera invitando de nuevo, igual que el canje del QR.

### PUT /api/seniors/:id/primary-caregiver

```http
PUT /api/seniors/507f1f77bcf86cd799439011/primary-caregiver
Authorization: Bearer <jwt>
Content-Type: application/json

{ "caregiverId": "507f1f77bcf86cd799439012" }
```

```http
200 OK

{ "primaryCaregiverId": "507f1f77bcf86cd799439012" }
```

El vínculo del `caregiverId` pasa a `role: 'OWNER'` y un principal ajeno vuelve a `'FAMILY'`, en dos
escrituras sobre los vínculos activos del perfil: **primero se promueve al objetivo** —una escritura
condicionada a que su vínculo siga `ACTIVE`; si no matchea, la respuesta es el `404` de abajo y no se
escribe nada más— y **después se degrada UN solo principal ajeno**, el `OWNER` activo con el
`createdAt` más antiguo, elegido con un orden determinista. El objetivo nunca se degrada en su propia
petición y no hay `updateMany` sobre todos los demás.

No es una transacción y no hace falta que lo sea. Una interrupción entre las dos escrituras deja un
principal de más: es un **estado seguro** —los dos autorizan y los dos quedan protegidos de la
revocación, porque el `409 CURRENT_OWNER` de `DELETE /api/seniors/:id/caregivers/:caregiverId` cubre a
cualquier `OWNER` activo— y nunca deja el perfil sin principal; las peticiones siguientes no lo
empeoran. La promoción tampoco depende de una lectura previa de autorización: el objetivo se promueve
sólo si su vínculo sigue activo, y la degradación sólo ocurre si esa promoción cambió el vínculo, así
que dos reasignaciones simultáneas a objetivos distintos convergen en vez de degradarse la una a la
otra.

**Es una etiqueta, no un privilegio.** Los N familiares siguen teniendo permisos equivalentes
(HU-005): el principal no lee ni escribe nada que otro vinculado no pueda leer ni escribir, y nadie
queda en solo lectura. Convertirlo en un rol con más permisos reabriría una decisión cerrada.

Un `caregiverId` mal formado o sin vínculo `ACTIVE` con ese perfil responde `404 NOT_FOUND`, nunca
`403`, y un familiar sin vínculo con el perfil recibe `404 SENIOR_NOT_FOUND`: nunca se confirma que
una cuenta o un id exista.

## Desvinculación y reasignación — HU-012

Dos rutas, un solo efecto cada una. **Desvincular el dispositivo** y **desvincular a un familiar**
son operaciones distintas: ninguna implica la otra y ninguna borra nada.

### DELETE /api/seniors/:id/device

Guards `requireSession` + `requireRole('CAREGIVER')` y vínculo `ACTIVE` con el perfil. Sin vínculo,
el mismo `404 SENIOR_NOT_FOUND` de este slice.

```http
204 No Content
```

Efectos, en este orden:

1. `sessionVersion` del adulto mayor sube: el JWT que el teléfono obtuvo en
   `POST /api/pairing/redeem` deja de valer en el acto (el guard compara el claim `sv` contra
   `sessionVersion`). Es la misma maquinaria de HU-004; no existe un «token de dispositivo» guardado
   aparte.
2. `linkStatus` vuelve a `'PENDING'` con una escritura condicional sobre `linkStatus: { $ne: 'PENDING' }`
   —el mismo criterio con el que el lector del canje cuenta como vinculado un documento sin el campo,
   así que un perfil legacy también se puede desvincular—, en
   el slice `pairing` (el único que lo escribe). El panel puede entonces generar un QR nuevo con
   `POST /api/pairing/qr` y vincular el teléfono nuevo.

Esta ruta es el camino para retirar el teléfono **sin** vinculador nuevo (el perfil queda `PENDING`,
sin dispositivo). No cambió con la revinculación (S5): para cambiar el teléfono del adulto mayor el
familiar no necesita desvincular a mano — puede emitir un QR sobre el perfil vinculado (`POST
/api/pairing/qr`, S1) y el canje del nuevo **adopta** el dispositivo: `sessionVersion` sube en ese
acto —el teléfono viejo muere cuando el nuevo canjea, no antes— y `linkStatus` queda en `LINKED`.
El contrato del canje adoptante está en `docs/pairing-api.md` («La adopción del teléfono nuevo»).

No revoca vínculos de familiares, no toca la ficha médica, no borra actividades ni bitácora y deja
intacta la evidencia de consentimiento de la Ley 1581. Reintentar sobre un perfil ya desvinculado
responde `204` sin efectos nuevos.

### DELETE /api/seniors/:id/caregivers/:caregiverId

Mismos guards. `caregiverId` es el `id` que devuelve `GET /api/seniors/:id/caregivers`.

```http
204 No Content
```

El vínculo del par `(seniorId, caregiverId)` pasa a `status: 'REVOKED'`. Revocar es desactivar, nunca
borrar: el documento queda, con su `role`, `invitedBy` y `createdAt`. El familiar desaparece de
`GET /api/seniors/:id/caregivers` (que enumera solo `ACTIVE`) y su próxima llamada al panel recibe el
`404 SENIOR_NOT_FOUND` de siempre.

| Caso | Respuesta |
| --- | --- |
| El vínculo estaba `ACTIVE` y se revoca | `204` |
| El vínculo ya estaba `REVOKED` | `204`, sin efectos nuevos |
| `caregiverId` sin vínculo con ese perfil, o que no es `24` hex | `404 NOT_FOUND` |
| El perfil no es de quien pide, no existe o el id está mal formado | `404 SENIOR_NOT_FOUND` |
| Se intenta revocar al `OWNER` del perfil | `409 CURRENT_OWNER`: el principal no se revoca, hay que transferir la etiqueta primero |

Cualquier familiar con vínculo `ACTIVE` puede revocar los vínculos `FAMILY` del perfil, sin distinción de
`role`: el cuidador principal es una etiqueta, no un privilegio. Lo que no se puede es revocar al `OWNER`:
la etiqueta se transfiere primero con `PUT /api/seniors/:id/primary-caregiver`, y entonces ese vínculo es
`FAMILY` y se desvincula como cualquier otro. Esa regla es lo que mantiene el perfil administrable:
siempre conserva el vínculo `ACTIVE` del principal, y ninguna ruta crea un vínculo desde cero (la
invitación de HU-011 exige un invitador ya vinculado).

El `409` no borra ni deshace nada: la revocación es UNA escritura condicionada a que el par esté `ACTIVE`
y sea `FAMILY`, así que cuando no matchea no hay efecto que revertir y el perfil conserva todos sus
vínculos activos, también cuando dos familiares revocan en el mismo instante. La garantía es estructural:
el alta escribe un `OWNER`, `PUT /primary-caregiver` nunca deja el perfil sin uno, la reactivación de una
invitación sólo vuelve como `FAMILY` y el `OWNER` no se revoca.

### Reasignar el perfil a otro familiar

No hay una tercera ruta: reasignar es la composición de las dos superficies ya aprobadas.

1. `DELETE /api/seniors/:id/caregivers/:anterior` corta el acceso del anterior en el acto.
2. El nuevo familiar entra por la invitación de HU-011 (`POST /api/seniors/:id/invitations` y
   `POST /api/invitations/accept`). Si ya estaba vinculado, alcanza con
   `PUT /api/seniors/:id/primary-caregiver`.

Las actividades y la bitácora no se mueven porque cuelgan del perfil, no del familiar. El precio de
esta forma es que no es una sola transacción: entre el paso 1 y el 2 el perfil queda con los vínculos
que tenía menos el revocado, y por eso el paso 1 es el que corta el acceso primero.

### Reactivar un vínculo revocado

Un vínculo `REVOKED` se reactiva **solo** por la aceptación de una invitación de ese mismo par: el
invitado acepta con su propia sesión y el vínculo existente vuelve a `ACTIVE`, con `role: 'FAMILY'`,
`invitedBy` del nuevo invitador y su `createdAt` original. No hay ninguna otra ruta que lo reactive,
ni un campo del cuerpo que lo pida: reactivar es el efecto de un acto explícito del invitado, nunca
un efecto de «agregar» un familiar por sí solo.

La escritura es una sola y condicionada a que el par siga `REVOKED`, así que dos aceptaciones
simultáneas no reactivan dos veces ni duplican nada: el documento se reactiva, no se recrea, y la
colección conserva un único documento por par (índice único `(seniorId, caregiverId)`). La
aceptación sigue fallando cerrada: si el vínculo no queda `ACTIVE`, la respuesta es el mismo `409
INVITATION_NOT_USABLE` de siempre.

## Asignaciones de cuidadores — T2 del rol cuidador (S4-S6, S8, S9)

La red de cuidadores T1 (`/api/network`, contrato en `docs/pairing-api.md`) NO da acceso a ningún
adulto mayor. El acceso llega con la **asignación explícita y por adulto mayor** (S4): el familiar
del perfil entra a él y asigna a un cuidador de SU red T1. La asignación vive en su propia
colección (`caregiverassignments`) y guarda quién la hizo (`assignedBy`), su fecha y el interruptor
de confianza (S6).

Un cuidador con asignación `ACTIVE` pasa las lecturas (rutina, omisiones, bitácora, avance, SOS,
ubicación), escribe la bitácora, crea actividades y atiende el SOS (S7/S8); NO decide ni confirma
el cumplimiento (`403 NOT_TRUSTED_CAREGIVER`, el mismo código del familiar vinculado sin la
etiqueta), NO edita ni retira actividades, NO administra el perfil ni asigna a nadie. La autoridad
se resuelve por RELACIÓN en el servidor (`SeniorActorPort` con la cuarta relación
`ASSIGNED_CAREGIVER`); ningún guard nuevo y ningún `403` que confirme que un id existe.

Las cuatro rutas cuelgan del perfil, con los guards de siempre (`requireSession` +
`requireRole('CAREGIVER')`): la asignación es del FAMILIAR (S7).

### POST /api/seniors/:id/assignments

```http
POST /api/seniors/507f1f77bcf86cd799439011/assignments
Content-Type: application/json

{ "caregiverId": "507f1f77bcf86cd799439012" }
```

```http
201 Created

{ "assignment": { "seniorId": "507f1f77bcf86cd799439011", "caregiverId": "507f1f77bcf86cd799439012",
                  "fullName": "Juan Cuidador", "trusted": false,
                  "assignedAt": "2026-01-01T00:00:00.000Z" } }
```

El cuidador tiene que estar en la red T1 de QUIEN ASIGNA (vínculo cuidador↔familiar `ACTIVE`); un
cuidador de otra red, uno que no está y un id mal formado responden el MISMO `404 NOT_FOUND`
(«El cuidador no está en tu red») — nunca se confirma que una cuenta exista. La confianza nace
apagada: el interruptor es otro acto (S6).

| `error.code` | Status | Cuándo |
| --- | --- | --- |
| `INVALID_BODY` | 400 | el cuerpo no es objeto, falta `caregiverId` o no es texto, o trae un campo que la ruta no define (`details.field`). |
| `SENIOR_NOT_FOUND` | 404 | quien asigna no tiene vínculo `ACTIVE` con el perfil: ajeno, inexistente o mal formado. |
| `NOT_FOUND` | 404 | el cuidador no está en la red T1 de quien asigna, o el id está mal formado — el mismo cuerpo en los tres casos. |
| `ASSIGNMENT_ALREADY_ACTIVE` | 409 | el par (perfil, cuidador) ya tiene una asignación `ACTIVE`: no se escribe nada y el reintento da el mismo error. |

### GET /api/seniors/:id/assignments

`200 { assignments: [...] }` con la misma proyección de arriba, de la asignación más antigua a la
más nueva. Es la lectura de administración del familiar: sin ella la desasignación y el interruptor
no son observables. Sin asignaciones: `{ "assignments": [] }`, no un `404`. Un familiar sin vínculo
con el perfil responde el `404 SENIOR_NOT_FOUND` de siempre.

### PUT /api/seniors/:id/assignments/:caregiverId — el interruptor de confianza (S6)

```http
PUT /api/seniors/507f1f77bcf86cd799439011/assignments/507f1f77bcf86cd799439012
Content-Type: application/json

{ "trusted": true }
```

`200 { assignment: {...} }` con la proyección actualizada. Es por (cuidador × adulto mayor):
encenderlo en un perfil no toca las demás asignaciones del cuidador. Con él encendido, las
actividades que ESE cuidador crea en ESE perfil se publican directo (`APPROVED`) y el familiar
recibe un aviso informativo (no bloqueante; el canal queda enchufable para cuando exista). Apagarlo
NO retrocede ninguna ocurrencia ya publicada: el estado es de la ocurrencia y la decisión no se
deshace. Repetir el mismo valor es `200` sin escritura.

El cuerpo sólo define `trusted` (booleano): falta, no booleano o un campo de más es `400
INVALID_BODY` con `details.field`. Una asignación inexistente, ya desasignada o un id mal formado
es el mismo `404 NOT_FOUND` («El cuidador no está asignado a este perfil»).

### DELETE /api/seniors/:id/assignments/:caregiverId — desasignar (S5)

```http
204 No Content
```

Desasignar es desactivar, nunca borrar: la asignación queda `REMOVED` con su historia y el par
puede volver a asignarse. Reintentar sobre lo ya desasignado es otro `204` sin efectos nuevos.

**La regla de transición (S5)**: las actividades `PENDING_APPROVAL` creadas por el cuidador
saliente quedan a nombre del FAMILIAR de la sesión (`createdBy` se reasigna en el servidor), listas
para SU decisión; las `APPROVED` y las `REJECTED` no se tocan. Es una escritura del slice
`activities` disparada por el caso de uso, condicional e idempotente: un corte entre la
desasignación y la reasignación se auto-repara con el reintento.

| `error.code` | Status | Cuándo |
| --- | --- | --- |
| `SENIOR_NOT_FOUND` | 404 | quien desasigna no tiene vínculo `ACTIVE` con el perfil. |
| `NOT_FOUND` | 404 | el par nunca tuvo asignación, ya está desasignado o el id está mal formado — el mismo cuerpo en los tres casos. |

### S9 conectado: la desvinculación de la red cae las asignaciones

`DELETE /api/network/caregivers/:caregiverId` (T1, contrato en `docs/pairing-api.md`) desvincula al
cuidador de la red del familiar y, en el mismo acto, cae TODAS las asignaciones que ESE familiar
hizo a ese cuidador, con la regla de transición S5 en cada perfil. Las asignaciones hechas por
OTROS familiares no se tocan.

### El Espacio Cuidador (S4)

`GET /api/network/assignments` (sesión + rol `CAREGIVER`) devuelve `{ assignments: [{ seniorId,
fullName, trusted, assignedAt }] }`: los perfiles que OTRO familiar le asignó al cuidador de la
sesión, del más antiguo al más nuevo. Sin asignaciones: `{ "assignments": [] }`, no un `404`. Sin
asignación no se ve el perfil, ni la rutina, ni la ubicación, ni la bitácora (S4/S8).

## Sin PIN, y por qué

- El contrato **no acepta ni devuelve PIN**. El anteproyecto exige la ausencia de credenciales para
  el adulto mayor (decisión L3 del backlog): un PIN es una credencial, y cuatro dígitos son 10 000
  combinaciones, defendibles solo con límite de intentos por perfil.
- El perfil tampoco guarda `pinHash`. Quien agregue ese campo reabre una decisión ya cerrada.
- La protección del acceso es el vínculo del dispositivo con token de un solo uso más el
  consentimiento registrado, no un secreto que la persona deba recordar.

## Zona horaria

Se valida contra `Intl.DateTimeFormat` (base IANA del runtime). El valor se guarda recortado
y se devuelve tal cual se guardó. La zona decide a qué hora vence cada rutina y cada recordatorio,
así que un valor inventado no puede convertirse en Bogotá sin que nadie se entere.

## Estado de vinculación

`linkStatus` tiene dos valores:

- `PENDING` — el familiar cargó el perfil; el teléfono del adulto mayor todavía no lo reclamó.
- `LINKED` — el teléfono canjeó el token del QR de vinculación. Solo el canje lo escribe; el panel
  nunca lo marca a mano. La escritura la hace el slice `pairing` con su adaptador propio
  (`MongoosePairingSeniorWriter`): en LA MISMA escritura condicional que fija `LINKED` viaja la
  evidencia del consentimiento (`acceptedTermsAt`, `termsVersion`, `ipAddress` — Ley 1581), y el
  filtro exige `linkStatus: 'PENDING'`, así que la carrera de dos canjes no produce dos vínculos.
  El slice seniors no escribe `LINKED` nunca; al leerlo no distingue quién lo escribió.

Desde HU-012 el campo además **retrocede**: `DELETE /api/seniors/:id/device` vuelve `LINKED` a
`PENDING` con la misma forma condicional, y en el mismo acto sube `sessionVersion` del perfil para
matar el JWT del teléfono. Los valores siguen siendo dos: no hay un estado `UNLINKED`, porque
`PENDING` ya significa «ningún dispositivo reclamado» y es la precondición que exige la emisión del
QR.

El alta escribe `linkStatus: 'PENDING'` siempre, así que ningún perfil del rewrite queda sin el
campo. Si un documento llegara sin él (escrito a mano o por una versión anterior del modelo), el
adaptador de este slice lo lee como `PENDING` para poder mostrarlo.

**Eso no se extiende a la emisión del QR.** Un perfil sin el campo no lo escribió el rewrite: nació en
el camino de vinculación de la versión anterior, o sea que ya tiene un dispositivo. Por eso el lector
del slice `pairing` consulta la presencia real del campo y lo cuenta como **ya vinculado**: pedir un
QR para él responde `409 SENIOR_ALREADY_LINKED` (decisión D12 de HU-008, falla cerrado). Si esa
ausencia resultara ser un dato huérfano y no un perfil vinculado, la salida es una migración de una
sola vez sobre los datos (`{ linkStatus: { $exists: false } }` → `LINKED`), nunca aflojar la regla en
el código.

Consecuencias:

- El listado del panel incluye los pendientes: el familiar administra perfiles que aún no
  reclamó su dueño. Un endpoint futuro que alimente acciones del adulto mayor tendrá que filtrar
  los `PENDING`.
- Un perfil `PENDING` no puede recolectar actividades, SOS ni GPS: el consentimiento lo da el
  titular al aceptar en su app (HU-009), no el familiar que lo administra. El alta deja
  `acceptedTermsAt` y `termsVersion` en `null` a propósito.

## Pendientes que esta HU deja anotados

- Dar de baja a un familiar ya vinculado y reasignar el perfil a otro: cubierto por HU-012 (§
  Desvinculación y reasignación). Revocar una invitación **pendiente** está arriba; revocar un vínculo
  `ACTIVE` es `DELETE /api/seniors/:id/caregivers/:caregiverId`.
- Edición de la ficha médica por el familiar y su consentimiento separado (HU-012 y HU-025).
