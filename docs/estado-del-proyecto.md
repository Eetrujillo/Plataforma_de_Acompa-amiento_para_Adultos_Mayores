# Estado del proyecto — Plataforma de Acompañamiento para Adultos Mayores

> Documento de estado técnico. Fecha de corte: `main` en `8c1c2721084ad57a18f6b7bafdb55d3cf1e42595`
> (corto `8c1c272`), **3 de diciembre de 2026**, rama de edición `docs/estado-8c1c272` (a la par de `main`,
> sin desviarse del contenido de `main`). Describe **qué está construido, con qué, cómo se verificó y
> qué falta**. No es el anteproyecto ni el backlog: el backlog vive en `docs/backlog.md` y es la fuente
> de las 30 HU. **Corte suplementario (9 de diciembre de 2026):** el anexo final del documento
> actualiza el estado a `main` en `549ebd8` (Sprint 3 del servidor, página `verify-email`, deploy
> verificado) y registra la aplicación React Native viva en el worktree `.worktrees/adulto-mayor`.
>
> **Alcance de esta actualización.** Documento reescrito al corte `main` en `8c1c272`: el Sprint 2
> está completo en el servidor (HU-013 a HU-022 integradas), y **toda** cifra se midió sobre este
> árbol con los comandos que se citan en cada sección, con la suite completa al 100 % en verde
> (667/667 con Mongo). Las cifras viejas de cortes anteriores no se conservan ni se referencian:
> lo que se imprime acá es lo medido, y el anexo de verificación regresa el script en `/tmp`.

---

## 1. Resumen ejecutivo

**Lo que hay:** un backend completo y funcional para los Sprints 1 y 2 del lado del servidor —cuentas,
vinculación, actividades y bitácora (HU-001 a HU-022) en el servidor—, escrito en TypeScript estricto
sobre Express 4 + MongoDB/Mongoose, con arquitectura Vertical Slicing sobre Hexagonal. **71 archivos
de prueba** y **667 casos automatizados**, todos pasando en la última corrida real con MongoDB:
667/667, 0 fallas, 0 saltados.

**Lo que no hay en `main`:** ningún cliente integrado. La aplicación React Native con los dos APK
**existe** en la rama `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`, detalle
en el anexo de corte suplementario), pendiente de mergear a `main`. En `main` nadie consume todavía
el canal realtime que vive en el servidor desde HU-026, no hay Firebase Cloud Messaging ni
`react-native-maps`. El contenedor `frontend/` salió del compose; sólo queda el residuo de
`node_modules`/`dist` por borrar.

**Cifras del rewrite** (desde la reducción del repo en `b3a6b0a` hasta `8c1c272`):

| Métrica | Valor |
| --- | --- |
| Commits desde la reducción (`b3a6b0a..8c1c272`) | 183 |
| Archivos TypeScript en `backend/src/` | 120 |
| Líneas en `backend/src/` | 13.520 |
| Archivos de prueba en `backend/tests/` | 71 (50 suites + 21 contra Mongo) + 7 helpers en `tests/support/` |
| Líneas en `backend/tests/` | 27.663 |
| Casos de prueba | 667 |
| Suite con MongoDB (`npm test` + `MONGO_URL`) | **667 pasan, 0 fallan, 0 saltados** (≈38 s) |
| Suite sin `MONGO_URL` | 556 pasan, 0 fallan, **111 saltados** (los pines contra Mongo) |
| Documentos de feature en `odd/tasks/` | 22 |
| Skills de proyecto en `.agents/skills/project/` | 14 |
| Contratos HTTP en `docs/` | 7 (`auth-api`, `seniors-api`, `pairing-api`, `activities-api`, `logbook-api`, `error-handling`, `smtp-setup`) |

Los 111 casos saltados sin Mongo no son fallos: son los pines contra MongoDB real, que sólo corren
con `MONGO_URL` definida y una base con prefijo `chk-`. Con la base de trabajo del compose definida,
los 667 corren y pasan.

**Cómo se construyó:** no se heredó código del intento anterior. El commit `b3a6b0a` borró 229
archivos y 27.317 líneas; lo que vino después es una reconstrucción guiada por especificación
(Organic Driven Development), con un documento de feature por HU, commits de unidad de trabajo
revisables y revisión nativa de cada unidad antes de integrarla.

---

## 2. Punto de partida: la reducción del repositorio

`b3a6b0a` — *chore: reduce the repository to deployment and database configuration*:

- **229 archivos modificados, 0 agregados, 27.317 líneas eliminadas.**
- **Se borró:** todo `backend/src/` (módulos `auth`, `activities`, `pairing`, `seniors`,
  `sos_emergency`), sus pruebas, el proyecto `frontend/` (Vite + React SPA), `design/`, los
  documentos y las skills.
- **Sobrevivió:** `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile` + `nginx.conf`,
  `.github/workflows/prod.yml`, plantillas de entorno y `backend/prisma/schema.prisma` (referencia de
  datos, ya eliminado por ser inaplicable con Mongoose).

Ese código viejo sigue consultable en `git show 25672da:backend/src/...`, pero **el rewrite no hereda
su estructura**: es una arquitectura distinta desde el primer archivo.

### Correcciones al `AGENTS.md` vigente

El `AGENTS.md` describe el estado en `b3a6b0a` y ya quedó desactualizado en tres puntos:

| Dice | Realidad |
| --- | --- |
| "No existe `backend/package.json` ni `backend/src/`; la aplicación no compila" | Existen 64 archivos en `src/` y la aplicación compila (`npm run build`) |
| "`backend/prisma/schema.prisma` sobrevive como referencia de datos" | Fue eliminado; el modelo es Mongoose (Prisma v7 no tiene conector MongoDB) |
| "El contenedor `frontend/` está pendiente de retiro" | El servicio ya salió de `docker-compose.yml` y la carpeta está vacía |

Las tres filas describen el estado **anterior** a la corrección: `AGENTS.md` se corrigió en `457bacc`
(*docs: correct the repository state in `AGENTS.md`*), así que el archivo vigente ya no afirma ninguna de
las tres cosas de la columna izquierda. Esta sección queda como registro de lo que estaba mal, no como
una lista de lo que hay que arreglar.

---

## 3. Stack real, con versiones

Todo declarado en `backend/package.json`, `backend/tsconfig.json` y `docker-compose.yml`.

### Lenguaje y runtime

| Elemento | Valor | Dónde |
| --- | --- | --- |
| Lenguaje | TypeScript **estricto**, ESM (`"type": "module"`) | `backend/package.json:5` |
| Config | `target/lib ES2023`, `module NodeNext`, `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters` | `backend/tsconfig.json` |
| Node | `engines.node >= 22.18.0` (piso real: sin él `node --test` no corre TS nativo) | `backend/package.json:7-9` |
| Node en imagen | `node:22-alpine` | `backend/Dockerfile:1` |

`any` está prohibido por convención y por `strict`; no hay `eslint` ni `prettier` configurados
(deuda reconocida, ver §13).

### Dependencias de ejecución

| Paquete | Versión | Para qué |
| --- | --- | --- |
| `express` | `^4.22.1` | HTTP, router por módulo |
| `mongoose` | `^8.0.0` | ODM de MongoDB, esquemas e índices |
| `jsonwebtoken` | `^9.0.3` | Sesión del cuidador (**sólo HS256**) |
| `bcryptjs` | `^3.0.2` | Hash de contraseñas |
| `nodemailer` | `^10.6.1` | Envío SMTP (canal `console` si no hay host) |
| `qrcode` | `^1.5.4` | PNG del QR de vinculación (data URL) |
| `overrides.qs` | `^6.16.2` | Parche de DoS por denegación de servicio en `qs` |

### Dependencias de desarrollo

`typescript ^5.9.0`, `@types/node ^26.0.0`, `@types/express ^4.17.25`,
`@types/jsonwebtoken ^9.0.10`, `@types/qrcode ^1.5.6`. **Sin framework de test**: se usa el Node Test
Runner nativo.

### Scripts

