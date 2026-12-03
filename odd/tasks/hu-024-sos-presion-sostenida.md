# HU-024 — SOS con presión sostenida (sólo backend)

Primera HU del Sprint 3 con trabajo del servidor. La presión sostenida de 3 segundos, el botón rojo
siempre visible y la cancelación por presión corta son del binario del adulto mayor (otra sesión); lo
que el servidor tiene que sostener es lo que el cuarto criterio pide: **la alerta llega al servidor con
su hora de activación y puede leerse**. El canal en tiempo real y el «Atendida» son HU-026.

- **Rama**: `hu-024-sos-presion-sostenida`, cortada de `main` en **`7c8aa19c27744c081ab9d29e318a2ca3a5133663`**.
- **Skills obligatorias**: la nueva `.agents/skills/project/sos-hexagonal/` (se crea en este round),
  `profiles-hexagonal` §1 (la propiedad del perfil) y `ley-1581` (§ la retención de la ubicación, aunque
  la ubicación no entre acá).
- **Contrato**: `docs/sos-api.md` (documento nuevo) y `docs/error-handling.md` (códigos nuevos).
- **Fuera de alcance**: las coordenadas GPS (HU-027), el canal realtime y el push (HU-026), la pantalla
  (binario del adulto mayor) y el «Atendida» (HU-026).

---

## Specs

### Del backlog (`docs/backlog.md:301-307`, verbatim)

**C1** — «El botón rojo SOS está siempre visible, sin scroll y sin abrir menús.» → **cliente**.
**C2** — «La alerta se dispara solo tras mantener presionado el tiempo definido (3 segundos), con
instrucción visible en pantalla.» → **cliente** (el servidor no puede medir una presión).
**C3** — «Una presión más corta cancela sin enviar y sin mensaje de error.» → **cliente**.
**C4** — «Al dispararse, emite la alerta al servidor con la hora de activación.» → **S1**, **S2**,
**S3**, **S4**.
**C5** — «El botón nunca queda detrás de un modal, de una pantalla de actividad ni de un permiso del
sistema.» → **cliente**.

### Del contrato (lo que decide este round)

**S1** — **Colección propia y slice propio.** La alerta vive en `sosAlerts`
(`backend/src/shared/models/SosAlert.ts`) y el slice es `backend/src/modules/sos/`, porque una alerta no
es una actividad ni una nota: tiene su propio ciclo (activa hasta que un familiar la atiende) y su propia
lectura. Documento: `seniorId`, `status` (`ACTIVE`), `activatedAt` (el instante del toque),
`reportedAt` (cuándo llegó el pedido, reloj del servidor), y `attendedBy` / `attendedAt` **opcionales que
esta HU no escribe** (son de HU-026). **Sin `location`**: las coordenadas son HU-027 y agregarlas acá
sería inventar esa HU.

**S2** — **La ruta**: `POST /api/seniors/:id/sos` con cuerpo vacío o `{ "activatedAt": "<ISO-8601>" }`.
Responde `201` cuando creó la alerta y `200` cuando ya había una abierta (S4), con el sobre
`{ alert: … }`. Guard `requireSession` + `requireActivityActor` y autorización fina: **sólo la sesión
del adulto mayor sobre su propio perfil** (`SENIOR_SELF`). Un familiar vinculado —aunque sea el de
confianza— recibe `403 SOS_SENIOR_ONLY`: la presión sostenida es del adulto, y un cuidador no puede
disparar una alarma en un teléfono ajeno. Un perfil ajeno, inexistente o mal formado es el `404
SENIOR_NOT_FOUND` uniforme.

**S3** — **La hora de activación la manda el cliente, y eso es una excepción declarada.** `activatedAt`
es el instante del toque: es la única forma de que una alerta encolada sin red conserve su hora real
(lo exige HU-029, «preserva la hora de activación original»). Sin `activatedAt`, el servidor usa su
reloj. Validación: instante ISO-8601 con zona (`Z` u offset), **no más de 60 segundos en el futuro** y
**no más de 24 horas en el pasado**; fuera de eso es `400 INVALID_ACTIVATED_AT` con
`details.field: "activatedAt"`. `reportedAt` **siempre** es del servidor: la diferencia entre los dos es
lo que después deja ver cuánto tardó en llegar la alerta.

**S4** — **Una sola alerta abierta por perfil, y su reenvío no duplica.** Si ya hay una alerta
`ACTIVE`, presionar de nuevo **no crea otra**: responde `200` con la misma y, si el `activatedAt`
recibido es **más reciente** que el guardado, lo mueve —una re-activación es información, y el panel
tiene que ver la última—. Si el que llega es más viejo (un reintento offline que aparece después), la
hora **no retrocede**: gana la más reciente. La escritura es una sola y condicional sobre
`status: 'ACTIVE'`; si dos pedidos compiten, el que pierde **relee** y responde por la alerta que ganó
—el mismo criterio de HU-017/HU-019, no se asume conflicto por un `null`—.

**S5** — **La lectura mínima que HU-026 va a consumir**: `GET /api/seniors/:id/sos` →
`{ alert: … | null }` con la alerta abierta del perfil, o `null` si no hay ninguna. `null` y no `404`:
«este adulto no tiene una emergencia activa» es un estado normal, no un error. Guard
`requireSession` + `requireActivityActor`; la leen las tres relaciones —el adulto y toda la red de
cuidadores— porque atender una emergencia exige verla. Sin canal realtime todavía, esta lectura es la
fuente del panel (límite D2).

