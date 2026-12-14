# Especificación de pantallas — requerimientos, objetivos y protocolo de aprobación

**Complemento de `docs/backlog-front.md`** (decisión F1–F4, reglas R1–R6). Este documento
define, **pantalla por pantalla**, su objetivo, sus requerimientos funcionales (RF),
no funcionales (RNF) y el **criterio de aprobación testeable** que la levanta o la rechaza.

**Fuente de reglas:** `.agents/skills/project/senior-ui-wcag/SKILL.md` (obligatoria),
`pairing-link`, `qr-adapter`, `ley-1581` y los contratos en `docs/*-api.md`.

---

## 0. Protocolo de aprobación de una pantalla

Una pantalla **solo se aprueba si cumple todo lo declarado** para ella. El protocolo:

1. **Cada criterio de aprobación es una comprobación observable** (estado de UI, texto
   exacto, medición de px/pt/contraste, código de HTTP recibido, hora registrada). No
   hay criterio "queda bien" ni "queda intuitivo".
2. **Por cada criterio existe un veredicto** escrito (pasa / no pasa / cómo se midió).
   Un criterio sin veredicto = pantalla no aprobada.
3. **Automatizable cuando se pueda** (test de componente o integration), manual y
   anotado cuando no (contraste medido en dispositivo, recorrido TalkBack).
4. **La aprobación es por pantalla completa**: un solo criterio rojo rechaza el slice.
5. **El binario del adulto mayor tiene la prueba obligatoria extra**: el teléfono en la
   mano, a 40 cm, con el tamaño de fuente del sistema al 100 % y al 200 %. Esa prueba
   no se delega ni se salta.

### Regla anti-bloat (protege al revisor)

Un change de una pantalla no mezcla pantallas. Una PR (o commit de trabajo) entrega
**una pantalla** con sus criterios — salvo el scaffold 0, que es infraestructura.

---

## 1. Reglas globales (valen para los dos binarios)

**RG-1 · Español neutro.** Frases de 8 palabras máx. en la app senior; sin jerga técnica;
nunca se muestra código de error, stack ni id.

**RG-2 · El cliente nunca interpreta, solo muestra el contrato.** Los códigos y mensajes
son los de `docs/error-handling.md` y de cada `*-api.md`. Un mensaje que el contrato no
define es un reporte a R4, no un texto nuevo inventado.

**RG-3 · Token y datos sensibles.** JWT del familiar y token de dispositivo del senior
viven **solo** en el Keystore del dispositivo, a través de `react-native-keychain`
(servicios `acompanamiento.sesion-familiar` y `acompanamiento.sesion-senior`). Nunca en
log, consola, MMKV (plano o cifrado), AsyncStorage plano ni captura.

**RG-4 · Estados de toda pantalla.** Toda pantalla declara y testea sus 4 estados:
carga (con texto, no spinner desnudo), vacío (con texto accionable), error (con una sola
acción de salida) y éxito.

**RG-5 · Zona horaria.** La hora que se **muestra** se formatea con la zona del perfil
(`America/Bogota` por defecto); el cliente no inventa horas: las que asigna el servidor
se muestran, no se recalculan.

**RG-6 · Accesibilidad declarada.** Todo control interactivo lleva `accessibilityRole`,
`accessibilityLabel` y `accessibilityHint`. Un `Pressable` sin los tres no pasa revisión.

---

## 2. Reglas del binario ADULTO MAYOR (muro de calidad)

Estas reglas **aplican a todas las pantallas del binario senior** y su incumplimiento
rechaza la pantalla aunque todo lo demás pase. Salen de `senior-ui-wcag` (la skill es la
fuente; aquí van como puertas de test).

