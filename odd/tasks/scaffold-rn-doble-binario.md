# Scaffold del monorepo móvil de dos binarios

Infraestructura previa a cualquier pantalla: `mobile/` no existe en el repo. Sin esto no hay
dónde poner P10..P16. Rama `chore/scaffold-rn-doble-binario`, desde `chore/pantallas-front-base`.
No entrega pantallas; entrega el esqueleto que las demás ramas heredan.

## Specs

- **S1.** Base del cliente: **React Native puro (bare)**, sin Expo. Fuente: `docs/backlog-front.md`
  decisión **F1** — *"React Native puro (bare), sin Expo. El anteproyecto exige dependencias nativas
  (FCM, react-native-maps, MMKV, alarmas exactas de Android 12+) y no menciona Expo; la opción bare
  es la más literal."*
- **S2.** **Un monorepo en `mobile/`** con esta forma, y sin más: `src/compartido/`, `src/familiar/`,
  `src/adulto/`, `android/`. Fuente: F2 — *"Un monorepo en mobile/ que produce dos APK desde una
  sola base de código… Comparten TypeScript, el cliente HTTP (Axios) y los modelos de dominio; no
  comparten componentes de UI, pantallas ni navegación. Un navegador raíz por binario
  (react-navigation)."*
- **S3.** El adulto mayor **no importa** nada de `src/familiar/`. Texto exacto del humano:
  *"Un navegador raíz por binario; el adulto mayor nunca importa componentes del familiar."*
  Verificación: regla de lint que falla el build ante ese import.
- **S4.** Dos `applicationId` distintos y dos entry points; una sola base de código. Fuente: F2 y
  `docs/pantallas-front.md` §0 (scaffold 0 = infraestructura).
- **S5.** TypeScript estricto en todo el proyecto, `any` prohibido salvo justificación escrita.
  Fuente: `AGENTS.md`, tabla de stack.
- **S6.** Los tokens viven **solo** en MMKV cifrado: *"JWT del familiar y token de dispositivo del
  senior viven solo en MMKV cifrado. Nunca en log, consola, AsyncStorage plano ni captura."*
  Fuente: `docs/pantallas-front.md` RG-3.
- **S7.** Todo control interactivo declara `accessibilityRole`, `accessibilityLabel` y
  `accessibilityHint`. Fuente: RG-6.
- **S8.** Paleta y tipografía salen de los artboards aprobados, no se inventan:
  `--bg:#FAF8F3 --canvas:#E9E5DB --surface:#FFFFFF --ink:#24313B --ink-2:#51616D --line:#D9D5CB
  --ok:#1B6B43 --ok-bg:#E3F1E7 --warn:#A2570B --warn-bg:#FBEEDC --info:#1A5EA8 --info-bg:#E4EEF8
  --sos:#B3261E --sos-deep:#951B14`; cuerpo 21px, títulos 30px, botón 22px con alto mínimo 64px.
  Fuente: `design/adulto-mayor-flujo/*.html` (`:root` idéntico en los diez artboards).
- **S9.** El rojo es exclusivo del SOS (SN-9): el tema expone un solo token de peligro y ningún
  otro rol puede tomarlo. Verificación: test sobre el tema.
- **S10.** `sn-1` en código: el piso tipográfico es **20** (pt/px de referencia) para cuerpo y
  **28** para títulos, con `allowFontScaling` activo. Fuente: SN-1 y la skill `senior-ui-wcag` §1.
- **S11.** Serialización del contrato en un solo lugar: los tipos de error de
  `docs/error-handling.md` y el `baseURL` por entorno (`APP_URL`). Fuente: `docs/backlog-front.md`
  §0, "Cliente HTTP compartido".
- **S12.** Antes de integrar: `npm test` + typecheck en verde. Fuente: `docs/flujo-de-trabajo.md` §3.
  En esta máquina no hay Java ni Android SDK: **los dos APK no se compilan acá** y se reporta como
  pendiente, no como hecho.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | Proyecto RN bare + TS estricto + metro/babel/jest + eslint | S1 S2 S5 S12 | `mobile/` | `6cc0b05` |