| Script | Comando |
| --- | --- |
| `npm run build` | `tsc -p tsconfig.build.json` → `dist/` |
| `npm start` | `node --env-file-if-exists=.env dist/server.js` |
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit` |
| `npm test` | `node --test tests/*.test.ts` |

### Datos e infraestructura

| Elemento | Valor |
| --- | --- |
| Motor | MongoDB **7** (`mongo:7`), single-node **replica set `rs0`** |
| Base de trabajo | `mearn_db` |
| Puerto mongo (host) | `127.0.0.1:4301` → `27017` (sólo loopback) |
| Volumen | `mongo_data` |
| Healthcheck | `mongosh` ping sobre el contenedor mongo |
| Init del replica set | Contenedor de un solo uso `mearn-mongo-rs-init`, idempotente (`rs.initiate`/`reconfig` al hostname `mongo:27017`) |
| Backend en compose | `mearn-backend`, `MONGO_URL=mongodb://mongo:27017/mearn_db?replicaSet=rs0`, `BACKEND_INTERNAL_PORT=3500`, host `127.0.0.1:${BACKEND_PORT:-3500}` |
| Dependencias de arranque | `depends_on`: mongo *healthy* + rs-init *completed* |
| Imagen backend | Multi-stage manual: `npm ci` → `tsc build` → `npm prune --omit=dev`, `EXPOSE 3500` |
| Sin bind mount | El contenedor corre la imagen compilada, no el código fuente |

### Despliegue

`.github/workflows/prod.yml`: **push a `prod`** (o `workflow_dispatch`) → `appleboy/ssh-action` al
VPS → `set -e` → `cd $WORK_DIR` → `git fetch && git checkout $PROD_BRANCH && git pull --ff-only` →
`docker compose up -d --build --remove-orphans`.

Dos decisiones que vale registrar: el `set -e` está porque sin él el step reportaba éxito aunque
`git fetch` hubiera fallado; y `--remove-orphans` está porque un servicio retirado del compose (el
contenedor web) seguía corriendo después del deploy.

**No hay gates de CI**: el workflow no corre `npm test` ni `npm run typecheck`. Esas verificaciones
son locales y manuales.

### Desviaciones respecto del stack del anteproyecto

| Anteproyecto | Realidad del repo | Motivo |
| --- | --- | --- |
| Prisma ORM | **Mongoose 8** | Prisma v7 no tiene conector para MongoDB |
| Panel web (SPA) en `3201` | Sin aplicación web | La entrega son dos APK |
| Socket.IO 4 | **En el backend, sí**: canal realtime de la alerta SOS (HU-026), Socket.IO sobre el mismo `http.Server` | En el navegador no hay cliente que lo consuma: es la app del familiar (APK) |
| FCM, `react-native-maps` | Nada de eso | No hay cliente que los consuma todavía |

---

## 4. Arquitectura

**Vertical Slicing sobre Hexagonal (puertos y adaptadores).** Cinco módulos verticales y un núcleo
compartido. La regla de dependencia es estricta: `domain` no importa nada de infraestructura,
`application` depende de puertos, y los adaptadores se instancian **sólo** en el composition root.

```
backend/src/
├── app.ts                  # fábrica de Express: json 100kb, trust proxy, monta routers, 404, errorHandler
├── server.ts               # composition root: env → mongo → adaptadores → app → listen → shutdown
├── config/
│   ├── env.ts              # loadEnv + defaults + parseo estricto de cada variable
│   ├── database.ts         # mongoose.connect / disconnect
│   └── redactMongoUrl.ts   # limpia credenciales de los mensajes de error
├── shared/
│   ├── errors/AppError.ts          # statusCode + code + details
│   ├── middlewares/                # authMiddleware (Bearer → verify + sv), requireRole, ErrorHandler,
│   │                               # requireActivityActor (CAREGIVER o SENIOR para activities/logbook)
│   ├── models/                     # User, SeniorLink, PairingToken, PasswordResetToken,
│   │                               # CaregiverInvitation, Activity, LogEntry
│   └── domain/                     # text.ts (normalización), evidenceIp.ts (IP de la evidencia)
└── modules/
    ├── auth/       (21 archivos)  domain 5 · application 9 · infrastructure 6 · index 1
    ├── seniors/    (28 archivos)  HU-005/007/011/012: perfiles, ficha médica, vínculos,
    │                              # invitaciones de otro familiar, reasignación y desvinculación
    ├── pairing/    (17 archivos)  HU-008/009/010: emisión, canje y regeneración del QR
    ├── activities/ (23 archivos)  HU-013..HU-020: crear, repetir, editar, retirar, aprobar,
    │                              # rutina del día, confirmar y omisiones
    └── logbook/    (13 archivos)  HU-021/HU-022: nota de bitácora, lecturas por día y avance
```

120 archivos en total en `backend/src/`; los cinco módulos suman 102 (`find backend/src -name
"*.ts" | wc -l`, y el mismo find por módulo).
### Slice `auth` — HU-001 a HU-004

| Capa | Piezas |
| --- | --- |
| `domain` | `User`, `EmailVerificationToken`, `PasswordResetToken`, `loginLockout`, `sessionClaims` |
| `application` | `RegisterCaregiver`, `RequestEmailVerification`, `ConfirmEmail`, `Login`, `RequestPasswordReset`, `ResetPassword`, `ResendThrottle`, `LoginIpThrottle`, puerto `EmailSenderPort` |
| `infrastructure` | `BcryptPasswordHasher`, `EmailSender`, `JwtTokenService`, `MongooseUserRepository`, `AuthController`, `authRoutes` |
| `index.ts` | Exporta puertos y `buildAuthRouter` / `buildSessionGuard` / `buildSessionTokenPort`; **falla cerrado sin `JWT_SECRET` en producción** |

### Slice `seniors` — HU-005, HU-007, HU-011 y HU-012

| Capa | Piezas |
| --- | --- |
| `domain` | `seniorProfile` (fábrica única `createSenior`, validación, `toPublicSenior` / `toSeniorMedicalRecord`), `seniorLink` (`OWNER`/`FAMILY`, `ACTIVE`/`REVOKED`, `isObjectIdHex`), `caregiverInvitation` (token de 32 bytes, TTL 72 h) |
| `application` | `CreateSeniorProfile`, `ListSeniorProfiles`, `GetSeniorProfile`, `GetSeniorMedicalRecord`, `ListSeniorCaregivers`, `loadAccessibleSenior`, `InviteCaregiver`, `ListPendingInvitations`, `RevokeInvitation`, `AcceptInvitation`, `AssignPrimaryCaregiver`, `UnlinkCaregiver`, `UnlinkDevice` |
| `infrastructure` | `MongooseSeniorRepository`, `MongooseCaregiverInvitationRepository`, `SeniorController`, `InvitationController`, `seniorRoutes`, `invitationRoutes` |

La propiedad del perfil **no** se guarda en el perfil: se resuelve por la colección de vínculos
`seniorlinks`. Por eso el `404` es uniforme (un perfil ajeno no existe para la consulta, nunca un
`403` que confirme el id). La invitación es una credencial pendiente en colección propia
(`caregiverinvitations`), y la reasignación/desvinculación están en `docs/seniors-api.md` (HU-012).

### Slice `activities` — HU-013 a HU-020

| Capa | Piezas |
| --- | --- |
| `domain` | `activity` (título 1..60, `localDateTime` `YYYY-MM-DDTHH:mm`, regla `repeat` `ONCE`/`DAILY`/`WEEKLY`, hora de pared resuelta con el `timezone` del perfil, `softDelete` con `deletedAt`/`deletedBy`, decisión `approval`, plan de `completion`, `omissions`) |
| `application` | `CreateActivity`, `UpdateActivity`, `RetireActivity`, `DecideActivity` (aprobar/rechazar), `GetRoutine` (rutina del día local), `MarkCompletion` (confirmar/deshacer), `ListOmissions` (alerta de omisión) |
| `infrastructure` | `MongooseActivityRepository`, `ActivityController`, `activityRoutes` |

La hora agendada la resuelve el servidor contra el `timezone` del perfil, nunca el cliente; el
cambio de horario que borra una hora de pared se rechaza o se omite (`INVALID_SCHEDULED_AT` /
`OCCURRENCE_SKIPPED`), y el cumplimiento se marca y se deshace sólo el día local de hoy
(`docs/activities-api.md`).

### Slice `logbook` — HU-021 y HU-022

| Capa | Piezas |
| --- | --- |
| `domain` | `logEntry` (nota de 1..1000 puntos de código, `date` de calendario del perfil, `createdAt` es del servidor) |
| `application` | `AddLogEntry`, `ListLogEntriesByDay`, `GetRoutineProgress` (día-progreso: completadas / pendientes / omitidas del día) |
| `infrastructure` | `MongooseLogEntryRepository`, `LogbookController`, `logbookRoutes` |

Colección `logentries` con `timestamps: false`: `createdAt` se escribe una vez al crear y ninguna
lectura lo reescribe. Las lecturas de bitácora ordenan por `createdAt` explícito (lo que un
recorrido sin `sort` no garantiza).

| Capa | Piezas |
| --- | --- |
| `domain` | `pairingToken`: token base64url de 32 bytes, `sha256` en base, payload `{type:"senior-pairing", token}`, TTL por config |
| `application` | `GeneratePairingQr`, `RedeemPairingToken`, `pairingMessages` (textos exactos que ve el usuario), puertos `PairingQrEncoderPort`, `PairingTokenRepositoryPort`, `SeniorProfileReaderPort`, `RedeemSeniorWriterPort` |
| `infrastructure` | `MongoosePairingTokenRepository`, `MongoosePairingSeniorReader` (envoltorio del repositorio de seniors), `MongoosePairingSeniorWriter`, `QrGenerator`, `PairingController`, `pairingRoutes` |

El orden de la emisión está en el caso de uso, no en el controlador: **validar perfil → generar token
→ codificar QR → invalidar anteriores → reiniciar la racha del canje → persistir el hash**. Los pasos
que tocan la base van después de los que pueden fallar, así un `503` del codificador deja el QR
anterior vigente y el pedido se puede reintentar.

---

## 5. API implementada

Raíz `/api`, cuatro montajes en `app.ts` (`/api/auth`, `/api/pairing`, `/api/seniors`,
`/api/invitations`), 32 rutas en total (grep de `router.<método>(` por archivo). Envoltura de error
uniforme definida en `docs/error-handling.md`.

### `/api/auth` — HU-001 a HU-004

| Método | Ruta | Guard | Caso de uso |
| --- | --- | --- | --- |
| POST | `/register` | público | `RegisterCaregiver` |
| POST | `/verify-email` | público | `ConfirmEmail` |
| POST | `/resend-verification` | público + throttle | `RequestEmailVerification` |
| POST | `/login` | público + bloqueo + throttle IP | `Login` |
| POST | `/forgot-password` | público + throttle | `RequestPasswordReset` |
| POST | `/reset-password` | público | `ResetPassword` |
| GET | `/me` | sesión | proyección del dueño del token |

### `/api/seniors` — HU-005, HU-007, HU-011 a HU-022

22 rutas en total (grep sobre `seniorRoutes.ts`). El guard por defecto es `requireSession` +
`requireRole('CAREGIVER')` (sin token → `401`, con otro rol → `403`; `SENIOR` en dos rutas de
actividades y bitácora, y público en el canje del QR). El detalle público excluye la ficha médica y
perfiles ajenos responden `404`, no `403`.

| Método | Ruta | Guard | Devuelve |
| --- | --- | --- | --- |
| POST | `/` | sesión + `CAREGIVER` | alta del perfil, vínculo `OWNER` |
| GET | `/` | sesión + `CAREGIVER` | perfiles accesibles |
| GET | `/:id` | sesión + `CAREGIVER` | detalle público (sin datos médicos) |
| GET | `/:id/medical` | sesión + `CAREGIVER` | ficha médica en ruta propia |
| GET | `/:id/caregivers` | sesión + `CAREGIVER` | familiares vinculados al perfil |
| POST \| GET | `/:id/invitations` | sesión + `CAREGIVER` | invitar (202) / listar pendientes (HU-011) |
| DELETE | `/:id/invitations/:invitationId` | sesión + `CAREGIVER` | revocar invitación (HU-011) |
| PUT | `/:id/primary-caregiver` | sesión + `CAREGIVER` | transferir la etiqueta de cuidador principal (HU-012) |
| DELETE | `/:id/caregivers/:caregiverId` | sesión + `CAREGIVER` | revocar vínculo, `409 CURRENT_OWNER` (HU-012) |
| DELETE | `/:id/device` | sesión + `CAREGIVER` | desvincular el dispositivo: sube `sessionVersion`, vínculo a `PENDING` (HU-012) |
| POST | `/:id/activities` | sesión + `CAREGIVER` | crear actividad/serie (HU-013, HU-014) |
| PATCH | `/:id/activities/:activityId` | sesión + `CAREGIVER` | editar la serie de hoy en adelante (HU-015) |
| DELETE | `/:id/activities/:activityId` | sesión + `CAREGIVER` | retirar serie, `204` idempotente (HU-016) |
| PUT | `/:id/activities/:activityId/approval` | `requireActivityActor` (`CAREGIVER OWNER` o `SENIOR`) | aprobar / rechazar una ocurrencia (HU-017) |
| GET | `/:id/activities?date=` | `requireActivityActor` | rutina del día local, sólo `APPROVED` (HU-017/HU-018) |
| PUT \| DELETE | `/:id/activities/:activityId/completion` | sesión + `CAREGIVER` | confirmar / deshacer cumplimiento (HU-019) |
| GET | `/:id/omissions?date=` | sesión + `CAREGIVER` | alerta de omisiones del día, sobre `{ date, graceMinutes, omissions }` (HU-020) |
| POST | `/:id/logbook` | sesión + `CAREGIVER` | añadir nota de bitácora (HU-021) |
| GET | `/:id/logbook?date=` | sesión + `CAREGIVER` | bitácora de un día (HU-022) |
| GET | `/:id/progress?date=&period=` | sesión + `CAREGIVER` | día-progreso con completadas/pendientes/omitidas (HU-022) |

La ficha médica y la lista de familiares tienen sus propias rutas para que la exclusión en el detalle
público sea observable; `requireActivityActor` (CAREGIVER con `OWNER` o SENIOR con vínculo activo) es
el guard que decide quién toca la agenda y la bitácora (HU-017).

El slice SOS (contrato en `docs/sos-api.md`) agrega bajo `/api/seniors` tres rutas con
`requireSession` + `requireActivityActor`: `POST /:id/sos` (activar, sólo el adulto mayor) y
`GET /:id/sos` (la alerta abierta o `null`, HU-024), y `POST /:id/sos/attend` (HU-026): una sola
escritura condicional que cierra la alerta con `status: 'ATTENDED'`, `attendedBy` de la sesión y
`attendedAt` del reloj del servidor, idempotente — sin alerta abierta responde el mismo `null` que
el `GET` — y accesible para las tres relaciones (adulto más los familiares vinculados). Desde HU-026
el `POST /:id/sos` acepta además una `location` OPCIONAL — las coordenadas del toque, validadas por
el mismo `parseGeoPoint` que el punto de seguimiento (`docs/location-api.md`), fijas al crear y
jamás reescritas.

El slice `location` (contrato en `docs/location-api.md`) agrega bajo `/api/seniors` tres rutas más,
con los mismos dos guards, para HU-027: `POST /:id/location` (el punto de seguimiento del adulto
mayor: sólo `SENIOR_SELF` escribe — un familiar vinculado `403 LOCATION_SENIOR_ONLY` y nada se
escribe —, exige un consentimiento vigente (`403 LOCATION_CONSENT_REQUIRED`) y responde `201 {
location }` con `capturedAt` del cliente y `recordedAt` del reloj del servidor leído una vez),
y `POST` / `DELETE /:id/location-consent` (el consentimiento de ubicación del perfil, idempotente:
el otorgamiento conserva el `grantedAt` original y la revocación borra los puntos de ese titular
en el mismo acto). La purga a los 30 días es un job explícito fuera del proceso
(`backend/scripts/purge-location-points.mjs`, plan por defecto y `--apply`, que un cron externo
dispara): ni `setInterval` en el backend ni índice TTL en la colección.

### `/api/pairing` — HU-008 y HU-009

| Método | Ruta | Guard | Nota |
| --- | --- | --- | --- |
| POST | `/qr` | sesión + `CAREGIVER` | Emite el QR; **nunca devuelve el token en claro** |
| POST | `/redeem` | **público** | El teléfono del adulto mayor no tiene sesión: el token del QR es la credencial |

`POST /api/pairing/redeem` firma una sesión con el `SessionTokenPort` de `auth`, pero sólo después de
canjear el token, registrar el consentimiento del titular y escribir el vínculo. Un canje repetido
dentro de `REDEEM_RECOVERY_MINUTES` recupera la respuesta perdida **sin** escribir un vínculo ni una
evidencia nuevos.

### `/api/invitations` — HU-011

| Método | Ruta | Guard | Nota |
| --- | --- | --- | --- |
| POST | `/accept` | sesión + `CAREGIVER` | canje de la invitación de otro familiar; el token de 32 bytes llega en el cuerpo, por hash en base (colección `caregiverinvitations`) |

### `/api/seniors/activities` y `/api/seniors/:id/logbook` — HU-013 a HU-022

Las rutas de actividades, completado, omisiones, bitácora y progreso están montadas bajo
`/api/seniors` y en la tabla de arriba; los contratos completos, fecha por fecha, están en
`docs/activities-api.md` (HU-013 a HU-020) y `docs/logbook-api.md` (HU-021 y HU-022).

---

## 6. Modelo de datos (Mongoose)

Ocho colecciones documentadas acá; la `sosalerts` del slice SOS no está listada — su esquema vive en el código y su contrato en `docs/sos-api.md`. Todos los tokens se guardan **hasheados**; el valor en claro viaja sólo en el
correo o dentro del QR.

### `users` — `shared/models/User.ts`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `email` | string | **required, unique** |
| `passwordHash` | string | bcrypt |
| `fullName`, `phone` | string | |
| `role` | enum | `CAREGIVER` \| `SENIOR` |
| `emailVerifiedAt` | Date | |
| `verificationTokenHash` / `verificationTokenExpiresAt` | string / Date | `select: false`, índice propio |
| `failedLoginAttempts`, `lockedUntil` | number / Date | bloqueo de login persistido |
| `sessionVersion` | number | cierre de sesión por versión (`sv` del JWT) |
| `redeemFailedAttempts`, `redeemLockedUntil` | number / Date | bloqueo del canje, sobre el documento del adulto mayor |
| `timezone` | string | default `America/Bogota` |
| `linkStatus` | enum | `PENDING` \| `LINKED` |
| `bloodType`, `allergies[]`, `conditions[]`, `medications[]`, `emergencyContact` | mixto | ficha médica |
| `acceptedTermsAt`, `termsVersion`, `ipAddress` | Date/string/string | **evidencia de la Ley 1581** |

### `seniorlinks` — `shared/models/SeniorLink.ts`

`seniorId`, `caregiverId`, `role` (`OWNER`/`FAMILY`), `status` (`ACTIVE`/`REVOKED`), `invitedBy`,
`createdAt`. **Índices únicos compuestos:** `(seniorId, caregiverId)` y `(caregiverId, status)`.

La colección de vínculos es la que resuelve propiedad y permisos: el perfil no lleva `caregiverId`.
Es lo que permite varios familiares con permisos equivalentes (HU-005) sin tocar el perfil.

### `pairing_tokens` — `shared/models/PairingToken.ts`

`seniorId`, `caregiverId`, `tokenHash` (**único**, sha256), `expiresAt`, `usedAt`, `invalidatedAt`,
timestamps. Índice `(seniorId, usedAt, invalidatedAt)` para el *hot path* de invalidación al emitir.

### `password_reset_tokens` — `shared/models/PasswordResetToken.ts`

`tokenHash` (**único**), `userId`, `email` (**único**: un solo enlace vivo por correo), `expiresAt`,
`usedAt`. El índice único sobre `email` permite un *upsert* atómico: pedir un segundo reset no puede
dejar dos enlaces válidos en carrera.

### `caregiverinvitations` — `shared/models/CaregiverInvitation.ts` (HU-011)

`seniorId`, `invitedBy` (de la sesión, nunca del cuerpo), `email` normalizado del invitado,
`tokenHash` (**único**, sha256), `expiresAt` (72 h), `usedAt`, `revokedAt`. Índice único sobre
`tokenHash` y un compuesto `(seniorId, email, usedAt, revokedAt)`: el prefijo sirve a la
invalidación de la pendiente del mismo par al emitir una nueva y al listado de pendientes.

### `activities` — `shared/models/Activity.ts` (HU-013 a HU-020)

`seniorId`, `title`, `status` (`PENDING_APPROVAL`/`APPROVED`/`REJECTED`), `scheduledAt` (instante de
la primera ocurrencia), `timezone` (copiada del perfil al crearse), `repeat` (`ONCE`/`DAILY`/
`WEEKLY`), `seriesId`, `deletedAt`/`deletedBy` (retiro suave), `completedBy`, **`completedAt`**,
`timestamps`. Índices `(seniorId, scheduledAt)` y `(seniorId, status, scheduledAt)`. La marca de
cumplimiento es `completedAt`: el instante del reloj del servidor, con `null` para la pendiente — es
la que distingue la completada de la pendiente en HU-018/HU-019/HU-022.

### `logentries` — `shared/models/LogEntry.ts` (HU-021/HU-022)

`seniorId`, `date` (`YYYY-MM-DD`, día local del perfil), `content` (1..1000 puntos de código),
`createdAt`. Con **`timestamps: false`**: el instante se escribe una vez al crear y ninguna lectura
lo reescribe. Índice `(seniorId, date, createdAt)` para las lecturas por día con orden explícito.

### `locationpoints` — `shared/models/LocationPoint.ts` (HU-027)

`seniorId`, `lat`, `lng`, `accuracy?`, `capturedAt` (el instante de captura del CLIENTE) y
`recordedAt` (el del servidor, leído una vez por pedido). **`timestamps: false`** — ninguno de los
dos instantes es sello de Mongoose. Índices `{ seniorId: 1, capturedAt: -1 }` (la lectura por
perfil) y `{ capturedAt: 1 }` (la purga por fecha de captura). Nunca guarda el token del
dispositivo ni ningún dato de sesión. Cada punto es un documento NUEVO (rastrear es anexar, no
actualizar), la purga a 30 días es un job explícito fuera del proceso (D1) y el consentimiento que
la habilita (`locationConsent: { grantedAt, revokedAt }`) vive en el propio perfil (`users`).

**No hay índices TTL** en ninguna colección: las expiraciones se evalúan en la consulta, no por
limpieza del servidor (deuda en §13).

---

## 7. Seguridad y cumplimiento

| Control | Implementación |
| --- | --- |
| Contraseñas | bcrypt (`BcryptPasswordHasher`); nunca se registran ni se devuelven |
| Sesión | JWT **sólo HS256**, claims `sub`, `role`, `email`, `sv`; `JWT_EXPIRES_IN` con regex `^\d+[smhd]$` |
| Cierre por versión | `sv` del token contra `sessionVersion` del usuario; cambiarla invalida todas las sesiones |
| `JWT_SECRET` ausente en producción | Falla cerrado al construir el slice; el backend no arranca |
| Un solo error de credenciales | Login incorrecto no distingue correo inexistente de contraseña mala |
| Bloqueo de cuenta | `LOCKOUT_MAX_ATTEMPTS` (5) / `LOCKOUT_MINUTES` (15), persistido en el documento |
| Bloqueo de canje | `REDEEM_MAX_ATTEMPTS` (5) / `REDEEM_LOCKOUT_MINUTES` (15), persistido; emitir un QR nuevo lo reinicia |
| Rate limiting | Ventana móvil en memoria con reloj inyectable: `ResendThrottle` (reenvío), `LoginIpThrottle` (login por IP), `ResendThrottle` propio (forgot), `LoginIpThrottle` reutilizado (canje por IP) |
| Trust proxy | `TRUST_PROXY_HOPS` estricto, default `0` (fail closed); con `NODE_ENV=production` y 0, el arranque imprime advertencia porque todos los clientes compartirían un solo bucket |
| Tokens | 32 bytes aleatorios, sha256 en base, un solo uso, TTL por config |
| Ficha médica | Ruta propia, guard de sesión + rol; el detalle público la excluye por proyección |
| Perfil ajeno | `404`, nunca `403` (un `403` confirma que el id existe) |
| QR | `{type:"senior-pairing", token}`; sin PIN; `503` si el codificador devuelve algo que no es imagen |
| Errores | `AppError` con `code` estable; los no operacionales se enmascaran a `500 INTERNAL_ERROR` |
| Logs | Redacción de credenciales en los mensajes de arranque y de Mongo (`redactMongoUrl`, `redactConnectionStrings`) |
| Ley 1581 | Consentimiento obligatorio con evidencia en el servidor: `acceptedTermsAt`, `termsVersion`, `ipAddress`. En el registro **y** en el canje del QR |

### Catálogo de códigos de error efectivamente emitidos

Al corte `8c1c272` el catálogo completo con su tabla de status/código/semántica está en
`docs/error-handling.md`; la lista de abajo son los `code` que `AppError` emite en alguna ruta del
backend al corte `8c1c272`.

`VALIDATION_ERROR`, `INVALID_BODY`, `INVALID_JSON`, `INVALID_EMAIL`, `INVALID_TOKEN`, `WEAK_PASSWORD`,
`ACCOUNT_LOCKED`, `TERMS_NOT_ACCEPTED`, `EMAIL_ALREADY_REGISTERED`, `EMAIL_NOT_VERIFIED`,
`UNAUTHORIZED`, `FORBIDDEN`, `NOT_TRUSTED_CAREGIVER`, `NOT_FOUND`, `SENIOR_NOT_FOUND`,
`SENIOR_ID_REQUIRED`, `ACTIVITY_NOT_FOUND`, `CONFLICT`, `ACTIVITY_EDIT_CLOSED`,
`ACTIVITY_ALREADY_DECIDED`, `ACTIVITY_NOT_APPROVED`, `ACTIVITY_DAY_CLOSED`,
`ACTIVITY_COMPLETION_CONFLICT`, `SENIOR_ALREADY_LINKED`, `CURRENT_OWNER`, `INVITATION_NOT_USABLE`,
`PAYLOAD_TOO_LARGE`, `TOO_MANY_REQUESTS`, `INVALID_NAME`, `INVALID_TIMEZONE`, `INVALID_BLOOD_TYPE`,
`INVALID_ALLERGIES`, `INVALID_CONDITIONS`, `INVALID_MEDICATIONS`, `INVALID_EMERGENCY_CONTACT`,
`INVALID_TITLE`, `INVALID_SCHEDULED_AT`, `INVALID_REPEAT`, `INVALID_DECISION`, `INVALID_DATE`,
`INVALID_PERIOD`, `INVALID_NOTE`, `PAIRING_QR_UNAVAILABLE`, `INTERNAL_ERROR`, `DATABASE_NOT_READY`,
`DATABASE_UNAVAILABLE`.

---

## 8. Configuración

`backend/src/config/env.ts` es el único lugar que lee el entorno, con parseo estricto y *fallback*
declarado por variable. La plantilla comentada es `env.sample`.

### Aplicación y datos

`NODE_ENV`, `PORT` (3500), `MONGO_URL`, `APP_URL`, `TERMS_VERSION` (1.0), `TRUST_PROXY_HOPS` (0-10,
malformado → 0).

### Sesión

`JWT_SECRET` (**obligatorio en producción**), `JWT_EXPIRES_IN` (7d), `EMAIL_VERIFICATION_TTL_HOURS`
(24), `PASSWORD_RESET_TTL_MINUTES` (60), `PAIRING_TTL_MINUTES` (1440 = 24 h).

### Límites

`RESEND_THROTTLE_MAX` (3) / `_WINDOW_MINUTES` (60) · `FORGOT_THROTTLE_MAX` (3) / `_WINDOW_MINUTES`
(60) · `LOCKOUT_MAX_ATTEMPTS` (5) / `LOCKOUT_MINUTES` (15) · `LOGIN_IP_MAX_ATTEMPTS` (20) /
`_WINDOW_MINUTES` (15) · `REDEEM_MAX_ATTEMPTS` (5) / `REDEEM_LOCKOUT_MINUTES` (15) /
`REDEEM_IP_MAX_ATTEMPTS` (20) / `REDEEM_IP_WINDOW_MINUTES` (15) / `REDEEM_RECOVERY_MINUTES` (15).

### Correo

`SMTP_HOST`, `SMTP_PORT` (587), `SMTP_SECURE` (false), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
Sin `SMTP_HOST` el adaptador cae al canal `console`: el enlace se imprime en el log del backend y
**no llega a nadie**. Es el modo correcto en desarrollo y el modo silenciosamente roto en producción
si se olvida configurarlo.

### Sólo en compose

`DATABASE_URL`, `BACKEND_PORT`, `BACKEND_INTERNAL_PORT`. `MONGO_URL` está fijada a propósito en el
compose: un valor viejo de otro proyecto no debe poder pisarla.

---

## 9. Pruebas

**Runner:** Node Test Runner nativo (`node --test tests/*.test.ts`). Sin Jest, sin Vitest, sin
frameworks de mocking. `npm test` corre **sin** MongoDB.

| Grupo | Archivos | Qué cubre |
| --- | --- | --- |
| `auth` | 11 | registro, verificación, reenvío, login, bloqueo, reset, tokens, duplicados, guard de config |
| `configuración` | 3 | `envConfig`, `trustProxy`, `mongoUrlRedaction` |
| `seniors` | 14 | dominio del perfil, vínculos, API HTTP, invitaciones (HU-011), reasignación y desvinculación (HU-012), repositorio y pines de concurrencia contra Mongo |
| `pairing` | 9 | token, emisión, canje, canje/QR/repo contra Mongo, lector y desvinculación del dispositivo |
| `activities` | 26 | crear, repetir, ocurrencias, editar, retirar, aprobar, rutina, completar, omisiones; API, dominio y pines de series contra Mongo |
| `logbook` | 6 | nota de bitácora (HU-021), lecturas por día y avance (HU-022), repositorio y lecturas contra Mongo |
| `infra de pruebas` | 2 | `mongoTestDb` (aislamiento por base `chk-`) y `teardown` |

**Total: 71 suites, 667 casos** (21 contra Mongo). Última corrida con MongoDB: **667 pasan, 0 fallan,
0 saltados** (≈38 s). Sin `MONGO_URL`: 556 pasan y 111 se saltan (los pines).

### Dobles y aislamiento

- `tests/support/registerHarness.ts`: `InMemoryUserRepository` que satisface los puertos de auth,
  `FakePasswordHasher`, `FakeEmailSender`, `CapturingLogger`, y helpers `withServer` / `post` / `get`
  para probar por HTTP real con `fetch`.
- `tests/support/seniorFakes.ts`: `InMemorySeniorRepository`.
- `tests/support/pairingFakes.ts`: repositorios y escritores en memoria, más `FailingQrEncoder` para
  el camino del `503`.
- `tests/support/activityFakes.ts`, `tests/support/logbookFakes.ts`,
  `tests/support/caregiverInvitationFakes.ts`: las mismas fakes para los tres dominios nuevos.
- `tests/support/mongoTestDb.ts`: base efímera con prefijo `chk-` y limpieza por suite.
- Las pruebas se hacen **por la interfaz pública** (HTTP o caso de uso), nunca leyendo el almacén
  interno.

### Pruebas de pin contra MongoDB real

Los 21 archivos `*.mongo.test.ts` corren **sólo** con `MONGO_URL` definida, cada uno contra una base
propia con prefijo `chk-`, y **se niegan** a correr contra un nombre de base que no lleve ese
prefijo. Son los 111 casos saltados sin base. Ahí se verifica lo que un doble en memoria no puede
probar: los índices únicos compuestos, el *upsert* atómico del reset, el canje del QR sin quemar por
carrera, la decisión de una ocurrencia sobre un documento real, la edición de la serie y las lecturas
de bitácora con orden explícito por `createdAt`.

---

## 10. Proceso de trabajo: ODD y revisión nativa

Cada HU se construyó con **Organic Driven Development**:

1. **Autorizar** — alcance explícito del humano, por escrito.
2. **Explorar** el código existente antes de escribir.
3. **Documento de feature** en `odd/tasks/<hu>.md`: encabezado, `## Specs` con `S#` numerados que
   citan textualmente los criterios de aceptación, `## Tasks` con `T#`, y `## Log` al final donde
   `L1` es el pedido original *verbatim* y cada corrección posterior se agrega sin resumir.
4. **Commit de unidad de trabajo** por slice revisable (≈400 líneas), con pruebas y documentación
   junto al comportamiento y mensaje Conventional Commits.
5. **Revisión nativa** de la unidad antes de integrar, con lentes elegidos por lo tocado
   (`risk`, `resilience`, `readability`, `reliability`). Los hallazgos se cerraron en commits
   posteriores: `9f55763`, `a735d5a`, `f2267ce`, `d15b109`, `8b8b1f6`, entre otros.
6. **Verificación** por criterio `S#`, no por “parece que anda”.

### Los 22 documentos de feature

| Archivo | HU | Specs | Tasks |
| --- | --- | --- | --- |
| `hu-001-registro-familiar.md` | HU-001 | 9 | 5 |
| `hu-001-advisory-hardening.md` | HU-001 (hardening) | 5 | 5 |
| `hu-002-confirmacion-correo.md` | HU-002 | 8 | 5 |
| `hu-003-login-bloqueo.md` | HU-003 | 13 | 5 |
| `hu-004-recuperacion-password.md` | HU-004 | 10 | 5 |
| `hu-005-seniors-vinculos.md` | HU-005 + HU-007 | 23 | 6 |
| `hu-008-qr-vinculacion.md` | HU-008 | 22 | 7 |
| `hu-009-canje-qr.md` | HU-009 | 23 | 6 |
| `hu-011-red-cuidadores.md` | HU-011 | — ver doc | — ver doc |
| `hu-012-reasignacion-desvinculacion.md` | HU-012 | — ver doc | — ver doc |
| `hu-013-crear-actividad.md` | HU-013 | 18 | 7 |
| `hu-014-repetir-actividad.md` | HU-014 | 19 | 6 |
| `hu-015-editar-actividad.md` | HU-015 | 20 | 6 |
| `hu-016-eliminar-actividad.md` | HU-016 | 13 | 5 |
| `hu-017-aprobar-actividad.md` | HU-017 | 17 | 12 |
| `hu-018-agenda-del-dia.md` | HU-018 | 4 | 2 |
| `hu-019-confirmar-actividad.md` | HU-019 | 12 | 6 |
| `hu-020-alerta-omision.md` | HU-020 | 8 | 4 |
| `hu-021-nota-bitacora.md` | HU-021 | 7 | 4 |
| `hu-022-bitacora-del-dia.md` | HU-022 | 8 | 4 |
| `chore-higiene-arnes-mongo.md` | (chore, 11 pines Mongo) | 11 | 5 |
| `docs-estado-8c1c272.md` | (este round de documentación) | 3 | 2 |

Con las specs y tasks de cada documento contadas con `grep -c` sobre `odd/tasks/` (los conteos de
HU-011 y HU-012 quedan marcados en sus `## Log`, no fueron recontados para esta tabla). La
completitud no se marca con checkboxes sino que se registra en el `## Log` de cada documento, con la
evidencia y las decisiones tomadas; el trabajo se partió por capa (modelo → persistencia → HTTP) y
no por HU completa, para que cada commit fuera revisable por separado. La revisión nativa de cada
linaje queda registrada en el `## Log` del documento de su HU: HU-021, por ejemplo, fue **aprobada y
quemada** sin corrección obligatoria con siete advisories pagados en commit posterior (entre ellos,
el orden explícito por `createdAt` en las lecturas de bitácora, que es lo que HU-022 pedía).

### Distribución de los commits contados en §1

| Tipo | Cantidad |
| --- | --- |
| `docs` | 59 |
| `test` | 22 |
| `feat` | 22 |
| `fix` | 14 |
| merge | 13 |
| `chore` | 2 |

Contado con `git log --oneline --merges` sobre 8c1c272 y el conteo de §1. De los 13
merges, 11 integran HUs al `main` con asunto `“merge: bring HU-… into main”`:

| Merge | Trae |
| --- | --- |
| Sprint 1 (HU-001 a HU-009) | Registro, verificación de correo, login con bloqueo, recuperación de contraseña, perfiles y vínculos, QR y canje con consentimiento |
| `e4423a7` | HU-013 · crear una actividad |
| `05ed499` | HU-014 · repetir una actividad |
| `1c4207a` | HU-015 · editar una actividad |
| `74a0cae` | HU-016 · eliminar una actividad |
| `5dedd8a` | HU-017 · aprobar la actividad y rutina del día |
| `1eb2224` | HU-018 · agenda del día (pin de paridad) |
| `d19a0ba` | HU-019 · confirmar el cumplimiento |
| `2d8a568` | HU-020 · alerta de omisión |
| `ec97177` | HU-021 · nota de bitácora |
| `8c1c272` | HU-022 · bitácora del día y avance |

Los otros dos (`7126fe5`, `e33ef78`) traen la nota de defectos conocidos del arnés y apuntan el
contrato de revisión a ella. El `chore` es el de higiene del arnés de Mongo.

---

## 11. Documentación disponible

| Archivo | Contenido |
| --- | --- |
| `docs/backlog.md` | Las 30 HU en 3 sprints, con criterios de aceptación y decisiones de producto registradas |
| `docs/flujo-de-trabajo.md` | Contrato operativo: ramas, pruebas, integración, promoción, commits, base de datos de trabajo |
| `docs/auth-api.md` | Contrato HTTP de registro, verificación, login y reset (HU-001 a HU-004) |
| `docs/seniors-api.md` | Contrato del slice de perfiles, ficha médica, red y desvinculación (HU-005, HU-007, HU-011, HU-012) |
| `docs/pairing-api.md` | Contrato de emisión, canje y regeneración del QR (HU-008 a HU-010) |
| `docs/activities-api.md` | Contrato de actividades (HU-013 a HU-020): crear, repetir, editar, retirar, aprobar, rutina, cumplimiento y omisiones |
| `docs/logbook-api.md` | Contrato de bitácora (HU-021/HU-022): nota, lecturas por día y avance |
| `docs/error-handling.md` | Envoltura de error y catálogo de códigos y estados |
| `docs/arnes-defectos-conocidos.md` | Defectos conocidos del arnés de pruebas de Mongo (el contrato de revisión apunta a él) |
| `docs/google-signin.md` | Configuración del cliente OAuth — **declarado, sin implementación** |
| `docs/smtp-setup.md` | Cableado del correo |
| `AGENTS.md` | Contexto y reglas duras del repositorio (§2 ya no está vigente: el árbol actual contradice el estado que describe, ver §14) |
| `.agents/skills/project/` | 14 skills propias derivadas de las HU, obligatorias antes de tocar el código que gobiernan |
| `.agents/skills/vendor/` | 60 skills de terceros copiadas y pineadas, con origen y commit en su README |

Además hay dos documentos sin trackear (`docs/backlog-front.md`, `docs/pantallas-front.md`) que el
trabajo del cliente en paralelo comparte; no están en el corte de esta rama.

---

## 12. Estado por historia de usuario

Leyenda: ✅ implementado y probado · 🟡 parcial · ❌ no iniciado

> Todo el estado de esta sección se verificó contra el árbol de `8c1c272`: el Sprint 2 está completo
> del lado del servidor (HU-013 a HU-022 integradas en `main`), con pruebas de pin contra Mongo.
> Las casillas de los criterios del Sprint 2 del backend están marcadas en `docs/backlog.md` con la
> prueba concreta que las cubre; los criterios de pantalla, accesibilidad, notificaciones y
> almacenamiento del dispositivo siguen abiertos hasta que exista el cliente.

### Sprint 1 — Cuentas, perfil, vinculación (HU-001 a HU-012)

| HU | Título | Estado | Detalle |
| --- | --- | --- | --- |
| HU-001 | Registro de familiar con correo y contraseña | ✅ | Backend completo + evidencia Ley 1581 + hardening de advisories |
| HU-002 | Confirmación del correo electrónico | ✅ | Token de un solo uso, canje atómico, reenvío con throttle, canal `console`/SMTP |
| HU-003 | Inicio de sesión con bloqueo por intentos | ✅ | JWT HS256, `sessionVersion`, bloqueo persistido, límite por IP |
| HU-004 | Recuperación de contraseña | ✅ | Enlace de un solo uso, `TTL` de 60 min, throttle propio, índice único por correo |
| HU-005 | Varios familiares por adulto mayor | ✅ | Colección `seniorlinks`, permisos equivalentes, sin `caregiverId` en el perfil |
| HU-006 | Sesión persistente del familiar | 🟡 | El backend emite y valida la sesión (7d, `expiresAt`); la persistencia en el dispositivo es del cliente, que no existe |
| HU-007 | Perfil del adulto mayor con ficha médica | ✅ | `createSenior` como única fábrica, ficha médica en ruta propia, sin PIN |
| HU-008 | Generar el QR de vinculación | ✅ | Backend completo: token 32 bytes, PNG data URL, invalidación previa, `503` cerrado |
| HU-009 | Vincular el dispositivo con consentimiento | ✅ | Canje de un solo uso, consentimiento previo obligatorio, bloqueo tras 5 fallos, recuperación de respuesta perdida |
| HU-010 | Regenerar el QR | ✅ | Backend completo en `POST /api/pairing/qr`: emitir invalida los no usados, reemplazado responde byte-idéntico a vencido, `expiresAt` real. Los dos criterios del panel son del cliente, que no existe |
| HU-011 | Red de cuidadores y asignación | ✅ | Cinco rutas: invitar (202 siempre), listar pendientes, revocar, aceptar (201) y asignar cuidador principal (etiqueta, no privilegio). Token propio de 32 bytes, sólo `sha256` en base, 72 h; aceptación atómica con la sesión y un único 409 para usado, vencido, revocado, desconocido y ajeno |
| HU-012 | Reasignación y desvinculación | ✅ | Backend completo y con revisión nativa aprobada. `DELETE /api/seniors/:id/device` sube `sessionVersion` y devuelve `linkStatus` a `PENDING`; `DELETE /api/seniors/:id/caregivers/:caregiverId` pasa el vínculo a `REVOKED` y responde `409 CURRENT_OWNER` al principal, que se transfiere primero con `PUT /primary-caregiver`. La aceptación de una invitación reactiva el par revocado. Los dos criterios de cliente (el modal y el aviso en la pantalla de vinculación) son del cliente, que no existe |

### Sprint 2 — Actividades, bitácora, sin conexión (HU-013 a HU-022, HU-029, HU-030)

| HU | Título | Estado | Detalle |
| --- | --- | --- | --- |
| HU-013 | Crear una actividad | ✅ | Integrada en `main` (merge `e4423a7`). `POST /api/seniors/:id/activities` sobre la colección `activities`, con la hora de pared resuelta por el servidor contra el `timezone` del perfil (el hueco de un cambio de horario se rechaza), título de 1 a 60 puntos de código, fecha pasada como advertencia `201` y no como rechazo, nacimiento en `PENDING_APPROVAL` y `warnings` siempre arreglo. Pruebas: `activitiesApi.test.ts`, `createActivity.test.ts`, `activityTimezones.test.ts` |
| HU-014 | Repetir una actividad | ✅ | Integrada en `main` (merge `05ed499`). `repeat` `ONCE`/`DAILY`/`WEEKLY` con `daysOfWeek` y exactamente uno de `endsAt` o `maxOccurrences`, expansión de ocurrencias con hora de pared y `OCCURRENCE_SKIPPED` cuando el día cae en el hueco de un cambio de horario. Pruebas: `activityRepeat.test.ts`, `activityOccurrences.test.ts`, `activitySeries.mongo.test.ts` |
| HU-015 | Editar una actividad | ✅ | Integrada en `main` (merge `1c4207a`). `PATCH /api/seniors/:id/activities/:activityId` reescribe la serie de hoy en adelante sin reemplazar documentos (el `id` sobrevive), no toca el pasado y responde `409 ACTIVITY_EDIT_CLOSED` cuando no queda nada editable. Pruebas: `activitiesEditApi.test.ts`, `activitySeriesEdit.test.ts`, `updateActivity.test.ts` |
| HU-016 | Eliminar una actividad | ✅ | Integrada en `main` (merge `74a0cae`). `DELETE /api/seniors/:id/activities/:activityId` retira la serie sin destruir documentos (`deletedAt`/`deletedBy`), responde `204` idempotente, y una serie con ocurrencias retiradas ya no se edita (`404`). Pruebas: `activitiesRetirementApi.test.ts`, `activityRetirement.test.ts`, `retireActivity.test.ts` |
| HU-017 | Aprobar la actividad y cuidador de confianza | ✅ | Integrada en `main` (merge `5dedd8a`). `PUT …/activities/:activityId/approval` decide **una** ocurrencia —el adulto mayor con su sesión o el familiar con `role: 'OWNER'`—, `403 NOT_TRUSTED_CAREGIVER` al vinculado que no es el de confianza, `409 ACTIVITY_ALREADY_DECIDED` al signo contrario, reapertura a `PENDING_APPROVAL` al reasignar el cuidador principal (hoy en adelante) y `GET …/activities?date=YYYY-MM-DD` con sólo las `APPROVED` del día local. Pruebas: `activityApprovalApi.test.ts`, `activityApprovalReset.test.ts`, `activityApprovalResetApi.test.ts`, `activityRoutineApi.test.ts`, más `activityApprovalDecide.mongo.test.ts`, `activityApprovalReset.mongo.test.ts` y `activityRoutine.mongo.test.ts` |
| HU-018 | Agenda del día | ✅ | Integrada en `main` (merge `1eb2224`). Round de evidencia y contrato: la ruta de la rutina ya distinguía Pendiente/Completada leyendo `completedAt` (no hay un segundo estado derivado del reloj) y el día vacío responde `200` con arreglo. Pin de paridad `activityRoutineApi.test.ts` + pin de orden contra Mongo (`activityRoutine.mongo.test.ts`); la pantalla y los recordatorios locales siguen siendo del cliente. “Aprobada” no es “haberse hecho”: serie la distinción de HU-019 |
| HU-019 | Confirmar el cumplimiento de la actividad | ✅ | Integrada en `main` (merge `d19a0ba`). `PUT`/`DELETE …/activities/:activityId/completion`: confirmar escribe `completedAt` con el reloj del servidor y deshacer borra la marca, ambos sólo para la ocurrencia `APPROVED` del día local de hoy; idempotentes, `409 ACTIVITY_NOT_APPROVED` cuando por aprobar o rechazada, `409 ACTIVITY_DAY_CLOSED` con el pasado, `409 ACTIVITY_COMPLETION_CONFLICT` si la marca cambió dos veces bajo el pedido y `404` byte-idéntico para la ocurrencia retirada. Pruebas: `activityCompletion.test.ts` (plan puro), `activityCompletionApi.test.ts`, `activityCompletion.mongo.test.ts` |
| HU-020 | Alerta de omisión del cuidador | ✅ | Integrada en `main` (merge `2d8a568`). `GET /api/seniors/:id/omissions?date=YYYY-MM-DD` sobre `{ date, graceMinutes, omissions }`: lo que el día esperaba `APPROVED` y no se confirmó ni se canceló, con gracia en minutos (`OMISSION_GRACE_MINUTES`); un día sin omisiones es `200` con arreglo vacío, nunca `404`. La `date` de calendario del perfil se valida antes de la autoridad. Pruebas: `activityOmissionsApi.test.ts` |
| HU-021 | Nota de bitácora | ✅ | Integrada en `main` (merge `ec97177`). `POST /api/seniors/:id/logbook`: nota de 1 a 1000 puntos de código, `date` de calendario del perfil (default: hoy), `createdAt` lo pone el servidor y `logentries` guarda con `timestamps: false`; cualquier campo fuera del contrato responde `400 INVALID_BODY` con `details.field`. Revisión nativa aprobada y quemada con siete advisories pagados en commits posteriores. Pruebas: `logbookNoteApi.test.ts`, `logEntry.test.ts`, `logEntryRepository.mongo.test.ts` |
| HU-022 | Bitácora del día para el adulto mayor | ✅ | Integrada en `main` (merge `8c1c272`). `GET …/logbook?date=YYYY-MM-DD` con las notas del día en orden explícito por `createdAt`, y `GET …/progress?date=&period=day|week|month` con el avance del día (o de la semana / del mes): cuenta completadas (`completedAt`), pendientes y omitidas del período, siempre desde la zona del perfil. Pruebas: `logbookRead.test.ts` (S2: `400 INVALID_PERIOD` antes de la autoridad, `period` ausente = `day`), `logEntryReads.mongo.test.ts`. El detalle de pantalla –lo que el adulto mayor ve primero– sigue abierto: es del cliente |

Las otras dos HUs del sprint son del cliente: HU-029 (funcionar sin conexión — la cola local que
sincronice cuando haya red no existe) y HU-030 (almacenamiento en el dispositivo — la sesión
persistente y la caché de la rutina tampoco). El servidor ni las pide ni las sustituye.

### Sprint 3 — Comunicación, emergencias, ubicación (HU-023 a HU-028)

❌ **Ninguna iniciada.** No hay botón Llamar, ni SOS, ni tarjeta de auxilio, ni centro de alertas, ni
ubicación.

### Clientes

❌ **Ninguno iniciado.** No existe proyecto React Native para el adulto mayor ni para el
familiar/cuidador. Las 14 skills de proyecto ya están escritas (`senior-ui-wcag`, `pairing-link`,
`qr-adapter`, entre otras), así que la especificación de UI está lista aunque el código no. En
paralelo corre el trabajo del cliente en otros worktrees (`adulto-mayor`, `diseno-binarios`), que no
tocan este corte.

**Resumen, contado sobre las tablas de esta sección: 22 HUs en ✅ o 🟡 (21 ✅ y 1 🟡) y 8 sin
iniciar**, sobre las 30 del backlog. Del Sprint 1, once filas aparecen ✅ y HU-006 🟡 (la
persistencia en el dispositivo es del cliente). Del Sprint 2, HU-013 a HU-022 están integradas en
`main`; las pantallas, la notificación local y las HU-029/HU-030 siguen para el cliente. El Sprint 3
sigue en cero. Los conteos salen de las tablas mismas de arriba, no de una verificación nueva.

---

## 13. Brechas y riesgos

Ordenados por gravedad, no por comodidad.

1. **No hay cliente, y la entrega son dos APK.** El anteproyecto promete dos binarios Android
   conviviendo sobre una sola base de código. Hoy hay cero líneas de React Native. Es la brecha más
   grande del proyecto y la que más tiempo de reloj consume, porque no se puede paralelizar con el
   backend: el backend ya está.
2. **CI sin gates.** El workflow de `prod` despliega sin correr `npm test` ni `npm run typecheck`. Un
   commit que rompe la suite llega a producción igual. El riesgo es bajo mientras el deploy sea
   manual y el humano verifique, y alto en cuanto haya más de una persona integrando.
3. **Sin TTL en las colecciones de tokens.** `pairing_tokens` y `password_reset_tokens` crecen sin
   límite. No hay job de limpieza. Con 30 personas no importa; con tráfico real, sí.
4. **Rate limiting en memoria, por proceso.** Con más de una instancia del backend, cada una lleva su
   propio contador y el límite efectivo se multiplica. Documentado en `env.sample`; no resuelto.
5. **El realtime apenas nace y no hay push.** Desde HU-026 el backend tiene el primer canal
   realtime: Socket.IO 4 (`socket.io@^4`, dependencia nueva) sobre el mismo `http.Server`, con
   handshake de sesión y evento `sos:alert` para la alerta SOS (`docs/sos-api.md`). No hay FCM ni
   ninguna pieza que registre el token de dispositivo: quedó declarado como D1 de HU-026. El resto
   de la capa no existe: el realtime del aviso al panel cuando el adulto mayor aprueba o rechaza
   (HU-017, HU-019) y el aviso de desconexión (HU-028). Para HU-020/HU-023 el push con la app
   cerrada sigue siendo lo que falta.
6. **`docs/google-signin.md` describe algo que no está implementado** y que no figura en el Sprint 1
   del backlog. Decisión pendiente: implementarlo o retirar el documento.
7. **Sin `eslint` ni `prettier`.** `tsc --noEmit` cubre tipos, no estilo. La coherencia hoy depende
   de las skills y de la revisión, no de una herramienta.
8. **`AGENTS.md` desactualizado** en tres afirmaciones (ver §2). Cualquier agente o persona que lo lea
   primero recibe un estado equivocado.
9. **El canal `console` del correo es fail-open silencioso.** Sin `SMTP_HOST` en producción, los
   enlaces se imprimen en el log y no llegan a nadie. El sistema no falla: parece funcionar.
10. **`frontend/` quedó como carpeta vacía con `node_modules` residual.** Ruido que confunde sobre
    qué contiene el proyecto.

### Deuda técnica reconocida (no es riesgo, es trabajo pendiente)

- No hay logger estructurado: `console` con redacción manual.
- No hay tests de contrato contra el cliente HTTP tipado (no hay cliente).
- Los advisories de revisión que se difirieron están registrados en cada `odd/tasks/*.md`.

---

## 14. Próximos pasos sugeridos

En este orden, por dependencia y no por gusto:

1. **HU-029 y HU-030 en el cliente:** funcionar sin conexión (la cola local que sincronice cuando
   haya red) y el almacenamiento del dispositivo (sesión persistente, caché de la agenda). Son las
   dos piezas del Sprint 2 que el backend no cubre.
2. **Arrancar el proyecto React Native** con la base compartida (TypeScript, cliente HTTP, modelos
   de dominio) y **dos navegadores raíz separados**, empezando por la app del adulto mayor y su
   pantalla de vinculación (HU-009), que es lo único que hoy puede consumir el backend tal como está.
3. HU-006 del lado del cliente: sesión persistente en almacenamiento seguro, no en memoria.
4. **Actualizar `AGENTS.md`** con el estado real: el actual describe el árbol en la reducción
   `b3a6b0a` (sin `backend/src/`, con `backend/prisma/` como referencia y el frontend “pendiente de
   retiro”), que ya no es el estado del repo; barato, y desbloquea a cualquier colaborador o agente
   que llegue después.
5. **Agregar `npm test` y `npm run typecheck` al workflow** de `prod`, o a un workflow de PR que no
   despliegue.
6. Recién entonces, **Sprint 3**: realtime (Socket.IO), push (FCM), SOS, ubicación.

---

## 15. Cómo correrlo

```bash
# Backend en local, contra el Mongo del compose
cp env.sample .env          # completar JWT_SECRET
docker compose up -d mongo mongo-rs-init
cd backend && npm ci
npm test                    # 667 casos con MONGO_URL (todos pasan); sin ella, 556 con 111 de Mongo saltados
npm run typecheck
npm run build && npm start  # escucha en 3500

# Stack completo
docker compose up -d --build

# Pruebas de pin contra MongoDB real (una base con prefijo chk-)
MONGO_URL="mongodb://127.0.0.1:4301/chk-local?replicaSet=rs0" npm test
```

Reglas de la base de trabajo, en `docs/flujo-de-trabajo.md`: cualquier prueba que escriba datos usa
prefijo identificable (`chk-`, `e2e-`, `smoke-`) y limpia al terminar; contra la base desplegada no
se corren borrados masivos ni `db drop`.

---

*Documento reescrito contra el árbol de `main` en `8c1c2721084ad57a18f6b7bafdb55d3cf1e42595`,
3 de diciembre de 2026. Toda cifra se midió sobre este árbol con los comandos citados en cada
sección (`find`/`wc`/`ls` para tamaños, `npm test` con la `MONGO_URL` de la base de trabajo para la
suite, `grep` para rutas por archivo y colecciones, `git rev-list` para commits y
`git log --merges` para integraciones). Las casillas del backlog marcadas al corte están en
`docs/backlog.md` con la prueba que las cubre. Toda cifra de este informe es verificable con los
comandos de §15.*

---

## 16. Anexo de verificación de las cifras

El script que comprueba las cifras de este documento contra el árbol. Se corrió en `/tmp` (fuera del
repo) y se borra al terminar; su salida es la que confirma §4, §6 y §9.

```bash
set -u
cd /home/trujillo/Proyectos/Plataforma_de_Acompa-amiento_para_Adultos_Mayores
echo "archivos *.test.ts:        $(ls backend/tests/*.test.ts | wc -l)"
echo "  de ellos .mongo.test.ts: $(ls backend/tests/*.mongo.test.ts | wc -l)"
echo "colecciones (models):      $(ls backend/src/shared/models/*.ts | wc -l)"
echo "rutas en seniorRoutes:     $(grep -cE "router\.(get|post|put|patch|delete)\(" backend/src/modules/seniors/infrastructure/seniorRoutes.ts)"
echo "rutas totales en modules:  $(grep -rhoE "router\\.(get|post|put|patch|delete)\\(" backend/src/modules/*/infrastructure/*Routes.ts | wc -l)"
echo "merges en main:            $(git log --oneline --merges main | wc -l)"
echo "commits b3a6b0a..main:     $(git rev-list --count b3a6b0a..main)"
echo "HEAD:                      $(git rev-parse --short main)"
echo "docs de feature en odd/:   $(ls odd/tasks/*.md | wc -l)"
echo "skills de proyecto:        $(ls -d .agents/skills/project/*/ | wc -l)"
```

Salida real en `8c1c272`:

```text
archivos *.test.ts:        71
  de ellos .mongo.test.ts: 21
