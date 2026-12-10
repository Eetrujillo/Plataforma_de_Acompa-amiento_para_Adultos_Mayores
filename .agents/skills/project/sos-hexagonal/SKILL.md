---
name: sos-hexagonal
description: >-
  Reglas del slice de alerta SOS (HU-024): la alerta es del perfil y vive en la colección sosalerts
  con status que nace ACTIVE, la hora de activación la manda el CLIENTE como única excepción
  declarada (instante ISO-8601 con zona, no más de 60 s en el futuro ni más de 24 h en el pasado, un
  solo código INVALID_ACTIVATED_AT) y reportedAt es SIEMPRE del reloj del servidor leído una vez,
  hay UNA sola alerta abierta por perfil y el reenvío responde la misma con la hora movida sólo
  hacia la más reciente (escritura condicional + relectura, sin 409), sólo SENIOR_SELF activa (un
  familiar vinculado —también el OWNER— recibe 403 SOS_SENIOR_ONLY sin escribir) y las TRES
  relaciones leen GET …/sos con null para «sin emergencia», la activación de esta HU no notifica
  a nadie (D1) y, desde HU-027, acepta una `location` OPCIONAL — validada por el `parseGeoPoint`
  compartido con el único código INVALID_LOCATION, fija al crear y jamás reescrita — (§9); el
  «Atendida» y el canal realtime los gobierna HU-026 (§8). Usar en HU-024, HU-026 y HU-027.
---

# Reglas del slice de alerta SOS (sos) — HU-024, HU-026 y HU-027

Cómo se modela una alerta y quién decide qué. Se lee antes de escribir código en
`backend/src/modules/sos/` o en cualquier cosa que cree, lea o modifique una alerta SOS. El
contrato HTTP está en `docs/sos-api.md` y los errores en `docs/error-handling.md`
(`SOS_SENIOR_ONLY`, `INVALID_ACTIVATED_AT`, y los reusados `INVALID_BODY`, `SENIOR_NOT_FOUND`).

## 1. La alerta es del perfil y vive en colección propia

- Una alerta es del **perfil** (`seniorId`): la presión sostenida es del adulto, y la fila cuelga
  de su perfil aunque el cliente que la mandó sea su propio teléfono. Es la misma regla de
  `bitacora-hexagonal` §1 y `activities-hexagonal` §1.
- El documento vive en `backend/src/shared/models/SosAlert.ts`, colección `sosalerts`, **no**
  embebido en el perfil ni en una actividad: una alerta no es una actividad ni una nota — tiene su
  propio ciclo (activa hasta que un familiar la atiende) y su propia lectura. Es la misma decisión
  de colección propia de la bitácora (HU-021), las invitaciones (HU-011) y los tokens de
  vinculación (HU-008).
- El índice de la lectura es `{ seniorId: 1, status: 1, activatedAt: -1 }`: es la consulta exacta
  de la alerta abierta del perfil —perfil + estado + la última activación primero—. Junto a él,
  el índice **único parcial** `{ seniorId: 1, status: 1 }` con
  `partialFilterExpression: { status: 'ACTIVE' }` garantiza una sola alerta abierta por perfil
  (S4) y, al cubrir sólo las `ACTIVE`, libera el perfil cuando la alerta se atiende
  (HU-026, §8).
- `status` nace `ACTIVE` y la activación de HU-024 no lo mueve de ahí. El esquema **no**
  pre-decide la enumeración de estados: la transición a `ATTENDED` la escribe HU-026
  (`POST …/sos/attend`, §8), que también es la única que escribe `attendedBy` / `attendedAt`
  (opcionales en el modelo, presentes en el JSON sólo cuando existan).
- **El `location` es OPCIONAL y se fija al crear (HU-027, §9)**: desde esa HU el modelo lleva el
  subdocumento `location` y la activación lo acepta; el reenvío jamás lo reescribe. Antes de HU-027
  el modelo no lo llevaba: agregarlo ahí habría sido inventar esa HU (D3 de entonces).
- El modelo **no lleva `timestamps` de Mongoose**: `activatedAt` y `reportedAt` los fija el reloj
  del caso de uso y los escribe el adaptador explícito (S3). El pin de Mongo compara el documento
  y la ausencia de `updatedAt`.
- El slice es `backend/src/modules/sos/` con la misma estructura `domain/ application/
  infrastructure/` del resto. La ruta cuelga del perfil porque la alerta es del adulto mayor.

## 2. La ruta cuelga del perfil: `POST /api/seniors/:id/sos` y `GET /api/seniors/:id/sos`

