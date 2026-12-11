# familiar-desvinculacion-detected · P16 (HU-012 lado senior) en el binario adulto

Aviso de DESVINCULACIÓN DETECTADA en el teléfono del adulto mayor. Es la pieza
que la rama `familiar-desvinculacion.md` declaró en su Log como siguiente: el
backend sube `sessionVersion` al desvincular el dispositivo (`DELETE
/api/seniors/:id/device`) y el vínculo vuelve a `PENDING` — el aviso NO llega
por push ni realtime (R4 diferido, sin deep link): se descubre SOLO cuando la
sesión LOCAL deja de valer. Especificación de `docs/pantallas-front.md` § 4 P16
(RF-16.1, RF-16.2) y HU-012 de `docs/backlog-front.md` (pantalla senior).

## Specs

De la especificación de pantallas (P16):

- **S1** (RF-16.1, T1 de P16): «token rechazado ⇒ pantalla de vínculo con
  aviso» — el 401/sv del tablero vivo (el sobre exacto: `401 UNAUTHORIZED`
  «La sesión no es válida») y el `404 SENIOR_NOT_FOUND` de la revalidación de
  la ficha ya en pantalla ATIERRIZAN en P10 con la frase a la vista
  («La sesión no es válida. Pídele a tu familiar un QR nuevo.»). RG-2: el
  aviso sube el MENSAJE DEL SOBRE tal cual; la única adición es la frase de
  QR nuevo, que ya era de producto (la muestra el SOS de P14, S11, con la
  sesión muerta). Los textos no se reinterpretan.
- **S2** (SN-10, RF-16.2, T2 de P16): «el botón SOS es visible en esa
  pantalla» — banda reservada sin scroll y sin menú en P10, con el BotonSos
  REAL del binario (rol + etiqueta + pista, no `aria-hidden`), y en todos
  los estados del vínculo. La cola persistida del SOS sobrevive al corte
  (vive en el almacén del dispositivo, no en la bóveda del vínculo).
- **S3** (sin bucle): la transición es UNA sola — el arranque no remonta el
  tablero; el canje de un QR nuevo es la única vuelta y con su éxito el
  aviso desaparece (la rama `sinVinculo` pierde su frase).
- **S4** (bóveda limpia, mismo corte que el binario familiar): la revocación
  deja el par de sesión SIN VALOR y la limpieza corre por adaptadores del
  binario (`quitarSesion(almacen, secretos, [bovedaFicha])`): token, metadato
  y copia de la ficha médica (bóveda anexa, S4 de P15) mueren en el mismo
  tirón; su fallo se registra y no bloquea la salida (C2 del familiar).
- **S5** (cero credenciales, SN-5): ninguna pantalla de login, correo, clave
  ni token en el senior — la única ruta es el QR.
- **S6** (RG-4/RG-6/SN-1/SN-2/SN-3/SN-9 de las pantallas tocadas): los
  estados previos de P10 y del SOS conservan SU semántica; el aviso nuevo
  viaja escalable, ≥ 20, en tinta de aviso contra superficie (AA medido),
  nunca en el rojo del SOS.

De la rama:

- **S7** (convención): RED→GREEN por criterio con Jest en `mobile`; mutación
  de control con restauración EXACTA y git status limpio; suite + typecheck +
  lint en verde antes de devolver.
- **S8** (alcance): nada de `src/familiar/` ni `src/compartido/` se editó
  (se miraron, no se tocaron). No hay deep link ni realtime (R4 no resuelto).

## Tasks

| # | Tarea | Specs | Ruta |
| --- | --- | --- | --- |
| T1 | Guardia de revocación: `esRevocacionDeVinculo` (predicado exacto por código: `UNAUTHORIZED` + `SENIOR_NOT_FOUND`, jamás `NOT_FOUND`) y `avisoDeRevocacion` que compone el mensaje del sobre con la frase de QR nuevo | S1, S6 | `feat` |
| T2 | Ganchos que notician: `useRutina` y `useFichaMedica` reciben `alRevocar?` y avisan al navegador desde sus catches LOCALES (carga y las dos escrituras de la rutina; revalidación de la ficha) — RG-4 intacto | S1, S6 | `feat` |
| T3 | Pantalla P10 con aviso + banda SOS: `PantallaVinculo` acepta `aviso?` y `botonSos?` (TarjetaAviso en superficie/tinta de aviso, banda reservada decorativa-oculta sin botón), pas que el adaptador de cámara los transporta | S2, S5, S6 | `feat` |
| T4 | Navegador raíz: `alRevocar` único en `RaizAdulto` (transición a `sinVinculo` con la frase + limpieza delegada), SOS sin vínculo vivo en `VinculoVivo` (`USE_SOS_VINCULO`), y `limpiarVinculoMuerto` compuesto en la composición | S3, S4 | `feat` |
| T5 | Registro y arnés: suites focales nuevas y el registro en este archivo | S7 | `chore` |