colecciones (models):      7
rutas en seniorRoutes:     22
rutas totales en modules:  32
merges en main:            38
commits b3a6b0a..main:     183
HEAD:                      8c1c272
docs de feature en odd/:   22
skills de proyecto:        14
```

Lectura: 71 archivos de suite, 21 de ellos contra Mongo real; 7 colecciones en `shared/models`; 22
rutas declaradas en `seniorRoutes.ts` y 32 en todos los routers de módulo; 38 merges en la historia y
183 commits desde la reducción (`b3a6b0a`); 22 documentos de feature en `odd/tasks/` y 14 skills de
proyecto. El conteo de casos (667) sale de la corrida de §9, no de un archivo.

---

## Anexo — corte suplementario (9 de diciembre de 2026)

> Medido sobre el árbol al cierre de esta pasada. Corrige lo que el cuerpo del documento (corte
> `8c1c272`) dejó desactualizado; el cuerpo se conserva como corte del 3 de diciembre.

**`main` al corte: `549ebd8`** (`4f707e3` merge de docs de pantallas front + HU-024/026/027/028 + página `verify-email`).

### Qué entró desde `8c1c272`

- **Sprint 3 del servidor completo:** HU-024 (alerta SOS por presión sostenida, merge `c616104`),
  HU-026 (recibir y atender la alerta, `d4bc586`), HU-027 (ubicación con consentimiento revocable,
  purga a 30 días y puntos de rastreo, `289e8cf`), HU-028 (desconexión: latido derivado de la
  actividad, escaneo de silencio en proceso, aviso por canal autenticado, merges `9858d16`/`55e86c9`).
  Reabrió además la lectura médica del propio senior (`49becd8`, `fix/ruta-medica-senior`).
- **Página `GET /verify-email`** (HU-002): destino del enlace del correo, que antes caía en 404. El
  GET jamás confirma (los prefetchers de correo queman el token de un solo uso); sirve la página con
  el botón que llama al `POST /api/auth/verify-email` real. Merge `549ebd8`.
- Volumen `8c1c272..main`: 127 archivos, +18.692 / −299 líneas.

### Verificación de esta pasada

- Suite completa sin Mongo: **803 casos, 671 pass, 0 fallas, 132 saltados** (los 21 suites
  `*.mongo.test.ts` requieren el replica set local); `tsc --noEmit` limpio.
- Revisión nativa de la página `verify-email`: dos linajes aprobados y quemados
  (`review-d00bbf152d440382` sobre el feat, `review-04c9e65ad03af348` sobre el rango con el fix del
  advisory R3-001). Advisory diferidos: headers de refuerzo (CSP/X-Frame-Options), `response.json()`
  incondicional, aserción E2E directa del invariante D1.
- **Deploy a producción verificado:** push a `prod`, workflow `prod.yml` run `48387973274`
  success (1m17s, `docker compose up -d --build` por SSH). La API vive en
  `https://adulto-mayor.apolobyte.online/api`.