**S6** — **La serialización es aditiva**: `{ id, seniorId, status, activatedAt, reportedAt }`, más
`attendedBy` y `attendedAt` **sólo cuando existan** (esta HU nunca los escribe). Sin `location` y sin
ningún campo de estado derivado.

**S7** — **No se notifica a nadie en este round.** La alerta queda persistida y legible: ni push, ni
socket, ni correo. El canal es HU-026 y la entrega por FCM es de la infraestructura de notificaciones.
Se documenta como límite D1 para que nadie crea que «emitir al servidor» ya despierta un teléfono.

**S8** — **Nada más se toca**: ni el perfil, ni `seniorlinks`, ni actividades, ni la bitácora, ni el
consentimiento. Una alerta es una fila propia que se lee por su ruta.

## Límites declarados

**D1** — Sin push ni socket: la alerta se guarda y se lee, no «suena» en otro teléfono.
**D2** — Sin canal realtime, el panel la descubre consultando `GET …/sos`; el «menos de 10 segundos» de
HU-026 es del cliente hasta que exista el canal.
**D3** — Sin coordenadas (HU-027) y sin «Atendida» (HU-026): la alerta nace y se queda `ACTIVE`.

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Dominio puro: validación de `activatedAt`, fábrica de la alerta, regla de la más reciente + pins | S1, S3, S4 | worker · commit 1 |
| T2 | Persistencia: modelo `SosAlert`, puerto, adaptador con la escritura condicional + pin Mongo | S1, S4, S6 | worker · commit 2 |
| T3 | Casos de uso `ReportSos` y `GetOpenSos`, controlador, rutas y composición + pins HTTP | S2, S4, S5, S8 | worker · commit 3 |
| T4 | Contrato `docs/sos-api.md`, códigos nuevos y skill `sos-hexagonal` con su registro | S1-S8, D1-D3 | worker · commit 4 |

## Log

**L1** — pedido del humano, verbatim:

> vale vamos con la siguiente HU

Con el Sprint 2 del backend cerrado (HU-013 a HU-022) y HU-023 (`Botón Llamar`) enteramente de cliente.

**L2** — **decisión del humano** para la pregunta que el backlog no responde: con una alerta abierta,
una segunda presión **no crea otra alerta**. Regla elegida: *una sola alerta abierta por perfil*; el
reenvío responde la misma y la hora sólo avanza hacia la más reciente (S4). Alternativas descartadas:
una alerta por cada presión (tres toques de un adulto nervioso = tres avisos) y contador de insistencias
(más superficie sin criterio que lo pida).

**L3** — decisiones propias del round: colección y slice propios (S1); `POST …/sos` con `201`/`200` según
cree o no (S2, S4); `activatedAt` del cliente con ventana declarada y `reportedAt` del servidor (S3);
lectura mínima de la alerta abierta con `null` para «sin emergencia» (S5); serialización aditiva (S6);
cero notificaciones (S7, D1) y sin coordenadas (D3).

**L4** — evidencia del round: `typecheck` limpio; suite completa con replica set **695/695**, 0 fail,
0 skip (667 antes de esta HU); cero bases `chk-*`; sin `location`, sin «Atendida», sin push ni socket
(D1-D3). El caso de uso deja documentada —y sin pin, porque ninguna ruta de este round puede producir
el estado— la relectura que sólo será alcanzable cuando HU-026 cierre alertas entre la lectura y la
escritura.

**L5** — revisión nativa (linaje `review-18644e07a015b47f`, `baseRef` `7c8aa19`, lentes `risk`,
`readability`, `reliability`, 2605 líneas, tier `medium`, presupuesto de corrección 200).

- **R3-001 (CRITICAL, inferencial, del candidato) — cierto y corregido** (`52da3ee`): la primera
  activación era `findOpen` y después `create`, así que dos primeras pulsaciones simultáneas podían ver
  las dos «no hay alerta abierta» e insertar dos documentos `ACTIVE`. El invariante de S4 se rompía en
  silencio: `findOpen` devuelve una y la otra queda invisible. Corrección: **índice único parcial** en
  `{ seniorId, status }` para `status: 'ACTIVE'`, el adaptador traduce el `E11000` a `null` y el caso de
  uso relee y responde la que ganó. El pin que afirmaba «findOpen devuelve la más reciente de dos
  abiertas» se retiró: dos abiertas ya no son posibles, y su lugar lo ocupa el pin del índice.
- **El validador dirigido rechazó esa corrección y tenía razón** (regresión real, no ruido): en la rama
  del `E11000` yo devolvía la alerta ganadora **sin aplicarle la regla de la hora**, así que una
  pulsación perdedora con hora MÁS reciente se perdía y la alerta se quedaba con la del ganador. Es el
  mismo defecto que S4 prohíbe. Corrección posterior: la regla de la hora quedó en **un solo método**
  (`keepOrMove`) que usan las dos entradas que pueden encontrarse una alerta abierta —el reenvío y la
  carrera del índice—, más un pin que exige que la hora del perdedor posterior se guarde.
- **Estado del linaje: `escalated`** — el presupuesto de corrección de esa autoridad está consumido y la
  validación cerró la transición. No se reintenta ni se libera por cuenta propia: la resolución pide
  inspección de mantenimiento (`gentle-ai review repair --preflight`, sólo lectura) o un linaje nuevo
  sobre el árbol ya corregido, y las dos cosas son decisión del humano.

Verificación tras la segunda corrección: `typecheck` limpio; suite completa con replica set
**698/698**, 0 fail, 0 skip; cero bases `chk-*`.