## Log

- **L1** — RED→GREEN por RF (observado): arnés de 5 suites focales corrió
  ANTES de implementar: 13 tests pintaron roja — los 9 de P16 (PantallaVinculo),
  4 del gancho rutina-ficha, y los 2 del navegador raíz más el guardia de
  limpieza (RaizRevocacion/RaizAtadura). Los 23 pases del mismo arnés eran
  PREEXISTENCIAS (P10, P15, S11 de HU-018 intactas). RED capturado y
  guardado; después (GREEN) las 5 suites cerraron 40/40.
- **L2** — El guardia es UNA función pura (`adulto/desvinculacion/guardia.ts`):
  predicado por `error.codigo` — `UNAUTHORIZED` y `SENIOR_NOT_FOUND` son los
  únicos códigos de vínculo muerto (`docs/seniors-api.md`: guard de sesión
  compara claim `sv` contra `sessionVersion`, y el retorno a `PENDING` hace
  que la lectura responda el mismo `404 SENIOR_NOT_FOUND`). `NOT_FOUND` (404
  del sub-recurso) NO avisa. Los ganchos NO limpian y NO reintentan: la
  limpieza es del navegador raíz — el mismo corte de responsabilidad que el
  binario familiar («un 401 avisa al navegador», S12).
- **L3** — `useRutina` noticia desde los tres catches (carga del día,
  confirmación y deshacer) y `useFichaMedica` desde la revalidación F2 — en
  la rama donde el sobre dice `UNAUTHORIZED`/`SENIOR_NOT_FOUND`; RG-4 de cada
  estado previo quedó EXACTO (los mismos tests exactos que ya existían siguen
  en verde: 25/25 PantallaVinculo, 725/725 de la suite entera).
- **L4** — El SOS sin vínculo (`USE_SOS_VINCULO`) reusa el PUERTO sin sesión
  que ya existía en la composición (extraído a constante, nada duplicado) y
  el mismo `useSos`/almacén: la cola persistida sobrevive al corte y reenvía
  con el token nuevo tras el canje. La banda de P10 replica la convención de
  PantallaRutina (hueco decorativo-oculto sin botón, control anunciado con él).
- **L5** — Mutación de control (pin RF-16.1): se eliminó el aviso al navegador
  en el catch de la CARGA del día en `useRutina`. Observado RED: 1 test
  pinta roja en `useRutinaRevocada.test.tsx` («el 401/sv al pedir la rutina
  dispara UN aviso al navegador», 1/8). Restaurado el fichero EXACTO
  (`cmp` contra la copia previa → idéntico; el rasguño quedó en `/tmp` y se
  borró); la suite enfocada volvió a 8/8 y `git status` no quedó con rastro
  nuevo.
- **L6** — Checks finales: `npm --prefix mobile test` = 70 suites / 725 tests
  (22 nuevos: 4 rutina-ficha + 4 ficha + 3 navegador + 9 P10 + 2 atadura) en
  verde; `npm --prefix mobile run typecheck` = 0 errores; `npm --prefix
  mobile run lint` = 0 problemas. NO se tocó `src/familiar/`, `src/compartido/`,
  `backend/` ni docs de contratos (R3). NO se commiteó.
- **Deuda declarada**: el aviso por push/deep link (R4: backend avisa en el
  acto) sigue diferido — hoy la revocación se ve SOLO al fallar la sesión
  local. La frase compuesta por el guardia repite el literal del QR nuevo que
  ya existía en `vinculo/mensajes.ts` y en `sos/ui/useSos.ts` (dos copias
  previas); unificarlos es una pieza propia si el humano la aprueba. La prueba
  manual de contraste a 40 cm y TalkBack sigue siendo del binario.
