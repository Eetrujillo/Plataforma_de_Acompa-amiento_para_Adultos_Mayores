# hu-013-actividades-front · Rutina y formulario de actividades — lado CLIENTE del familiar (P17a/P17b/P18)

Continuación del slice `mobile/src/familiar/actividades/` en `chore/scaffold-rn-doble-binario`
(worktree `.worktrees/adulto-mayor`). La sesión del 2026-12-04 se murió con el slice escrito y
sin commitear (dominio + datos + hooks, 73 pruebas, typecheck estricto en verde). Los contratos
congelados son `docs/activities-api.md` (HU-013/HU-014/HU-015/HU-016 + la rutina de HU-018) y
`docs/pantallas-front.md` § P17/P18; el arteboard aprobado es
`design/cuidador-flujo/hu-013-crear-actividad.html`. Skills: ninguna de las obligatorias del
back aplica a la UI del familiar; rigen las reglas RG-1..RG-6 y el tema `familiar/tema`.

## Specs

Los criterios ya murieron en los tests del slice (73 verdes): las pantallas los respetan tal cual.

**S1** — Formulario de creación exacta (P17a · HU-013/HU-014): «una sola vez manda SOLO
{ title, localDateTime }: pared sin zona, sin repeat»; título validado en «PUNTOS DE CÓDIGO: un
emoji no es dos caracteres»; la serie viaja con «EXACTAMENTE uno» de los fines; «WEEKLY manda
días ISO»; ningún envío con regla inválida («la serie no viaja sin fin, ni con los dos»).
**S2** — Errores del contrato tal cual (RG-2): «un 400 del contrato sube con SU mensaje y SU
campo», «el 409 ACTIVITY_EDIT_CLOSED sube con SU mensaje», y «201 con SCHEDULED_IN_PAST es ÉXITO
y el sobre trae el aviso, que NO se esconde»; una actividad nueva nace PENDING_APPROVAL y «el
formulario lo dice, no lo esconde».
**S3** — Sesión y sin conexión (RG-4/S12): «un 401 avisa al navegador y no deja nada»; «sin
conexión no se disfraza de error del contrato».
**S4** — Edición parcial (P17b · HU-015): «un PATCH sin cambios no se envía: mejor bloquear
local que un 400 garantizado»; «manda SÓLO lo que cambió»; la repetición nace «sin cambiar» y
«ONCE elegido manda { repeat: { type: ONCE } } con la MISMA hora de pared»; la pared prefiere
«fecha y hora DE PARED del snapshot de la actividad».
**S5** — Listado del día (P18 · HU-016/HU-018): el pedido va SIN `?date` — «sin `?date`: el hoy
del perfil lo dice el servidor»; el sobre llega tal cual con `date` del sobre; a las tarjetas les
tocan crear (P17a), editar (P17b) y retirar (el retiro es SUAVE; «el reintento es otro `204`
idempotente»; el aviso del retiro es un texto fijo del estado, no del código); el error tiene UNA
salida: reiniciar (RG-4).
**S6** — Pantalla y tema: componentes presentes del tema cuidador (`familiar/tema`), ninguna
importación del binario senior; contraste AA medido con `tema/contraste.ts`; táctiles ≥ 48×48 con
`toque`; close (X) manda de regreso; al regresar el navegador REMONTA el listado y recarga contra
el servidor (el alta del perfil ya lo hace así en S5 de pantallas).
**S7** — Composición: los adaptadores se atan SOLO en `familiar/navegador/composicion.ts`
(`ACTIVIDADES := crearActividades(cliente)`); ninguna pantalla ni test toca axios.

## Tasks

- T3 (S1,S2,S3,S4,S6): pantalla `PantallaFormularioActividad` + pruebas de estructura y estados.
  **Hecha** — commit `130efd4`.
- T4 (S5,S6): pantalla `PantallaActividades` (rutina del día del senior en el panel) + pruebas.
  **Hecha** — commit `3d1f753`.
- T5 (S6,S7): cableado del navegador (`FlujoPanelFamiliar`: vista actividades ⇄ formulario) +
  composición (`ACTIVIDADES`) + pruebas del navegador.
  **Hecha** — commit `1814d95`.
- T6: cierre — `npm test && npm run typecheck`, `eslint` del slice, registro en este doc.
  **Hecha** — 824/824, typecheck y lint en verde (L7).

## Log

- L1: «revisa en que quedamos en la anterior session quedo un proceso pendiente» — el slice de
  actividades estaba escrito y sin commitear en el worktree.
- L2: «si dale» — aprobado continuar el slice.
- L3: se verificó y se arregló el legado de la sesión muerta: el gancho de formulario estaba
  desconectado del adaptador (el cuerpo viajaba como `seniorId`; la edición llamaba a una
  variable inexistente `puertosConcretos`), los tipos estrictos de `exactOptionalPropertyTypes`
  exigían la unión `ReglaDeRepeticionLocal` exacta (fin EXACTAMENTE uno, también en el
  compilador) y un test usaba `Record<string, string>` donde el contrato pide `Actividad`.
  Commits finales del legado: `12b7c50` (dominio), `6542a42` (datos), `e2cba77` (hooks).
- L4: T3 — `PantallaFormularioActividad` (S1-S4): crear/editar con las etiquetas del artboard,
  el error junto a SU campo, el aviso del 201 en pantalla con SU estado por aprobar, sesión
  vencida que no dibuja, mínimo táctil 48 y AA medido. Commit `130efd4` (13 pruebas).
- L5: T4 — `PantallaActividades` (S5): el día del sobre sin `?date`, SU pared por `horaDePared`,
  modal del retiro suave con SU texto, aviso fijo tras el 204, chip por estado y hora de
  cumplimiento. Commit `3d1f753` (10 pruebas).
- L6: T5 — cableado: `alAbrirRutina` en la tarjeta del panel, vista `actividades` con el
  centinela `ACTIVIDAD_VACIA` (crear) o actividad real (editar), `FormularioQueEdita` con la
  firma del adaptador, `ACTIVIDADES` en `composicion.ts` y `FlujoPanelFamiliar` en
  `RaizFamiliar` con la prop nueva. Commit `1814d95` (3 pruebas una de navegador + 9 del flujo).
- L7 (T6, cierre): suite completa 824/824 verde, `tsc --noEmit` limpio (exactOptionalPropertyTypes
  estricto) y `eslint` sin avisos en el slice, el panel y el navegador. Prueba manual con
  dispositivo Android queda como deuda declarada (igual que en los slices anteriores).
