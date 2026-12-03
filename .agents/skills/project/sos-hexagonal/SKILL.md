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
  relaciones leen GET …/sos con null para «sin emergencia», y esta HU no notifica a nadie (D1), no
  guarda coordenadas (D3, HU-027) ni escribe el «Atendida» (HU-026). Usar en HU-024 y HU-026.
---

# Reglas del slice de alerta SOS (sos) — HU-024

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
- El índice es `{ seniorId: 1, status: 1, activatedAt: -1 }`: es la consulta exacta de la alerta
  abierta del perfil —perfil + estado + la última activación primero—. No hay otro índice hasta
  que una HU lo pida.
- `status` nace `ACTIVE` y esta HU no lo mueve de ahí. El esquema **no** pre-decide la enumeración
  de estados: la transición a «Atendida» la escribe HU-026, que también es la única que escribe
  `attendedBy` / `attendedAt` (opcionales en el modelo, presentes en el JSON sólo cuando existan).
- **Sin `location`**: las coordenadas son HU-027. Agregarlas acá sería inventar esa HU (D3).
- El modelo **no lleva `timestamps` de Mongoose**: `activatedAt` y `reportedAt` los fija el reloj
  del caso de uso y los escribe el adaptador explícito (S3). El pin de Mongo compara el documento
  y la ausencia de `updatedAt`.
- El slice es `backend/src/modules/sos/` con la misma estructura `domain/ application/
  infrastructure/` del resto. La ruta cuelga del perfil porque la alerta es del adulto mayor.

## 2. La ruta cuelga del perfil: `POST /api/seniors/:id/sos` y `GET /api/seniors/:id/sos`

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
- El cuerpo es vacío (`{}`) o trae **sólo** `activatedAt`: un campo que la ruta no define —
  `status`, `reportedAt`, `id`, `location` — es `400 INVALID_BODY` con `details.field`, no un
  campo ignorado (S2). Un JSON primitivo ni siquiera pasa el parser estricto de Express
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
  mapeo de salida es el MISMO para el `POST` y el `GET`.
- Sin canal realtime todavía (D2): el panel la descubre consultando esta ruta; el «menos de 10
  segundos» de HU-026 es del cliente hasta que exista el canal.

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
  infrastructure/MongooseSosAlertRepository.ts  adaptador sobre la colección `sosalerts`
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
  `structuredClone` del perfil y los vínculos y los contadores en cero de los otros dobles).
- **No se notifica a nadie** (S7, D1): ni push, ni socket, ni correo. El canal en tiempo real, el
  «Atendida» y los campos attendidos son HU-026; las coordenadas, HU-027 (D3). La alerta nace y
  se queda `ACTIVE`.
- Los mensajes son propios del slice (`sosMessages.ts`), por decisión escrita — el mismo criterio
  de `bitacora-hexagonal` §5: los códigos y los `details.field` coinciden con
  `docs/error-handling.md` (el lugar único donde viven), pero el texto habla de la alerta SOS, y
  un import de application entre slices acopla dos slices por una cadena de texto.
