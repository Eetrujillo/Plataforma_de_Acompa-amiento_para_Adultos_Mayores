# HU-019 · Confirmar una actividad cumplida — lado CLIENTE (P12)

Pantalla P12 del binario ADULTO MAYOR. Es la contraparte de
`odd/tasks/hu-019-confirmar-actividad.md` (backend, ya en `main` en `d19a0ba`): el servidor
sabe escribir la marca; acá el adulto mayor la toca, la ve al instante y puede deshacerla.

- **Rama**: `chore/scaffold-rn-doble-binario` (worktree `.worktrees/adulto-mayor`), después del
  merge de `main` (`955d871`).
- **Contrato congelado**: `docs/activities-api.md` § «Confirmar el cumplimiento», líneas 811-965.
- **Skills obligatorias**: `senior-ui-wcag` (texto ≥ 20 pt, táctiles ≥ 48×48, AA 4,5:1, cero
  credenciales, SOS siempre visible) y `activities-hexagonal` (§10, del lado servidor).
- **Fuera de alcance**: la cola offline de HU-029; el aviso al familiar (Socket.IO); el SOS (P14).
- **Estado**: T1–T4 implementadas en el cliente (ver Log L3). Deuda pendiente:
  prueba manual con dispositivo Android y TalkBack.

---

## Specs

### Del backlog (criterios literales, son los cuatro de `docs/backlog.md` para HU-019)

**S1** — «Cambia visualmente la tarjeta a "Completada" de inmediato al tocar, antes de la respuesta
del servidor.» → estado **optimista**: la tarjeta pasa a `CUMPLIDA` en el toque, sin esperar al
`PUT`. Si el servidor rechaza, **vuelve sola** al estado anterior y se dice qué pasó: una mentira
que dura hasta el refresh es peor que un error visible.

**S2** — «Habilita "Deshacer" durante 10 segundos.» → después de confirmar, la tarjeta muestra
**Deshacer** durante 10 s (reloj del cliente, inyectado, no `Date.now()` dentro del componente).
Pasada la ventana, el control desaparece; deshacer llama `DELETE` del mismo sub-recurso.

**S3** — «Registra la marca de tiempo exacta (`completedAt`) del toque.» → la hora que se muestra es
la que devuelve el **servidor** (`completedAt`), no la del teléfono: el reloj del dispositivo no es
evidencia (HU-019/S1 del backend). Mientras el `PUT` no volvió, la tarjeta no inventa una hora.

**S4** — «El control cumple 48x48 CSS px y tiene etiqueta de accesibilidad.» → el control de
confirmar mide ≥ 48×48 con ≥ 8 px de separación del resto, y lleva `accessibilityRole`,
`accessibilityLabel` y `accessibilityHint` que nombran la actividad, no «este botón».

### Del contrato (lo que el cliente tiene que respetar)

**S5** — **La llamada es un sub-recurso y es idempotente en las dos direcciones.** `PUT
/api/seniors/:id/activities/:activityId/completion` con cuerpo vacío o `{}` confirma; `DELETE` de la
misma ruta deshace. Las dos responden `200 { activity }`. El cuerpo **no** lleva `completedAt` ni
`status`: mandarlos es `400 INVALID_BODY` con `details.field`, y el cliente no los manda.

**S6** — **Los cuatro rechazos se traducen a frases, y ninguna se inventa.** `409
ACTIVITY_NOT_APPROVED`, `409 ACTIVITY_DAY_CLOSED`, `404 ACTIVITY_NOT_FOUND` / `404 SENIOR_NOT_FOUND`,
`403 NOT_TRUSTED_CAREGIVER`. El texto sale del sobre de error del servidor cuando existe; si la
respuesta no es del contrato, se usa el mensaje genérico de `compartido/http/errores`. Un `401`
significa que la sesión del adulto mayor ya no sirve: se dice y no se reintenta en bucle.

**S7** — **El contrato ahora puede portar el estado real.** `Actividad` suma `completedAt?: string`
(ISO-8601 UTC) y `CUMPLIMIENTO_DISPONIBLE` pasa a `true`, con lo que **`CUMPLIDA` deja de ser
inalcanzable** y **RF-11.2 se cierra**. Se borra la marca local (`cumplidasLocales`) como fuente de
verdad del estado: la ocurrencia trae su propio `completedAt` y una copia local que lo contradiga es
mentira. La marca local sobrevive —si sobrevive— sólo como estado optimista en memoria, nunca en el
almacén.

### Del comportamiento

