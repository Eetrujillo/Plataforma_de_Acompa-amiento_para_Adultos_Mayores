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

**Verificación** (desde `mobile/`, `NODE_OPTIONS=--dns-result-order=ipv4first`):
`npm test` 566/566 (503 existentes + 63 nuevos, 54 suites) · `npm run typecheck` 0 · `npm run lint` 0.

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
