# Estado del proyecto — Plataforma de Acompañamiento para Adultos Mayores

> **Corte vigente — 13 de diciembre de 2026, `origin/main` en
> `d204412be8447123fc4383d2fb611ec28d7efdbb` (`d204412`).** Este cuerpo se escribió en el corte
> `8c1c272`/`549ebd8` y, al medirlo contra el árbol de hoy, **varias de sus afirmaciones ya eran
> falsas**: el cliente React Native está en `main`, el Sprint 3 del servidor está integrado y existe
> un módulo `network` que este documento no conocía. Los cortes anteriores quedan como historia, no
> como estado. **El estado es lo que dice este bloque más lo que corrige el anexo §17**, que registra
> cada desvío con su evidencia (`path:line`, comandos y su salida). Donde el cuerpo de §1–§15 y §17
> discrepen, gana §17.
>
> Documento de estado técnico. Fecha de corte original: `main` en `8c1c2721084ad57a18f6b7bafdb55d3cf1e42595`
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
>
> **Adenda — 9 de diciembre de 2026, rama `dev-kevin`.** Se integró `origin/prod` (`549ebd8`, merge
> limpio) en `dev-kevin`. Lo que trae sobre el corte `8c1c272` de arriba:
> 1. **HU-002 — página destino del enlace de verificación.** `GET /verify-email` (ruta raíz, fuera de
>    `/api`, en `backend/src/modules/auth/infrastructure/VerifyEmailPage.ts`) sirve la página HTML que
>    ofrece el botón «Confirmar mi correo», que llama a `POST /api/auth/verify-email`. El GET **nunca
>    confirma por sí solo** (D1: los escáneres de correo lo abrirían y quemarían el token); sin token
>    responde la misma página con el aviso de enlace no válido, y el token de la query jamás se
>    interpola en el HTML. Contrato en `docs/auth-api.md` (sección «Página destino del enlace»).
>    Prueba: `backend/tests/verifyEmailPage.test.ts`.
> 2. **Cifras de prueba medidas hoy sobre este árbol** (sin `MONGO_URL`): 803 casos, **671 pasan,
>    0 fallan, 132 saltados** (los pines contra Mongo) en ≈153 s; 115 archivos de prueba, 25 de ellos
>    contra MongoDB real. Las secciones 1–16 conservan el corte `8c1c272` de `main`; estas cifras
>    incluyen además el trabajo posterior acumulado en `dev-kevin`.
> 3. **Ahora trackeados en esta rama** (antes estaban sin trackear o fuera del corte): los contratos
>    de pantalla del cliente (`docs/pantallas-front.md`, `docs/backlog-front.md`), los artboards de
>    diseño (`design/adulto-mayor-flujo/`, `design/cuidador-flujo/`), los mockups
>    (`mockup-de-adulto-mayor/`) y el proyecto del cliente (`mobile-app/`), en construcción en
>    `dev-kevin` y todavía sin integrar a `main`.
> 4. **`docs/sos-api.md`** quedó actualizado con la redacción de la desconexión del dispositivo
>    (HU-028, contrato del latido derivado).

---

## 1. Resumen ejecutivo

**Lo que hay:** un backend completo y funcional —cuentas, vinculación, perfiles, actividades,
bitácora, alertas SOS, ubicación y red de cuidadores (HU-001 a HU-028 del lado del servidor)—, escrito
en TypeScript estricto sobre Express 4 + MongoDB/Mongoose, con Vertical Slicing sobre Hexagonal y
**nueve módulos** bajo `backend/src/modules/`: `auth`, `seniors`, `pairing`, `network`, `activities`,
`logbook`, `sos`, `location` y `device`. **Y un cliente React Native integrado en `main`**: la carpeta
`mobile/` con los dos binarios Android, la app del adulto mayor y la del familiar/cuidador.