| # | Regla | Verificación |
| --- | --- | --- |
| **SN-1** | Texto del cuerpo ≥ **20pt**, títulos ≥ 28pt; `allowFontScaling` nunca se apaga; sin achicar texto para que entre | En dispositivo a 100 % y a 200 %: nada cortado, nada superpuesto |
| **SN-2** | Táctiles ≥ **48×48 CSS px** con ≥ **8px** de separación entre controles; un solo control primario por pantalla | Medición; test de layout cuando aplique |
| **SN-3** | Contraste **4,5:1** texto normal / **3:1** texto grande e íconos; medido, no "a ojo"; sin degradados ni transparencias detrás de texto | Medidor sobre la paleta real |
| **SN-4** | El color nunca es el único significado: Pendiente/Completada/Vencida se distinguen por **texto + ícono + forma** | Test visual + verificación manual |
| **SN-5** | **Cero credenciales**: ninguna pantalla pide ni acepta escribir correo, contraseña, PIN o token. Prohibidas las pantallas de registro/login/recuperar en el binario senior | Auditoría de navegación: esas rutas no existen |
| **SN-6** | Nada de gestos ocultos (swipe/long-press). Todo lo posible se ve como botón. Única excepción declarada: SOS con presión sostenida, con instrucción visible | Recorrido TalkBack + manual |
| **SN-7** | Toda acción confirma **de inmediato** con cambio visible antes de la respuesta del servidor; acción destructiva con "Deshacer" visible 10 s | Test con servidor lento simulado |
| **SN-8** | Transiciones ≤ 200 ms y se anulan si el sistema pide menos movimiento; sin carruseles ni auto-scroll | Test + revisión |
| **SN-9** | El rojo es exclusivo del SOS | Inspección de paleta |
| **SN-10** | SOS **siempre visible**: sin scroll, sin menú, nunca detrás de modal ni de permiso del sistema; se deshabilita **nunca** por falta de red | Recorrido de pantalla por pantalla |
| **SN-11** | Una tarea por pantalla o lista vertical simple: sin scroll horizontal, sin tablas, sin menú hamburguesa; navegación con botones grandes con texto | Inspección de navegación |
| **SN-12** | La primera pantalla al abrir es la acción útil (rutina del día), no un dashboard ni tutorial | Prueba de arranque |
| **SN-13** | La ruta crítica no espera red: la agenda abre del almacenamiento local y revalida después | Test avión Modo |
| **SN-14** | Textos: el mensaje dice **qué hacer**, no qué falló. Los textos exactos del contrato son fijos (p. ej. "Pídele a tu familiar un QR nuevo") | Test de texto exacto |

**Definición de "pantalla senior aprobada"**: todos sus criterios particulares +
**SN-1..SN-14 medidos en esa pantalla** + la prueba manual del teléfono en mano.

---

## 3. Binario familiar — especificación por pantalla

### P1 · Login (HU-003 + HU-006 — primera pantalla del slice)

**Objetivo:** el familiar entra a su panel con correo y contraseña y queda con sesión
persistida; si ya hay token válido, no vuelve a ver este login.

**RF**
- RF-1.1 Formulario correo + contraseña; envía `POST /login` del contrato `auth-api.md`.
- RF-1.2 200 → guarda JWT en la bóveda de Keychain del cuidador y navega al panel.
- RF-1.3 401 → mensaje genérico del contrato, **sin** distinguir campo fallado.
- RF-1.4 429 `ACCOUNT_LOCKED` → estado "cuenta bloqueada" con cuenta regresiva ≥ 15 min
  tomada del cuerpo si el contrato lo trae, si no, de 15:00 local.
- RF-1.5 429 `TOO_MANY_REQUESTS` (IP) → mensaje del contrato, distinto del de bloqueo.
- RF-1.6 400 de validación de formato → mensaje del contrato, sin el valor escrito.
- RF-1.7 Con token vigente en MMKV, la app **abre directo en el panel** (HU-006).
- RF-1.8 Token vencido o `sv` rechazado → limpia MMKV, muestra login sin contenido privado.

**RNF**
- RFN-1.1 La contraseña no se loguea ni queda en autoComplete histórico.
- RFN-1.2 Estados RG-4 completos; sin pantalla en blanco.
- RFN-1.3 El botón entra deshabilitado solo si faltan campos; no deshabilitado durante la
  respuesta más de lo que la red demande, con indicador en el botón.

**Aprobación (testeable)**
- T1: login correcto termina en panel con token en la bóveda de Keychain del cuidador (test integration).
- T2: 401 muestra el texto genérico exacto y ninguna pista de campo (test).
- T3: 429 de bloqueo muestra bloqueo y cuenta regresiva inicia en ~15:00 (test con reloj mock).
- T4: arranque con token vigente no renderiza login (test de navegación).
- T5: arranque con token revocado renderiza login y MMKV vacío (test).

