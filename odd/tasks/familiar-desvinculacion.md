# familiar-desvinculacion · P9 (HU-012) en el binario familiar

Desvinculación del DISPOSITIVO del adulto mayor, con confirmación explícita y
conservación de historia. Es la pieza que cierra la deuda **D2** de
`odd/tasks/familiar-red-cuidadores.md`: el modal del `DELETE /api/seniors/:id/device`
sobre el contrato congelado de `docs/seniors-api.md`, la especificación de
`docs/pantallas-front.md` § 3 P9 y HU-012 de `docs/backlog-front.md`.

## Specs

De la especificación de pantallas (P9):

- **S1** (RF-9.1, T1 de P9): «sin confirmar el modal no hay DELETE» — la tarjeta
  de confirmación se abre ANTES de cualquier DELETE y da el doble toque:
  «Sí, desvincular el dispositivo» confirma, «No, cancelar» cierra sin rastro
  (pin de seguridad, mutado y detectado — ver Log).
- **S2** (RF-9.2 visual): el aviso de conservación viaja del contrato y no de
  memoria: «las actividades y la bitácora se conservan ... no toca la ficha
  médica ... deja intacta la evidencia de consentimiento de la Ley 1581»
  (`docs/seniors-api.md` § DELETE /:id/device). La tarjeta y el cuerpo de la
  pantalla lo dicen.
- **S3** (RF-9.2/T2 de P9): «después del 204 el estado mostrado es
  pendiente-de-vincular». La respuesta del contrato es `204` sin cuerpo, así
  que el estado del perfil se RELEE del servidor con `GET /api/seniors/:id`
  antes de avisarle al flujo, que regresa y remonta el panel refrescando —
  igual que el alta (S5 de la pieza P8).
- **S4** (RF-9.3/T3 de P9): «el 409 CURRENT_OWNER se muestra con su ruta» —
  el mensaje sube del sobre tal cual (RG-2) y el bloque de la ruta honesta
  OFRECE transferir la etiqueta con el puerto de P8 (`asignarPrincipal`,
  `PUT /:id/primary-caregiver`) antes de reintentar. Sin alternativas no hay
  botón de transferencia que ofrecer (S4 del tramo C: nada que el servidor
  rechazaría garantizado).
- **S5** (RG-4): los cuatro estados del P9, con texto y vacíos accionables por
  listado; la única salida del error vuelve a preguntar al servidor.
- **S6** (RG-6/SN-2): todo control lleva role+label+hint; mínimo táctil 48
  (medido en test, no estimado).
- **S7** (SN-4): la etiqueta de principal se distingue por TEXTO + FORMA
  («Cuidador principal» bold+caja contra «Familiar» sin caja).

De la rama (`familiar-red-cuidadores.md`):

- **S8** (convención): RED→GREEN por criterio con Jest en `mobile`; mutación
  de control con restauración y git status limpio; suite + typecheck + lint
  en verde antes de devolver.
- **S9** (D2): el modal de desvinculación del DISPOSITIVO era la siguiente
  pieza — esta la construye. La desvinculación de un CUIDADOR (persona)
  quedó en P8; ninguna de las dos implica la otra y ninguna borra nada
  (`docs/seniors-api.md` § Desvinculación y reasignación).
- **S10** (R4 decidido): el deep link del senior (P16, el aviso en el
  dispositivo) NO entra acá — es la siguiente pieza.

## Tasks

| # | Tarea | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Puerto + adaptador: `desvincularDispositivo(seniorId)` en `PuertoRed`/`redApi.ts` (DELETE /:id/device, 204 sin cuerpo) con sus errores subiendo tal cual | S1, S9 | `feat` |
| T2 | Gancho `useDesvinculacionDispositivo`: carga del perfil y la red del servidor, el DELETE confirmado, la relectura del 204 y el bloque del 409 con alternativas | S3, S4, S5 | `feat` |
| T3 | Pantalla P9 (`PantallaDesvinculacionDispositivo`): tarjeta de confirmación grande, aviso de conservación, bloque del 409 y los cuatro estados | S1, S2, S4, S5, S6, S7 | `feat` |
| T4 | Anclaje: la vista del P9 vive en `FlujoPanelFamiliar` (Vista `desvincular`), entrada en la tarjeta del panel sólo para perfiles `LINKED` | S3, S9 | `feat` |

