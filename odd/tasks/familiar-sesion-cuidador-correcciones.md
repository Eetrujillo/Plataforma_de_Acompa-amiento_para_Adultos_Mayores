# Correcciones del tramo A (sesión del cuidador) — revisión independiente

Unidad revisada: `6ab9813`. Veredicto de la revisión: **cambios requeridos**. Este documento convierte
cada hallazgo y cada hueco de cobertura en un requisito verificable. No es una lista de sugerencias:
cada punto tiene que quedar cerrado o declarado con su razón.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`).
- **Spec de origen**: `odd/tasks/familiar-sesion-cuidador.md`.
- **Estado**: cerrado (las once correcciones y los nueve pines aplicados; ver el Log).

---

## Specs de corrección

**C1 (serio) — El botón de alta no puede mentir ni quedarse mudo.**
`PantallaRegistroFamiliar` declara `disabled={false}` y `accessibilityState={{ disabled: false }}` en
duro mientras `useRegistroFamiliar` retorna en silencio sin consentimiento. Requisitos: el botón queda
`disabled` mientras falte el consentimiento o el envío esté en vuelo, el `accessibilityState` dice la
verdad en todo momento, y sin consentimiento se dice **qué falta** («Marcá la casilla para continuar»)
en vez de un no-op silencioso. Los dos tests que hoy fijan el defecto (`PantallaRegistroFamiliar.test.tsx`
«sin casillero, el botón sigue llamando» y «enviando… el botón no se deshabilita») se corrigen: uno
afirma el `disabled` real y el otro deja de citar RFN-2.1, que no habla de botones.

**C2 (serio) — La limpieza de la bóveda no puede impedir la salida.**
En `useArranqueFamiliar`, el `await borrarSesion()` vive dentro del `catch` sin `try`: si el borrado
lanza, la promesa sale del IIFE, nadie la atrapa y el arranque queda en `'arrancando'` para siempre
(pantalla «Leyendo tu sesión…» sin salida, app inutilizable). Igual en `cerrarSesionYVolverAlLogin`.
Requisito: la transición a `login` ocurre **siempre**, en `finally`; que falle la limpieza se registra,
no bloquea. Test obligatorio: `borrarSesion` que rechaza ⇒ se llega igual al login.

**C3 (serio) — El login sólo está completo cuando la sesión está persistida, y el fallo de bóveda no es
«sin conexión».**
Hoy `setEstado({tipo:'exito'})` ocurre **antes** de `await guardarSesion()`, y `exito` renderiza `null`:
entre ambos hay una pantalla en blanco que se vuelve permanente si la escritura se cuelga. Y si el
Keystore rechaza, el error se presenta como «sin conexión», un diagnóstico falso que invita a reintentar
lo que no va a funcionar. Requisito: estado `guardando` **con texto**, `exito` sólo después de
persistir, y un mensaje propio para el fallo de almacenamiento. Test obligatorio para los dos caminos.

**C4 (menor) — Durante el bloqueo no se disparan pedidos.**
`enviar` sólo mira `enVuelo`: con `restante !== null` el botón sigue habilitado y se puede golpear
`POST /login` durante los 15 minutos; además, mientras un pedido vuela, desaparece la tarjeta con la
cuenta regresiva. Requisito: `enviar` no hace nada mientras haya bloqueo y el botón queda `disabled`.

**C5 (menor) — Nada de efectos secundarios dentro de un updater de estado.**
`setSegundos(null)` se llama dentro del updater de `setEstado` en `useLoginFamiliar` y en
`usePendienteVerificacion`. Requisito: moverlo al cuerpo del efecto; los updaters quedan puros.

**C6 (menor) — El reenvío no puede afirmar lo que no pasó.**
Al vencer la ventana del reenvío, el estado vuelve a `{tipo:'pendiente', enviado:true}` ignorando
`opciones.enviado`. Si el registro respondió `verificationSent: false` y un reenvío da `429`, al vencer
la hora la pantalla afirma que el enlace salió cuando nunca salió. Requisito: `enviado: opciones.enviado ?? true`.

**C7 (menor) — Sin código muerto ni contratos a medio cablear.**
`esCorreoValido` sólo lo usan los tests (RF-2.1 pide ayuda en el cliente: se cablea o se borra);
`campoDeErrorRegistro` nunca devuelve `'nombre'` y deja una rama inalcanzable; `irAVerificarCorreo` se
exporta y no lo llama nadie. Requisito: cablear o eliminar, sin dejar ramas inalcanzables.

**C8 (menor) — P2 y P3 necesitan salida.**
Ni el registro ni la pantalla pendiente tienen «volver / ya tengo cuenta», y el navegador es una pila de
una pantalla con `headerShown: false`: quien entra por error sólo sale matando la app. Requisito: un
control secundario con rol, etiqueta y pista, y su test.

**C9 (menor) — El documento del contrato se enmienda, no se contradice.**
`docs/pantallas-front.md` (RG-3, RF-1.2, P1-T1) dice que el JWT del familiar vive en «MMKV cifrado».
La implementación lo puso en Keychain: es más seguro, pero el criterio literal no se cumple y el
documento no se enmendó. Además S1 del spec atribuye a RG-3 una prohibición que RG-3 no enuncia (prohíbe
MMKV **plano**, no cifrado). Requisito: enmendar RG-3/RF-1.2/P1-T1 a Keychain y corregir la cita en el
spec.

**C10 (menor) — El estado «vacío / no aplica» se declara.**
S14 lo enumera como obligatorio y ninguna de las tres pantallas lo tiene, ni hay test que lo exija.
Requisito: declararlo con su texto donde aplique (p. ej. la pendiente sin correo) y pinearlo.

**C11 (menor, ajeno a esta unidad) — Un test de tramo B es flaky.**
`FlujoPanelFamiliar.test.tsx` «el panel carga contra el servidor al abrir» excede los 5 s cuando corre el
suite completo (solo, tarda 300 ms). Riesgo de CI intermitente. Requisito: quitar la dependencia del
reloj real (esperar por condición, no por tiempo) o subir su timeout con la razón escrita.

---

## Huecos de cobertura (cada uno con la mutación que hoy sobrevive)

| # | Requisito | Mutación que hoy pasa en verde |
| --- | --- | --- |
| G1 | P1-T4/S13: con token válido **no** se renderiza el login | `RaizFamiliar`: nunca renderizar el panel |
| G2 | S2: estado `cargando` antes de decidir | estado inicial `'login'` |
| G3 | La cuenta regresiva no sigue viva tras desmontar | borrar el `cleanup` del efecto |
| G4 | S1: una bóveda por binario (el JWT del cuidador no pisa el del adulto mayor) | `crearBovedaFamiliar()` usando `SERVICIO_SESION_SENIOR` |
| G5 | P3-T3: vencido y usado muestran el **mismo** mensaje | la prueba compara dos nudos construidos idénticos: tautología |
| G6 | Fallback `retryAfterSeconds` ausente ⇒ 900 | cambiarlo a 60 |
| G7 | C3: sin sesión persistida no se entra al panel | cualquier `guardarSesion` que rechace |
| G8 | C2: se sale aunque falle la limpieza | `borrarSesion` que rechaza |
| G9 | RF-1.6: `400` de formato en login | el camino genérico sin aserción |

---

## Tasks

| ID | Qué | Specs | Estado |
| --- | --- | --- | --- |
| T1 | C1, C8: pantallas de alta y pendiente (botón veraz, mensaje accionable, salida) | C1, C8 | ✅ cerrado (ver Log) |
| T2 | C2, C3, C4, C5, C6: arranque, login y reenvío (finally, guardando, bloqueo, updaters puros, enviado) | C2..C6 | ✅ cerrado (ver Log) |
| T3 | C7, C10: cablear o borrar lo muerto, declarar el estado vacío | C7, C10 | ✅ cerrado (ver Log) |
| T4 | G1..G9: los pines que faltan, con la mutación que cada uno debe cazar | G1..G9 | ✅ cerrado; G1 y G4 verificados por mutación manual (ver Log) |
| T5 | C9: enmendar `docs/pantallas-front.md` y la cita del spec | C9 | ✅ cerrado (ver Log) |
| T6 | C11: desflakear el test del tramo B | C11 | ✅ cerrado (ver Log) |

---

## Log

**L1** — correcciones cerradas (T1–T6). Trabajo hecho en este worktree sobre el código revisado en
`6ab9813` (el árbol ya traía el merge de tramo B/C; las líneas del veredicto siguen vigentes).

- **C1** (`useRegistroFamiliar.ts:29,59`, `PantallaRegistroFamiliar.tsx:96-120`): sin consentimiento
  el gancho pone el error `terminos` con «Marcá la casilla para continuar» (ya no silencio) y el botón
  queda `disabled` — y su `accessibilityState` lo dice — mientras falte el casillero o el envío vuele.
  Los DOS tests que pinneaban el defecto se REESCRIBIERON:
  `PantallaRegistroFamiliar.test.tsx` «sin casillero, el botón sigue llamando» ⇒ «sin casillero: el
  botón queda DESHABILITADO y no llama» y «enviando… el botón no se deshabilita (RFN-2.1)» ⇒
  «enviando… el botón queda deshabilitado» (sin citar RFN-2.1).
- **C2** (`useArranqueFamiliar.ts:115-124,220-230`): las dos limpiezas (`sv` inválido y
  `cerrarSesionYVolverAlLogin`) van a login en `finally`; el borrado que falla se registra con
  `console.warn` y no bloquea. Pin: `borrarSesion` que rechaza ⇒ login igual (dos tests).
- **C3** (`useLoginFamiliar.ts:23,38,155-171`): estado `guardando` con texto («Guardando tu
  sesión...»), `exito` sólo DESPUÉS de persistir, y fallo de bóveda con mensaje propio
  (`MENSAJE_FALLO_GUARDANDO`) — nunca «sin conexión». Pines: guardando visible antes de exito, y
  `guardarSesion` que rechaza ⇒ nunca panel (G7).
- **C4** (`useLoginFamiliar.ts:118,141-146` + pantalla): `enviar` no hace nada con bloqueo vigente
  (espejo en ref) y `Entrar` queda `disabled` durante la cuenta. Pin: dos `enviar` con bloqueo ⇒ un
  solo `POST /login`.
- **C5** (`useLoginFamiliar.ts:123-131`, `usePendienteVerificacion.ts:62-71`): `setSegundos(null)`
  movido al cuerpo del efecto; los updaters quedan puros.
- **C6** (`usePendienteVerificacion.ts:74`): al vencer la ventana vuelve `enviado:
  opciones.enviado ?? true`. Pin: registro con `verificationSent:false` + 429 vencido ⇒ estado
  `enviado:false`.
- **C7** (`normalizar.ts`, `useLoginFamiliar.ts`): `esCorreoValido` borrado (RF-2.1 pide ayuda con la
  CLAVE, y eso ya está cableado con `esClaveValida`; el formato del correo lo decide el servidor con
  su `INVALID_EMAIL`); `campoDeErrorRegistro` sin el miembro inalcanzable `'nombre'` (y la alerta
  muerta fuera de la pantalla); `irAVerificarCorreo` del gancho de login eliminado (nadie lo llamaba;
  la salida de la 403 vive en el navegador).
- **C8** (`PantallaRegistroFamiliar.tsx:147`, `PantallaPendienteVerificacion.tsx` + navegación): «Ya
  tengo cuenta» con rol, etiqueta y pista en el alta y en la pendiente, wired por
  `useArranqueFamiliar` (`volverAlLogin`/`yaTengoCuenta`) y `RaizFamiliar`; dos tests de pantalla y
  dos de navegador.
- **C9** (`docs/pantallas-front.md:44-48,99,115`): RG-3, RF-1.2 y P1-T1 enmendados a la bóveda de
  Keychain (`acompanamiento.sesion-familiar` / `acompanamiento.sesion-senior`; MMKV prohibido para
  estos tokens, plano o cifrado). La cita errada del spec (`familiar-sesion-cuidador.md` S1, línea
  29) corregida — único cambio dentro de su sección Specs, pedido por C9.
- **C10** (`PantallaPendienteVerificacion.tsx:46-51`): estado vacío declarado — pendiente sin correo
  muestra «No sabemos a qué correo llegó el enlace.» en vez de la línea rota «Lo mandamos a ».
  Pineado.
- **C11** (`FlujoPanelFamiliar.test.tsx:43-55`): el test ya esperaba por condición (`waitFor`); se
  sube SU tope a 15 s con la razón escrita: el tope por defecto cuenta la carga del módulo del
  panel, que compite con los demás workers en la suite completa (solo tarda ~300 ms). Dos pasadas
  completas de suite en verde.
- **Pines G1..G9**:
  - **G1** `RaizFamiliar.test.tsx` (nuevo, con composición doblada en `auth/__tests__/fabricas.ts`):
    con token válido se ve el PANEL y nunca el login. VERIFICADO POR MUTACIÓN: «RaizFamiliar nunca
    renderiza el panel» ⇒ suite 1 failed / 442 passed (sólo este pin rojo); archivo restaurado.
  - **G2** `useArranqueFamiliar.test.tsx` («arrancando» leído en seco tras `renderHook`) +
    `RaizFamiliar.test.tsx` («Leyendo tu sesión...» con la lectura retenida). Mutación esperada:
    estado inicial `'login'`.
  - **G3** `useCuentaRegresiva.test.tsx` (nuevo): programador que registra cancelaciones; al
    desmontar, TODO vencimiento quedó cancelado. Mutación esperada: borrar el `cleanup` del efecto.
  - **G4** `adaptadorKeychain.test.ts` (nuevo, con `react-native-keychain` doblado por servicio):
    el JWT del cuidador se escribe bajo `acompanamiento.sesion-familiar` y no aparece bajo el del
    senior. VERIFICADO POR MUTACIÓN: `crearBovedaFamiliar` con `SERVICIO_SESION_SENIOR` ⇒ suite
    2 failed / 441 passed (sólo los dos pines G4); archivo restaurado.
  - **G5** `usePendienteVerificacion.test.tsx` reescrito: vencido con `details` (distinguible) y
    usado con sobre limpio, de dobles distintos — ambos estados iguales contra el literal del
    contrato y `restante` null (una distinción por `details` queda roja).
  - **G6** `useLoginFamiliar.test.tsx`: `429 ACCOUNT_LOCKED` sin `retryAfterSeconds` ⇒ `restante`
    900 (la mutación a 60 queda roja).
  - **G7** = pin de C3: `guardarSesion` que rechaza ⇒ nunca panel, bóveda vacía.
  - **G8** = pines de C2 (dos caminos).
  - **G9** `useLoginFamiliar.test.tsx`: `400 INVALID_EMAIL` en login ⇒ mensaje del sobre, salida
    `corregir`, sin pista de campo ni bloqueo.

**L2** — validación completa desde `mobile/` con
`NODE_OPTIONS=--dns-result-order=ipv4first`: `npm test` dos pasadas (443 passed / 443 total,
0 flakes en ambas); `npm run typecheck` salida 0; `npm run lint` salida 0. Mutaciones G1 y G4
aplicadas a copia, corridas, y estado restaurado (comprobado con `git status --porcelain` idéntico
antes y después de cada experimento).

**L3** — deuda declarada: (a) `docs/pantallas-front.md` conserva menciones MMKV en RF-1.7, RF-1.8,
P1-T4/T5 y en los criterios del binario senior (P10); C9 enmendó sólo los tres puntos que nombra el
veredicto — el resto queda para una pasada de consistencia del contrato. (b) el adaptador real de
Keychain sigue sin hardware (deuda preexistente); el nuevo test lo cubre con un doble por servicio,
no reemplaza la verificación en dispositivo. (c) el `console.warn` de C2 es la «copia» del registro
pedida; nunca imprime datos de sesión.
