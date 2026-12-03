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

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Validación local del sobre del QR, pura y testeable | S1, S9, S10 | `mobile/src/adulto/vinculo/dominio/` |
| T2 | Cliente del canje + traducción de los errores por `code` | S3, S4 | `mobile/src/adulto/vinculo/datos/` |
| T3 | Almacén del JWT respaldado por Keystore + arranque asíncrono de la sesión | S5 | `mobile/src/compartido/sesion/` |
| T4 | Pantalla de escaneo con sus cuatro estados, consentimiento y permiso | S2, S6, S7, S8 | `mobile/src/adulto/vinculo/ui/` |
| T5 | Navegador: arranque → sin vínculo o rutina; el canje navega | S5, S7 | `mobile/src/adulto/navegador/` |
| T6 | Tests de S1-S4 y S9 (validación, mapeo de errores, sin reintento) | S1..S4, S9 | `mobile/src/adulto/vinculo/__tests__/` |

Dependencia externa declarada: el escaneo necesita una librería de cámara/QR (`vision-camera` o la
que se elija). Elegirla **no** es una decisión libre: agrega una dependencia nativa que esta máquina
no puede compilar (no hay Java ni Android SDK). Se decide con el humano antes de instalarla.

---

## Log

**L1** — prioridad fijada por el humano, verbatim:

> Prioridad de orden: P11 rutina (entrada al abrir, SN-12), P12 confirmar+deshacer, P15 tarjeta
> médica, P13 botón Llamar, P14 SOS, y solo después el vínculo P10.

**L2** — decisión de arquitectura de este round (consecuencia asumida): el JWT del adulto mayor se
guarda con respaldo del Keystore y su lectura es asíncrona, así que el navegador necesita un estado
de arranque. Se elige eso antes que dejar el token en MMKV sin cifrado real, porque S6 y RG-3 piden
cero credenciales y un token en claro en el disco del teléfono es exactamente lo que no puede pasar.
