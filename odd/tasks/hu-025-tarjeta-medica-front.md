# P15 · Tarjeta de auxilio médico y P13 · Botón Llamar — lado CLIENTE

Las dos pantallas del adulto mayor que quedaban bloqueadas por el backend y que ya están
desbloqueadas: `GET /api/seniors/:id/medical` acepta desde hoy la sesión del propio adulto mayor
(`fix/ruta-medica-senior`, en `prod`). La ficha y el contacto de emergencia salen de ahí.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`).
- **Contratos**: `docs/seniors-api.md` § `GET /:id/medical`, `docs/error-handling.md`.
- **Skills**: `senior-ui-wcag` (texto ≥ 20 pt, AA, táctiles ≥ 48×48).
- **Estado**: abierta.

---

## Specs

### Tarjeta médica (P15 · criterios literales de `docs/pantallas-front.md` § P15)

**S1 (RF-15.1)** — la tarjeta muestra **grupo sanguíneo, alergias, condiciones, medicación y contacto
de emergencia**, con texto ≥ 20 pt y contraste AA medido. Los mismos cinco campos que ya devuelve
`toSeniorMedicalRecord`, ni uno más.

**S2 (RF-15.4)** — «sólo los campos que el titular consintió compartir (el contrato lo decide; el
cliente no los omite ni agrega)». El cliente **pinta la proyección tal como llega**: no filtra campos
por su cuenta —omitir alergias «por prudencia» sería peor que mostrarlas, porque es información de
emergencia— ni inventa los que el contrato no manda.

**S3 (RF-15.2)** — «sin sesión ni credenciales de por medio; accesible desde la rutina con un toque».
Se interpreta con el contrato en la mano y no contra él: **la persona no escribe ninguna credencial**;
la sesión `SENIOR` que ya vive en el Keychain es la que autoriza la lectura. Y se llega con un toque
desde la rutina, sin menús ni pasos intermedios.

**S4 (RF-15.3)** — «funciona offline (ficha cacheada localmente)». La última ficha leída se guarda y se
muestra sin red, y se dice que es la guardada. **Decisión de este round: la ficha NO va a MMKV en
claro.** Lleva alergias, condiciones y medicación de una persona: es dato sensible, y el almacén
cifrado del proyecto es la bóveda respaldada por el Keystore que ya existe (`compartido/sesion`). Se
agrega ahí, con su propio servicio, y la ficha se borra al desvincular el teléfono.

**S5** — un `404 SENIOR_NOT_FOUND` o un `401` en la ficha **no** se muestran como «no hay datos»: se
dice qué pasó con el texto del contrato y se ofrece la única salida que corresponda. Una tarjeta vacía
por un error de red sería peor que un error visible, porque parece que el adulto mayor no tiene nada
registrado.

### Botón Llamar (P13 · criterios literales § P13)

**S6 (RF-13.1)** — «botón fijo con texto (no sólo ícono); usa el marcador del sistema (intent)». Se
usa `Linking.openURL('tel:<número>')`, que abre el marcador del teléfono con el número puesto. No se
llama desde la app: el intent es del sistema operativo.

**S7 (RF-13.2)** — «sin contacto configurado ⇒ el botón no se muestra (no falla al tocarlo)». Si la
ficha no trae contacto, el control **no existe en el árbol**; no se dibuja deshabilitado ni se muestra
un error al tocar. Un botón muerto en una emergencia es peor que un botón ausente.

**S8** — el número que viaja al intent es **el del contrato**, sin normalizar ni «corregir»: el
servidor ya validó su forma (6 a 20 caracteres, `+`, dígitos, espacios y guiones). El cliente no
inventa un formato ni antepone un código de país.

### Transversal

**S9** — accesibilidad: todo control con rol, etiqueta y pista que nombren la acción y su destinatario
(«Llamar a Ana Pérez»), ≥ 48×48, AA, `allowFontScaling` activo.

**S10** — el binario sigue sin importar nada del familiar (F2), y la tarjeta no escribe nada: es
lectura pura, en pantalla y en la caché.

---

## Tasks

| ID | Qué | Specs | Ruta | Estado |
| --- | --- | --- | --- | --- |
| T1 | Puerto + adaptador de la ficha; caché en la bóveda del Keystore | S1, S2, S4, S5 | `mobile/src/adulto/medico/datos/` | **HECHA** (566 tests, 63 nuevos) |
| T2 | Tarjeta con sus cuatro estados, la proyección completa y «guardada» cuando es caché | S1, S2, S4, S5, S9 | `mobile/src/adulto/medico/ui/` | **HECHA** |
| T3 | Botón Llamar con el intent del sistema y ausencia cuando no hay contacto | S6, S7, S8, S9 | `mobile/src/adulto/medico/ui/` | **HECHA** |
| T4 | Navegador: un toque desde la rutina y la vuelta | S3 | `mobile/src/adulto/navegador/` | **HECHA** |
| T5 | Tests de los criterios T1-T2 de P15 y T1-T2 de P13 | S1..S9 | `mobile/src/adulto/medico/**/__tests__/` | **HECHA** (+2 suites fuera de `medico/`: la entrada de rutina y el navegador raíz) |
| T6 | Ronda de revisión adversarial de `4581598`: navegador real montado en los dos estados, la copia muere ante 401/404, bóveda muda no congela la tarjeta, número a la vista, contacto en blanco rechazado y pilas de pantalla tipeadas | S3, S4, S5, S7, S9 | `mobile/src/adulto/{navegador,medico}/`, `mobile/src/compartido/sesion/`, `mobile/jest.config.js` | **HECHA** (580 tests, 14 nuevos, 56 suites; ver L5) |

**Verificación** (desde `mobile/`, `NODE_OPTIONS=--dns-result-order=ipv4first`):
`npm test` 580/580 (56 suites; tras T6, dos corridas) · `npm run typecheck` 0 · `npm run lint` 0 —
ver L5 para el detalle de la ronda de revisión.

---

## Log

**L1** — pedido del humano, verbatim:

> dale como sea mejor

**L2** — decisiones de este round: la ficha cacheada va **cifrada en la bóveda del Keystore** y no a
MMKV en claro (S4), porque son datos de salud; el cliente **no filtra** campos de la proyección (S2),
porque omitir alergias por prudencia es peor en una emergencia; sin contacto el botón **no existe**
(S7), no se dibuja deshabilitado.

**L3** — límites declarados: la prueba manual de legibilidad a 40 cm y de contraste real (T3 de P15) no
es verificable en esta máquina, y el intent del marcador no se puede ejercitar sin teléfono: los tests
verifican la URL del intent, no la apertura del marcador.

**L4** — ronda de implementación (T1–T5): HECHA. Datos en `medico/{dominio,datos}/`: reusar el patrón
SOS (puerto + adaptador Axios con `ErrorDelContrato` por `code`) y el valedor estricto de los cinco
campos (`FichaFueraDeContrato`); la decisión L2 se cumple — la copia de la ficha NO toca MMKV: vive en
una bóveda `AlmacenSecretos` nueva con su servicio (`SERVICIO_FICHA_MEDICA`,
`crearBovedaFichaMedica`), la guarda el éxito de la red vía `crearCopiaFichaMedica`, y
`quitarSesion`/`servirSesion` aceptan **bóvedas anexas** que se limpian cuando muere el vínculo (las
llamadas de dos argumentos de siempre quedan intactas). UI en `medico/ui/`: `useFichaMedica` (arranca
de la copia con `guardada: true`, revalida, y un 404/401 de la ficha es `error` con la frase del
sobre y salida única `volver`; sin conexión prima la copia) y `PantallaFichaMedica` (los cinco
campos con rótulos ≥ 20 pt, badge «Guardada», `Volver a tu rutina` siempre, banda de SOS reservada,
`Llamar a <nombre>` con rol+etiqueta+pista y `tel:<número>` EXACTO vía `urlMarcador`; sin contacto
el control no existe). Navegador: segunda pantalla `Ficha` de la pila, la entrada “Mi tarjeta
médica” en el flujo de la rutina (el SOS no la tapa), la ficha se lee al abrir la pantalla (no al
arrancar la app), y la vuelta regresa. **Deuda / no verificado**: legibilidad a 40 cm y contraste con
medidor (sólo pares medidos con `cumpleAA`), la apertura real del marcador (sólo la URL del intent)
y el Keystore de `adaptadorKeychain` (deuda de hardware ya declarada en el propio archivo); la
red (Axios/MKV/Keystore) no se ejercita aquí, se prueba con dobles. Sin `npm install`: cero
dependencias nuevas.

**L5** — ronda T6 (revisión adversarial de `4581598`, «cambios requeridos»): HECHA, la rama de la
revisión cerrada en 7 hallazgos y 4 mutaciones silentes. **F1 (bloqueante)**: el hijo directo del
navegador raíz volvió a ser UNA sola `Pila.Screen` envolvente (`Arranque`); `TableroVivo` conserva su
navegador anidado propio y las ramas `cargando`/`sinVinculo` significan exactamente lo mismo. El
montaje con el navegador REAL (nueva suite
`navegador/__tests__/RaizAdultoReal.test.tsx`) pinta roja contra el código vivo antes del arreglo, y
el `throw` de React Navigation es precisamente `"found 'TableroVivo'"` — probado por mutación con
restauración y `git status` limpio. **F1b**: `transformIgnorePatterns` de `mobile/jest.config.js`
transpila ahora `@react-navigation`, `react-native-screens`,
`react-native-safe-area-context`, `react-native-gesture-handler` y `@react-native/js-polyfills`
(debajo del patrón del preset que ya cubre `react-native`/`@react-native`); con eso el
navegador REAL monta los DOS estados (sin vínculo: pantalla del canje; con sesión: rutina). Único
doble nativo restante: el `SafeAreaProvider` real no expone nada hasta que el módulo nativo manda
métricas — se usa el doble OFICIAL del propio `react-native-safe-area-context` (`jest/mock`).
**F2**: `UNAUTHORIZED`/`SENIOR_NOT_FOUND` en el gancho borra la copia de la ficha ANTES de mostrar
el error (y sin caer si la bóveda se niega). En el código queda escrito que el retiro del PAR de
sesión de la desvinculación es de P16, PENDIENTE. Proveído por mutación: retirar la limpieza pinta
rojo (2 tests). **Mutación (g)** (quitar `[bovedaFicha]` de `cargarSesion`) pinta roja con
`navegador/__tests__/RaizAtadura.test.tsx`, que ejercita el atado REAL de `composicion.ts` con
doubles nativos de MMKV/Keychain/Notifee. **Mutación (a)** (copiar la ficha al MMKV en claro) pinta
roja en la misma suite: la única escritura va al servicio `SERVICIO_FICHA_MEDICA` del Keystore.
Para eso la composición exporta `COPIA_FICHA`. **F3**: la lectura de la bóveda que RECHAZA vale
«sin copia» tanto al montar como en la caída de red — la tarjeta ya no se cuelga en «Cargando».
**F4**: bajo el nombre aparece «Su número» con el número del contrato; pinned. **F5**:
`contactoDe` rechaza nombre o número en blanco (ni siquiera con espacios) y cae al error de
contrato, jamás a un intent muerto; pinned. **F6**: `Pantallas` ya no lleva
`[clave: string]: undefined`; dos listas tipeadas cerradas (`PantallasRaiz`, `PantallasTablero`), y
`'Arrancando'` desapareció (el arranque es una sola pantalla `Arranque`). **F7**: el test que
flakeaba espera sobre la condición `Mi rutina` y se le subió el techo a 15 s con el motivo
escrito (la primera corrida paga la compilación en frío del árbol completo). **Mutación (h)**
(quitar `botonSos` de `TarjetaViva`) pinta roja: el SOS de la tarjeta se afirma dentro de SU banda
(`banda-sos-ficha`). **Mutación (i)** (pintar las cinco secciones vacías junto al error) pinta roja:
se afirma la ABSENCIA de los campos junto al error (S5). Verificación (desde `mobile/`,
`NODE_OPTIONS=--dns-result-order=ipv4first`): `npm test` 580/580 (56 suites) en DOS corridas,
`npm run typecheck` 0, `npm run lint` 0. Sin `npm install`: cero dependencias nuevas.