**Lo que falta, medido sobre el árbol y no sobre el relato:** el cliente va por la mitad. Hecho:
auth completo del familiar (registro, login, verificación con «Ir a entrar», olvido y nueva clave),
rutina del día del adulto mayor con confirmación y deshacer, vínculo por QR y re-vinculación, banda y
botón SOS, ficha médica con «Llamar», aviso de desvinculación, sesión persistente y navegador raíz por
binario. **No hecho:** el panel dual del cuidador con asignaciones —el backend de `/api/network`
existe y ninguna pantalla lo consume—, el centro de alertas SOS con mapa, `react-native-maps`, todo
push (FCM no aparece ni en `backend/` ni en `mobile/`), y las dos HUs sin conexión (HU-029/HU-030,
cero código). El canal realtime sí existe y sí está probado: `SosRealtime.ts` y el puerto
`DeviceRealtimeNotifierPort`, ambos del lado del servidor.

**Cifras del rewrite y del cliente** (desde la reducción del repo en `b3a6b0a` hasta `origin/main` en
`d204412`, medidas con los comandos de §15):

| Métrica | Valor |
| --- | --- |
| Commits desde la reducción (`b3a6b0a..origin/main`) | 317 |
| Archivos TypeScript en `backend/src/` | 197 |
| Líneas en `backend/src/` | 21.129 |
| Archivos de prueba en `backend/tests/` | 112 (84 suites + 28 contra Mongo) |
| Líneas en `backend/tests/` | 38.446 |
| Archivos del cliente en `mobile/` | 250 (205 `.ts`/`.tsx`) |
| Líneas en `mobile/` | 51.429 |
| Casos de prueba del servidor | 898 |
| Suite con MongoDB (`npm test` + `MONGO_URL` con `directConnection=true`) | **898 pasan, 0 fallan, 0 saltados** (54 s) |
| Suite sin `MONGO_URL` | 898 contados: **749 pasan, 0 fallan**, 149 saltados |
| Documentos de feature en `odd/tasks/` | 45 |
| Skills de proyecto en `.agents/skills/project/` | 16 |
| Documentos y contratos en `docs/` | 16 archivos `.md` |

Las **dos fallas sin `MONGO_URL` que tenía esta suite ya están arregladas** (commit de este round):
el `after` de `networkRepository.mongo.test.ts` y de `caregiverAssignmentRepository.mongo.test.ts`
afirmaba `dropped === true` aunque el pin se hubiera salteado —sin `MONGO_URL` el guard rechaza la
base, el teardown no borra nada y la aserción reventaba—. Ahora los dos consultan el mismo guard que
el pin, como el resto de los archivos `.mongo.test.ts`. Dos archivos rojos en el comando que el README
te dice que corras entrenan a ignorar el rojo, así que la suite rápida también tiene que estar verde.
| Documentos de feature en `odd/tasks/` | 22 |
| Skills de proyecto en `.agents/skills/project/` | 14 |
| Contratos HTTP en `docs/` | 7 (`auth-api`, `seniors-api`, `pairing-api`, `activities-api`, `logbook-api`, `error-handling`, `smtp-setup`) |

Los saltados sin Mongo no son fallos: son los pines contra MongoDB real, que sólo corren con
`MONGO_URL` definida y una base con prefijo `chk-`. Con la base de trabajo del compose definida y
`directConnection=true`, los 898 corren y pasan.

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