| T2 | Tema y tokens del adulto mayor derivados de los artboards | S8 S9 S10 | `mobile/src/adulto/tema/` | `6cc0b05` |
| T3 | Almacén cifrado MMKV (wrapper + tipos) | S6 | `mobile/src/compartido/almacen/` | `6cc0b05` |
| T4 | Cliente Axios + error del contrato + `APP_URL` | S11 | `mobile/src/compartido/http/` | `6cc0b05` |
| T5 | Navegador raíz del adulto + entry point + pantalla inicial | S2 S3 S4 | `mobile/src/adulto/` | `30d122a` |
| T6 | Regla de lint que prohíbe `adulto → familiar` | S3 | `mobile/.eslintrc` | `6cc0b05` |
| T7 | Dos `applicationId` y dos entry points en `android/` | S4 | `mobile/android/` | `6cc0b05` |
| T8 | README de build (requisitos de SDK, cómo sacar los dos APK) | S12 | `mobile/README.md` | `6cc0b05` |

## Log

- **L1.** Pedido del humano, literal: *"Vamos a implementar las pantallas del binario ADULTO MAYOR
  de React Native. Antes de escribir código, lee y confirma en tu primera respuesta qué entendiste:
  1. Lee docs/flujo-de-trabajo.md completo y lee docs/pantallas-front.md §2 (reglas SN-1..SN-14) y
  §4 (pantallas P10-P16 con sus RF y criterios de aprobación testeables). 2. Lee las skills
  obligatorias que gobiernan lo que vas a construir, en este orden: .agents/skills/project/senior-ui-wcag/SKILL.md,
  .agents/skills/project/pairing-link/SKILL.md (canje del teléfono, sin PIN),
  .agents/skills/project/qr-adapter/SKILL.md (payload del QR). 3. El diseño aprobado vive en la rama
  chore/diseno-front-adulto-mayor, design/adulto-mayor-flujo/*.html + mockup-de-adulto-mayor/adulto-mayor.html.
  Son la guía visual: respeta tokens, jerarquía y textos. No copies su HTML: son artboards de
  referencia, no código productivo. 4. Estructura (decisión F2 de docs/backlog-front.md): mobile/
  monorepo bare RN. Pantallas del adulto mayor en mobile/src/adulto/, lógica compartida en
  mobile/src/compartido/. Un navegador raíz por binario; el adulto mayor nunca importa componentes
  del familiar."*
- **L2.** Pre-flight del 2026-02-16: `mobile/` no existe en ninguna rama ni commit; no hay Java ni
  Android SDK en la máquina; Node 26.13.0 / npm 11.20.0 con registro alcanzable. Consecuencia: los
  APK y las pruebas manuales de dispositivo **no** son verificables acá y se reportan como pendientes.
- **L3.** Decisión del humano sobre la base común, literal: *"es un simple diseño si necesitas
  realiza merge si no es solo una base igual se tiene que cumplir como se debe"*. Se materializa en
  `chore/pantallas-front-base` (especificación congelada + artboards) como base de esta rama.
- **L4.** Aislamiento: trabajo en `.worktrees/adulto-mayor` porque en paralelo otra sesión toca
  `backend/`. `.worktrees/` pasa a `.gitignore` (defecto conocido del `git add -A`).
- **L5.** Deuda de entrega pagada: **firma de release**. `android/generar-keystore-release.sh` genera un
  keystore PKCS12 (RSA 4096, 10.000 días) **fuera del repo**, en `~/.android-keys/` (chmod 600/700), con
  contraseña aleatoria escrita sólo en `keystore.properties` y nunca impresa. `app/build.gradle` lee ese
  archivo (o la ruta de `KEYSTORE_PROPERTIES`) y `assembleRelease` **falla** si falta, en vez de firmar
  con el keystore de debug: un APK de release con certificado de debug no se puede actualizar después
  (Android rechaza el cambio de firma). Verificado: `signingReport` muestra `adultoRelease` y
  `familiarRelease` con alias `acompanamiento-release` y los debug intactos; build real de los dos
  flavors; `apksigner verify --print-certs` → `CN=Acompanamiento Adultos Mayores`, SHA-256
  `A3:09:00:8C:...` igual en ambos; caso negativo sin keystore → `BUILD FAILED` con el mensaje y exit 1.
  Documentado en `android/FIRMA-RELEASE.md`; `.gitignore` excluye el properties de firma y los patrones
  de keystore. **Pendiente del humano**: respaldar `~/.android-keys/` fuera de la máquina.
