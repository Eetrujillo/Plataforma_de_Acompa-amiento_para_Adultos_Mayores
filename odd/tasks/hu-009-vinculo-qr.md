# HU-009 · Vínculo del teléfono por QR — lado CLIENTE (P10)

Pantalla P10 del binario ADULTO MAYOR. Es la **puerta**: sin canje no hay sesión `SENIOR`, y sin
sesión la rutina (P11) y la confirmación (P12) sólo se pueden probar contra dobles. El backend de
HU-009 ya existe y coincide con el contrato congelado (verificado: `pairingRoutes.ts:16-17`,
`PairingController.ts:69,119`, códigos en `RedeemPairingToken.ts`).

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`).
- **Contrato congelado**: `docs/pairing-api.md` — `POST /api/pairing/redeem` (público).
- **Skills obligatorias**: `pairing-link`, `qr-adapter`, `senior-ui-wcag`.
- **Fuera de alcance**: la emisión del QR (`POST /api/pairing/qr`) es del binario FAMILIAR; el SOS
  (P14); la tarjeta médica (P15); la cola offline (HU-029).
- **Estado**: abierta.

---

## Specs

### El orden no es negociable (skill `pairing-link`)

**S1** — **Primero se valida el sobre, después se llama al servidor.** El contenido escaneado tiene
que ser `{"type":"senior-pairing","token":"<43 caracteres base64url>"}` y nada más: `type` distinto,
`token` que no cumpla `/^[A-Za-z0-9_-]{43}$/`, JSON que no parsea o campos de más son
**`"Este código no es de la app."`** y **no queman intento**: no se llama al backend y no se cuenta
como fallo del perfil.

**S2** — **El consentimiento va ANTES del canje y es obligatorio.** Se muestra la autorización de la
Ley 1581 y, si la persona no acepta, se cancela y **no se guarda nada**: ni token, ni sesión, ni
mitad de sesión. El cuerpo del canje lleva `acceptedTerms: true`; `termsVersion` e `ipAddress`
**no** los manda el cliente, los construye el servidor como evidencia.

**S3** — **El canje es de un solo uso y su reintento no se inventa.** Un `200/201` guarda el token de
dispositivo y abre la rutina. Un mismo token repetido puede responder `201` por la ventana de
recuperación del servidor (15 min); eso **no** es motivo para reintentar en bucle: no hay reintento
automático de un canje fallido ni de un token plausiblemente usado.

### Los errores se traducen por `code`, nunca por `message`

**S4** — La app mapea por `error.code` del sobre del contrato, jamás por el texto del servidor:

| Código | Frase exacta al adulto mayor |
| --- | --- |
| `VALIDATION_ERROR` (400: malformado, vencido o invalidado) | `Pídele a tu familiar un QR nuevo` |
| `NOT_FOUND` (404: bien formado, desconocido) | `Pídele a tu familiar un QR nuevo` |
| `CONFLICT` (409: ya usado) | `Este código ya se usó. Pídele a tu familiar un QR nuevo.` |
| `SENIOR_ALREADY_LINKED` (409) | `Este código ya se usó. Pídele a tu familiar un QR nuevo.` |
| `TERMS_NOT_ACCEPTED` (400) | no debería ocurrir: la app no llama sin consentimiento |
| `ACCOUNT_LOCKED` (429 con `details.retryAfterSeconds`) | `Demasiados intentos. Espera 15 minutos.` |
| `TOO_MANY_REQUESTS` (429) | `Demasiados intentos. Espera 15 minutos.` |
| sin respuesta / `ErrorSinConexion` | `Sin conexión. Reintentando...` con reintento **manual** visible |
| permiso de cámara negado | `No podemos usar la cámara. Actívala en los ajustes del teléfono.` |

Ninguna frase revela identidad ni confirma si un perfil existe. Un mensaje del servidor no se muestra
nunca tal cual.

### La sesión del adulto mayor no se guarda en texto plano

**S5** — **El JWT va a un almacén respaldado por el Keystore de Android, no a MMKV a secas.** Es la
deuda que el adaptador de HU-018 dejó escrita: MMKV sin llave del Keystore no es cifrado, y hasta hoy
no había nada que cifrar. Con P10 sí lo hay. El metadato no sensible (`seniorId`, `timezone`) puede
quedar en MMKV; el **token** no. La lectura arranca **una vez** al abrir la app, se resuelve de forma
asíncrona y el navegador muestra un estado de arranque mientras tanto: no se decide «sin vínculo» por
una lectura que todavía no terminó.

**S6** — **Cero credenciales tipeadas.** El adulto mayor no escribe correo, ni PIN, ni token, ni una
vez: el vínculo entra por la cámara y la sesión por el canje. Si la cámara no está disponible se dice
qué hacer; no hay un camino alternativo que pida escribir nada.

### La pantalla

**S7** — **Escaneo con permiso explícito y sin sorpresas.** Si el permiso de cámara no está
concedido, se explica y se ofrece abrirlo en los ajustes; no se pide el permiso en el arranque de la
app ni se abre la cámara por detrás. La pantalla declara sus cuatro estados (RG-4): pidiendo permiso,
escaneando, error con **una sola** salida, y éxito (que navega a la rutina).

**S8** — **Accesibilidad y tamaño.** Todo control ≥ 48×48 con ≥ 8 px de separación, texto ≥ 20 pt,
`allowFontScaling` activo, contraste AA medido, y el rojo reservado al SOS: el error de un QR ajeno se
dice en tinta, no en rojo de emergencia.

**S9** — **El toque que no gasta intentos no se cobra.** Un QR de otra app (S1) no cuenta como fallo
del perfil; los cinco fallos que bloquean son los del servidor. El contador local es comodidad, no
autoridad: la verdad la tiene el `429 ACCOUNT_LOCKED`.

**S10** — **Nada de QR mostrados ni tokens en pantalla o en logs.** El payload se lee, se valida y se
descarta; el token no se imprime, no se registra y no aparece en ningún mensaje.

---

## Tasks

| ID | Qué | Specs | Ruta | Estado (L4) |
| --- | --- | --- | --- | --- |
| T1 | Validación local del sobre del QR, pura y testeable | S1, S9, S10 | `mobile/src/adulto/vinculo/dominio/` | ✅ `sobreQr.ts` + 6 pruebas |
| T2 | Cliente del canje + traducción de los errores por `code` | S3, S4 | `mobile/src/adulto/vinculo/datos/` | ✅ `canjeador.ts`, `situaciones.ts`, frases en `mensajes.ts` |
| T3 | Almacén del JWT respaldado por Keystore + arranque asíncrono de la sesión | S5 | `mobile/src/compartido/sesion/` | ✅ puerto + adaptador keychain + arranque del navegador |
| T4 | Pantalla de escaneo con sus cuatro estados, consentimiento y permiso | S2, S6, S7, S8 | `mobile/src/adulto/vinculo/ui/` | ✅ `PantallaVinculo` + `useVinculo` (probados con dobles) + adaptador real `vinculo/adaptadorVisionCamera.tsx` sobre VisionCamera **v4.7.3** (`useCodeScanner`); el visor entra por la prop `visor`, que en el runner es un doble |
| T5 | Navegador: arranque → sin vínculo o rutina; el canje navega | S5, S7 | `mobile/src/adulto/navegador/` | ✅ arranque asíncrono (`cargando` intacto) y `PantallaVinculoMontada` montada en `RaizAdulto` para `sinVinculo` (el texto provisional se retiró); el éxito cambia a `conSesion` con la sesión canjeada |
| T6 | Tests de S1-S4 y S9 (validación, mapeo de errores, sin reintento) | S1..S4, S9 | `mobile/src/adulto/vinculo/__tests__/` | ✅ 5 suites, 62 pruebas nuevas; runner total 193 verdes |

Dependencia externa decidida: el escaneo corre sobre **react-native-vision-camera v4.7.3**, fijada por el humano (ver L4). Compilar el APK con esa dependencia nativa sigue necesitando Java y Android SDK, que esta máquina no tiene: ese paso queda de la verificación en hardware.

---

## Log

**L1** — prioridad fijada por el humano, verbatim:

> Prioridad de orden: P11 rutina (entrada al abrir, SN-12), P12 confirmar+deshacer, P15 tarjeta
> médica, P13 botón Llamar, P14 SOS, y solo después el vínculo P10.

**L2** — decisión de arquitectura de este round (consecuencia asumida): el JWT del adulto mayor se
guarda con respaldo del Keystore y su lectura es asíncrona, así que el navegador necesita un estado
de arranque. Se elige eso antes que dejar el token en MMKV sin cifrado real, porque S6 y RG-3 piden
cero credenciales y un token en claro en el disco del teléfono es exactamente lo que no puede pasar.

**L3** — verificación de la dependencia de escaneo y su deuda (implementación T4/T5 de este round):

- La skill de proveedor (`.agents/skills/vendor/mobile-camera-vision-camera/SKILL.md`) documenta
  VisionCamera **v4** (`useCodeScanner` + flag Gradle `VisionCamera_enableCodeScanner`). El paquete
  instalado es **5.2.5** y su API es otra: el escaneo va por
  `useObjectOutput({ types: ['qr'], onObjectsScanned })` → `ScannedObject[]` (narrowing con
  `isScannedCode()`, valor en `ScannedCode.value`), entregado a un `Camera` que lo recibe por su
  prop `outputs`; el permiso sigue en `useCameraPermission`. Fuentes: `src/hooks/useObjectOutput.ts`,
  `src/isScannedObject.ts`, `src/views/Camera.tsx` y `src/hooks/usePermission.ts` del propio paquete.
- **El object output está documentado sólo iOS** (`@platform iOS` en `CameraObjectOutput.nitro.ts`,
  `ScannedObject.nitro.ts` y `ScannedCode`) y `android/src` del paquete no tiene implementación de
  escaneo ni detector de tipo alguno: en Android este escaneo **no existe** en v5.2.5.
- La bandera `VisionCamera_enableCodeScanner=true` que tenía `android/gradle.properties` es de la
  v4 y en el build.gradle de la v5 no significa nada (no lee ningún flag de pipeline). Se retiró el
  valor activo y quedó comentado allí el porqué.
- Además faltan los peers que la v5 requiere en runtime (`react-native-nitro-modules`, y el `Camera`
  importa tipos de `react-native-reanimated`): ni siquiera compilar un adaptador era posible sin
  instalar dependencias, y esa decisión es del humano (la tarea no delega la instalación).
- Consecuencia: los puertos (`PuertoCamaraVinculo`, canje, secretos) y la pantalla quedan completos
  y probados con dobles; el **adaptador de escaneo real** no se escribió y la pantalla no se monta
  aún en la composición, para no fingir un escaneo que no existe en Android. Candidatos a decidir
  con el humano: (a) instalar los peers de la v5 y ver si hay vía de decodificar frames en Android,
  (b) otra librería con escaneo Android (`react-native-camera-kit` o similar), (c) volver a la v4
  documentada por la skill (con sus peers propios).
- Deudas declaradas en el código: `adaptadorKeychain.ts` no tiene pruebas del runner (el runner no
  lee el Keystore; verificación pendiente en hardware); el visor de `PantallaVinculo` es un marco
  provisional hasta que exista el adaptador.

**L4** — decisión del humano sobre la dependencia de escaneo, y T4/T5 cerrados con ella:

- El humano fixó `react-native-vision-camera` en **v4.7.3** (el `package.json` ya venía pinneado
  así; este round no corrió `npm install`). El porqué: en v5 el escaneo es de objetos (`@platform
  iOS`) y `android/src` no implementa nada; en v4 el escaneo Android existe
  (`android/src/main/java/com/mrousavy/camera/core/CodeScannerOptions.kt`) y su pipeline se activa
  con el flag `VisionCamera_enableCodeScanner=true`, que está en `android/gradle.properties`
  exactamente una vez (lo lee `android/build.gradle:90` de la v4, default `false`). El piso de
  minSdk de la v4 es 21, así que el `24` de la app se queda como está.
- El API lo firman los tipos del paquete instalado v4.7.3: `useCameraDevice('back')`
  (`src/hooks/useCameraDevice.ts`), `useCodeScanner({ codeTypes, onCodeScanned })` con callback
  `(codes: Code[], frame: CodeScannerFrame) => void` y el valor crudo en `Code.value`
  (`src/types/CodeScanner.ts`), el prop `codeScanner` del `Camera` con `device` e `isActive`
  obligatorios (`src/types/CameraProps.ts`), y `Camera.requestCameraPermission() -> 'granted'|
  'denied'` como estático (`src/Camera.tsx`). El adaptador vive en
  `vinculo/adaptadorVisionCamera.tsx`, delgado, con la misma deuda declarada que `adaptadorNotifee`
  y `adaptadorKeychain`: no se unit-testea en el runner porque importa el módulo nativo. Sin
  cámara en el dispositivo (`device === undefined`) la pantalla dice «Cámara no disponible.» en
  tinta; no existe el camino que pida escribir nada (S6).
- Puente puerto ↔ cámara: el puerto de `useVinculo` es imperativo (`iniciarEscaneo(onCodigo)` /
  `detenerEscaneo()`) y la cámara es declarativa; el puente es un ref. `iniciarEscaneo` cuelga el
  callback del gancho, el escáner nativo entrega el crudo de cada código, y el ref cerrado suelta
  los códigos que lleguen después de `detenerEscaneo` (S10: el crudo vive sólo en la llamada en
  vuelo). El visor se desmonta al salir de `escaneando`, así que la cámara no queda viviendo
  detrás del consentimiento (S7).
- Montaje (T5): la rama `sinVinculo` de `RaizAdulto` monta `PantallaVinculoMontada`, que une
  pantalla (`PantallaVinculo`, presentacional), gancho (`useVinculo`) y cámara viva. El texto
  provisional «Pídele el código a tu familiar.» se retiró y el arranque `cargando` quedó intacto.
  Las pruebas del runner nunca importan la librería: la cámara entra a la pantalla por la prop
  `visor`, doble en el runner y `VisorVisionCamera` en producción. La composición
  (`navegador/composicion.ts`) exportó `almacen`, `secretos` y `CANJE_VINCULO` (cliente del redeem
  sin sesión), que es lo único que ató fuera del módulo nativo.
- Pruebas: 2 nuevas en `PantallaVinculo.test.tsx` (el visor doble se monta en `escaneando` y no en
  los demás estados). Runner: 14 suites, **193** pruebas verdes; `npm run typecheck` y
  `npm run lint` limpios.
- Sigue sin verificarse acá (no hay Java, Android SDK ni dispositivo): el APK con VisionCamera
  compilada (el flag Gradle lo activa a nivel nativo), el escaneo real de un QR frente a la
  cámara, el canje contra un servidor vivo y el Keychain de ida y vuelta en hardware.