### El cliente: la app existe (corrige «no hay ninguna aplicación cliente»)

- **Rama `chore/scaffold-rn-doble-binario`** en el worktree `.worktrees/adulto-mayor`:
  **52 commits sobre `main`** al corte, sin mergear.
- `mobile/` con los dos binarios (`index.adulto.js` / `index.familiar.js` por flavors de Gradle,
  `-Pbinario=adulto|familiar`, `applicationId` `com.acompanamiento.adulto` / `.familiar`).
- **Pantallas:** auth completa del familiar (registro, login, olvido/nueva clave y **pendiente de
  verificación** con reenvío acotado y «Ir a entrar» tras confirmar; el `403 EMAIL_NOT_VERIFIED`
  del login ofrece ir a la pantalla de verificación — nadie queda trabado), rutina del día del
  adulto (P11/P12 con confirmación y deshacer), vínculo por QR (P10), banda SOS, ficha médica,
  navegador raíz por binario. Suite del front en `mobile/` con Jest.
- **APK compilados:** `android/app/build/outputs/apk/{adulto,familiar}/release/app-*-release.apk`.
- Defectos ya corregidos en la rama: permiso `CAMERA` en el manifiesto, orientación, un solo JS por
  flavor, validación del `201` del canje por campos y no por cantidad de claves.