## Log

- **L1** — El arnés arrancó con las dos rutas del desvincular en el mismo
  puerto: `desvincularCuidador` (P8) y `desvincularDispositivo` (P9). El
  contrato de `docs/seniors-api.md` es literal: `204 No Content` sin cuerpo
  en ambas, y el reintento sobre un perfil ya desvinculado también es `204`
  sin efectos nuevos. RG-2: los errores (`404 SENIOR_NOT_FOUND` y el `409
  CURRENT_OWNER` de la superficie de cuidados) suben con SU mensaje; RG-3: no
  hay token alguno en este módulo.
- **L2** — T1 quedó hecho: 3 tests nuevos en `redApi.test.ts` (Bearer a la
  ruta, 404 con SU mensaje, sin red con `ErrorSinConexion`). El método viaja
  con su id de perfil y no trae cuerpo.
- **L3** — T2 quedó hecho: 12 tests nuevos (`useDesvinculacionDispositivo.test.tsx`).
  La carga inicial lee `GET /api/seniors/:id` y `GET /:id/caregivers` con el
  Bearer y por `Promise.all`, en el orden de cada listado (S1). El DELETE
  confirmado relee el perfil del servidor (el 204 no trae cuerpo) y avisa a
  la vista con `alDesvinculacionExitosa`; el 409 muestra SU mensaje y deja
  listas las alternativas (los no OWNER); fuera del bloque del 409 no hay
  PUT. Nunca doble DELETE: mientras vuela, el segundo toque queda fuera
  (RF-9.1).
- **L4** — T3 quedó hecho: 14 tests nuevos (`PantallaDesvinculacionDispositivo.test.tsx`).
  El pin de RF-9.1 se encuentra como test de componente: sin confirmar NO va
  el DELETE, confirmado va una sola vez y cancelar no deja rastro. La
  conservación de RF-9.2 sale tal cual del contrato («Las actividades y la
  bitácora se conservan»), en la tarjeta y en el cuerpo de la pantalla. El
  bloque del 409 ofrece la transferencia CONFIRMADA (same mechanic) y el
  reintento; sin alternativas no ofrece nada. RG-6 y SN-2 están medidos, SN-4
  mide el peso del badge de principal contra el de familiar.
- **L5** — T4 quedó hecho: 3 tests nuevos en `FlujoPanelFamiliar.test.tsx`.
  La vista del P9 vive dentro del flujo del panel (nada de Navigator dentro
  de la pantalla); la tarjeta entrante sólo existe para perfiles `LINKED`.
  El T2 de aprobación prueba de punta a punta: emisión → P9 → confirmación →
  DELETE 204 → regreso → recarga del panel → «Pendiente de vincular» en la
  tarjeta (el servidor manda, nada se agrega a mano).
- **L6** — Mutación de control (pin RF-9.1): se eliminó el guard que abre la
  tarjeta y se hizo disparar el DELETE directo en el toque. Observado RED: 2
  tests fallan en `PantallaDesvinculacionDispositivo.test.tsx` («sin confirmar
  el modal NO va el DELETE...» y «la tarjeta nombra la consecuencia...»).
  Restaurado el fichero EXACTO (diff contra la copia previa → idéntico); la
  su suite enfocada volvió a 14/14 y `git status` no quedó con rastro.
- **L7** — Checks finales: `npm --prefix mobile test` = 67 suites / 703 tests
  (32 nuevos) en verde; `npm --prefix mobile run typecheck` = 0 errores;
  `npm --prefix mobile run lint` = 0 problemas. NO se tocó `src/adulto/`,
  `src/compartido/`, `backend/` ni docs de contratos (R3). NO se commiteó.
- **Deuda declarada**: P16 (el aviso senior de la desvinculación detectada)
  sigue pendiente — es la siguiente pieza y entra con la máquina de R4 ya
  decidida (deep link diferido). La APK y la prueba manual de 40 cm del
  teléfono siguen siendo del binario, igual que en P5/P6/P7/P8.