### P2 · Registro (HU-001)

**Objetivo:** crear la cuenta del familiar con su consentimiento Ley 1581 registrado en el
servidor; terminar en el flujo de confirmación de correo.

**RF**
- RF-2.1 Correo + contraseña; contraseña mín. 8 alfanuméricos validada en cliente con el
  mismo criterio del backend (el cliente ayuda, el backend decide).
- RF-2.2 Checkbox de política de tratamiento obligatorio con enlace al texto; **sin el
  checkbox marcado el 201 no se dispara**.
- RF-2.3 201 → pasa a la pantalla "Revisá tu correo" (P3).
- RF-2.4 400 duplicado / 400 formato / 400 sin consentimiento → mensajes exactos del contrato.
- RF-2.5 El correo se normaliza a minúsculas al enviar.

**RNF**
- RFN-2.1 El valor de los campos no queda en log; el checkbox no queda marcado por defecto.

**Aprobación**
- T1: sin consentimiento ⇒ el pedido de red no sale (test).
- T2: 201 navega a P3 (test).
- T3: los tres 400 muestran su mensaje exacto (test).
- T4: `Ana@X.com `viaja como `ana@x.com` (test).

### P3 · "Revisá tu correo" + estado de confirmación (HU-002)

**Objetivo:** mostrar el estado de la verificación del correo: pendiente, confirmado o
"enlace vencido o ya usado", sin distinguir cuál.

**RF**
- RF-3.1 Tras registro, muestra "Te enviamos el enlace…" y estado pendiente persistente.
- RF-3.2 Botón reenviar según contrato; al 429 del cuarto intento, mensaje del contrato y
  botón bloqueado por la ventana.
- RF-3.3 Deep link de Android con el token: llama al endpoint y muestra el resultado
  (confirmado / inválido-o-vencido, mismo mensaje para ambos).
- RF-3.4 La app no guarda el token del enlace (viaja, no se persiste).

**⚠️ Precondición R4:** el scheme/App Link debe estar definido y aprobado antes de cerrar RF-3.3.

**Aprobación**
- T1: registro ⇒ pantalla pendiente (test).
- T2: canje válido ⇒ estado "confirmado" (test con servidor de prueba).
- T3: token vencido y token usado muestran el **mismo** mensaje (test).
- T4: 429 del reenvío bloquea el botón y muestra el texto del contrato (test).

### P4 · Recuperar contraseña (HU-004)

**Objetivo:** iniciar el reset y fijar la contraseña nueva; mensaje genérico siempre;
una única vez el enlace.

**RF**
- RF-4.1 Pantalla "olvidé mi contraseña": mensaje genérico exista o no el correo (no
  difiere por respuesta HTTP visible).
- RF-4.2 Deep link del reset abre la app, pide la contraseña nueva (input grande) y llama
  y llama al endpoint una sola vez; reusado/vencido ⇒ mensaje único del contrato.
- RF-4.3 Al éxito: MMKV de sesión vieja limpia (sesiones invalidadas server-side).

**Aprobación**
- T1: mensaje genérico idéntico con correo existente e inexistente (test).
- T2: uso válido fija contraseña y cierra la pantalla (test).
- T3: segundo uso del enlace = mismo mensaje que vencido (test).

### P5 · Panel raíz del familiar (contenedor)

**Objetivo:** desde el login, ruta clara a: perfiles vinculados, bitácora y alertas
(según sprint); siempre con indicador del adulto mayor contextual.

**RF**
- RF-5.1 Lista los perfiles del familiar (contrato `seniors-api.md`).
- RF-5.2 Son de otros cuidadores no vinculados: en la lista no aparecen: un 404 de detalle
  se muestra como "no encontrado", nunca "sin permiso".

**Aprobación**
- T1: la lista llama al contrato y muestra los vinculados (test).
- T2: 404 de un id ajeno se traduce a texto "no encontrado" (test).

### P6 · Perfil + ficha médica (HU-007)

**Objetivo:** crear/editar el perfil y su ficha médica crítica con los mismos límites que
valida el servidor.

