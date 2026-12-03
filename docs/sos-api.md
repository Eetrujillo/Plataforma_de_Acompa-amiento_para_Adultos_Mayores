# SOS API — contrato del módulo de alerta por presión sostenida

La alerta SOS es lo que el botón rojo del teléfono del adulto mayor dispara tras una presión
sostenida: llega al servidor con la hora de activación y queda legible para toda la red de
cuidadores hasta que un familiar la atienda (el «Atendida» y el canal en tiempo real son HU-026).
Este documento cubre la **activación** (`POST …/sos`) y la **lectura mínima** (`GET …/sos`) de
HU-024. El botón, la presión de 3 segundos y la cancelación por presión corta son del binario del
adulto mayor; el servidor no puede medir una presión, sólo recibir su resultado.

Reglas del slice: la skill `sos-hexagonal` (`.agents/skills/project/sos-hexagonal/SKILL.md`).
Errores: `docs/error-handling.md`.

## La ruta y el sobre

```http
POST /api/seniors/507f1f77bcf86cd799439011/sos
Authorization: Bearer <jwt>
Content-Type: application/json

{ "activatedAt": "2025-12-31T23:59:58.000Z" }
```

```http
201 Created

{
  "alert": {
    "id": "6710f2a41b2c3d4e5f607182",
    "seniorId": "507f1f77bcf86cd799439011",
    "status": "ACTIVE",
    "activatedAt": "2025-12-31T23:59:58.000Z",
    "reportedAt": "2026-01-01T00:00:00.123Z"
  }
}
```

| Campo | Tipo | Origen |
| --- | --- | --- |
| `id` | `ObjectId` en hex | el servidor (la persistencia) |
| `seniorId` | `ObjectId` en hex | el `:id` del path |
| `status` | `ACTIVE` | el servidor; la transición a «Atendida» es HU-026 |
| `activatedAt` | fecha ISO-8601 | **el cliente** (el instante del toque) o **el reloj del servidor** si el cuerpo no la trajo |
| `reportedAt` | fecha ISO-8601 en UTC | **el servidor**, del reloj leído una sola vez — nunca el cuerpo |

El cuerpo es **vacío (`{}`)** o trae **sólo** `activatedAt`. Un campo que la ruta no define —
`status`, `reportedAt`, `id`, `location` — es `400 INVALID_BODY` con `details.field`, no un campo
ignorado: silenciar un `status` haría creer que la alerta quedó en el estado que el cuerpo mandó
(y las coordenadas son HU-027 y no existen acá, D3).

El status distingue lo que el pedido acabó de crear: **`201`** cuando no había ninguna alerta
abierta y la creó; **`200`** cuando ya había una (S4, abajo) y el pedido la encontró — con o sin
haber movido la hora. En los dos casos el sobre es el mismo `{ alert }` con los mismos campos.

## La hora de activación la manda el cliente — y es la única excepción declarada

`activatedAt` es el instante del toque: es la única forma de que una alerta encolada sin red
conserve su hora real (lo exige HU-029, «preserva la hora de activación original»). Por eso, y
sólo por eso, este campo viene del cliente; **todo lo demás que parece hora lo pone el servidor**:

- Sin `activatedAt`, el servidor usa **su reloj** para los dos instantes: el toque es el que llegó.
- `reportedAt` es **siempre** del servidor: el instante del reloj leído **una sola vez** por
  pedido. La diferencia entre `reportedAt` y `activatedAt` es la que después deja ver cuánto
  tardó en llegar la alerta.
- El cliente puede expresar el instante con `Z` o con **cualquier offset** (`-05:00`): los dos son el
  mismo instante y se guarda **el instante**, no el texto. La respuesta lo devuelve siempre en **UTC
  `Z`**, como el resto del contrato: el offset es una forma de escribir la hora, no un dato que la
  alerta conserve. Lo que se preserva —y es lo que HU-029 exige— es la **hora real del toque**: un
  `2025-12-30T19:00:00-05:00` vuelve como `2025-12-31T00:00:00.000Z`, que es el mismo momento.

Validación de `activatedAt` (S3), un solo código para todo:

| Caso | Resultado |
| --- | --- |
| no es texto, sin zona (`2026-01-01T00:00:00`), sólo fecha (`2026-01-01`), fecha o hora inexistente | `400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"` |
| más de **60 segundos** en el futuro respecto del reloj del servidor | `400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"` |
| más de **24 horas** en el pasado respecto del reloj del servidor | `400 INVALID_ACTIVATED_AT`, `details.field: "activatedAt"` |
| exactamente 60 s en el futuro, exactamente 24 h en el pasado, o dentro de la ventana | el instante es válido |

Los dos bordes son **inclusivos**. La ventana se juzga contra el reloj del servidor leído una
sola vez por pedido; la **forma** del instante se juzga antes de la autoridad — un pedido mal
formado no consulta la base ni la relación — y la **ventana** después, porque depende del reloj.

## Una sola alerta abierta por perfil, y el reenvío no duplica (S4)

Si el perfil ya tiene una alerta `ACTIVE`, presionar de nuevo **no crea otra**: responde `200` con
la **misma alerta** — misma `id`, mismo `reportedAt` — y, si el `activatedAt` recibido es
**más reciente** que el guardado, lo mueve.

| `activatedAt` recibido vs. guardado | Resultado |
| --- | --- |
| más reciente | `200`, la alerta guarda la hora nueva (una re-activación es información y el panel tiene que ver la última) |
| igual | `200`, la alerta no se reescribe |
| más vieja (un reintento offline que aparece después) | `200`, la hora **no retrocede**: gana la más reciente |