- Pendiente conocido: `APP_URL` del APK apunta al loopback del emulador (`10.0.2.2`); para prueba
  en teléfono físico hay que apuntar a la API de prod (https) o LAN con cleartext habilitado.
  Integrar la rama a `main` es la tarea abierta.

### Worktrees del clone

| Worktree | Rama | Corte | Qué es |
| --- | --- | --- | --- |
| `.` (principal) | `main` | `549ebd8` | backend + docs, todo lo integrado |
| `.worktrees/adulto-mayor` | `chore/scaffold-rn-doble-binario` | `2b72f99` | **la app React Native**, 52 commits sobre `main`, sin mergear |
| `.worktrees/diseno-binarios` | `chore/diseno-front-adulto-mayor` | `d19594e` | diseño de las pantallas del binario adulto |
| `.worktrees/integracion-main` | `prod` | `4f707e3` | rama de producción (un commit atrás de `main`) |
| `.worktrees/ruta-medica-senior` | `fix/ruta-medica-senior` | `0c5e778` | lectura médica del senior (ya integrada) |

### Documentación del flujo de verificación (sin commitear al corte)

`docs/auth-api.md` registra el requisito del flujo en la app: la pantalla «Revisá tu correo» ofrece
siempre «Ya verifiqué mi correo → Iniciar sesión»; `403 EMAIL_NOT_VERIFIED` vuelve al aviso con
reenvío; el éxito avanza a la sesión. La verificación web NO emite ni entrega sesión (D1 vigente).
Coincide con lo que la app ya implementa. En `AGENTS.md` se corrigió el estado (la app existe) y se
sumaron al índice las skills `bitacora-hexagonal`, `sos-hexagonal` y `device-hexagonal`.

