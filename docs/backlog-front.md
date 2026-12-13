# Backlog de pantallas (front) — 30 HU en dos aplicaciones

**Fuente de verdad:** el anteproyecto (`~/Downloads/anteproyecto (2) - corregido.docx`),
leído por `docs/backlog.md`. Este documento **no inventa requisitos**: recorta las 30 HU de
`docs/backlog.md` a lo que le toca al cliente móvil y fija qué puede producirse ya y qué
espera a un servicio de backend.

> **Pendiente de cliente con detalle de implementación:** `docs/pendientes-cliente.md`. Ahí está, por
> pieza, qué ruta del servidor la alimenta, qué archivos crear en `mobile/`, cómo se verifica y qué
> decisión la bloquea. Este archivo define **qué** se construye; ese handoff dice **cómo retomarlo**.

## Decisiones registradas

- **F1.** Base del cliente: **React Native puro (bare)**, sin Expo. El anteproyecto exige
  dependencias nativas (FCM, react-native-maps, MMKV, alarmas exactas de Android 12+) y no
  menciona Expo; la opción bare es la más literal.
- **F2.** **Un monorepo en `mobile/`** que produce dos APK desde una sola base de código,
  como fija el anteproyecto. Comparten TypeScript, el cliente HTTP (Axios) y los modelos de
  dominio; **no comparten componentes de UI, pantallas ni navegación**. Un navegador raíz
  por binario (react-navigation).

  ```
  mobile/
  ├── src/compartido/    # cliente Axios, modelos TS, config de entorno, MMKV wrapper
  ├── src/familiar/      # binario familiar/cuidador: pantallas + navegador raíz propio
  ├── src/adulto/        # binario adulto mayor: pantallas + navegador raíz propio
  └── android/           # builds: dos applicationId, dos entry points
  ```
- **F3.** Terminología del binario senior: **cero credenciales en toda la app del adulto
  mayor** (anteproyecto + L3). Regido por `senior-ui-wcag`: texto ≥ 20pt, táctiles 48×48
  CSS px, contraste WCAG 2.2 AA, botón SOS siempre visible.
- **F4.** El estado del backend se lee de `docs/estado-del-proyecto.md` (con corte
  documentada); si el doc va atrasado frente a la historia de git, manda git y se
  actualiza el estado.

## Reglas de convivencia back ↔ front (obligatorias)

1. **R1 · Contratos congelados.** El front solo consume los contratos HTTP ya documentados
   en `docs/` (`auth-api.md`, `seniors-api.md`, `pairing-api.md`, `activities-api.md`, …).
   Nada inventado en cliente: si la respuesta no está en el contrato, es un reporte, no un parche.
2. **R2 · Regla de espera.** Si el front alcanza una HU cuyo servicio de backend no existe
   todavía, esa HU queda **bloqueada y espera**; señala "espera a que exista/HU-XXX".
   Se permite UI local con datos de ejemplo para progresar visualmente, pero sus criterios
   de aceptación **no se cierran** hasta que el servicio exista.
3. **R3 · Una sesión, un lado.** Una sesión de trabajo trabaja **o** backend **o** front;
   nunca ambos a la vez. El front **nunca edita** `backend/`, `docker-compose.yml` ni los
   docs de contratos HTTP; el back nunca edita `mobile/`.
4. **R4 · Cambio de back justificado.** Si el front necesita un cambio de backend (hueco
   de contrato, bug, enlace que debe abrir la app…), lo registra aquí como
   "requiere cambio de back" con justificación y lo aprueba el humano; lo implementa
   **una sesión de back** en su rama propia. El front no lo resuelve del lado cliente.
5. **R5 · Slice vertical.** Como fija el anteproyecto, cada HU se entrega completa "con su
   interfaz, su lógica y su persistencia" del lado cliente: pantalla + datos + estado local
   juntos, no por capas.
6. **R6 · Skills obligatorias.** Se lee la skill antes de tocar el código que gobierna
   (`senior-ui-wcag`, `pairing-link`, `qr-adapter`, etc., ver por HU).

## 0. Prerrequisito del monorepo (no es HU del anteproyecto, es infraestructura)

