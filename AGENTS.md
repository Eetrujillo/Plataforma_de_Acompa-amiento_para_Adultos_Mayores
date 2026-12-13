# Plataforma de Acompañamiento para Adultos Mayores

App de acompañamiento para adultos mayores: panel web del **cuidador** + app móvil Android del
**adulto mayor**, con rutinas diarias, alertas SOS con GPS y vinculación por QR.

## Estado actual del repositorio

Este archivo **no es fuente de estado**. El estado técnico con fecha de corte vive en
`docs/estado-del-proyecto.md`, el avance por HU en `docs/backlog.md`, y lo que cada round se propuso
en `odd/tasks/`.

El backend existe y compila: `backend/src/` está en construcción por slices verticales sobre
hexagonal y escribe con **Mongoose** sobre MongoDB. Prisma no está en el proyecto y
`backend/prisma/` no existe. **Hay nueve módulos** en `backend/src/modules/`: `auth`, `seniors`,
`pairing`, `network`, `activities`, `logbook`, `sos`, `location` y `device`.

- **Existe:** `docker-compose.yml`, `backend/Dockerfile`, workflow de deploy, `backend/package.json`,
  `backend/src/`, `backend/tests/`, plantillas de entorno, `docs/` (contratos HTTP y estado),
  `.agents/skills/`, `odd/tasks/` **y `mobile/`, el proyecto React Native integrado en `main`**.
  `design/` y `mockup-de-adulto-mayor/` también están versionados. El servicio `frontend/` salió del
  compose y la carpeta sólo tiene `dist/` + `node_modules/` sin versionar (68 MB): borrarla es una
  decisión del humano, no un pendiente técnico.
- **El proyecto React Native está en `main`**, en la carpeta `mobile/` del repo: **dos binarios**
  Android desde una sola base (`index.adulto.js` / `index.familiar.js`, flavors de Gradle
  `-Pbinario=adulto|familiar`), sin pantallas compartidas entre apps. Tiene auth completa (registro,
  login, pendiente de verificación con «Ir a entrar» tras confirmar, olvido/nueva clave), rutina del
  día del adulto mayor, vínculo QR y re-vinculación, banda y botón SOS, ficha médica con «Llamar»,
  aviso de desvinculación y su suite con Jest. Las cuatro ramas de cliente que se trabajaron en
  worktrees (`chore/scaffold-rn-doble-binario`, `chore/diseno-front-adulto-mayor`,
  `fix/ruta-medica-senior`) ya están integradas: no hay trabajo huérfano ahí. Los APK se compilan a
  `mobile/android/app/build/outputs/apk/{adulto,familiar}/release/`.
- **Sprint 3 del servidor ya está en `main`:** HU-024 (SOS), HU-026 (atender alerta), HU-027
  (ubicación) y HU-028 (desconexión) integradas, más la página `GET /verify-email` del enlace del
  correo. Y desde el round de red de cuidadores, el módulo `network` (`/api/network`) con el QR del
  cuidador, el canje y las asignaciones por perfil. **Del cliente faltan** el panel del cuidador con
  asignaciones, el centro de alertas SOS con mapa, todo push (no hay FCM) y HU-029/HU-030.
- **Punto de recuperación:** el código anterior vive en la historia, en `25672da` y anteriores
  (`git show 25672da:backend/src/...`). Es consulta, no base: el rewrite no hereda esa estructura.
- **Estado real y verificable:** `docs/estado-del-proyecto.md` (corte vigente + anexo §17 con la
  auditoría documento-vs-código). Si este archivo y ese documento discrepan, gana el documento.

## Stack

| Capa | Tecnología |
| --- | --- |
| Lenguaje | **TypeScript estricto** en todo el proyecto. `any` prohibido salvo justificación escrita. |
| Backend | Node.js 20+ + Express 4 en `3500`, Vertical Slicing sobre Hexagonal (puertos y adaptadores) |
| Datos | MongoDB 7 (replica set `rs0`) con **Mongoose**. Prisma queda descartado: v7 no tiene conector MongoDB. |
| Cliente | **React Native** — dos APK Android: adulto mayor, y familiar/cuidador con panel dual |
| Realtime | Socket.IO 4 (avisos de aprobación, alertas de omisión, SOS) |
| Push | Firebase Cloud Messaging (plan gratuito) |
| Mapas | `react-native-maps` sobre teselas de OpenStreetMap |
| HTTP | Axios en los clientes; JWT + bcrypt para autenticación |
| Deploy | Docker Compose en VPS; nginx 1.27 **solo proxy inverso de la API** |
| CI/CD | GitHub Actions con despliegue por SSH; pruebas con el Node Test Runner |

Fuente de verdad del stack: `anteproyecto` (documento de entrega), no este archivo. Si los dos
difieren, gana el anteproyecto y este archivo se corrige.

**No hay aplicación web.** La entrega son dos APK. El antiguo contenedor `frontend/` (Vite + nginx
sirviendo una SPA en `3201`) quedó fuera del alcance y **ya salió de `docker-compose.yml`**; de la
carpeta sólo sobreviven `dist/` y `node_modules/` sin versionar. El cliente real es `mobile/`.

## Los dos clientes son dos aplicaciones

Una sola base de código React Native, dos binarios **que no comparten pantallas**:

- **Familiar/cuidador** — registro y sesión, panel dual con varios familiares por adulto mayor y
  permisos equivalentes, perfil y ficha médica, generación y regeneración de QR, red de cuidadores y
  reasignación, creación y aprobación de actividades, bitácora, centro de alertas SOS con mapa.