### Deuda viva al corte

- Mergear `chore/scaffold-rn-doble-binario` a `main` (los APK dependen de esa rama).
- `AGENTS.md`/`docs/estado-del-proyecto.md` deben actualizarse al integrar el cliente, no antes del
  próximo desastre de desactualización: esta nota es la corrección de dos documentos vencidos.
- Casillas del `docs/backlog.md`: 45 marcadas (criterios del servidor con prueba); las de pantalla
  del cliente se marcan al integrar la rama de la app.
- Advisory de la página `verify-email` (tres, arriba) y los diferidos históricos del canal `console`
  en producción (decisión del humano: fallar cerrado cambia el arranque).

---

## Anexo — corte del cliente, rama `feat/bitacora-front` (17 commits sobre `main` en `34de52c`)

**Qué se construyó en esta ronda**, todo del lado cliente sobre contratos ya congelados, con su
documento en `odd/tasks/` y sus specs `S#`:

| Pantalla | HU | Estado |
| --- | --- | --- |
| P20 · Bitácora | 021–022 | ✅ familiar (nota, notas del día, avance `day`/`week`/`month`) y senior (lectura, sin compositor) |
| P19 · Aprobación | 017 | ✅ el cuidador de confianza decide una ocurrencia; el control se oculta a quien no puede |
| P22 · Centro de alertas SOS | 026 | ✅ alerta abierta + realtime `sos:alert` + «Atendida»; **mapa diferido** (dependencia nativa) y **push FCM diferido** (el servidor no tiene ruta de registro de token) |
| P23 · Ubicación | 027 | ✅ consentimiento (otorgar/revocar) y cadencia de 30 min en el binario senior + coordenadas del toque en el SOS; **GPS nativo pendiente**: no hay módulo de geolocalización instalado, así que el teléfono reporta «sin medición» y nunca inventa coordenadas |
| P24 · Aviso de desconexión | 028 | ✅ banda del panel alimentada por `device:disconnected` |
| P25 · Colas offline | 029–030 | ✅ cola persistente de confirmaciones y política de la cola de SOS (espera creciente, independencia entre alertas, la fuera de ventana se informa y no se borra) |