La escritura es **una sola y condicional** sobre `status: 'ACTIVE'` y `activatedAt` guardado
estrictamente anterior. Si dos pedidos compiten, el que pierde **relee** y responde la alerta que
ganó — el mismo criterio de HU-017/HU-019: no se asume conflicto por un `null`, y no hay `409` en
esta ruta. `reportedAt` queda siempre del pedido que **creó** la alerta: es la hora de llegada, no
la del toque que movió la activación.

## HU-024 — Leer la alerta abierta: `GET /api/seniors/:id/sos`

```http
GET /api/seniors/507f1f77bcf86cd799439011/sos
Authorization: Bearer <jwt>
```

```http
200 OK

{ "alert": null }
```

| Decisión | Qué implica |
| --- | --- |
| `null` y no `404` | «este adulto no tiene una emergencia activa» es un estado normal, no un error: sin alerta abierta el sobre es `{ "alert": null }` |
| La alerta abierta es LA MÁS RECIENTE | el índice `{ seniorId: 1, status: 1, activatedAt: -1 }` la sirve: perfil + estado, la última activación primero |
| Las tres relaciones leen | el adulto mayor y **toda** la red de cuidadores ven la misma alerta con la misma forma: atender una emergencia exige verla. Mirar no decide (S5) |
| La lectura no escribe nada | es derivada al leer: devuelve lo que existe, sin marcas ni campos nuevos |
| El detalle de la serialización | los cinco campos del contrato siempre; `attendedBy` y `attendedAt` **sólo cuando existan** (esta HU nunca los escribe), sin `location` (HU-027) y sin campos de estado derivados (S6) |

## Quién activa y quién lee

Dos capas, como en el resto del repo:

1. **El guard de la ruta**: `requireSession` + `requireActivityActor` (los mismos guards de la
   rutina y la bitácora). Sin sesión, `401 UNAUTHORIZED`. **Nunca** `requireCaregiver`: el adulto
   mayor activa su alarma con su propia sesión, sin credenciales (L3).
2. **La autoridad del caso de uso**, que distingue las dos rutas:
   - **`POST …/sos`**: sólo la relación `SENIOR_SELF` activa. Un familiar vinculado —**aunque sea
     el cuidador de confianza (`OWNER`)**— recibe `403 SOS_SENIOR_ONLY` y **nada se escribe**: la
     presión sostenida es del adulto, y un cuidador no puede disparar una alarma en un teléfono
     ajeno. Un perfil ajeno, inexistente o mal formado es el `404 SENIOR_NOT_FOUND` uniforme, byte
     a byte en los tres casos: un `403` confirmaría que el id existe.
   - **`GET …/sos`**: las tres relaciones (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`) leen;
     un perfil ajeno, inexistente, mal formado o el de una sesión `SENIOR` que no es la suya es el
     mismo `404 SENIOR_NOT_FOUND` uniforme.

El adulto mayor y el familiar van a la MISMA ruta con la MISMA forma: lo que cambia es la sesión
que pide, y para la activación, lo que cada relación puede hacer.

## Límites de esta HU (D1–D3)

| Límite | Qué implica |
| --- | --- |
| **D1** — sin push ni socket | la alerta se guarda y se lee, no «suena» en otro teléfono. El canal en tiempo real y el «Atendida» son HU-026 |
| **D2** — sin canal realtime | el panel la descubre **consultando** `GET …/sos`; el «menos de 10 segundos» de HU-026 es del cliente hasta que exista el canal |
| **D3** — sin coordenadas ni «Atendida» | no hay `location` (HU-027) y la alerta nace y se queda `ACTIVE` (HU-026 escribe los campos attendidos) |

## Lo que la alerta no toca

Activar el SOS no modifica el perfil, ni `seniorlinks`, ni las actividades, ni la bitácora, ni el
consentimiento: la única escritura del pedido es la de la colección `sosalerts`. Y la alerta no se
edita ni se cancela en esta HU: ninguna HU del round lo pide.

## Errores

| Status | `error.code` | Cuándo |
| --- | --- | --- |
| `400` | `INVALID_BODY` | el cuerpo no es un objeto, o trae un campo que este contrato no define —`status`, `reportedAt`, `id` o `location` incluidos—: `details.field` marca cuál (en el cuerpo no-objeto no hay campo que marcar). El único campo que la ruta define es `activatedAt`, con su propio código |
| `400` | `INVALID_ACTIVATED_AT` | `activatedAt` no es un instante ISO-8601 con zona (`Z` u offset), no existe en el calendario, cae a más de 60 segundos en el futuro o a más de 24 horas en el pasado respecto del reloj del servidor: un solo código para la forma rota y la ventana rota. `details.field: "activatedAt"`. La forma se juzga antes de la autoridad; la ventana, contra el reloj leído una sola vez |
| `401` | `UNAUTHORIZED` | no hay sesión, o el token no sirve (las dos rutas) |
| `403` | `SOS_SENIOR_ONLY` | (sólo `POST`) la sesión es de un familiar **vinculado** al perfil —aunque sea el cuidador de confianza (`OWNER`)—: la activación es del adulto mayor con su propia sesión. No es un `404` porque quien pide ya sabe que el perfil existe, y nada se escribe |
| `404` | `SENIOR_NOT_FOUND` | el perfil es ajeno, no existe, el id está mal formado o, en la lectura, una sesión `SENIOR` pregunta por otro perfil: **mismo status, mismo código y mismo mensaje en todos los casos**, sin `details` |