| HU | Título | Estado | Detalle |
| --- | --- | --- | --- |
| HU-023 | Botón Llamar del adulto mayor | ✅ cliente | `mobile/src/adulto/medico/ui/PantallaFichaMedica.tsx` abre el marcador con `tel:`; la app del adulto mayor no escribe credenciales |
| HU-024 | SOS con presión sostenida | ✅ | Servidor: `POST /api/seniors/:id/sos` (`seniorRoutes.ts:155`), una sola alerta abierta por perfil, `SENIOR_SELF` obligatorio. Cliente: `mobile/src/adulto/sos/` |
| HU-025 | Tarjeta de auxilio médico | ✅ cliente | `PantallaFichaMedica.tsx`, legible por el adulto mayor sobre `GET /api/seniors/:id/medical` con `requireActivityActor` |
| HU-026 | Recibir y atender la alerta | 🟡 | Servidor completo: `POST …/sos/attend` (`seniorRoutes.ts:167`) y canal `sos:alert` (`SosRealtime.ts`). **Falta el centro de alertas con mapa en el binario familiar**: `mobile/src/familiar/` no tiene pantalla de SOS ni de mapa |
| HU-027 | Ubicación del adulto mayor | 🟡 | Servidor completo: `POST`/`GET /api/seniors/:id/location` (`seniorRoutes.ts:177,188`), colección `locationpoints`. Cliente: envía puntos; **leer y dibujar el día en un mapa no existe** (`react-native-maps` no está en `mobile/package.json`) |
| HU-028 | Aviso de desconexión | 🟡 | Servidor: latido derivado, detector por lectura, puerto realtime + push. Cliente: sin pantalla de aviso; el canal real cae a `console` porque no hay FCM |

El servidor del Sprint 3 está entero y probado; lo que falta del sprint es **la mitad de cliente**:
centro de alertas, mapa y push. Un `🟡` acá no significa «a medias en el servidor».

### Clientes

✅ **Integrados en `main`.** El proyecto React Native vive en `mobile/` (250 archivos versionados en
`origin/main`), compila **dos APK** desde una sola base —dos entrypoints, `index.adulto.js` e
`index.familiar.js`, por flavors de Gradle (`-Pbinario=adulto|familiar`)— y **no comparte pantallas**:
cada binario tiene su navegador raíz.

- **Adulto mayor** (`mobile/src/adulto/`): `rutina` (agenda del día, confirmar y deshacer, recordatorios
  locales), `sos` (presión sostenida), `medico` (tarjeta de auxilio y «Llamar»), `vinculo`,
  `desvinculacion` (aviso de perfil desvinculado) y `tema`. Regido por `senior-ui-wcag`: 20 pt mínimo,
  áreas de 48×48, cero credenciales.
- **Familiar/cuidador** (`mobile/src/familiar/`): `auth`, `perfiles` (alta y ficha médica), `pairing`
  (emisión, regeneración y canje), `actividades` (crear, aprobar, editar, retirar) y `navegador`
  (panel dual).
- **Compartido**: cliente HTTP tipado, modelos de dominio, sesión sobre Keystore + MMKV.

**Pendiente de cliente, no de servidor:** panel del cuidador con asignaciones (HU-011/rol cuidador T3),
centro de alertas SOS con mapa (HU-026/HU-027), cualquier push (HU-020/HU-023/HU-028 con la app
cerrada) y la cola sin conexión (HU-029/HU-030).

**Resumen, contado sobre las tablas de esta sección al corte vigente:** de las 30 HU del backlog, el
**servidor** tiene HU-001 a HU-028 implementadas y probadas; del **cliente** están hechas las del
adulto mayor (rutina, SOS, ficha médica, vínculo) y las del familiar hasta actividades y vínculo, y
faltan las seis piezas listadas arriba más HU-029/HU-030. El detalle por HU y su evidencia está en
`docs/backlog.md` y `docs/backlog-front.md`.

---

## 13. Brechas y riesgos

Ordenados por gravedad, no por comodidad.

1. **El cliente va por la mitad y la entrega son dos APK.** El riesgo ya no es «no hay cliente» sino
   **el desbalance**: el servidor está completo y probado hasta HU-028, y del cliente faltan el panel
   del cuidador con asignaciones, el centro de alertas SOS con mapa, todo push y la cola sin conexión.
   Un backend que nadie consume no se puede demostrar: la verificación de esas HUs queda pendiente de
   que exista la pantalla.