**Medido, no estimado:** `npx jest` en `mobile/` → **99 suites, 1121 casos, 0 fallas**; `npm run
typecheck` y `npm run lint` limpios. Backend sin cambios en esta ronda: **803 casos en verde** con
`MONGO_URL` (que necesita `directConnection=true`).

**Puertos compartidos nuevos:** `mobile/src/compartido/bitacora/` (contrato de la bitácora para los dos
binarios) y `mobile/src/compartido/realtime/` (Socket.IO detrás de un puerto angosto, con
`sos:alert` y `device:disconnected`). Dependencia nueva: `socket.io-client` (JavaScript puro, no toca
Android).

**Deuda viva de esta ronda:** mapa (`react-native-maps` + decisión de teselas), GPS nativo
(dependencia), push FCM (ruta de registro en el servidor), escala de espera duplicada entre las dos
colas (mover a `compartido/` al partir la rama en slices), y las pruebas de dispositivo de cada pantalla
senior (40 cm, 100 %/200 %, TalkBack, modo avión, app reiniciada), declaradas y **no** afirmadas.

**Revisión nativa:** el candidato `main..feat/bitacora-front` excede el presupuesto de contexto del
revisor (`lens_context_budget_exceeded`, acción nativa `stop`). La recuperación indicada por el
proveedor es revisar candidatos más chicos —por unidad de trabajo, en secuencia encadenada—, no
reintentar el candidato completo.

