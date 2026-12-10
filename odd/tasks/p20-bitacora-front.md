# P20 — Bitácora en los dos binarios (HU-021 + HU-022, lado cliente)

Ronda sobre `main` en `34de52c`. El servidor de la bitácora está cerrado (HU-021 escritura, HU-022
lectura y avance) y el contrato es `docs/logbook-api.md`; esta ronda construye la pantalla **P20** de
`docs/pantallas-front.md` §5, que estaba 🔴 sólo porque el backend no existía. Gobierna
`.agents/skills/project/bitacora-hexagonal/SKILL.md` (contrato que el front consume) y, en el tramo del
adulto mayor, `.agents/skills/project/senior-ui-wcag/SKILL.md` (§2 de `pantallas-front.md`,
SN-1..SN-14). Referencia de patrón del proyecto: el slice `mobile/src/familiar/actividades/`
(`datos/puerto*.ts` + `datos/*Api.ts` + `ui/use*.ts` + `ui/Pantalla*.tsx` + `__tests__/`).

## Specs

**S1 — El familiar escribe la nota con el texto que él escribe.** `POST
/api/seniors/:id/logbook` con cuerpo `{ "content": "<texto>" }` y `date` opcional. `201` responde
`{ note: { id, seniorId, date, content, createdBy, createdAt } }`. El cliente **no** manda
`createdAt`, `createdBy`, `seniorId` ni `id`: el contrato los rechaza con `400 INVALID_BODY`.

**S2 — El contenido se juzga igual que en el servidor, y el servidor sigue decidiendo.** El cliente
no deja enviar un contenido que quede vacío al recortar y colapsar espacios, ni que pase de **1000**
puntos de código; ese caso se muestra con el texto del contrato sin salir a la red. Un `400
INVALID_NOTE` que llegue igual se muestra con **el mensaje del cuerpo**, nunca con un texto inventado
(RG-2). El contenido se manda tal cual lo escribió el familiar: el cliente no lo normaliza antes de
enviarlo (el servidor guarda lo normalizado y eso es lo que vuelve).

**S3 — La fecha es la del día del perfil, y se puede elegir otro día.** Sin `date` el servidor usa el
**hoy del perfil**; la pantalla no calcula el hoy con el reloj del teléfono ni con la zona del
dispositivo. Si el familiar elige otro día, viaja como `YYYY-MM-DD` y es exactamente el que vuelve en
el sobre. Una `date` inválida es `400 INVALID_DATE` y se muestra su mensaje.

**S4 — Las notas del día se leen y se muestran en el orden del servidor.** `GET
/api/seniors/:id/logbook?date=` responde `{ date, notes }`; la lista se pinta en el orden recibido
(`createdAt` ascendente) y **no se reordena en el cliente**. La hora que se muestra es la de
`createdAt` del servidor, formateada en la zona del perfil (RG-5), no recalculada.

**S5 — Un día sin notas no es error.** `200` con `"notes": []` se muestra como estado vacío con
texto accionable (RG-4), no como fallo. Las cuatro estados de RG-4 (carga con texto, vacío, error con
una sola acción de salida, éxito) existen y se prueban en la pantalla.

**S6 — Escribir agrega, no reemplaza.** Dos envíos del mismo texto son dos notas: después de un `201`
la pantalla muestra la nota nueva dentro de la lista del día y el compositor queda vacío. No hay
edición ni retiro de notas en la UI (el contrato no los tiene).

**S7 — Cualquier familiar vinculado ve y escribe; el adulto mayor sólo lee.** La lista del día y el
avance los leen las **tres** relaciones (`SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`); el
compositor sólo aparece para una sesión `CAREGIVER` (el `POST` de una sesión `SENIOR` es `403
FORBIDDEN`, y la UI no ofrece lo que el contrato prohíbe). Un `404 SENIOR_NOT_FOUND` se muestra como
"no encontrado", nunca como "sin permiso" (RG-2).