| Tarea | Detalle |
| --- | --- |
| Scaffold bare RN + monorepo F2 | Dos APK (`familiar`, `adulto`) con `applicationId` distintos, un solo proyecto TS. |
| Cliente HTTP compartido | Axios con baseURL por entorno (`APP_URL`), interceptor de sesión (JWT), tipado de errores de `docs/error-handling.md`. |
| Almacén seguro | MMKV cifrado: token del familiar y `deviceId` del senior (HU-006, HU-009). |
| Navegadores raíz | Un navegador por binario; sin pantalla compartida. |

## Sprint 1 — Cuentas, perfil, vinculación (PANTALLAS)

Backend cerrado en HU-001..005, 007..012 y en curso 013..016 (ver `estado-del-proyecto.md`
y git para el corte). Todo el sprint 1 de pantallas es **producible sin esperar**.

### HU-001 · Registro de familiar · ✅ producible
**Pantalla familiar:** Registro.
**Skills:** `ley-1581`
**Criterios de pantalla** (tomados de `docs/backlog.md`):
- Formulario con correo + contraseña; al éxito entra directo a Login (201 del backend,
  confirmación pendiente en pantalla).
- Mensajes exactos del contrato: 400 formato inválido, 400 duplicado, 400 sin consentimiento.
- Password: mínimo 8 alfanuméricos, validado también en cliente.
- Checkbox obligatorio de política de tratamiento (Ley 1581) con enlace al texto;
  sin él, el botón no dispara el 201.
- Normalización visual del correo a minúsculas al enviar.

### HU-002 · Confirmación del correo · ✅ producible (con precondition de mail)
**Pantalla familiar:** "Revisá tu correo" + pantalla post-link.
**Skills:** `email-adapter`
**Criterios de pantalla:**
- Tras el registro se muestra "Te enviamos el enlace de confirmación" y el estado pendiente.
- Deep link de Android: al abrir el enlace de confirmación, la app valida el token y
  muestra el estado del canje (éxito / vencido-o-usado, sin distinguir cuál fue).
- ⚠️ **Precondition de R4:** el backend arma el enlace con `APP_URL` y hoy ese valor no
  apunta a un **App Link** de Android. Necesita una decisión/aprobación (y un cambio de
  back mínimo si el `APP_URL` del deploy no puede ser el scheme de la app).

### HU-003 · Inicio de sesión · ✅ producible
**Pantalla familiar:** Login (+ estados de bloqueo).
**Skills:** `jwt-security`, `rate-limiting`
**Criterios de pantalla:**
- 401 incorrecto → mensaje genérico sin distinguir qué campo falló.
- Al 5° fallo: pantalla/estado "cuenta bloqueada 15 minutos" con cuenta regresiva visible.
- `429 TWO_MANY_REQUESTS` por IP separado del `429 ACCOUNT_LOCKED` del back; el cliente
  solo comunica el mensaje del contrato, nunca interpretado.
- Al éxito se guarda el JWT en MMKV cifrado y se pasa al panel.

### HU-004 · Recuperación de contraseña · ✅ producible (mismo punto R4 del deep link)
**Pantallas familiar:** "Olvidé la contraseña" y "nueva contraseña".
**Criterios de pantalla:**
- Mensaje genérico exista o no el correo.
- El deep link del mail abre la app una sola vez; vencido (60 min) o usado responde el
  mismo mensaje sin distinguir.
- Al éxito, si había sesión vieja, la app limpia su MMKV (el backend sube `sessionVersion`).

### HU-005 · Varios familiares por adulto · ✅ producible
**Pantalla familiar:** Listado de familiares vinculados dentro del panel.
**Criterios de pantalla:** lista visible solo para vinculados; no hay rol readonly en UI;
404 de ajeno se muestra como "no encontrado", nunca como "sin permiso".

### HU-006 · Sesión persistente del familiar · ✅ producible (la primera tarea del binario familiar)
**Criterios de pantalla:**
- Con MMKV con token vigente, la app entra directo al panel sin pasar por login.
- Token vencido o revocado (`sv` rechazado) → limpiar MMKV y volver a login sin mostrar
  contenido privado.

### HU-007 · Perfil del adulto mayor + ficha médica · ✅ producible
**Pantallas familiar:** crear/editar perfil, ficha médica.
**Skills:** `profiles-hexagonal`, `ley-1581`
**Criterios de pantalla:**
- Sin PIN en ningún formulario (L3).
- Formulario de ficha: grupo sanguíneo (enum cerrado), alergias, condiciones, medicación,
  contacto de emergencia; límites visuales acotados; los mismos que valida el backend.
- Campos sensibles solo visibles para vinculados (404 de extraño → "no encontrado").

