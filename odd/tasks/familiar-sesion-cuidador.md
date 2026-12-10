# Binario FAMILIAR · tramo A: sesión del cuidador (P1, P2, P3)

Primer tramo del binario FAMILIAR/cuidador. Es la puerta del panel: sin sesión no hay lista de
adultos mayores, y sin un adulto mayor creado no hay QR que emitir — o sea, **sin este tramo el
vínculo del adulto mayor (P10, ya construido) no se puede probar de punta a punta**.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`).
- **Contratos congelados**: `docs/auth-api.md` (register, verify-email, resend, login), `docs/pantallas-front.md` §3.
- **Artboards**: `design/cuidador-flujo/hu-001-registro-familiar.html`, `hu-003-login-familiar.html`,
  `hu-002-verificacion-correo.html`. Son guía visual, no código.
- **Skills**: no hay skill de proyecto para el panel del cuidador; aplican RG-4 (cuatro estados) y
  RG-6 (accesibilidad) de `docs/pantallas-front.md`, y `jwt-security` para lo que el cliente hace con
  el token.
- **Fuera de alcance de este tramo**: P4 (recuperar contraseña), P5 (panel), P6 (perfil), P7 (QR).
  Van en los tramos B y C del mismo documento cuando se abran.
- **Estado**: abierto.

---

## Specs

### De la sesión (decisiones de cliente que el contrato deja abiertas)

**S1** — **La sesión del familiar NO reusa el almacén del adulto mayor.** El puerto de
`compartido/sesion` está modelado para el senior (`{token, seniorId, timezone}`) y su metadato vive en
`CLAVES.sesionSenior`. El familiar necesita otra forma (`{token, usuario: {id, email, fullName}}`),
así que se agrega **su propio servicio de Keychain** (`acompanamiento.sesion-familiar`) y su propia
clave de metadato, compartiendo el adaptador: dos binarios, dos sesiones, una sola implementación de
bóveda. Guardar el JWT del familiar en MMKV —plano o cifrado— es lo que RG-3
(enmendado) prohíbe: estos tokens viven en la bóveda del Keystore, no en MMKV.

**S2** — **El token no se lee del almacén para decidir si hay sesión: se decide con el arranque
asíncrono.** Igual que en el senior (S5 de HU-009), la lectura de la bóveda es asíncrona y hay un
estado `cargando` antes de decidir `login` o `panel`. Además, un `401` de `sv` inválido (la sesión se
cerró por cambio de contraseña) **limpia la sesión** y vuelve al login: no se reintenta en bucle.

**S3** — **Cerrar sesión es del cliente.** `auth-api.md` no define endpoint de logout; la sesión se
cierra borrando la bóveda local (y su metadato). Se documenta tal cual: el token del servidor sigue
siendo válido hasta su `exp`, y la única invalidación real del servidor es el `sv` del reset. No se
inventa un endpoint.

### Registro (P2 · criterios literales de `docs/pantallas-front.md:119`)

**S4** — «sin consentimiento ⇒ el pedido de red no sale». El casillero arranca **desmarcado** y, sin
él, el botón no dispara ninguna llamada: la Ley 1581 se evidencia en el servidor
(`acceptedTerms: true`), y el cliente no manda `termsVersion`, `acceptedTermsAt` ni `ipAddress`.

**S5** — «201 navega a P3». El alta devuelve `{ user, verificationSent }` y **no** emite JWT: navegar
al panel sería mentir. `email` sale normalizado a minúsculas y sin espacios (`Ana@X.com ` viaja como
`ana@x.com`), y `fullName` colapsa espacios como el resto del repo.

**S6** — «los tres 400 muestran su mensaje exacto»: `INVALID_EMAIL`, `WEAK_PASSWORD`,
`EMAIL_ALREADY_REGISTERED` («Este correo ya tiene una cuenta») y `TERMS_NOT_ACCEPTED` se muestran con
el texto del contrato y junto al campo que corresponde; un `400` genérico usa su mensaje del sobre.

### Verificación (P3 · `docs/pantallas-front.md:142`)

**S7** — «registro ⇒ pantalla pendiente» y «canje válido ⇒ estado confirmado». `POST
/api/auth/verify-email` con `{ token }` responde `200 { user }` **sin JWT**: confirmar no inicia
sesión, así que el estado confirmado ofrece ir al login, no entra solo.

**S8** — «token vencido y token usado muestran el **mismo** mensaje»: `400 INVALID_TOKEN` es una sola
frase, sin `details` y sin distinguir por qué falló. Y «429 del reenvío bloquea el botón y muestra el
texto del contrato»: `retryAfterSeconds: 3600` alimenta una cuenta regresiva visible y el botón queda
deshabilitado hasta que expire (RF-3.2/rg), nunca reintentando por detrás.

**S9** — **Límite declarado del tramo: el deep link no está definido.** P3 RF-3.3 dice que el canje
del correo exige un scheme/App Link aprobado, y ese contrato **no existe todavía**. Por eso este tramo
entrega la pantalla pendiente con reenvío y su cuenta regresiva, y el canje queda como
**🔴 bloqueado por R4** con su criterio sin cerrar. No se inventa un scheme ni se pide pegar un token
a mano.

### Login (P1 · `docs/pantallas-front.md:90`)

**S10** — «401 muestra el texto genérico exacto y ninguna pista de campo». El contrato es explícito:
el mismo `401` con «Credenciales inválidas» por correo inexistente o clave equivocada, y el cliente no
distingue cuál de los dos fue ni marca un campo como culpable.

**S11** — **Los dos bloqueos son mensajes distintos y con cuenta regresiva.** `429 ACCOUNT_LOCKED`
(5 fallos, `retryAfterSeconds: 900`) dice que la cuenta está bloqueada y cuenta desde ~15:00; `429
TOO_MANY_REQUESTS` (20 por IP) dice que hubo demasiados intentos y cuenta su propio
`retryAfterSeconds`. Mostrar el mismo texto para los dos rompe RF-1.4/RF-1.5.

**S12** — **`403 EMAIL_NOT_VERIFIED` tiene su propia salida.** Con clave correcta y correo sin
confirmar, la pantalla lo dice y ofrece ir a P3 (reenviar), sin iniciar sesión y sin limpiar la racha.

**S13** — «arranque con token vigente no renderiza login» y «arranque con token revocado renderiza
login y almacén vacío». Con sesión válida la app abre el panel; con `sv` inválido limpia y vuelve al
login.

### Reglas transversales que aplican a las tres pantallas

**S14** — **Cuatro estados por pantalla (RG-4) y accesibilidad en todo control (RG-6).** Cada pantalla
declara carga con texto, vacío/no aplica con texto, error con **una sola** salida y éxito; todo control
lleva `accessibilityRole`, `accessibilityLabel` y `accessibilityHint`. Contraste AA medido y ninguna
credencial que el usuario no escriba a propósito (las del cuidador sí se escriben; las del adulto
mayor, nunca).

**S15** — **El binario familiar no importa nada de `src/adulto/`.** La regla de eslint sólo prohíbe
`adulto → familiar`; la otra dirección es convención del proyecto (F2) y se respeta igual. Lo que
haga falta compartir se mueve a `src/compartido/` y se prueba ahí, no se importa de la UI del otro
binario.

---

## Tasks

| ID | Qué | Specs | Ruta | Estado |
| --- | --- | --- | --- | --- |
| T1 | Sesión del familiar: segundo servicio de Keychain, metadato propio, arranque asíncrono | S1, S2, S3, S13 | `mobile/src/compartido/sesion/` | ✅ `sesionFamiliar.ts` (bóveda propia + `CLAVES.sesionFamiliar`), 9 tests |
| T2 | Puerto + adaptador de auth: registro, login, verificación, reenvío, `me` | S5, S7, S8, S10, S11, S12 | `mobile/src/familiar/auth/datos/` | ✅ con normalización de correo/nombre antes de viajar, 13 tests |
| T3 | Login con los dos bloqueos, 403 y 401 genérico | S10, S11, S12, S14 | `mobile/src/familiar/auth/ui/` | ✅ gancho + pantalla, con reloj inyectado |
| T4 | Registro con consentimiento que bloquea la llamada y normalización del correo | S4, S5, S6, S14 | `mobile/src/familiar/auth/ui/` | ✅ gancho + pantalla, spy sobre el puerto |
| T5 | Pendiente de verificación + reenvío con cuenta regresiva; canje 🔴 por R4 | S7, S8, S9, S14 | `mobile/src/familiar/auth/ui/` | 🟡 reenvío y estados completos; el canje es máquina del gancho y NINGUNA pantalla lo consume (S9) |
| T6 | Navegador raíz del familiar: arranque → login o panel, y el alta navega a P3 | S2, S5, S13 | `mobile/src/familiar/navegador/` | ✅ `useArranqueFamiliar` (7 tests) + `composicion.ts` + `RaizFamiliar` |
| T7 | Tests de los criterios T1-T5 de P1/P2/P3, con reloj inyectado | S1..S14 | `mobile/src/familiar/**/__tests__/` | 🟡 105 tests nuevos (del repositorio: 298 en verde); queda abierto el criterio T2 de P3 (canje) hasta que exista el deep link (S9) |

**Límite vivo de tramo A:** ni una pantalla pide ni acepta pegar el token de
verificación (S9): el canje vive sólo como máquina de `usePendienteVerificacion`
y su criterio de P3/T2 queda sin cerrar hasta que el deep link se defina y
apruebe (R4).
---

## Log

**L1** — pedido del humano, verbatim:

> dale crear todas las interases de ambas app y luego unimos el back pero antes es mejor asi o como
> seria mejor? antes de inicar responde

Y después de la respuesta de arquitecto (slices verticales empezando por el familiar, porque sin la
emisión del QR el vínculo del adulto mayor sólo se prueba con dobles):

> vale entonces dale

**L2** — decisiones de este round: la sesión del familiar tiene su propio servicio de Keychain y su
propio metadato, sin reusar el del senior (S1); cerrar sesión es local porque el contrato no define
logout (S3); el canje del correo queda 🔴 porque el deep link no está definido (S9); los dos `429` se
muestran distinto porque así lo exige RF-1.4/RF-1.5 (S11).

**L3** — límites declarados al abrir el tramo: no hay Java ni Android SDK en esta máquina, así que no
hay APK ni verificación en dispositivo; y la verificación del correo no puede completarse de punta a
punta hasta que exista el deep link (S9).

**L4** — tramo A construido (T1-T7): la sesión del cuidador vive en su bóveda propia
(`compartido/sesion/sesionFamiliar.ts` + `crearBovedaFamiliar` sobre `acompanamiento.sesion-familiar`,
con su metadato en `CLAVES.sesionFamiliar`); el auth tiene puerto + adaptador con normalización de
correo y nombre; las tres pantallas (P1, P2, P3) con sus cuatro estados y accesibilidad RG-6; el
arranque pregunta al servidor con `me` y un `401` de `sv` limpia y vuelve al login sin bucle (S2).
Los dos `429` del login y el del reenvío, la `401` y la `403` muestran el texto del sobre con reloj
inyectado; la cuenta regresiva del reenvío es de 1:00:00 y nunca se reintenta por detrás. Cerrar
sesión borra la bóveda y el metadato (S3, sin endpoint). Validación completa: `npm test` con 298
tests (105 nuevos; los 193 previos intactos), `npm run typecheck` y `npm run lint` en verde desde
`mobile/`. Queda ABIERTO el criterio P3-T2 (canje del enlace): sin deep link definido no hay
pantalla que consuma el token (S9) — sólo la máquina del gancho está pinchada en test.