2. **CI sin gates.** El workflow de `prod` despliega sin correr `npm test` ni `npm run typecheck`. Un
   commit que rompe la suite llega a producción igual. El riesgo es bajo mientras el deploy sea
   manual y el humano verifique, y alto en cuanto haya más de una persona integrando.
3. **Sin TTL en las colecciones de tokens.** `pairing_tokens` y `password_reset_tokens` crecen sin
   límite. No hay job de limpieza. Con 30 personas no importa; con tráfico real, sí.
4. **Rate limiting en memoria, por proceso.** Con más de una instancia del backend, cada una lleva su
   propio contador y el límite efectivo se multiplica. Documentado en `env.sample`; no resuelto.
5. **Hay realtime y no hay push.** El servidor tiene Socket.IO 4 sobre el mismo `http.Server` con
   handshake de sesión: `sos:alert` en `SosRealtime.ts` y el puerto `DeviceRealtimeNotifierPort` para
   el aviso de desconexión. Lo que falta es la otra mitad: **FCM no existe** (cero referencias en
   `backend/` y en `mobile/`), así que con la app cerrada no llega nada, y el canal de dispositivo
   cae a `console`. Tampoco hay realtime para la aprobación del adulto mayor (HU-017/HU-019): esa
   pantalla del familiar relee, no escucha.
6. **`docs/google-signin.md` describe algo que no está implementado** y que no figura en el Sprint 1
   del backlog. Decisión pendiente: implementarlo o retirar el documento.
7. **Sin `eslint` ni `prettier` en el backend.** `tsc --noEmit` cubre tipos, no estilo, y la coherencia
   depende de las skills y de la revisión. El cliente **sí** tiene lint (`mobile/.eslintrc.js`): la
   deuda es del servidor y es desigual a propósito.
8. ~~`AGENTS.md` desactualizado~~ **Corregido en este mismo round** (§17): el archivo ya no describe la
   reducción `b3a6b0a`.
9. **El canal `console` del correo es fail-open silencioso.** Sin `SMTP_HOST` en producción, los
   enlaces se imprimen en el log y no llegan a nadie. El sistema no falla: parece funcionar.
10. **`frontend/` quedó como residuo sin versionar**: sólo `dist/` y `node_modules/` (68 MB), cero
    archivos rastreados por git. No está en el compose y no confunde a un agente que lea el árbol de
    git, pero sigue ocupando disco y aparece en `ls`. Borrarlo es una decisión del humano.

### Deuda técnica reconocida (no es riesgo, es trabajo pendiente)

- No hay logger estructurado: `console` con redacción manual.
- No hay tests de contrato contra el cliente HTTP tipado (no hay cliente).
- Los advisories de revisión que se difirieron están registrados en cada `odd/tasks/*.md`.

---

## 14. Próximos pasos sugeridos

En este orden, por dependencia y no por gusto: primero lo que el servidor ya sabe hacer y el cliente
todavía no muestra, después lo que falta en las dos puntas.

1. **Panel dual del cuidador con asignaciones (rol cuidador T3).** El backend está: `/api/network`
   (QR propio, canje, listado de cuidadores), `POST`/`GET`/`PUT`/`DELETE /api/seniors/:id/assignments`
   y la autoridad por RELACIÓN. Falta la UI en `mobile/src/familiar/`; hoy ninguna pantalla consume
   `/api/network`.
2. **Centro de alertas SOS con mapa (HU-026/HU-027).** `sos:alert` ya se emite y la ubicación ya se
   guarda; falta la pantalla del familiar y `react-native-maps`.
3. **Push real (FCM).** Es la precondición del aviso de omisión (HU-020) y del de desconexión
   (HU-028) con la app cerrada. Sin esto el canal existe y no llega.