**RF**
- RF-6.1 Sin PIN en ningún formulario (L3).
- RF-6.2 Ficha: grupo sanguíneo (enum cerrado), alergias, condiciones, medicación,
  contacto de emergencia, con los límites y tipos del contrato; si el backend rechaza
  400, se muestra su mensaje.
- RF-6.3 El alta no registra consentimiento del titular (eso es del senior en HU-009):
  la UI no ofrece "aceptar en nombre de".
- RF-6.4 Zona horaria: muestra `America/Bogota` como default; no la edita a mano salvo
  que el contrato lo permita.

**Aprobación**
- T1: crear perfil ⇒ 201 del contrato y aparece en P5 (test).
- T2: enum cerrado: un valor fuera del enum no sale (test).
- T3: no existe campo PIN (inspección de formulario + test).

### P7 · QR de vinculación (HU-008 + HU-010)

**Objetivo:** mostrar el QR del perfil y su vigencia real; permitir regenerar.

**RF**
- RF-7.1 Muestra la imagen PNG data URL que devuelve el endpoint (el cliente no
  re-codifica el token).
- RF-7.2 Vencimiento tomado de `expiresAt`, formateado en la zona del perfil.
- RF-7.3 Regenerar llama `POST` del contrato; invalidación previa es manejo del backend.
- RF-7.4 409 perfil vinculado ⇒ estado "vinculado" y sin botón de regenerar activo.
- RF-7.5 503 del codificador ⇒ mensaje del contrato; el QR anterior sigue visible.
- RF-7.6 El token nunca se muestra como texto ni se loguea.

**Aprobación**
- T1: la imagen renderizada es exactamente la del payload (test de correspondencia).
- T2: la fecha mostrada es `expiresAt` del servidor (test).
- T3: tras regenerar, la pantalla muestra el nuevo sin conservar el viejo (test).
- T4: 409 oculta la emisión (test).

### P8 · Red de cuidadores (HU-005 + HU-011)

**Objetivo:** ver vinculados; invitar a otro familiar; aceptar la invitación; asignar o
revocar cuidador principal.

**RF**
- RF-8.1 Invitar: correo normalizado; la UI no revela si la cuenta existe (202 siempre).
- RF-8.2 Aceptar invitación se hace con la **sesión propia** del invitado (nunca con las
  credenciales de otro).
- RF-8.3 Usado/vencido/revocado/desconocido/ajeno ⇒ un único mensaje `409` del contrato.
- RF-8.4 Asignar cuidador principal y su revocación con confirmación (.modal).
- RF-8.5 404 a peticiones de no vinculado ⇒ "no encontrado".

**Aprobación**
- T1: 202 siempre — con cuenta real e inexistente la UI es indistinguible (test).
- T2: los 5 casos de `409` muestran el mismo mensaje (test).
- T3: no vinculado ve "no encontrado" (test).

### P9 · Reasignación / desvinculación (HU-012)

**Objetivo:** desvincular el dispositivo del senior con confirmación y conservar historia.

**RF**
- RF-9.1 Modal de confirmación explícito antes del DELETE.
- RF-9.2 Tras desvincular, el perfil queda `PENDING` y mantiene datos históricos.
- RF-9.3 `409 CURRENT_OWNER` del backend si intenta retirar el principal sin transferir
  primero: se muestra y se ofrece la ruta de transferencia.

**Aprobación**
- T1: sin confirmar el modal no hay DELETE (test).
- T2: después del 204 el estado mostrado es pendiente-de-vincular (test).
- T3: `409 CURRENT_OWNER` se muestra con su ruta (test).

---

## 4. Binario ADULTO MAYOR — especificación por pantalla

Regla previa: además de sus criterios, **toda** pantalla de esta sección debe pasar
**SN-1..SN-14** (§2). La sección §2 ya cargó el muro; los bloques de acá tienen lo suyo.

### P10 · Vínculo por QR + consentimiento (HU-009) — pantalla de entrada del binario

**Objetivo:** el adulto mayor escanea el QR de su familiar, lee un consentimiento legible
y acepta; el teléfono queda vinculado **sin escribir nada**.

**RF**
- RF-10.1 Validación local del sobre del QR: si el payload no es
  `{"type":"senior-pairing"}`, no se llama al backend (skill `pairing-link`).
- RF-10.2 Consentimiento mostrado **antes** del canje, texto ≥ 20pt, con fecha y versión
  del texto; el botón "Aceptar" es un control 48×48.