**S8** — **La ventana de deshacer es del cliente y no se valida en el servidor.** El servidor acepta
deshacer cualquier ocurrencia aprobada de hoy; la ventana de 10 s existe para que el toque por error
se pueda deshacer sin castigar un reintento de red. Por eso: el reloj es inyectable, la ventana es
una constante nombrada, y vencerla **no** manda nada al servidor.

**S9** — **Nada de botones muertos ni de dobles toques.** Mientras un `PUT` de esa ocurrencia está en
vuelo, el control no dispara un segundo pedido; mientras un `DELETE` está en vuelo, tampoco. Un
rechazo del servidor devuelve la tarjeta a su estado anterior **y** habilita otra vez el control.

**S10** — **La banda del SOS sigue reservada y el rojo sigue siendo del SOS.** El estado «Completada»
usa el verde del tema (`colores.exito`), nunca el rojo del SOS, y sigue distinguiéndose por texto +
forma + color (SN-4). La banda reservada por S11 de HU-018 no se toca.

---

## Tasks

| ID | Qué | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Dominio: `completedAt` en la ocurrencia, `CUMPLIDA` alcanzable, sin marca local como verdad | S3, S7 | `mobile/src/adulto/rutina/dominio/` |
| T2 | Datos: puerto + adaptador de confirmar/deshacer contra el sub-recurso, con los cuatro rechazos traducidos | S5, S6 | `mobile/src/adulto/rutina/datos/` |
| T3 | Pantalla: tarjeta como control accesible, estado optimista, ventana de 10 s con reloj inyectado, Deshacer | S1, S2, S4, S8, S9, S10 | `mobile/src/adulto/rutina/ui/` |
| T4 | Tests de los cuatro criterios del backlog y de los rechazos | S1..S10 | `mobile/src/adulto/rutina/__tests__/` |

Estado de ejecución (L3): T1 ✓, T2 ✓, T3 ✓, T4 ✓ — todas implementadas y con su test para el
runner (`__tests__/estadoActividad.test.ts`, `__tests__/repositorioRutina.test.ts`,
`__tests__/useRutina.test.tsx`, `__tests__/PantallaRutina.test.tsx`,
`__tests__/confirmacion.test.tsx`). 131 pruebas del runner en verde; sin dispositivo Android no
hay prueba de tap real ni recorrido de TalkBack (quedó declarado en L3).

---

## Log

**L1** — pedido del humano, verbatim:

> dale
>
> dale

Contexto de la decisión (no es una frase del humano, es el estado que la justifica): el humano había
fijado la prioridad «P11 rutina (entrada al abrir, SN-12), P12 confirmar+deshacer, P15 tarjeta
médica, P13 botón Llamar, P14 SOS, y solo después el vínculo P10», y P12 estaba bloqueada por el
backend de HU-019 hasta que ese backend entró en `main` (`d19a0ba`). Con el contrato congelado
disponible, P12 pasa a ser el paso siguiente y P10 queda después.

**L2** — decisiones que este round toma: la hora que se muestra es la del servidor y no la del toque
local (S3); el estado optimista vive en memoria y no en el almacén, porque el `completedAt` del
servidor es la única verdad (S7); la ventana de 10 s es del cliente y vencerla no habla con el
servidor (S8); un rechazo revierte la tarjeta en vez de dejarla mintiendo (S1).

**L3** — ejecución de T1–T4: `Actividad` suma `completedAt?: string` y `CUMPLIMIENTO_DISPONIBLE`
pasa a `true` (T1, S3/S7); `RepositorioRutina` suma `confirmarCumplimiento`/`deshacerCumplimiento`
contra `PUT`/`DELETE …/completion` con cuerpo `{}` y el sobre `{ activity }` validado (T2, S5);
la tarjeta pasó a ser un `Pressable` con rol/etiqueta/pista que nombran la actividad y el chip
«Deshacer» vive dentro de la ventana de `VENTANA_DESHACER_MS = 10_000` con reloj inyectado por
prop (T3, S1/S2/S4/S8/S9/S10); el estado optimista es triestado —`true` confirma, `false`
deshace y tapa la marca del servidor mientras el DELETE vuela, `undefined` deja la verdad del
servidor— y vive en memoria, y `leerCumplidasLocales` quedó retirada (S7). Los cuatro rechazos
del contrato llegan al aviso como frase del sobre del servidor (S6), el 401 no se reintenta en
bucle (S6) y el guardia de vuelo por id evita los dobles toques (S9).
