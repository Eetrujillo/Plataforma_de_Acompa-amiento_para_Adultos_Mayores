# Arnés y proceso: lo que ya falló y cómo se esquiva

Este documento no define requisitos ni estado: es la lista de cosas que **rompieron una vez** en el
arnés (Gentle Shell / RDD / `node --test`) y la salida que funcionó. Se lee antes de abrir una HU
para no pagar de nuevo el mismo intento. Lo que acá dice «defecto» está sin reportar al proyecto que
lo provee salvo que se indique lo contrario.

## 1. Revisión nativa (RDD)

| Síntoma | Causa | Salida que funciona |
| --- | --- | --- |
| `lens_context_budget_exceeded` (terminal, no se crea autoridad) en `review start` | El candidato entero no entra en el presupuesto de contexto del revisor. La rama de HU-017 (46 archivos, ~5.400 líneas) lo agotó | Revisar **por tramo**: `git checkout --detach <commit del tramo>` y `baseRef` = base de la rama (SHA completo de 40), `committedOnly: true`. Un linaje por tramo, después volver a la rama |
| `collectBinding is missing or stale for current STATUS` al capturar el **plan de corrección** | Defecto del huésped, ya conocido de HU-015 y reproducido en HU-017: falla siempre, no es un binding mal copiado | No insistir. Corregir el código, **commitear o amendar**, y sacar el recibo en un **linaje nuevo sobre el árbol corregido** (funcionó en HU-016 y en HU-017) |
| `pi-host-relay-transport-failure` / `read ENETUNREACH` en una lente | El proveedor del revisor se cayó a mitad de la corrida (`nan/deepseek-v4-flash`); ~230 s perdidos | `gentle_review` `status` con el `lineageId`, y re-capturar **sólo** el grupo que el STATUS reoferte. Nunca rearmar la captura desde la transcripción |
| Una lente se queda sin salida razonando (`stopReason: length`) | El revisor gasta el presupuesto de salida en razonamiento | Reintentar el grupo reofercido suele alcanzar; si no, achicar el tramo |
| `untracked files require an explicit declaration` en `assess` | Hay archivos sin seguimiento en el árbol (trabajo humano en paralelo) | `untrackedScope: "exclude"`, o revisar con `baseRef` + `committedOnly: true` |
| El guard de dos roles (`requireAnyRole`) no tiene forma de responder `403` en los tests | `UserRole` está cerrado a `CAREGIVER | SENIOR`: ningún rol real llega a esa rama | No sembrar un rol inventado (el `authMiddleware` responde `401` porque resuelve por `sub`). La rama `403` del guard compartido se pina con una sesión `SENIOR` contra rutas de solo cuidador |

Costo medido: dos lentes sobre ~1.400 líneas son **~3 minutos y ~150k tokens de salida** del revisor.
El candidato completo no se puede aprobar: presupuestar por tramo desde el principio.

## 2. Herramientas del arnés

| Síntoma | Salida |
| --- | --- |
| `gentle-ai: orden no encontrada` — la CLI no está en el `PATH`, así que `review mode status` no se puede leer desde bash | No hace falta: `gentle_review` con `operation: "assess"` responde `rddLine` y `reviewDue` |
| `subagent_reply` devuelve `query is unavailable` al contestar un `interaction_required` | Usar `subagent_continue` sobre el mismo `task_id` con la respuesta; el worker retoma su sesión |
| `ask_user_choice` rechaza la llamada por `value` faltante o por etiquetas de más de 60 caracteres | Cada opción lleva `label` (≤60), `description` y `value`; el `question` va aparte |
| El contador de rebanada marca miles de líneas cuando el diff real es chico | Cuenta los archivos **nuevos completos**. No es una señal de tamaño del cambio: mirar `git diff --stat` de lo rastreado |
| `npm test` con `| tail` devuelve exit 0 aunque haya fallos | Nunca confiar en el exit code del pipe: leer los totales (`ℹ pass`, `ℹ fail`) o `PIPESTATUS` |