- RF-10.3 "Rechazar" cancela y no guarda nada en el dispositivo ni llama al backend.
- RF-10.4 Aceptado: canje atómico; en éxito guarda el token del dispositivo cifrado.
- RF-10.5 QR vencido o usado: el texto exacto **"Pídele a tu familiar un QR nuevo"**.
- RF-10.6 5 fallos consecutivos ⇒ bloqueo 15 minutos con cuenta regresiva.
- RF-10.7 El cliente no reintenta un 409: pide QR nuevo (criterio del backlog).
- RF-10.8 El token no queda en log ni en texto plano.

**RNF senior**
- RFN-10.1 Sin pantalla de credenciales en todo el flujo (SN-5).
- RFN-10.2 La cámara y los mensajes son la única vía: sin ingreso manual de código.

**Aprobación (testeable)**
- T1: QR con payload ajeno no genera pedido HTTP (test con cámara simulada).
- T2: rechazo del consentimiento ⇒ ninguna escritura y ningún DELETE/POST (test).
- T3: texto exacto del vencido en pantalla (test de string).
- T4: 5 fallos ⇒ bloqueo con cuenta regresiva (test con reloj mock).
- T5: éxito ⇒ token en MMKV cifrado y navegación a la rutina (test).
- T6: manual obligatorio: consentimiento legible a 40 cm a 100 % y 200 % de fuente.

### P11 · Rutina del día (HU-018) — pantalla principal del binario

**Objetivo:** mostrar **solo** las actividades de hoy, ordenadas por hora, con su estado y
recordatorios locales.

**RF**
- RF-11.1 Lista solo las de hoy; bandera "Hoy no tienes actividades" en vacío.
- RF-11.2 Estados Pendiente / Completada / Vencida distinguibles por texto+ícono+forma.
- RF-11.3 Recordatorio local programado a la hora exacta; segundo aviso a los 10 min si
  sigue pendiente; ambos programados en el dispositivo (funcionan offline).
- RF-11.4 Permiso de alarmas exactas Android 12+ pedido y verificado.
- RF-11.5 Abre desde el almacenamiento local y revalida después (SN-13).

**Aprobación**
- T1: filtro por día correcto contra el contrato (test).
- T2: vacío muestra el texto exacto (test).
- T3: tres estados con los tres portadores (test de corres hecha sobre componentes).
- T4: avión Modo: la agenda del último estado local abre (test).
- T5: manual: textos ≥ 20pt medidos, teléfono en mano.

### P12 · Confirmar actividad cumplida (HU-019)

**Objetivo:** marcar la actividad como cumplida con un toque, con deshacer visible 10 s.

**RF**
- RF-12.1 Al tocar: la tarjeta pasa a "Completada" **de inmediato**, antes del servidor.
- RF-12.2 "Deshacer" visible y funcionando 10 s.
- RF-12.3 Registra `completedAt` = hora del toque (no la de la respuesta).
- RF-12.4 Control de 48×48 con accesibilidad completa.

**Aprobación**
- T1: la transformación visual es instantánea con respuesta del servidor retrasada 3 s
  (test con servidor lento).
- T2: deshacer a los 9 s funciona; a los 11 s ya no (test con reloj mock y hora real).
- T3: offline: el evento va a la cola local (HU-029) con hora del toque (test).

### P13 · Botón Llamar (HU-023)

**Objetivo:** una pulsación abre el marcador con el contacto de emergencia del perfil.

**RF**
- RF-13.1 Botón fijo con texto (no solo ícono); usa el marcador del sistema (intent).
- RF-13.2 Sin contacto configurado ⇒ **el botón no se muestra** (no falla al tocarlo).

**Aprobación**
- T1: sin contacto, el botón no existe en el árbol (test).
- T2: con contacto, el intent lleva el número (test).

### P14 · SOS con presión sostenida (HU-024) — el más crítico

**Objetivo:** una emergencia se dispara con intención (3 s de presión) y nunca falla por
red, por UI ni por sobreposición.