### HU-008 · Generar el QR de vinculación · ✅ producible
**Pantalla familiar:** pantalla del QR del perfil.
**Skills:** `qr-adapter`
**Criterios de pantalla:**
- Muestra la imagen PNG data URL que devuelve el backend; `expiresAt` real, no un texto fijo.
- Si el perfil ya está vinculado, no regenera: muestra estado vinculado (409 del contrato).
- Nunca muestra el token como texto y no lo loguea.

### HU-010 · Regenerar el QR · ✅ producible
**Criterios de pantalla:** el panel muestra el vencimiento tomado de `expiresAt`; un QR
vencido no se sigue ofreciendo como si sirviera.

### HU-011 · Red de cuidadores y asignación · ✅ producible
**Pantallas familiar:** invitar a otro familiar (correo + rol + principal), listado de
invitaciones pendientes, aceptar invitación (cabecera de sesión del invitado).
**Skills:** `profiles-hexagonal`, `pairing-generator`
**Criterios de pantalla:**
- Responde 202 siempre: la UI no revela si el correo tiene cuenta o no.
- ⚠️ **Mismo punto R4 del deep link:** el enlace de invitación llega por correo y necesita
  App Link para abrir la app del familiar.
- Revocaciones y reagrupación de cuidador principal entran en este slice de pantallas.

### HU-012 · Reasignación y desvinculación · ✅ producible
**Pantallas familiar (modal) + senior (aviso de desvinculación).**
**Criterios de pantalla:**
- Modal de confirmación explícita antes de desvincular.
- Reasignar conservaa actividades y bitácora; la UI muestra el mensaje de conservación.
- Pantalla senior: al detectar la desvinculación, aviso y vuelta a la pantalla de vinculación.

---

## Sprint 2 — Actividades y app del senior (PANTALLAS)

Backend cerrado en HU-013..016 (git `74a0cae`); HU-017.. en curso/pending según
`estado-del-proyecto.md`. Libre para producir mientras el contrato quede congelado en
`docs/activities-api.md`.

| HU | Pantalla(s) | Depende de backend | Estado p/ front |
| --- | --- | --- | --- |
| HU-013 | Formulario crear actividad | `/activities` ✅ | ✅ producible |
| HU-014 | Radios de repetición + fin/tope | ✅ | ✅ producible |
| HU-015 | Editar activo, sin tocar pasado | ✅ | ✅ producible |
| HU-016 | Modal de retiro suave, idempotencia 204 | ✅ | ✅ producible |
| HU-017 | Aprobación (senior o cuidador de confianza) | 🔴 no existe | 🔴 espera/R2 |
| HU-018 | Agenda del día + recordatorios (requiere acceso a alarmas exactas, historial local) | parcial (las ocurrencias vienen del back, la alarma es local) | 🟡 parcial |
| HU-019 | Confirmar cumplida + deshacer 10s → `completedAt` | parcial | 🟡 parcial |
| HU-020 | Estado vencida + push de aviso | 🔴 push/Socket.IO no existe | 🔴 espera/R2 |
| HU-021 | Nota en bitácora | 🔴 | 🔴 espera/R2 |
| HU-022 | Bitácora del día, avance e historial | 🔴 | 🔴 espera/R2 |
| HU-029 | Cola offline de confirmaciones (SQLite) | parcial | 🟡 parcial |
| HU-030 | Cola offline del SOS | 🔴 | 🔴 espera/R2 |

## Sprint 3 — Comunicación, emergencias, ubicación (PANTALLAS)

Todas con backend 🔴 todavía (Socket.IO, FCM, `sos_emergency` y jobs de purga no existen).

| HU | Pantalla(s) | Depende de backend | Estado p/ front |
| --- | --- | --- | --- |
| HU-023 | Botón "Llamar" en app del senior | — (intent nativo) | 🟡 producible casi todo |
| HU-024 | SOS con presión sostenida (3 s) en pantalla | envío de alerta 🔴 | 🔴 espera/R2 |
| HU-025 | Tarjeta de auxilio médico sin credenciales | ficha ya existe (seniors-api) | ✅ producible |
| HU-026 | Panel de alertas: banner, alarma, atención, mapa | 🔴 | 🔴 espera/R2 |
| HU-027 | Ubicación periódica, GPS al SOS, consentimiento + purga 30 días | 🔴 | 🔴 espera/R2 |
| HU-028 | Aviso de desconexión por heartbeat | 🔴 | 🔴 espera/R2 |