### Revisión nativa: dos intentos, un stop del proveedor

- **Intento 1** (candidato `main..feat/bitacora-front`, 86 rutas): `lens_context_budget_exceeded`,
  acción nativa `stop`, sin autoridad creada.
- **Intento 2** (reducido a la unidad P20a: `git checkout 1cc30ae`, inspect con
  `baseRef=main, committedOnly`, 15 rutas): el `inspect` aceptó el alcance reducido, pero el `START`
  volvió a proyectar el candidato completo —su `next_transition` resolvió `base-ref=549ebd8` y
  `base_tree=30e13e1`— y volvió a fallar con el mismo código.
- **Consecuencia:** la revisión de esta rama **queda debida**. El proveedor indica revisar candidatos
  más chicos y prohíbe reintentar el mismo; para que eso funcione, el alcance reducido tiene que llegar
  al `START`, cosa que hoy no ocurre (`inspect` lo respeta, `START` lo descarta).
- **No se mergeó nada por esto:** la rama queda pendiente de revisión y la decisión de integrarla
  vuelve al humano, con el defecto del alcance anotado.

### Revisión nativa por unidad — estado al corte

El mecanismo quedó probado: para revisar una unidad hay que **checkoutear su commit** y mandar el
`baseRef` explícito **también en el `START`** (si sólo va en el `inspect`, el `START` re-proyecta el
candidato completo y muere por presupuesto). Consumo medido: 2 corridas de revisor + 1 de refuter por
unidad.

| Unidad | Lineage | Resultado |
| --- | --- | --- |
| P20a `main..1cc30ae` (15 archivos, 1.459 líneas) | `review-68bcce1a23943e6f` | **1 hallazgo CRITICAL** (R3-001, reliability, introducido). Corrección acotada aprobada (170 líneas) y aplicada en `3c57f78`: el borrador pasó al gancho y sólo se limpia el texto efectivamente enviado. Pruebas: 201 limpia, 400 no borra, envío en vuelo no pierde lo nuevo |
| P20b `1cc30ae..4b63b94` (12 archivos, 929 líneas) | `review-1d8d8365bfc59a02` | `escalated` → `stop` (`native_stop_required`): R3-001 **corroborado** (ya corregido en el tip) y **R2-001** (readability) escalado por causalidad desconocida — el proveedor no entrega el texto del claim, así que no se puede evaluar ni relatar |

**Pendiente de revisión:** P20c, P19, P22, P23, P24, P25 y el commit de corrección `3c57f78`. Cada uno
es su propia ronda (checkout del commit + `inspect`/`START` con `baseRef`).

### Revisión de P20c — límite del modelo, no del candidato

`review-3e277aeea25a898c` (unidad P20c, 14 archivos, 1.479 líneas):

- **`review-readability`**: admitido (resultado 3.628 bytes, sin hallazgos severos).
- **`review-reliability`**: **dos corridas fallidas** con el mismo modelo configurado
  (`nan/deepseek-v4-flash`), mismo motivo y sin veredicto: agota el techo de salida razonando
  (50.341 y 50.578 tokens de `reasoning`, `stopReason: length`, `textChars: 0`). El transporte lo
  dice explícito: *«Route this lens to a reviewer model with a sufficient output ceiling, raise the
  output budget, or reduce reasoning»*. No se infiere ningún defecto del candidato.
- **Estado:** la lineage queda `reviewing` con un slot pendiente. Desbloquearla exige cambiar el
  modelo configurado para `review-reliability` (o su techo de salida), que es configuración de
  `gentle-ai`, no del repositorio. No se reintenta el mismo modelo: el segundo intento repitió la
  causa.

### P24 — APROBADA, y la prueba de que partir más chico funciona

`review-6354ebca9912090e` (unidad P24, 9 archivos, 910 líneas): **aprobada**, con los dos lentes
terminados en la misma corrida — readability 62 s y reliability 164 s, con prompts de 57,8 KB frente a
los 80 KB de P20c. La diferencia de tamaño es lo que decide si el revisor de reliability termina o
agota su techo de salida razonando.

**Método confirmado:** candidato chico (≈900 líneas, ≈58 KB de prompt) y el `baseRef` explícito en el
`START`. Con eso el lente crítico que encontró R3-001 vuelve a estar disponible.

**Umbral medido (dato nuevo):** el mismo lente falló sobre candidatos de 1.216 líneas (colas de P25)
y 1.479 (P20c), y terminó sobre 910 (P24) y 1.459 (P20a). El tamaño no es la única variable, pero con
~1.200 líneas o más la corrida se cae por techo de razonamiento de forma intermitente. Para la cola que
queda, partir en candidatos de **~400–500 líneas** (una pieza y su prueba) es lo que da margen.

**Hallazgos informativos (no bloquean nada, son trabajo posterior):** R2-001/R3-001 el ref `vivo` se
apaga al desmontar y no se re-arma (StrictMode/Fast Refresh dejaría las suscripciones sordas); R2-002
la zona por defecto escrita como literal; R3-002 un evento fuera de orden puede pisar un aviso más
nuevo; R3-003 un `lastSeenAt` o una zona inválidos lanzan `RangeError` durante el render y tumban el
panel.

### Cómo se construyen los dos APK (medido en esta máquina)

```bash
export JAVA_HOME=$(mise where java@21.0.13+9.0.LTS)   # java no tiene default global acá
export PATH="$JAVA_HOME/bin:$PATH"
export ANDROID_HOME="$HOME/Android/Sdk"
cd mobile/android
./gradlew assembleAdultoRelease   -Pbinario=adulto   --no-daemon
./gradlew assembleFamiliarRelease -Pbinario=familiar --no-daemon
```

- **Una variante por invocación y con `-Pbinario` explícito.** Sin la propiedad el proyecto cae
  en `adulto`; pedir las dos tareas en un mismo comando lo bloquea el `build.gradle` a propósito
  (los dos APK saldrían con el mismo JS). En esta ronda se emitió un `app-familiar-release.apk` sin
  la propiedad y llevaba el JS del adulto: se detectó leyendo el bundle y se rehizo.
- **La clave del mapa no está en el repo**: `MAPS_API_KEY` en `~/.gradle/gradle.properties` alimenta
  el `manifestPlaceholder` y se verifica en el APK con
  `aapt2 dump xmltree <apk> --file AndroidManifest.xml | grep -A2 geo.API_KEY`.
- **Verificación del bundle:** `unzip -p <apk> assets/index.android.bundle` y buscar cadenas
  exclusivas de cada binario («Pedir ayuda» / «Probar de vuelta» en el adulto; «Panel del familiar»,
  «Agregar nota», «Aprobar» en el familiar). Ojo: el bytecode de Hermes escapa los acentos, así que
  las cadenas con tilde no aparecen como UTF-8 — usar cadenas ASCII para sondear.
- Firma: `apksigner verify --print-certs` → `CN=Acompanamiento Adultos Mayores`,
  SHA-1 `0226e1fdff93abaa7b8ec196648e7d8803b3c8e1` en los dos.