**RF**
- RF-14.1 Botón rojo siempre visible, sin scroll, sin menú; zona fija (SN-10).
- RF-14.2 Dispara solo a los 3 s sostenidos con instrucción visible en pantalla.
- RF-14.3 Presión más corta ⇒ cancela **sin** mensaje de error.
- RF-14.4 Al dispararse, envía hora de activación original (nunca la de reintento).
- RF-14.5 Sin red: "Sin conexión. Reintentando..." y reintento con espera creciente —2, 4, 8,
  16, 32 y 60 s— (HU-030);
  el envío en cola nunca se descarta.

**Aprobación**
- T1: 2 s ⇒ nada sale; 3 s ⇒ alerta (test con cronómetro explícito).
- T2: hora en el payload = hora del toque, aún sincronizando luego (test).
- T3: avión Modo: mensaje sin conexión, cola persiste y se entrega al reconectar (test).
- T4: el botón visible sobre cada otra pantallala binario, incluida la pantalla de
  detección de desvinculación (recorrido de navegación, test + manual).
- T5: manual obligatoria: presión sostenida probada con el teléfono en mano y temblor
  simulado (intentar completar antes de 3 s debe cancelar limpio).

### P15 · Tarjeta de auxilio médico (HU-025)

**Objetivo:** muestra la ficha crítica sin conexión y sin credenciales.

**RF**
- RF-15.1 Grupo sanguíneo, alergias, condiciones, medicación y contacto, ≥ 20pt, AA.
- RF-15.2 Sin sesión ni credenciales de por medio; accesible desde la rutina con un toque.
- RF-15.3 Funciona offline (ficha cacheada localmente).
- RF-15.4 Solo los campos que el titular consintió compartir (el contrato lo decide;
  el cliente no los omite ni agrega).

**Aprobación**
- T1: offline muestra la ficha del último cache (test).
- T2: el conjunto de campos mostrados es exactamente el del consentimiento (test).
- T3: manual: legible a 40 cm, contraste medido.

### P16 · Desvinculación detectada (HU-012 lado senior)

**Objetivo:** avisar al senior que el dispositivo quedó desvinculado y volver a la
pantalla de vínculo sin perder contenido.

**RF**
- RF-16.1 Al recibirse la revocación (401/sv o push del backend), aviso claro y
  navegación a P10.
- RF-16.2 El botón SOS queda visible en esa pantalla mientras tanto (SN-10 aplica también acá).

**Aprobación**
- T1: token rechazado ⇒ pantalla de vínculo con aviso (test).
- T2: el SOS es visible en esa pantalla (inspección de layout, manual).

---

## 5. Pantallas de Sprints 2–3 — estado del desbloqueo (regla R2)

El bloqueo por backend ya no existe: el servidor de HU-013 a HU-028 está integrado en `main` y sus
contratos están congelados en `docs/`. Lo que queda de cada pantalla es **trabajo de cliente**, no
espera. Estado al corte de `main` en `34de52c` (cliente React Native ya integrado en `mobile/`):

| Pantalla | HU | Estado | Pendiente |
| --- | --- | --- | --- |
| P17 · Crear/editar/repetir actividad | 013–015 | ✅ implementada (`mobile/src/familiar/actividades/`) | — |
| P18 · Retirar actividad (modal + 204 idempotente) | 016 | ✅ implementada (misma pantalla) | — |
| P19 · Aprobación / cuidador de confianza | 017 | ✅ implementada (`mobile/src/familiar/actividades/`) | Por decisión de producto, **sólo el cuidador de confianza decide y sólo desde el binario familiar**: el adulto mayor no decide desde el teléfono, así que no hay pantalla senior de aprobación |
| P20 · Bitácora (nota + avance + historial) | 021–022 | 🟡 en curso | `odd/tasks/p20-bitacora-front.md`, tres tramos |
| P21 · Alerta de omisión para el familiar | 020 | ⚪ falta realtime | El emisor del aviso (realtime + push) es deuda declarada del backend (`ConsolePushNotifier`) |
| P22 · Panel de alertas SOS + mapa | 026 | ⚪ falta realtime y mapa | `socket.io-client` y `react-native-maps` no están en `mobile/package.json` |
| P23 · Consentimiento y purga de 30 días de ubicación | 027 | ⚪ sin empezar | Envío periódico (30 min) y GPS al SOS; permiso informado por `ley-1581` |
| P24 · Aviso de desconexión | 028 | ⚪ sin empezar | Consume `device:disconnected` por realtime |
| P25 · Cola offline (SQLite) de confirmaciones y SOS | 029–030 | ⚪ sin empezar | La cola del SOS ya existe en memoria (`mobile/src/adulto/sos/datos/colaSos.ts`); falta persistencia |

