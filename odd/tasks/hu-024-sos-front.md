# P14 · SOS con presión sostenida — lado CLIENTE (HU-024)

La pantalla más crítica del binario del adulto mayor. El backend ya está en `main` (`c616104`, HU-024):
`POST /api/seniors/:id/sos` y `GET /api/seniors/:id/sos`. Acá se construye **el botón**, que es lo
único que el servidor no puede hacer: medir una presión.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`), ya con `main` mergeado.
- **Contratos congelados**: `docs/sos-api.md` (activación y lectura mínima), `docs/error-handling.md`.
- **Skills obligatorias**: `senior-ui-wcag` (texto ≥ 20 pt, táctiles ≥ 48×48, AA, rojo solo SOS) y
  `sos-hexagonal` (§ del servidor, para entender qué garantiza y qué no).
- **Fuera de alcance**: el «Atendida» y el canal en tiempo real (HU-026), las coordenadas (HU-027), y
  la pantalla de la red de cuidadores.
- **Estado**: abierta.

---

## Specs

### De los criterios literales de `docs/pantallas-front.md` § P14

**S1 (RF-14.1)** — «Botón rojo siempre visible, sin scroll, sin menú; zona fija». El botón vive en la
**banda reservada** que la pantalla de rutina ya dejó (S11 de HU-018): no se dibuja dentro del listado,
no se esconde al scrollear y no depende de ninguna navegación. Es el único elemento del binario que
usa el rojo del tema.

**S2 (RF-14.2)** — «Dispara solo a los 3 s sostenidos con instrucción visible». La constante del
detonante es **3 s**, nombrada en un solo lugar (`MS_PRESION_SOSTENIDA`), con el comentario que apunta
a que la skill dice 5 s y que ese valor se cambia en una línea si el humano lo decide. La instrucción
(«Mantené presionado 3 segundos») está visible **antes** de tocar, no aparece recién al presionar.

**S3 (RF-14.3)** — «Presión más corta ⇒ cancela sin mensaje de error». Soltar antes de los 3 s
**deshace el progreso y no manda nada**: ni alerta, ni error, ni texto. Es una decisión de producto:
quien duda no recibe un regaño.

**S4 (RF-14.4)** — «Envía la hora de activación original, nunca la de reintento». El instante del toque
se captura **una vez**, cuando se completa la presión, y viaja como `activatedAt` en el `POST`
(ISO-8601 con zona). Es la única excepción declarada del producto en la que el cliente pone una marca
de tiempo, y el contrato acota la ventana: no más de 60 s en el futuro ni más de 24 h en el pasado.
Un reintento reusa **ese** instante, jamás el del reintento.

**S5 (RF-14.5)** — «Sin red: "Sin conexión. Reintentando…" y reintento cada 15 s; el envío en cola
nunca se descarta». La alerta se persiste en el almacén **antes** de intentar la red; el reintento es
periódico y con reloj inyectable; el texto es el del contrato y el estado visible dice que la alerta
está pendiente de envío. Descartar la cola es la única cosa que no puede pasar.

### Del contrato (`docs/sos-api.md`)

**S6** — **El cuerpo es `{}` o `{ activatedAt }` y nada más.** Mandar `status`, `reportedAt`, `id` o
`location` es `400 INVALID_BODY` con `details.field`: no se ignora, se rechaza. El cliente no manda
coordenadas porque no existen (HU-027) ni el estado.

**S7** — **`201` y `200` significan lo mismo para el usuario.** `201` cuando la alerta es nueva; `200`
cuando ya había una `ACTIVE` y el pedido la encontró (con o sin mover la hora). En los dos casos el
sobre es `{ alert }` y la pantalla muestra **alerta activa**: no hay dos estados de UI para el mismo
hecho.

**S8** — **Sólo el adulto mayor activa.** Un familiar vinculado —también el `OWNER`— recibe `403
SOS_SENIOR_ONLY`. El cliente no ofrece el botón a nadie más y, si llegara, muestra que sólo el adulto
mayor puede activarla, sin hablar de roles internos.

**S9** — **La lectura arranca en el toque y se confirma al abrir.** `GET …/sos` devuelve `{ alert }` o
`null`; con `null` la pantalla está en reposo. Se lee al arrancar para que una alerta activa de una
sesión anterior se vea como activa en vez de como si nada hubiera pasado. La lectura no dispara nada.

### Transversal

**S10** — **Accesibilidad del control más crítico del producto**: ≥ 48×48 (acá mucho más), rol
`button`, etiqueta y pista que digan qué hace y cómo («Mantener presionado para pedir ayuda»), texto
≥ 20 pt, contraste AA, `allowFontScaling` activo, y **el progreso de la presión no depende sólo del
color**: hay texto y forma.

**S11** — **Un `401` no puede tragarse una emergencia.** Si la sesión venció, la alerta queda en la
cola igual y se dice que hay que volver a vincular; borrar la alerta porque el token expiró sería el
peor de los fallos posibles.

**S12** — **Nada de mensajes inventados.** Los errores usan el texto del sobre del contrato
(`INVALID_ACTIVATED_AT`, `SOS_SENIOR_ONLY`, `INVALID_BODY`, `SENIOR_NOT_FOUND`) por `code`, y el
genérico del cliente sólo cuando la respuesta no es del contrato.

---

## Tasks

| ID | Qué | Specs | Ruta | Estado |
| --- | --- | --- | --- | --- |
| T1 | Dominio: constante de 3 s, instante del toque capturado una vez, ventana del contrato | S2, S4 | `mobile/src/adulto/sos/dominio/` | **Hecho**: `presion.ts` (`MS_PRESION_SOSTENIDA` + plan puro + instrucción), `instante.ts` (ventana inclusiva 60 s / 24 h + ISO-8601) |
| T2 | Datos: puerto + adaptador de `POST`/`GET`, con los códigos del contrato | S6, S7, S8, S12 | `mobile/src/adulto/sos/datos/` | **Hecho**: `repositorioSos.ts` (cuerpo `{}`/`{ activatedAt }`, sobre `{ alert }` común, sobre roto rechazado) |
| T3 | Cola persistente que nunca se descarta y reintenta cada 15 s | S5, S11 | `mobile/src/adulto/sos/datos/` | **Hecho**: `colaSos.ts` (FIFO, 15 s, `CLAVES.sosPendiente`) + lógica de reenvío en `useSos` (persiste antes de la red; 401 y ventana vencida no descartan — política completa en HU-030) |
| T4 | Botón con presión sostenida, progreso accesible, cancelación sin mensaje | S1, S2, S3, S10 | `mobile/src/adulto/sos/ui/` | **Hecho**: `BotonSos.tsx` (84 px, rol/etiqueta/pista, texto ≥ 20 pt, AA medido, progreso en texto + barra, `allowFontScaling`) y `useSos.tsx` (reloj y timer inyectados) |
| T5 | Montaje en la banda reservada de la rutina y lectura al arrancar | S1, S7, S9 | `mobile/src/adulto/rutina/ui/`, `mobile/src/adulto/navegador/` | **Hecho**: `PantallaRutina` recibe `botonSos` (la banda deja de ser oculta sólo cuando lo sostiene), composición en `navegador/composicion.ts` + `RaizAdulto.tsx`; lectura `GET …/sos` al arrancar en `useSos` |
| T6 | Tests de T1-T4 de P14 con cronómetro explícito | S1..S12 | `mobile/src/adulto/sos/**/__tests__/` | **Hecho**: 7 suites nuevas (60 tests); reloj manual inyectado + cronómetro falso; la prensa se maneja por los eventos responders de RN, sin dormir |
---

## Log

**L1** — pedido del humano, verbatim:

> ya esta la 24 en main dale tu

**L2** — decisiones de este round: el detonante queda en **3 s** como constante nombrada (RF-14.2), con
la skill (que dice 5 s) citada al lado para que el cambio sea de una línea; cancelar antes de tiempo no
muestra ningún mensaje (S3); `201` y `200` son el mismo estado de UI (S7); la cola se persiste antes de
la red y un `401` no la borra (S11).

**L3** — límites declarados: la prueba manual con el teléfono en mano y temblor simulado (T5 de la HU)
no es verificable en esta máquina; y el reintento cada 15 s es el mínimo que pide RF-14.5 — la política
completa de cola y backoff es HU-030 y no se anticipa acá.

**L4** — **T1-T6 implementados (side cliente)**: el detonante es `MS_PRESION_SOSTENIDA = 3000` en
`dominio/presion.ts` con la instrucción derivada de la constante («Mantené presionado 3 segundos»; la
skill dice 5 s: cambiar la constante cambia la copia y las pruebas, S2). El instante del toque se
captura UNA vez al completarse la prensa y viaja como `activatedAt` ISO-8601; los reintentos (15 s)
lo reusan, jamás su propio reloj (S4). La cola persiste en `CLAVES.sosPendiente` ANTES de la red y no
se descarta en ningún rechazo — ni 401, ni sin conexión, ni ventana vencida; con la cabeza de la cola
fuera de la ventana (S4) el envío no se despacha a morir al contrato: queda pendiente en pantalla con
«La alerta lleva más de un día pendiente.» (la política completa es HU-030, L3). Un 401 conserva la
alerta y agrega la salida del adulto: «Pídele a tu familiar un QR nuevo» (S11, frase canónica de
HU-009). Los códigos del contrato hablan con el texto del sobre (`INVALID_ACTIVATED_AT`,
`SOS_SENIOR_ONLY`, `INVALID_BODY`, `SENIOR_NOT_FOUND`), y el genérico «Sin conexión. Reintentando…»
sólo cuando la respuesta no es del contrato (S12). `201` y `200` son el mismo estado `activa` (S7) y
la lectura al arrancar muestra como activa una alerta de sesión anterior, sin disparar nada (S9).
El botón es `Pressable` con `onPressIn`/`onPressOut` — sin gestor de gestos nuevo: la prensa se mide
con el reloj y el timer INYECTADOS en `useSos` (`programar`), y el progreso corre en texto (3, 2, 1)
y barra en forma, nunca sólo en color (S10);
`accessibilityRole`/`accessibilityLabel="Pedir ayuda"`/`accessibilityHint="Mantener presionado para
pedir ayuda"`, 84 px de alto, texto ≥ 20 pt y contraste medido con los helpers de `tema/contraste.ts`.
La banda reservada de `PantallaRutina` deja de ser decorativa-oculta únicamente cuando sostiene el
botón (`botonSos` prop): sin botón, la reserva S11 de HU-018 queda igual (pinada en
`rutina/ui/__tests__/bandaSos.test.tsx`). **Sigue pendiente**: la prueba manual en el teléfono
(presión real, temblor simulado, TalkBack — L3); el canal en tiempo real y «Atendida» (HU-026)
y las coordenadas (HU-027) fuera de alcance.

**L5** — nota de implementación del orquestador de pruebas (T6): la v13 de `@testing-library/react-native`
quita `fireEvent.pressIn/pressOut`, así que la prensa de las pruebas va por los eventos responders de
RN (`responderGrant` = onPressIn, `responderRelease` = onPressOut) con un evento doble mínimo —
`Pressability` de RN pide `persist()` y `measure()` sobre `event.currentTarget`; no corre nada nativo.
El timer queda en una sola firma inyectable (`programar: (ejecutar, ms) => cancelar`, default
`setTimeout`) y el reloj también (`reloj`): ninguna prueba duerme. **Deuda declarada**: la cola de
una alerta fuera de ventana queda «más de un día pendiente» sin backoff ni límite — es HU-030.
