# Pendientes de cliente — handoff para retomar en otra sesión

> **Fecha de corte:** 13 de diciembre de 2026, `origin/main` en
> `d204412be8447123fc4383d2fb611ec28d7efdbb` (`d204412`).
> **Para qué sirve este documento:** el servidor está completo y probado hasta HU-028; lo que falta es
> **cliente**. Cada bloque de abajo dice qué pide la HU, qué ya existe del lado del servidor (con
> archivo y prueba), qué hay que construir en `mobile/`, cómo se verifica y qué decisiones no puede
> tomar un agente. Con esto alcanza para abrir una rama y trabajar sin volver a investigar.
> **Estado autoritativo del proyecto:** `docs/estado-del-proyecto.md` (corte vigente + anexo §17).

## 0. Punto de partida: lo que ya está y sus convenciones

`mobile/` está integrado en `main` y compila **dos APK** desde una sola base, con **pantallas y
navegación separadas por binario**:

| Capa | Familiar/cuidador | Adulto mayor |
| --- | --- | --- |
| Raíz de navegación | `mobile/src/familiar/navegador/RaizFamiliar.tsx`, `FlujoPanelFamiliar.tsx`, `FlujoQrVinculacion.tsx`, `composicion.ts`, `useArranqueFamiliar.ts` | `mobile/src/adulto/navegador/RaizAdulto.tsx`, `composicion.ts` |
| Features hechas | `auth`, `perfiles`, `pairing`, `actividades` | `rutina`, `sos`, `medico`, `vinculo`, `desvinculacion` |

**Compartido** (lo único que las dos apps usan igual): `mobile/src/compartido/http/cliente.ts`
(Axios), `http/errores.ts`, `sesion/` (Keystore + MMKV, `sesion.ts` para el adulto mayor y
`sesionFamiliar.ts`), `almacen/` y `config.ts`.

**Convención de cada feature, sin excepciones** — copiala, no la inventes:

```
mobile/src/<binario>/<feature>/
├── datos/      # adaptador HTTP + puerto (interfaz). Ej: actividades/datos/actividadesApi.ts
├── dominio/    # lógica pura, sin React ni red. Ej: actividades/dominio/validar.ts
├── ui/         # pantalla (.tsx) + hook (useXxx.ts)
└── __tests__/  # Jest al lado de cada capa, no en una carpeta global
```

**Nombres en español** para dominio, pantallas y hooks; **inglés** para el contrato HTTP y los tipos
que espejan el servidor. Es la convención vigente en todo `mobile/src`: respetala.

**Antes de escribir una línea de UI de estas piezas, leé estas skills** (son obligatorias, no
sugerencias): `pairing-link`, `qr-adapter`, `senior-ui-wcag` (si tocás la app del adulto mayor),
`sos-hexagonal`, `device-hexagonal` y `activities-hexagonal`. Viven en `.agents/skills/project/`.

---

## 1. Panel del cuidador con asignaciones (rol cuidador T3 + cliente de HU-011/HU-012)

**Qué falta:** el binario familiar no tiene «Espacio Cuidador». Un cuidador puede ser asignado a
perfiles de **otro** familiar, y hoy ninguna pantalla lo muestra ni lo usa.

**Qué ya existe del servidor** (todo montado en `backend/src/app.ts`):

| Ruta | Para qué |
| --- | --- |
| `POST /api/network/qr` | QR propio del cuidador para que otro familiar lo vincule; cada emisión invalida los anteriores no usados |
| `POST /api/network/redeem` | canje de ese QR con la sesión del cuidador (identidad desde la sesión, nunca del cuerpo) |
| `GET /api/network/caregivers` | familiares vinculados a la cuenta de la sesión |
| `GET /api/network/familiars` | familiares del otro lado de la red |
| `GET /api/network/assignments` | **el Espacio Cuidador**: los perfiles que otro familiar le asignó. Sin asignación no hay acceso a nada |
| `DELETE /api/network/caregivers/:caregiverId` | desvincular (del familiar de la sesión) |
| `POST`/`GET`/`PUT`/`DELETE /api/seniors/:id/assignments` | asignar, listar, cambiar y retirar cuidador sobre un perfil (`seniorRoutes.ts:82-96`) |

Autoridad: **por RELACIÓN, no por rol** — un cuidador asignado actúa sobre el perfil asignado y
recibe `404` (nunca `403`) en el ajeno. Pines: `backend/tests/caregiverAssignmentsApi.test.ts` y
`backend/tests/caregiverAssignmentRepository.mongo.test.ts`.

**Qué construir en `mobile/src/familiar/`:** un feature `red/` (o `asignaciones/`) con
`datos/redApi.ts` sobre `/api/network` y `datos/asignacionesApi.ts` sobre `/api/seniors/:id/assignments`,
`dominio/` para el estado de la asignación y `ui/` con dos pantallas: **mi red** (quiénes están
vinculados, con su QR y el botón de desvincular) y **mis perfiles asignados**. Enganchar en
`FlujoPanelFamiliar.tsx`.

**Cómo se verifica:** pruebas de adaptador contra un doble del cliente HTTP (patrón de
`mobile/src/familiar/actividades/datos/__tests__/actividadesApi.test.ts`), pruebas de hook con
Testing Library, y el flujo manual contra la API local.

**Decisión abierta:** si el cuidador asignado puede crear actividades y notas, o sólo verlas. El
servidor ya resuelve la autoridad por relación; la pantalla tiene que decidirlo antes de dibujar
botones. Preguntar, no asumir.

---