4. **HU-029 y HU-030:** cola sin conexión y caché de la agenda en el dispositivo. Cero código hoy.
5. **Gates de CI:** `npm test` y `npm run typecheck` en un workflow de PR que no despliegue. Hoy `prod`
   despliega sin correr la suite.
6. **Cerrar los tres pendientes de decisión** (§17): App Link del correo, canal `console` del mail en
   producción y `docs/google-signin.md` (implementar o retirar).

El detalle de cada pieza de cliente pendiente —qué ruta del servidor la alimenta, qué archivos crear en
`mobile/`, cómo se verifica y qué decisión la bloquea— está en **`docs/pendientes-cliente.md`**, escrito
para retomarse en otra sesión sin volver a investigar.

---

## 15. Cómo correrlo

```bash
# Backend en local, contra el Mongo del compose
cp env.sample .env          # completar JWT_SECRET
docker compose up -d mongo mongo-rs-init
cd backend && npm ci
npm test                    # sin MONGO_URL: la suite rápida; los pines contra Mongo se saltean
npm run typecheck
npm run build && npm start  # escucha en 3500

# Stack completo
docker compose up -d --build

# Pruebas de pin contra MongoDB real (una base con prefijo chk-)
MONGO_URL="mongodb://127.0.0.1:4301/chk-local?directConnection=true" npm test
```

**`directConnection=true`, no `replicaSet=rs0`.** Desde el host, `?replicaSet=rs0` hace que el driver
descubra el set y reciba el hostname que el contenedor anuncia (`mongo:27017`), que no resuelve fuera
de la red del compose: los 162 casos de Mongo fallan con `getaddrinfo EAI_AGAIN mongo`. Con
`directConnection=true` se conecta al miembrosingle del set y las transacciones funcionan.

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

## Anexo — corte suplementario (9 de diciembre de 2026) · **histórico, superado por §17**

> Se conserva como registro de lo que se verificó en ese corte. Sus afirmaciones sobre el cliente
> («52 commits sin mergear», «en `main` nadie consume el realtime») **ya no son ciertas**: el anexo §17
> las mide contra `origin/main` en `d204412`. Para el estado vigente, gana §17.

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

### Re-vincular el teléfono (rama `feat/revincular-dispositivo`)

Implementado y verificado: emitir un QR sobre un perfil ya vinculado deja de responder `409`, y el
cambio de dispositivo ocurre **al canjear** —el teléfono nuevo adopta el perfil, sube el
`sessionVersion` y el JWT del viejo muere en ese acto—. `819/819` con Mongo; `docs/error-handling.md`
y las skills `pairing-generator` y `pairing-link` actualizadas con el `409` que ya no aplica.

**Revisión nativa, intento fallido:** candidato `main..HEAD` (16 archivos, 706 líneas, tier `medium`),
lentes `risk` + `resilience`. El lente `review-risk` **agotó su techo de salida razonando** (43.499
tokens, `stopReason: length`, cero texto) y el grupo se rechazó; el proveedor aclara que **no se infiere
ningún defecto del candidato**. Es el mismo modo de falla que ya se vio con `reliability` en P20c y
P25/1: con el modelo configurado hoy, los lentes `risk` y `reliability` se caen por razonamiento en
candidatos de ~700 líneas o más. La lineage queda `reviewing` con el slot pendiente.

---

## 17. Anexo de corte — auditoría documento contra código (`origin/main` en `d204412`)

**Por qué existe este anexo.** El cuerpo de §1–§16 se escribió en el corte `8c1c272`/`549ebd8`. Al
medirlo contra el árbol del 13 de diciembre de 2026 (`origin/main` en
`d204412be8447123fc4383d2fb611ec28d7efdbb`), **varias afirmaciones ya eran falsas**. Este anexo no
narra: registra cada desvío con la evidencia que lo contradice. Donde el cuerpo y este anexo discrepen,
gana este anexo.

### 17.1 Desvíos encontrados