## 3. Git con sesiones en paralelo

- **`git add -A` es un defecto propio, no del arnés**: en HU-017 barrió `docs/backlog-front.md` y
  `docs/pantallas-front.md` —trabajo humano sin seguimiento— dentro de un commit de backend, y hubo
  que sacarlos del historial con un rebase. **Regla: `git add` con rutas explícitas, siempre.**
- El otro actor puede **cambiar la rama del worktree** en medio de la tarea (`git reflog` lo muestra
  como `checkout: moving from … to …`). Antes de escribir, y si algo no existe donde debería:
  `git branch --show-current` y `git log --oneline -2`. Si hay trabajo humano en el árbol, no cambiar
  la rama por iniciativa: preguntar. La solución que quedó fue un **worktree enlazado** para el diseño
  (`.worktrees/diseno-binarios`) y la rama de la HU en el árbol principal.
- Un `.gitignore` que no cubre `design/`, `mockup-*` ni `.worktrees/` hace que esos archivos entren
  como candidatos de revisión y como basura en `git status`.

## 4. Pruebas y base de datos

- **`npm run typecheck` incluye `tests/**`**: cualquier método nuevo en un puerto rompe los *fixtures*
  que lo implementan a mano (`tests/activityTimezones.test.ts`, `tests/caregiverInvitationFlow.test.ts`
  en HU-017). Presupuestar una pasada de fixtures por cada puerto tocado, y hacerla en el mismo commit.
- Los pines `*.mongo.test.ts` necesitan `MONGO_URL` con `directConnection=true` y
  `chk-<algo>` como base; se limpian con `node scripts/drop-chk-dbs.mjs --apply --only=chk-<algo>`
  (por defecto sólo lista) y se cierra con el mismo `MONGO_URL` para comprobar cero bases.
- Un pin que corra un comando de larga duración se lanza con `bash_background` y se lee el log; nunca
  se sondea con `sleep` dentro de un script de `codemode`.
- Un test que afirma «esta ruta no existe» caduca en cuanto la HU siguiente la crea (pasó dos veces en
  HU-017: `activitiesApi.test.ts` y `activitiesHardening.test.ts`). Escribirlos como sonda del
  contrato actual y con el `S#` que los reemplaza anotado al lado.

## 5. Lo que ahorra tiempo de verdad (medido)

1. **Delegar la exploración** con un pedido de `path:line` devuelve el mapa en ~2k tokens en vez de
   leer 1.500 líneas de slice.
2. **Delegar la escritura de un tramo con el diseño cerrado** (dominio → puerto → adaptador → ruta →
   pines) funciona; lo que se atasca es el `interaction_required`, así que conviene **autorizar de
   entrada** las superficies derivables (fixtures de test, adaptadores de otros slices).
3. **Una sola fuente de spec**: `odd/tasks/<hu>.md`. Los workers leen hasta `## Log` y no hay que
   repetir el criterio en cada handoff.
4. **Rojo primero por archivo** (`node --test tests/<archivo>.test.ts`) es el ciclo más corto; la
   suite completa se corre al cerrar cada tramo y al final, en segundo plano.
5. **La suite crece**: `74a0cae` daba 543/543; al cerrar HU-017 quedó en **589/589**.

## 6. Deuda abierta del propio proyecto (no del arnés)

- `docs/backlog.md` marca hoy sólo las cinco casillas de HU-017; las HU-013 a HU-016 están integradas
  y sus casillas siguen vacías: reconciliarlas es trabajo de una sesión corta y verificable.
- `odd/tasks/hu-015-editar-actividad.md` y `hu-016-eliminar-actividad.md` dicen «Estado: abierta» y
  las dos están en `main`.
- HU-015 quedó sin recibo de aprobación nativa (`review-9341b6c81030ffb1`) por el defecto del plan de
  corrección; se puede conseguir con un linaje nuevo sobre el árbol integrado.
- `docs/estado-del-proyecto.md` sigue con cifras de `62ac691` en §1, §9 y §15: no se recomputaron.