- La ruta del «Atendida» (`POST /api/seniors/:id/sos/attend`, HU-026, §8) cuelga del mismo
  `seniorRoutes.ts`, al lado de las dos de arriba, con los mismos guards.
- Se declaran en `backend/src/modules/seniors/infrastructure/seniorRoutes.ts` al lado de las de
  actividades y la bitácora, con `requireSession` + `requireActivityActor` — el guard de los dos
  roles, NUNCA `requireCaregiver`: el adulto mayor activa y lee con su propia sesión, sin
  credenciales (L3). Sin ningún `app.use` nuevo: el montaje es el router de seniors, compuesto en
  `modules/seniors/index.ts` y montado una sola vez en `app.ts`/`server.ts`.
- Se compone en `modules/sos/index.ts` (`buildSosUseCases`), igual que el resto de los módulos.
  La persistencia es el campo **obligatorio** `sosAlertRepository` de `SeniorsDependencies`: una
  composición sin él no puede recibir ni leer una alerta, y ese olvido rompe el arranque, no el
  primer pedido. `server.ts` instancia `createMongooseSosAlertRepository()`.
- La autoridad es el puerto angosto propio (`sos/application/SeniorActorPort.ts`) con las TRES
  relaciones (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`), y lo implementa el MISMO
  adaptador de `modules/seniors/infrastructure/SeniorActorAdapter.ts` que usan activities y
  logbook: una sola definición de las relaciones en el repo. El puerto NO responde `403` ni
  `404`: los arma el caso de uso, que es quien conoce los códigos.
- **La regla fina vive en el caso de uso, no en el guard** (S2): la ESCRITURA sólo la permite
  `SENIOR_SELF` — un familiar vinculado, **también el `OWNER`**, recibe `403 SOS_SENIOR_ONLY` y
  nada se escribe (un `403` llega ANTES de tocar la colección) —; la LECTURA (S5) abre las tres
  relaciones, porque atender una emergencia exige verla. Un perfil ajeno, inexistente, mal formado
  o el de una sesión `SENIOR` que no es la suya es el `404 SENIOR_NOT_FOUND` uniforme, byte a byte,
  sin `details`: un `403` confirmaría que el id existe.

## 3. La hora de activación es la ÚNICA excepción: la manda el cliente

- `activatedAt` es el instante del toque que el cliente conservó. Es la única forma de que una
  alerta encolada sin red conserve su hora real (lo exige HU-029). **Todo lo demás que parece
  hora lo pone el servidor**: sin `activatedAt`, el reloj del servidor fija los dos instantes.
- `reportedAt` es **siempre** del servidor: el reloj se lee **una sola vez** por pedido —el
  mismo instante sella `reportedAt` y da el `activatedAt` por defecto— y DESPUÉS de la
  autoridad: un `404` no consume una lectura. La diferencia entre los dos campos es la que
  después deja ver cuánto tardó en llegar la alerta. Un `clock` en la fábrica del dominio sería
  la segunda lectura: la fábrica recibe los instantes ya fijados, como `createdAt` en la
  bitácora.
- La hora se guarda tal como el cliente la expresó (`Z` u offset): el servidor no la redisuelve.
- Validación, UN SOLO código (`400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"`) para
  todo, porque para el cliente el problema es el mismo campo:
  - FORMA: instante ISO-8601 con zona (`Z` u offset `±HH:mm`), con fecha y hora que existan en el
    calendario — el parser de JS hace rodar los componentes que no existen (`2026-02-30` pasa a
    ser el 2 de marzo), así que el calendario se valida componente por componente. La forma se
    juzga ANTES de la autoridad: un pedido mal formado no consulta la base ni la relación.
  - VENTANA: no más de **60 segundos** en el futuro (`SOS_ACTIVATED_AT_FUTURE_SKEW_SECONDS`) ni
    más de **24 horas** en el pasado (`SOS_ACTIVATED_AT_MAX_AGE_HOURS`), bordes **inclusivos**,
    contra el reloj leído una sola vez. La ventana se juzga DESPUÉS de la autoridad, porque
    depende del reloj.
- El cuerpo es vacío (`{}`), trae **sólo** `activatedAt`, o trae `activatedAt` y `location` (HU-027,
  §9): los únicos campos que la ruta define. Un campo que la ruta no define — `status`,
  `reportedAt`, `id` — es `400 INVALID_BODY` con `details.field`, no un campo ignorado (S2). Un JSON primitivo ni siquiera pasa el parser estricto de Express
  (`INVALID_JSON`): el caso de uso rechaza arreglos y no-objetos con el `INVALID_BODY` sin
  `details`.

## 4. Una sola alerta abierta por perfil, y el reenvío no duplica

- Si ya hay una `ACTIVE` para el perfil, presionar de nuevo **no crea otra**: responde `200` con
  la MISMA alerta (misma `id`, mismo `reportedAt`). Las alternativas fueron descartadas por
  decisión del humano (L2 del round): una alerta por cada presión (tres toques de un adulto
  nervioso = tres avisos) y un contador de insistencias.
- El movimiento de la hora es un PLAN puro del dominio (`planActivatedAtMove`): mueve SÓLO si la
  hora recibida es **estrictamente más reciente** que la guardada. La igual no reescribe y la más
  vieja (un reintento offline que aparece después) no hace retroceder: gana la más reciente. El
  plan decide ANTES de tocar la persistencia — un `KEEP` no escribe nada, como el idempotente de
  HU-017.
- La escritura de actualización es **una sola y condicional** (`touchActivatedAt`): filtro
  `seniorId` + `status: 'ACTIVE'` + `activatedAt` guardado estrictamente anterior, y mueve sólo
  `activatedAt` — `reportedAt` queda del pedido que CREÓ la alerta, porque es la hora de llegada,
  no la del toque.
- Si la escritura condicional no matcheó (una carrera: otro pedido movió la hora primero), el
  perdedor **RELEE** y responde la alerta que ganó — el mismo criterio de HU-017/HU-019, no se
  asume conflicto por un `null` y no hay `409` en esta ruta. El pin de la carrera usa el doble en
  memoria (`raceWinnerActivatedAt` de `sosFakes.ts`).
- El `201`/`200` distingue lo que el pedido acabó de crear: `201` cuando creó la alerta, `200`
  cuando ya había una abierta. El sobre `{ alert }` es el mismo en los dos.

## 5. La lectura mínima, y nada más

- `GET …/sos` → `{ alert: … | null }`. `null` y no `404`: «este adulto no tiene una emergencia
  activa» es un estado normal, no un error. La lectura no escribe nada.
- La alerta abierta es LA MÁS RECIENTE (`findOpen`, la consulta del índice con `sort` explícito:
  Mongo no garantiza orden sin él, y el orden de inserción no es el de activación).
- La serialización es aditiva (S6): `{ id, seniorId, status, activatedAt, reportedAt }`, más
  `attendedBy` y `attendedAt` **sólo cuando existan** — claves ausentes, nunca `null` —. El
  mapeo de salida es el MISMO para el `POST`, el `GET` y el `attend` de HU-026, y es el que viaja
  dentro del evento del canal realtime (§8). Una alerta `ACTIVE` nunca lleva los attendidos: los
  escribe el «Atendida» de HU-026 sobre la alerta que cierra.
- El canal realtime llegó con HU-026 (§8): `GET …/sos` sigue siendo el respaldo del panel cuando
  el canal no llega (D3 de HU-026).

## 6. Estructura del slice

```
backend/src/modules/sos/
  domain/sosAlert.ts                   la fábrica createSosAlert (status ACTIVE, los dos instantes
  │                                    ya fijados, sin id), isActivationInstant (forma ISO-8601 con
  │                                    calendario validado), isWithinActivationWindow (bordes
  │                                    inclusivos), isValidActivatedAt (forma + ventana),
  │                                    planActivatedAtMove y las dos constantes de la ventana
  application/SosAlertRepositoryPort.ts puerto de persistencia: create, findOpen (la ACTIVE más
  │                                    reciente) y touchActivatedAt (condicional, devuelve la
  │                                    alerta o null)
  application/SeniorActorPort.ts       puerto de autoridad por RELACIÓN (SENIOR_SELF |
  │                                    TRUSTED_CAREGIVER | CAREGIVER). El MISMO adaptador de
  │                                    seniors (createSeniorActorAdapter) lo implementa
  application/sosMessages.ts           los mensajes de error, en un solo lugar (propios, sin
  │                                    import application de otro slice): SOS_SENIOR_ONLY,
  │                                    INVALID_ACTIVATED_AT, INVALID_BODY + invalidBodyError
  application/ReportSos.ts             caso de uso de la activación: forma del cuerpo, forma de la
  │                                    hora, autoridad, reloj leído UNA vez, ventana, alerta
  │                                    abierta (plan puro + escritura condicional + relectura) y
  │                                    creación
  application/GetOpenSos.ts            la lectura mínima: la alerta abierta o null, las tres
  │                                    relaciones leen
  application/AttendSos.ts             HU-026 (§8): el «Atendida» — cuerpo vacío, autoridad de
  │                                    RELACIÓN, reloj UNA vez y la única escritura condicional
  application/SosNotifierPort.ts,      los dos puertos del canal realtime (HU-026, §8): publicar
  application/SeniorSosAudiencePort.ts el evento y listar la audiencia del perfil
  infrastructure/MongooseSosAlertRepository.ts  adaptador sobre la colección `sosalerts`
  infrastructure/SosRealtime.ts        HU-026 (§8): el canal Socket.IO — handshake con la sesión
  │                                    del guard, salas `user:<id>`, audiencia al publicar
  infrastructure/SosController.ts      HTTP: los sobres `{ alert }` del POST (201/200) y del GET
  │                                    (alert | null), y la serialización aditiva
  index.ts                             composición del slice; lo monta el slice seniors
```

- El documento vive en `backend/src/shared/models/SosAlert.ts` (colección `sosalerts`, con el
  índice `{ seniorId: 1, status: 1, activatedAt: -1 }` y sin `timestamps`).
- El fake del arnés va en `backend/tests/support/sosFakes.ts`, al lado de los otros, y se registra
  en `backend/tests/support/registerHarness.ts` (expuesto como `harness.sosAlertRepo`; acepta
  inyección para el pin de carrera). Los tests HTTP usan el servidor Express real del arnés
  (`makeHarness`), no mocks de `req`/`res`.
- Los pins de «no se distingue» —el `404` de un perfil ajeno— comparan el **cuerpo serializado
  completo**, no el status ni el mensaje.
- La persistencia entra como `sosAlertRepository` **obligatorio** de `SeniorsDependencies`;
  el router no arma ninguno por su cuenta. Un olvido rompe el arranque, como
  `activityRepository` y `logEntryRepository`. El puerto de RELACIÓN NO es una dependencia
  nueva: es la misma instancia `seniorActor` que el slice activities ya recibía.

## 7. Lo que la alerta no toca

- Activar el SOS no modifica el perfil, ni `seniorlinks`, ni las actividades, ni la bitácora, ni
  el consentimiento: la única escritura del pedido es la de `sosalerts` (S8; pineado con el
  `structuredClone` del perfil y los vínculos y los contadores en cero de los otros dobles). El
  «Atendida» (HU-026, §8) reusa ese mismo límite: una sola fila de `sosalerts`, nada más.
- **La activación no notifica por sí misma** (S7/D1 de HU-024): ni push, ni correo, y el evento
  del canal lo publica el **controlador** después de una escritura exitosa, no el caso de uso —
  los casos de uso no conocen sockets (HU-026, §8). Sin FCM en el repo (D1 de HU-026): no hay
  ninguna colección ni ruta que registre el token de dispositivo. La ubicación con el toque es
  HU-027 (§9). Los campos attendidos los escribe la ruta de HU-026, nunca la activación.
- Los mensajes son propios del slice (`sosMessages.ts`), por decisión escrita — el mismo criterio
  de `bitacora-hexagonal` §5: los códigos y los `details.field` coinciden con
  `docs/error-handling.md` (el lugar único donde viven), pero el texto habla de la alerta SOS, y
  un import de application entre slices acopla dos slices por una cadena de texto.

## 8. HU-026 — el «Atendida», la alerta nueva y el canal realtime (S2–S6)

- **El «Atendida» es UNA escritura condicional** (`POST /api/seniors/:id/sos/attend`, S2): filtro
  `seniorId` + `status: 'ACTIVE'`, y en la MISMA operación se escriben `status: 'ATTENDED'`,
  `attendedBy` = el actor de la sesión (nunca el cuerpo) y `attendedAt` = el reloj del servidor
  leído UNA sola vez, después de la autoridad — un `404` no la consume.
- **El `null` de la escritura NO es conflicto** (S2): «no había nada que atender» responde
  `200 { alert: null }`, el mismo estado normal que el `GET` modela con `null` — no hay `409` ni
  `404`. No hay relectura del `null`: los dos desenlaces —«atendida por otro» y «nunca hubo»—
  responden lo mismo, y la emergencia nueva que pudiera nacer en el medio NO se atiende por
  rebote: la alerta que el pedido cierra es la que estaba abierta cuando llegó.
- **El cuerpo no define ni un campo** (S2): quién atiende sale de la sesión y cuándo del reloj
  del servidor, así que el cliente no manda nada — un `attendedAt`, un `status` o un `id` en el
  cuerpo es `400 INVALID_BODY` con `details.field`, la misma regla de la activación. Un cuerpo
  ausente o `{}` es la norma.
- **Atienden las TRES relaciones** (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`, S3): la
  misma autoridad de RELACIÓN que la lectura de HU-024, porque atender una emergencia exige
  verla, y las etiquetas de los familiares no cambian autorizaciones (L14: `OWNER` no se exige).
  Un perfil ajeno, inexistente, mal formado o el de una sesión `SENIOR` que no es la suya es el
  MISMO `404 SENIOR_NOT_FOUND` uniforme, sin escribir.
- **Atendida una alerta, la siguiente presión es una alerta NUEVA** (S4): el índice único parcial
  sólo cubre `status: 'ACTIVE'`, así que la atendida libera el perfil y `ReportSos` inserta OTRO
  documento — id distinto, `ACTIVE` —. No se reabre el documento viejo: la atendida conserva su
  historia (`attendedBy`/`attendedAt` intactos). La regla de la hora sigue viviendo en UN solo
  lugar (`ReportSos.keepOrMove`) y la creación sigue apoyándose en el `E11000`.
- **El handshake del canal usa la MISMA regla de sesión del guard HTTP** (S5): el JWT de sesión
  — en `auth: { token }` o en el header `Authorization: Bearer <token>` — se verifica con la
  MISMA `resolveSessionUser` (firma y `sv` contra el usuario). Cualquier fallo — falta, firma
  ajena, vencido o `sv` viejo — rechaza la conexión con `Error('UNAUTHORIZED')`: no hay sala a la
  que colarse. Cada socket entra en la sala de SU usuario (`user:<id>`).
- **La audiencia la calcula el SERVIDOR al publicar** (S5): de `seniorlinks` con vínculo `ACTIVE`
  — el adulto mayor y todos sus familiares vinculados —, y emite `sos:alert` a esas salas. NUNCA
  desde una suscripción del cliente: no existe protocolo de suscripción, y desvincular a un
  familiar lo saca del evento siguiente sin que su socket se entere.
- **El payload del evento es el sobre del HTTP** (S6): `{ kind: 'activated' | 'attended', alert }`
  con el MISMO `toSosAlertResponse` — un solo mapeo de serialización, sin campos nuevos. El
  `attended` sale sólo si hubo alerta atendida: el `null` de «no había nada» no es una escritura
  y no notifica nada.
- **`publish` NUNCA rechaza y NUNCA rompe la respuesta** (S6): la entrega es del transporte, no
  del caso de uso. Si el canal se cae, se registra un `warn` y el `201`/`200` sale igual — la
  alerta ya está persistida y el panel la sigue viendo por `GET` (D3: el canal acelera, no
  reemplaza la lectura).
- **Sin FCM en HU-026** (D1): no hay ninguna colección ni ruta que registre el token de
  dispositivo — esa pieza nace con la app del familiar. Publicar un emisor que nadie alimenta
  sería código muerto que la suite no puede verificar.

## 9. HU-027 — la `location` del toque: opcional, del validador compartido y fija al crear

- **`ReportSos` acepta una `location` OPCIONAL** (`{ lat, lng, accuracy?, capturedAt }`): es el
  único campo que la activación define además de `activatedAt`, y su ausencia es la norma — la
  alerta sin coordenadas es válida y completa (C3): el JSON no trae la clave, nunca un `null`.
- **La validación vive en UN solo lugar del repo**: el compartido `parseGeoPoint` de
  `backend/src/shared/domain/geoPoint.ts` — el MISMO validador del punto de seguimiento (S3), con
  UN solo código (`400 INVALID_LOCATION`, `details.field: "location"`) para la forma rota y la
  ventana rota. NO se duplica en el slice `sos`: una regla, una definición, y el slice no importa
  mensajes de otro slice — el código y el `details.field` viven en el validador compartido.
  La ventana de la alerta es la suya (24 h al pasado, la del `activatedAt`); la del punto es la de
  la retención (30 días) — las dos las elige el caller, el validador es uno.
- **La ubicación se fija al CREAR (D2)**: la coordenada pertenece al PRIMER toque que originó la
  emergencia. `keepOrMove` mueve SÓLO la hora — jamás toca el `location` — y el «Atendida» de HU-026
  tampoco lo reescribe: la única escritura que puede establecer coordenadas es la creación.
- **La serialización es ADITIVA (S6)**: `toSosAlertResponse` agrega `location` — campo por campo,
  con `capturedAt` a ISO-8601 y sin la `accuracy` que no existe — SÓLO cuando el punto existe; el
  mismo mapeo sirve al `POST`, al `GET` y al evento del canal, y el JSON no inventa claves que la
  base no tiene.
- El `location` de la alerta NO es un punto de seguimiento (C8): vive en `sosalerts`, muere con la
  alerta, y la purga de `locationpoints` (D1 del slice `location`) no la mira. El consentimiento y
  el seguimiento los gobierna `ley-1581` y el slice `location` (`docs/location-api.md`).