**S8 — El avance son las cuatro cifras del servidor, en los tres alcances.** `GET
/api/seniors/:id/progress?period=day|week|month&date=` responde `{ period, from, to, summary: { total,
completed, expired, pending } }`. El cliente **no** recalcula ninguna cifra ni pide otro rango: el
rango es el `from`/`to` que vuelve. Los tres alcances se piden con `period` del enumerado cerrado; un
`400 INVALID_PERIOD` se muestra con su mensaje. Con `total === 0` se muestran las cuatro cifras en
cero, no un error (RG-4).

**S9 — El adulto mayor lee su bitácora, con el muro del binario senior.** Pantalla propia del
binario adulto: texto ≥ 20pt (títulos ≥ 28pt), `allowFontScaling` intacto, sin gestos ocultos, sin
scroll horizontal, texto ≥ 4,5:1, y los mensajes dicen qué hacer (SN-1..SN-14 de
`docs/pantallas-front.md` §2). Muestra las notas del día en el orden del servidor y la hora del
servidor; un día sin notas dice, en texto accionable, que no hay notas. **Cero credenciales**: la
pantalla no pide nada (SN-5). El SOS sigue visible (SN-10).

**S10 — Nada de la bitácora se guarda en claro fuera de la bóveda.** Las notas no se persisten en
MMKV plano ni en AsyncStorage, no se loguean y no salen en captura (RG-3). El JWT sigue viviendo sólo
en el Keystore.

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S3, S4, S5, S6, S7 | Slice `mobile/src/familiar/bitacora/` (datos + dominio + ui): leer las notas del día y escribir una nota nueva, con los cuatro estados de RG-4 y la fecha del perfil | inline | `feat(bitacora): the family reads and writes the day's logbook` || T2 | S8 | Tarjeta de avance (`day`/`week`/`month`) con las cifras del servidor, en el panel del familiar | inline | `feat(bitacora): the progress card shows the server's four figures` |
| T3 | S9, S10 | Pantalla de la bitácora del día en el binario del adulto mayor (muro SN) y su entrada de navegación | inline | `feat(bitacora): the senior reads his own logbook of the day` |

Riesgo declarado: los tres tramos son **front puro sobre un contrato cerrado**; no tocan
`backend/`, ni `docker-compose.yml`, ni el modelo de datos (R3 de `docs/backlog-front.md`). No hay
elemento de riesgo alto: no hay migración, no hay contrato nuevo consumido por otros, no hay
concurrencia y las pruebas de componente cubren cada criterio. `Risk: none`.

Cortes de revisión: `a7fee97` el puerto compartido (447 líneas), `a211ebe` la pantalla del familiar
(870 líneas — sobre el presupuesto de ~400 porque lleva sus dos suites), `1cc30ae` el cableado del
navegador (138 líneas). El tramo de 870 se entrega con sus pruebas y se revisa solo: la forma de
entrega (PR encadenada) se decide al publicar.

Pruebas: Jest + `@testing-library/react-native`, colocadas en `__tests__/` junto al módulo, más
`npm run typecheck` y `npm run lint` en `mobile/`. La prueba manual en dispositivo (teléfono en mano,
40 cm, 100 % y 200 %) queda como deuda declarada del tramo T3, igual que en los tramos senior
anteriores.

**Evidencia de cierre:** `npx jest` en `mobile/` → 85 suites, **917 casos en verde**; `typecheck` y
`lint` limpios. Deuda manual declarada del T3 (no medida, no se afirma): legibilidad a 40 cm, escalado
de fuente al 100 % y 200 %, recorrido por TalkBack y medidor de contraste en dispositivo.

## Log

**L1** — pedido del humano, verbatim:

> trabaja en oreden todo lo que este pendiente hay que que terminar pero ten en cuenta cono estamos trabajando

**L2** — decisiones de esta ronda: la bitácora del familiar y la del adulto mayor van en **dos
pantallas distintas** y no en una compartida, porque `docs/pantallas-front.md` regla anti-bloating
pide un change de una pantalla y el binario senior no comparte UI (AGENTS.md). Se respeta el orden de
la cola de pendientes: P20 (esta ronda) → P19 → P22 → P23 → P24 → P21 → P25 → R4 → deuda de backend,
porque P22/P23/P24/P21 dependen de la misma pieza de realtime y no se puede empezar por ellas.