## 2. Centro de alertas SOS con mapa (cliente de HU-026 y HU-027)

**Qué falta:** el binario familiar no tiene pantalla de alertas ni mapa. El panel hoy excluye SOS
explícitamente.

**Qué ya existe del servidor:**

- `POST /api/seniors/:id/sos` (activar, sólo `SENIOR_SELF`), `GET …/sos` (las tres relaciones; `null`
  cuando no hay emergencia), `POST …/sos/attend` (atender) — `seniorRoutes.ts:155,161,167`.
- `POST`/`GET /api/seniors/:id/location` — `seniorRoutes.ts:177,188`, colección `locationpoints` con
  retención acotada.
- Canal realtime `sos:alert` en `backend/src/modules/sos/infrastructure/SosRealtime.ts`
  (Socket.IO 4 sobre el mismo `http.Server`, handshake de sesión).
- Contratos: `docs/sos-api.md` y `docs/location-api.md`.

**Qué construir:** `mobile/src/familiar/sos/` con `datos/sosApi.ts`, `datos/ubicacionApi.ts`,
`datos/sosRealtime.ts` (cliente Socket.IO **nuevo en `mobile/`**: hoy no está la dependencia),
`dominio/` para ordenar alertas y antigüedad, y `ui/` con la lista de alertas, el detalle y el mapa.
Para el mapa hay que **agregar `react-native-maps`** (no está en `mobile/package.json`) sobre teselas
de OpenStreetMap, y el permiso de ubicación en el manifiesto.

**Cómo se verifica:** adaptador y hook con dobles; el mapa, a mano en emulador; el realtime, con el
servidor local emitiendo `sos:alert`.

**Riesgo a cuidar:** el mapa muestra datos personales de un adulto mayor. El centro de alertas sólo
puede dibujar puntos del perfil al que la sesión tiene relación, y no debe cachear ubicaciones más allá
de la pantalla.

---

## 3. Push real con FCM (HU-020, HU-023, HU-028)

**Qué falta:** **todo**. No hay Firebase en `backend/` ni en `mobile/`: cero referencias. Con la app
cerrada no llega ningún aviso; el puerto `DeviceRealtimeNotifierPort` del servidor cae a `console`.

**Qué hay del lado del servidor:** el aviso ya está decidido y con puerto — el detector de
desconexión lo emite por `DeviceRealtimeNotifierPort`, y el aviso de omisión es una lectura
(`GET /api/seniors/:id/omissions`). Falta el **canal**, no la regla.

**Qué construir:** registro del token de dispositivo (ruta nueva en el servidor + tabla o subdocumento,
sin inventar contrato sin escribirlo en `docs/`), adaptador FCM en el servidor detrás del puerto
existente, y en el cliente la dependencia nativa, el permiso, el canal de notificación y el manejo del
tap. Es la pieza con más superficie nativa de todas: merece su propio documento de feature en
`odd/tasks/` antes de escribir código.

**Decisión abierta:** proyecto Firebase (credenciales fuera del repo, `.env` ignorado). Sin eso, el
puerto sigue en `console` y la funcionalidad no se puede demostrar.

---

## 4. HU-029 y HU-030 — sin conexión y almacenamiento

**Qué falta:** la cola local que sincroniza cuando vuelve la red y la caché de la agenda del día.
Hoy no hay SQLite ni lógica offline en `mobile/src` (cero código). Lo que **sí** está hecho es la
sesión persistente sobre Keystore + MMKV, que cubre buena parte de HU-030.

**Cómo encararlo:** primero la lectura con caché (la agenda del día y la bitácora son de sólo lectura
para el adulto mayor), después la escritura en cola (confirmar una actividad y el SOS). El SOS es el
caso que **no puede** depender de la red: hoy ya falla cerrado, y una cola no debe tragárselo.

**Decisión abierta:** qué almacenamiento local (MMKV ya está, SQLite no). Es una decisión de producto
y de dependencias, no un detalle de implementación.

---

## 5. Decisiones que bloquean trabajo, no código

Están registradas con su evidencia en `docs/estado-del-proyecto.md` §17.5. Se repiten acá porque
bloquean pantallas:

1. **App Link / deep link del correo** (HU-002, HU-004, HU-011): sin él, el enlace del mail no abre la
   app.
2. **Canal `console` del correo en producción**: hoy es fail-open silencioso.
3. **`docs/google-signin.md`**: describe algo que no existe ni en servidor ni en cliente. Implementar
   o retirar.

## 6. Orden sugerido, y cómo arrancar

1. Panel del cuidador con asignaciones (el backend ya está y no necesita nada nuevo).
2. Centro de alertas SOS con mapa (necesita una dependencia nativa, `react-native-maps`).
3. Push FCM (necesita credenciales y un documento de feature propio).
4. HU-029/HU-030 (necesita una decisión de almacenamiento).

```bash
# rama propia desde origin/main, nunca desde un checkout atrasado
git fetch origin && git switch -c feat/<slug> origin/main

# el servidor de trabajo
docker compose up -d mongo mongo-rs-init
cd backend && npm ci && npm test

# la app: dos binarios, un solo código
cd mobile && npm ci && npm test
npx react-native run-android -Pbinario=familiar   # o adulto
```

**Un aviso que cuesta caro:** `MONGO_URL` para las pruebas del backend va con
`?directConnection=true`, no con `?replicaSet=rs0` (el set anuncia `mongo:27017`, que no resuelve
fuera de la red del compose). El detalle, en `docs/estado-del-proyecto.md` §15.