| Lo que decía el documento | Lo que hay en el árbol | Evidencia |
| --- | --- | --- |
| «No existe proyecto React Native» / «52 commits sin mergear» | `mobile/` está en `main`: 250 archivos versionados, 205 `.ts`/`.tsx`, 51.429 líneas, dos entrypoints por flavor | `git ls-tree -r origin/main -- mobile`; `git log --oneline -1 origin/main` = merge del PR #30 |
| «Sprint 3: ❌ ninguna iniciada» | HU-024 a HU-028 con rutas montadas y canal realtime | `backend/src/app.ts`; `seniorRoutes.ts:155,167,177,188,195`; `modules/sos/infrastructure/SosRealtime.ts` |
| «No hay realtime» | Socket.IO 4 en el servidor: `SosRealtime.ts` y el puerto `DeviceRealtimeNotifierPort` | `grep -r socket.io backend/package.json`; archivos citados |
| «No hay push (FCM)» | **Correcto**: cero referencias a Firebase en `backend/` y en `mobile/` | `grep -ri firebase backend/src mobile/src` sin resultados |
| «Ningún cliente consume el canal realtime» | **Correcto**: no hay `socket.io-client` usado en `mobile/src`; sí está en devDependencies del backend | `mobile/package.json` |
| «`frontend/` es una carpeta vacía con residuo» | Sólo `dist/` + `node_modules/`, 68 MB, **cero archivos rastreados** | `du -sh frontend`; `git ls-tree -r HEAD -- frontend` vacío |
| «Sin `eslint` ni `prettier`» | Cierto para el backend; el cliente tiene `mobile/.eslintrc.js` | `ls mobile/.eslintrc.js` |
| «`backend/prisma/` no existe» | **Correcto**: no existe, el ODM es Mongoose | `ls backend/prisma` → no existe |
| Sprint 1 del backlog con todas las casillas vacías | El servidor está hecho y con pruebas; las casillas son criterios de aceptación, no un tablero | `docs/backlog.md` §«Cómo leer las casillas», corregido en este round |
| «R4-2: la ficha no es legible por el SENIOR» | Cerrado: `GET /:id/medical` usa `requireActivityActor`, que admite al adulto mayor | `seniorRoutes.ts:49`; `tests/seniorMedicalRead.test.ts` |

### 17.2 Estado de integración Git

Medido con `git branch --contains`, `git rev-list --count main..<rama>` y `git log`:

- `origin/main` = `d204412` («Merge pull request #30 from Eetrujillo/chore/scaffold-rn-doble-binario»).
- `main` local = `369bcba`, **3 commits atrás** de `origin/main`. Un checkout desactualizado miente
  sobre el estado: hay que mirar `origin/main`.
- `feat/red-cuidadores` = `entrega/10-backend-cuidador` = `04148c9`, **contenido en `origin/main`**: el
  módulo `network` ya está integrado. No hay trabajo sin mergear de ese round.
- `chore/diseno-front-adulto-mayor`, `fix/ruta-medica-senior` y `prod`: **0 commits por delante** de
  `main`. Su contenido está integrado; no son trabajo huérfano.
- Los tres commits que separan `main` local de `origin/main` tocan sólo `mobile/` y `odd/tasks/`.

### 17.3 Suite: cómo se midió y qué salió

```bash
cd backend
npm run typecheck                                              # limpio
npm test                                                       # 898 contados: 749 pasan, 0 fallan, 149 saltados
MONGO_URL="mongodb://127.0.0.1:4301/chk-local?directConnection=true" npm test   # 898/898, 0 fallan
```

- **Con Mongo: 898 pasan, 0 fallan, 0 saltados.** El servidor está verde de verdad, con 317 commits
  encima del corte anterior.
- **Sin Mongo: 749 pasan, 0 fallan, 149 saltados.** Los dos teardowns que se rompían cuando el pin se
  salteaba quedaron arreglados en este round (ver §1); antes de eso, la suite rápida tenía dos
  archivos rojos.
- **El comando de §15 estaba mal.** Con `?replicaSet=rs0` desde el host, el driver descubre el set y
  recibe el hostname que anuncia el contenedor (`mongo:27017`), que no resuelve fuera de la red del
  compose: **162 fallas con `getaddrinfo EAI_AGAIN mongo`**. Con `directConnection=true` todo pasa.
  §15 quedó corregido.

### 17.4 Pendientes de código, verificados

| Pieza | Estado | Evidencia |
| --- | --- | --- |
| Panel del cuidador con asignaciones (rol cuidador T3) | Backend listo, **sin pantalla** | `networkRoutes.ts` (`/qr`, `/redeem`, `/caregivers`, `/familiars`, `/assignments`) y `seniorRoutes.ts:82-96`; `mobile/src/familiar/` no tiene directorio de red ni de asignaciones |
| Centro de alertas SOS con mapa (HU-026/027) | Cliente **sin pantalla y sin mapa** | `mobile/src/familiar/` = `actividades`, `auth`, `navegador`, `pairing`, `perfiles`, `tema`; `react-native-maps` ausente de `mobile/package.json` |
| Push real (FCM) | **No existe** en ninguna de las dos puntas | `grep -ri firebase` sin resultados; `DeviceRealtimeNotifierPort` cae a `console` |
| HU-029 / HU-030 (sin conexión, caché) | **Cero código** | `grep -ri "sqlite\|offline" mobile/src` sin resultados |
| Consumo de `/api/network` desde el cliente | **No existe** | `grep -rn "/api/network" mobile/src` sin resultados |
| TTL en `pairing_tokens` / `password_reset_tokens` | Sigue abierto | `grep -rn expireAfterSeconds backend/src/shared/models` sin resultados |
| Rate limiting en memoria por proceso | Sigue abierto | `modules/auth/application/LoginIpThrottle.ts:12` |
| Logger estructurado | Sigue abierto: `console` con redacción manual | `backend/src/server.ts`, `errorHandler.ts:38` |
| `APP_URL` del APK al loopback del emulador | Sigue abierto | `mobile/src/compartido/config.ts:10` |

### 17.5 Decisiones que no puede tomar el agente

1. **App Link / deep link del correo** (HU-002, HU-004, HU-011): sin él, el enlace del mail no abre la
   app. Registrado como precondición en `docs/backlog-front.md` y en
   `odd/tasks/familiar-red-cuidadores.md`.
2. **Canal `console` del correo en producción**: hoy es fail-open silencioso; si falta `SMTP_HOST`, los
   enlaces se imprimen en el log y no llegan. Decidir si el arranque debe fallar cerrado.
3. **`docs/google-signin.md`**: describe algo que no está implementado ni en el backend ni en el
   cliente. Implementarlo o retirar el documento.
4. **`frontend/` (68 MB de residuo sin versionar)**: borrarlo o dejarlo.
5. **Lineage `reviewing` de `feat/revincular-dispositivo`**: el grupo se rechazó porque el lente `risk`
   agotó su techo de salida. Requiere decisión sobre cómo seguir (candidato más chico o cambiar el
   modelo del lente); no se resuelve reintentando igual.

### 17.6 Cómo se midió todo esto

```bash
git rev-parse origin/main; git log --oneline main..origin/main
git branch -a --contains 04148c9
git rev-list --count main..<rama>            # por cada rama local
git ls-tree -r --name-only origin/main -- backend/src | wc -l
git archive origin/main backend/src | tar -xO | wc -l
cd backend && npm run typecheck && npm test  # con y sin MONGO_URL
grep -rn "socket.io\|firebase" backend/package.json mobile/package.json
```

Ninguna cifra de este anexo se copió del cuerpo del documento: todas salieron de esos comandos,
ejecutados sobre `d204412`.