## Cómo se lee la marca ⚠️

Los puntos precondición de R4 (enlaces por correo en HU-002, HU-004 y HU-011) son los
primeros cruces back↔front autorizados a resolver **con decisión del humano**: lo correcto
no es que el front parche, es que se defina el scheme/App Link y se ajuste `APP_URL`.

---

## Requiere cambio de back (R4) — abiertos

Entradas registradas por la sesión de front. **Ninguna se resuelve del lado cliente** (R4): se
aprueban acá, las implementa una sesión de back en su rama propia, y recién entonces el criterio de
pantalla puede cerrarse. El front no las parchea ni las da por cumplidas mientras tanto.

### R4-1 · El contrato de actividades no puede portar el cumplimiento del adulto mayor — ✅ CERRADO

> **Estado: cerrado.** El backend de HU-019 entró en `main` (`d19a0ba`) y el contrato ya porta
> `completedAt` (`docs/activities-api.md:811-965`, ruta `PUT|DELETE …/completion`). El cliente lo
> consume desde P12: `CUMPLIMIENTO_DISPONIBLE = true`, `CUMPLIDA` es alcanzable y **RF-11.2 se
> cierra**. Lo que sigue abajo queda como historia de por qué el criterio estuvo detenido, no como
> deuda viva.

- **Pantallas afectadas:** P11 (HU-018, rutina del día) y P12 (HU-019, confirmar cumplida).
- **Qué falta, verificado contra el código y el contrato:** `docs/activities-api.md:33` fija la
  enumeración `PENDING_APPROVAL | APPROVED | REJECTED`; `:322` y `:500` dicen que la rutina lee
  **sólo** `status: 'APPROVED'`; no existe `completedAt` en el documento de ocurrencia (`:247`) ni
  ruta que registre el cumplimiento. HU-019 no tiene backend.
- **Consecuencia en el cliente:** RF-11.2 (Pendiente / Completada / Vencida) y todo RF-12.x quedan
  **sin cerrar**. P11 muestra sólo los estados que el servidor puede afirmar (aprobada con hora
  futura, y vencida por hora pasada) y P12 no se implementa.
- **Criterio de desbloqueo:** el contrato expone un estado de cumplimiento con su marca de tiempo
  (ocurrencia cumplida y cuándo), y una ruta del rol `SENIOR` que lo registre de forma idempotente.
- **Decisión del humano (literal):** *"deja como deuda técnica par que lo resuelva la otras session
  en la rpoxima mando arreglas eso aun que deja claro que antes de inicar eso se debe de arreglar
  esa parte"*.

### R4-2 · La ficha médica no es legible por el rol `SENIOR` — ✅ CERRADO (13 de diciembre de 2026)

- **Pantallas afectadas:** P15 (HU-025, tarjeta de auxilio médico) y P13 (HU-023, botón Llamar, que
  toma el contacto de emergencia de esa ficha).
- **Qué estaba bloqueado:** `GET /:id/medical` montaba con `requireCaregiver`, así que el teléfono del
  adulto mayor no podía leer su propia ficha y P15/P13 quedaban en espera.
- **Qué se hizo:** la ruta pasó al guard compuesto `requireActivityActor`, que admite los dos roles
  sobre el perfil propio (`backend/src/modules/seniors/infrastructure/seniorRoutes.ts:45-49`). La
  lectura del `SENIOR_SELF` y el `404` byte a byte para el resto quedaron fijados en
  `backend/tests/seniorMedicalRead.test.ts`.
- **Estado en el cliente:** `mobile/src/adulto/medico/ui/PantallaFichaMedica.tsx` consume la ruta y
  ofrece «Llamar» con `tel:`. P15 y P13 quedan desbloqueadas, sin pedirle una credencial al adulto
  mayor (L3, SN-5).
- **Nota de proceso:** este bloqueo siguió escrito como abierto varios rounds después de resolverse.
  Es el mismo tipo de desvío que el anexo §17 de `docs/estado-del-proyecto.md` registra: el documento
  se lee contra `git`, no contra la memoria.

## Cómo se lee la marca 🔴

Una pantalla marcada 🔴 **no se aprueba** aunque su UI exista: se demostró UI, no producto (R2). Su
criterio queda abierto y se cierra recién cuando el bloqueo de arriba desaparece.