Ninguna pantalla ⚪ se aprueba aunque su UI exista: se demostró UI de ejemplo, no producto (regla R2
del `backlog-front.md`). Cada una se abre con su documento en `odd/tasks/`, sus `S#` y sus criterios
de aprobación de este documento, y sólo entonces se escribe código.

---

## 6. Matriz de pruebas (qué corre dónde)

| Prueba | Dónde | Obligatoria |
| --- | --- | --- |
| Tests de componente/integration de cada criterio "test de …" | Node Test Runner en proyecto móvil (o runner JS equivalente) | Sí |
| Auditoría `wcag-accessibility-audit` / `wcag-check` sobre pantallas senior | sesión de front | Sí |
| Contraste y tamaño con medidor en dispositivo | sesión de front, pantalla por pantalla | Sí (senior) |
| Recorrido TalkBack por pantalla senior | dispositivo real | Sí (senior) |
| Prueba de teléfono en mano a 40 cm, 100 % y 200 % fuente | dispositivo real | Sí (senior) |
| Prueba de ruta crítica offline (avión Modo) | dispositivo real/emulador | Sí (P11, P12, P14, P15) |

**Veredicto de slice:** `criterios particulares + reglas globales (+ SN si es senior)`,
cada uno con su veredicto. Si todos pasan, la pantalla queda aprobada y su commit recién
entonces se cierra; si uno falla, el slice vuelve a trabajo con el criterio rojo como
único pendiente.

## Rol Cuidador — la red de la cuenta y los dos espacios (RC)

Especificación completa: `odd/tasks/rol-cuidador.md` (S1-S9). Contratos: `docs/pairing-api.md`
§ red de cuidadores y `docs/seniors-api.md` § asignaciones. Estas pantallas viven en el binario
FAMILIAR y no comparten nada con el binario del adulto mayor.

| Pantalla | Qué hace | Criterios aprobados por test |
| --- | --- | --- |
| **RC-1 · Mi QR para vincular cuidadores** | Emite y regenerar el QR personal de la CUENTA del familiar; avisa que estar en la lista no da acceso a ningún adulto mayor | emisión al montar; regenerar es el mismo POST con una sola emisión en vuelo; vigencia visible; 503 explica que nada se invalidó; el token no se muestra ni se tipea |
| **RC-2 · Escanear el QR de un familiar** | El cuidador escanea el QR del familiar y queda en su lista | el sobre se valida ANTES de la red y un QR `senior-pairing` no llama al puerto; sin consentimiento explícito no hay canje; los 409 (QR propio, ya vinculados) no queman el QR |
| **RC-3 · Mis cuidadores vinculados** | Las dos listas de la cuenta; desvincular avisa que las asignaciones caen | el 204 refresca la lista; el modal pasa el id exactamente una vez; la lista de familiares es sólo lectura |
| **RC-4 · Panel de dos espacios** | «Mis familiares a cargo» (lo de hoy) y «Personas a quienes cuido» (los asignados) en una sola sesión | cada espacio carga, falla y vacía por separado; el espacio cuidador sólo aparece con al menos una asignación; la tarjeta del cuidador ofrece UNA acción, ver la rutina |
| **RC-5 · Asignación de cuidadores** | El familiar elige de su lista y enciende el interruptor de confianza por (cuidador × adulto mayor) | la confianza no es global; apagarla no desaprueba lo publicado; quitar avisa la transición S5; los candidatos siempre se releen del servidor |
| **RC-6 · La rutina del cuidador asignado** | El cuidador lee la rutina y crea actividades (quedan pendientes) | la tarjeta no ofrece editar ni retirar cuando el acto no está cableado; el perfil se resuelve antes para conocer la zona horaria |

**Pendiente declarado:** la aprobación de actividades (P19) no existe todavía en este binario, así que
«aprobar sólo el familiar» sigue protegido únicamente por el servidor (`403 NOT_TRUSTED_CAREGIVER`).
