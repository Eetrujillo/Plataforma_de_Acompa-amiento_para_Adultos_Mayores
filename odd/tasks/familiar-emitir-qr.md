# Binario FAMILIAR · tramo C: emitir el QR de vinculación (P7)

Tercer tramo del binario FAMILIAR. Cierra la cadena: **el cuidador emite el QR → el adulto mayor lo
escanea (P10, ya construido) → canje → rutina → confirma**. Es el primer recorrido que se puede probar
de punta a punta contra el backend vivo.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`).
- **Contratos congelados**: `docs/pairing-api.md` § emisión (`POST /api/pairing/qr`),
  `docs/seniors-api.md` (`GET /api/seniors/:id`), `docs/pantallas-front.md` §3 (P7).
- **Artboard**: `design/cuidador-flujo/hu-008-qr-vinculacion.html`.
- **Estado**: abierto.

---

## Specs

### De la pantalla (criterios literales de `docs/pantallas-front.md:214`)

**S1** — «la imagen renderizada es exactamente la del payload». El servidor devuelve
`qrCodeDataUrl` como **PNG data URL** y el cliente lo muestra **tal cual**: no re-codifica el token, no
lo re-encodea, no lo reescribe en otro QR. Lo que se ve en pantalla es el mismo string que respondió el
`201`.

**S2** — «la fecha mostrada es `expiresAt` del servidor». La vigencia que se muestra sale del campo del
contrato, convertida al `timezone` del perfil; el cliente **no** calcula un vencimiento propio ni usa
el reloj del teléfono como fuente.

**S3** — «tras regenerar, la pantalla muestra el nuevo sin conservar el viejo». Regenerar es el mismo
`POST`: el servidor invalida los tokens previos antes de crear el nuevo, así que el cliente
**reemplaza** la imagen y la fecha, y no guarda la anterior en memoria ni en disco.

**S4** — «409 oculta la emisión». `SENIOR_ALREADY_LINKED` significa que ese perfil ya tiene teléfono
vinculado: no hay QR que mostrar y la pantalla lo dice, sin dejar una imagen vieja a medio camino.

### Del contrato

**S5** — **El token no viaja en la respuesta y el cliente nunca lo ve suelto.** La única copia en claro
está dentro de `qrCodeDataUrl` (que es una imagen). Está prohibido imprimirlo, loguearlo, mostrarlo
como texto, guardarlo o mandarlo a cualquier otro lado (RF-7.6). Por eso: la respuesta se guarda sólo
como el data URL a renderizar, y ningún `console.log` del flujo toca el cuerpo.

**S6** — **Los cuatro errores se traducen por `code`, nunca por `message`.** `SENIOR_ID_REQUIRED`
(400), `SENIOR_NOT_FOUND` (404: inexistente, ajeno o cuenta `CAREGIVER`), `SENIOR_ALREADY_LINKED`
(409) y `PAIRING_QR_UNAVAILABLE` (503) tienen frases propias; el `503` es **reintentable** (el
codificador falló antes de invalidar nada) y eso se dice, mientras que el `409` no lo es.

**S7** — **La respuesta lleva `Cache-Control: no-store`**: el cliente no guarda la imagen en caché, ni
la persiste entre sesiones. Al salir de la pantalla, la imagen deja de existir.

### Transversal

**S8** — **Cuatro estados (RG-4) y accesibilidad (RG-6)**: cargando con texto, sin perfil o sin QR con
texto accionable, error con **una sola** salida, y éxito con la imagen. Todo control lleva
`accessibilityRole` + `accessibilityLabel` + `accessibilityHint`, con contraste AA.

**S9** — **La imagen tiene descripción y no es el único portador.** El QR se anuncia con una etiqueta
que dice qué hacer («Pedile a tu familiar…»), no con un identificador técnico, y la fecha de vigencia
se lee como texto, no sólo como dibujo.

**S10** — **Un `401` cierra la sesión y vuelve al login**, igual que en el panel: una imagen que no se
puede emitir no se muestra como vacía.

**S11** — **El binario familiar no importa nada de `src/adulto/`** (F2), y la emisión no pide ningún
dato del adulto mayor ni credencial alguna.

---

## Tasks

| ID | Qué | Specs | Ruta | Estado |
| --- | --- | --- | --- | --- |
| T1 | Puerto + adaptador de emisión contra `POST /api/pairing/qr` | S5, S6 | `mobile/src/familiar/pairing/datos/` | **hecho** — `puertoPairing.ts`, `pairingApi.ts`, `__tests__/pairingApi.test.ts`; atado como `PAIRING` en `navegador/composicion.ts` |
| T2 | Pantalla del QR con sus cuatro estados, reemplazo al regenerar y vigencia del servidor | S1, S2, S3, S4, S8, S9 | `mobile/src/familiar/pairing/ui/` | **hecho** — `useQrVinculacion.ts`, `PantallaQrVinculacion.tsx` y el formato de vigencia en `pairing/dominio/vigencia.ts` |
| T3 | Navegador: entrar desde el panel de un perfil `PENDING` y volver | S4, S8, S10 | `mobile/src/familiar/navegador/` | **parcial** — el flujo del QR existe y está probado (`FlujoQrVinculacion.tsx`); falta el botón «Emitir QR» en la tarjeta del panel, que vive en `perfiles/ui/PantallaPanelFamiliar.tsx` y quedó FUERA de las superficies autorizadas (escalado al orquestador) |
| T4 | Tests de los criterios T1-T4 de P7 y de los cuatro errores | S1..S7 | `mobile/src/familiar/pairing/**/__tests__/` | **hecho en lo construido** — 43 tests nuevos; los cuatro criterios de P7 quedaron pinchados a nivel gancho, pantalla y flujo; el criterio de entrada desde el panel espera la edición de la tarjeta de T3 |

---

## Log

**L1** — pedido del humano, verbatim:

> pregunta a el back que hay ya ya y continua

**L2** — decisiones de este tramo: la imagen no se persiste ni se cachea (S5, S7); el cliente no
calcula vencimientos (S2); regenerar reemplaza y no acumula (S3); el `503` se ofrece como reintento y
el `409` no (S6).

**L3** — dependencia declarada: este tramo necesita un perfil creado y **no vinculado** (`PENDING`) para
que la emisión tenga sentido; el alta es el tramo B y la emisión devuelve `201` sólo si el perfil puede
vincularse todavía.

**L4** — avance con superficies de `pairing/` y `navegador/`:

- **T1** quedó completo: `PuertoPairing` de una sola acción (`emitir`), el adaptador axios manda
  EXACTAMENTE `{ seniorId }` con el Bearer de la sesión y no loguea el cuerpo; los cuatro errores del
  contrato suben tal cual (`SENIOR_ID_REQUIRED` 400, `SENIOR_NOT_FOUND` 404, `SENIOR_ALREADY_LINKED`
  409, `PAIRING_QR_UNAVAILABLE` 503) y la traducción por `code` la hace la pantalla. Atado en
  `composicion.ts` como `PAIRING`.
- **T2** quedó completo: el gancho emite al montar con el `seniorId` del perfil, el regenerar es el
  mismo POST y REEMPLAZA imagen y vigencia (la vieja se pisa en memoria, nada se persiste), el 409
  lleva al estado «El teléfono de {nombre} ya está vinculado.» sin imagen ni reintentar, y el QR
  anterior SIGUE visible en el error 503 (RF-7.5). El 401 avisa al navegador (S10) y la vigencia se
  formatea con `Intl` en la zona del perfil, sin reloj del teléfono (S2).
- **T3** quedó parcial: el flujo `FlujoQrVinculacion` está probado de punta a punta (emisión, 409,
  503, sin conexión, 401, «Volver»), pero el BOTÓN de entrada en la tarjeta del panel pertenece a
  `perfiles/ui/PantallaPanelFamiliar.tsx`, que quedó fuera de las superficies de este tramo. Faltó
  autorización y se escaló; el cambio sería UNA prop nueva (`alEmitirQr`) y un `Pressable` que sólo
  se renderiza para `linkStatus` PENDING, más su test de preservación.
- **T4** quedó hecho en lo construido: 43 tests nuevos (12 adaptador/dominio, 11 gancho, 13
  pantalla, 7 flujo) pinchan S1 (imagen exacta del payload), S2 (vigencia `expiresAt` del servidor
  en la zona del perfil), S3 (regenerar reemplaza, sin rastro del QR viejo), S4 (409 oculta la
  emisión), S5 (sin token suelto ni log), S6 (frases propias por `code`, con un mensaje del
  servidor intercambiado que NO se muestra) y S7 (nada persistido; el estado no conserva el QR
  anterior). Total de la corrida: 415/415 (`npm test`), `npm run typecheck` 0 y `npm run lint` 0.
  NO se pudo verificar: APK (Java/Android SDK ausentes), el QR real dibujado en pantalla ni
  contraste medido sobre un dispositivo ni nada contra un backend vivo.
- **Deuda declarada**: «Guardar imagen · Compartir» e «Ir a desvincular el teléfono» del artboard no
  se construyen acá — compartir no está en los RF de P7 y desvincular es HU-012; y el 400
  `SENIOR_ID_REQUIRED` queda con frase propia genérica: el cliente nunca manda un id mal formado.