- **Adulto mayor** — rutina del día, confirmación de actividades, bitácora visible, botón Llamar,
  SOS con presión sostenida, tarjeta de auxilio médico en pantalla, ubicación. Regido por la skill
  `senior-ui-wcag`: texto mínimo 20pt, áreas táctiles 48x48 CSS px, **cero credenciales**, sesión
  persistente.

Comparten TypeScript, el cliente HTTP y los modelos de dominio; **no comparten componentes de UI ni
navegación**. El ruteo es `react-navigation`, con un navegador raíz por binario.

## Skills: dónde viven y cómo se usan

Pi descubre skills de proyecto en `.agents/skills/` (recursivo, subiendo desde el directorio de
trabajo hasta la raíz del repo).

```
.agents/skills/
├── vendor/    60 skills de terceros, copiadas y pineadas (ver README con repo + commit)
└── project/   16 reglas nuestras, derivadas de las HU y de docs/
```

Regla de uso: **se lee la skill antes de tocar el código que gobierna**, no después. El inventario
completo con origen, commit y HU cubierta está en `.agents/skills/README.md`.

Las skills de `project/` son obligatorias, no sugerencias:

| Skill | Gobierna |
| --- | --- |
| `auth-hexagonal` | estructura del módulo auth |
| `jwt-security` | sesión, claims, bloqueo, cierre por versión |
| `rate-limiting` | límites por ventana móvil |
| `email-adapter` | puerto de correo, smtp/console |
| `ley-1581` | consentimiento y evidencia legal |
| `profiles-hexagonal` | slice de perfiles seniors |
| `pairing-generator` | emisión del token/QR |
| `qr-adapter` | payload y presentación del QR |
| `pairing-link` | canje en el teléfono (sin PIN) |
| `senior-ui-wcag` | accesibilidad de la app del adulto mayor |
| `bitacora-hexagonal` | nota y lectura de bitácora: hora/autor del servidor, avance por RELACIÓN |
| `sos-hexagonal` | alerta SOS: una abierta por perfil, instante del cliente, SENIOR_SELF activa |
| `device-hexagonal` | latido derivado de la actividad, detector por lectura, aviso realtime + push |
| `activities-hexagonal` | crear una actividad: propiedad, zona horaria, título y estado |
| `activities-scheduler` | repetir una actividad: regla, hora de pared, tope y ocurrencias |
| `soft-delete` | retirar una actividad: `deletedAt` / `deletedBy`, frontera de día y `204` idempotente |

## Flujo de trabajo

El contrato operativo completo vive en **`docs/flujo-de-trabajo.md`**: ramas, pruebas, integración,
promoción a producción, commits, base de datos de trabajo y las reglas duras. Se lee antes de abrir
una rama.

Lo mínimo que no se negocia:

1. Rama propia desde `main` (`hu-00X-<slug>`, `fix/…`, `feat/…`, `chore/…`). Nunca commitear en `main`
   ni en `prod`.
2. Antes de integrar: `npm test` y `npm run typecheck` en verde, y los criterios de aceptación de la
   HU verificados uno por uno.
3. El push a `prod` lo confirma el humano: dispara el deploy por SSH y no hay paso intermedio.

## Base de datos

La base de trabajo del compose corre **local**: servicio `mongo` en `127.0.0.1:4301`, replica set
`rs0`. No es la base desplegada. Cualquier prueba que escriba datos usa prefijo identificable
(`chk-`, `e2e-`, `smoke-`) y limpia al terminar; las bases `chk-*` que sobrevivan a una corrida se
listan y se borran con `backend/scripts/drop-chk-dbs.mjs` (por defecto sólo lista el plan;
`--apply --only=<regex>` ejecuta). Prohibido contra la base desplegada: borrados masivos, `db drop`
sobre colecciones existentes.

## Reglas duras

- Un secreto nunca se commitea: `.env` está ignorado. Sin `JWT_SECRET` en producción el backend no
  arranca, y es a propósito.
- El adulto mayor nunca escribe credenciales. Ni una vez.
- Un perfil de otro cuidador responde `404`, nunca `403`: un `403` confirma que el id existe.
- Los tokens (verificación, reset, pairing, dispositivo) se guardan hasheados; el valor en claro
  viaja solo en el correo o dentro del QR.
- La evidencia de consentimiento de la Ley 1581 se guarda en el servidor, no en el cliente.

## Documentación

`docs/` tiene los contratos HTTP y de configuración ya decididos: `auth-api.md`, `pairing-api.md`,
`seniors-api.md`, `activities-api.md`, `logbook-api.md`, `sos-api.md`, `location-api.md`,
`error-handling.md`, `google-signin.md` (documento sin implementación: decisión pendiente) y
`smtp-setup.md`. El estado técnico vive en `estado-del-proyecto.md`, el avance en `backlog.md` (30 HU
en 3 sprints) y `backlog-front.md` (pantallas), las pantallas especificadas en `pantallas-front.md`,
el proceso en `flujo-de-trabajo.md` y los defectos ya vistos del arnés en
`arnes-defectos-conocidos.md`. **Lo que falta del cliente, con el detalle para implementarlo, está en
`pendientes-cliente.md`** (handoff por pieza: qué ruta del servidor la alimenta, qué archivos crear en
`mobile/`, cómo se verifica y qué decisión la bloquea).
