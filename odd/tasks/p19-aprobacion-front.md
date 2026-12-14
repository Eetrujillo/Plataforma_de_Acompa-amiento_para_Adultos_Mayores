# P19 — Aprobar o rechazar una actividad (HU-017, lado cliente)

Ronda sobre `main`. El servidor de HU-017 está cerrado: el contrato del `PUT …/approval` vive en
`docs/activities-api.md` § «Aprobar o rechazar una actividad — HU-017» y la regla del slice en
`.agents/skills/project/activities-hexagonal/SKILL.md`. `docs/pantallas-front.md` §5 deja P19 como la
única pantalla del bloque de actividades sin control: hoy el binario familiar **muestra** el chip «Por
aprobar» (`mobile/src/familiar/actividades/ui/PantallaActividades.tsx:35`) y no ofrece decidir.

## Specs

**S1 — Decidir es un `PUT` de una ocurrencia.** `PUT
/api/seniors/:id/activities/:activityId/approval` con cuerpo `{ "decision": "APPROVED" }` o
`{ "decision": "REJECTED" }`; `200` responde `{ activity }` — el sobre de la creación **sin**
`warnings` y **sin** `occurrences`. El cliente manda `decision` y nada más: cualquier otro campo es
`400 INVALID_BODY` y un valor fuera del enumerado es `400 INVALID_DECISION` con
`details.field: "decision"`.

**S2 — Sólo decide el cuidador de confianza, y el control no se le ofrece a quien no puede.** La ruta
la aceptan el adulto mayor sobre su propio perfil y el familiar con `role: 'OWNER'` del vínculo; un
familiar vinculado que no es el de confianza recibe `403 NOT_TRUSTED_CAREGIVER`. La pantalla del
familiar muestra «Aprobar» y «Rechazar» **sólo** cuando la sesión es la del `OWNER` de ese perfil: no
se dibuja un control que el contrato va a rechazar. Para saberlo, el binario familiar lee la red del
perfil (`GET …/caregivers`, que ya trae `role`) y la cruza con el id de la propia sesión.

**S3 — La decisión es de una ocurrencia, no de la serie.** Aprobar la de mañana no aprueba la de
pasado mañana: después de un `200` la lista se relee **del servidor** y sólo esa ocurrencia cambió de
chip. El cliente no escribe el estado nuevo por su cuenta ni toca las demás filas.

**S4 — Reintentar la misma decisión no es un error.** El `PUT` es idempotente: repetir el mismo signo
responde `200` con el mismo cuerpo y no escribe nada. La UI puede reintentar sin miedo.

**S5 — El signo contrario no se reescribe: `409`.** Una ocurrencia ya decidida no cambia de signo —
`409 ACTIVITY_ALREADY_DECIDED`—; el camino de vuelta es la reasignación del cuidador de confianza, no
un segundo `PUT`. El mensaje que se muestra es **el del sobre** (RG-2), y la salida es releer.

**S6 — Una ocurrencia retirada no se decide: `404`.** `404 ACTIVITY_NOT_FOUND` se muestra con su
mensaje del sobre, igual que el `404 SENIOR_NOT_FOUND` uniforme del perfil ajeno: nunca «sin permiso».

**S7 — Todo lo demás del panel no cambia.** Crear, editar, retirar y leer la rutina siguen abiertos a
cualquier familiar vinculado; el `role` sólo autoriza este acto. Y el estado que nace es
`PENDING_APPROVAL`: la pantalla de creación sigue diciendo «Quedó por aprobar».

**S8 — La accesibilidad es la del binario familiar.** Todo control declara `accessibilityRole`,
`accessibilityLabel` y `accessibilityHint` (RG-6); la acción es un botón, no un gesto oculto; el
estado se ve por texto además de por color (RG-4).

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S3, S4 | `decidir()` en el puerto y el adaptador de actividades + el gancho que relee del servidor tras el `200` | inline | `feat(actividades): the approval decision travels through the port` |
| T2 | S2, S5, S6, S7, S8 | Botones «Aprobar»/«Rechazar» en P18, ofrecidos sólo al `OWNER`, con los mensajes del sobre y los cuatro estados | inline | `feat(actividades): the trusted caregiver decides an occurrence` |

**Fuera de alcance, por decisión ya tomada:** el adulto mayor también decide (`SENIOR_SELF`) sobre su
propio perfil, pero su rutina lee **sólo** `APPROVED`, así que una ocurrencia por aprobar nunca aparece
en P11. El humano decidió —L4— que **el adulto mayor no decide desde el teléfono**: decide el cuidador
de confianza desde el binario familiar, que es exactamente lo que esta ronda entrega. No hay pantalla
senior de aprobación y no se va a construir.

Riesgo declarado: front puro sobre un contrato cerrado. No hay migración, ni contrato nuevo, ni
concurrencia; el riesgo alto no aplica (`Risk: none`), y la verificación es la suite de Jest del
módulo más `npm run typecheck` y `npm run lint`.

## Log

**L4** — decisión del humano, verbatim del cuestionario: *«Sólo desde el familiar — El adulto mayor no
decide desde el teléfono; decide el cuidador de confianza.»* Cierra la superficie senior de aprobación:
no se construye. La ruta del contrato sigue aceptando `SENIOR_SELF` —el servidor no cambia—, pero el
cliente no la ofrece.

**L3** — cierre de la ronda. Evidencia: `npx jest` en `mobile/` → 85 suites, **933 casos en verde**;
`typecheck` y `lint` limpios. Commits: `feat(actividades): the approval decision travels through the
port` (puerto, adaptador, gancho y pantalla) y `feat(actividades): the trusted caregiver decides an
occurrence` (el gating por `OWNER` en el flujo). La propiedad se resolvió cruzando el id de la sesión
con `GET …/caregivers` (`role === 'OWNER'`), sin endpoint ni campo nuevo; una sesión que no se puede
cruzar oculta el control en vez de ofrecer lo que el contrato rechazaría con `403`.

**L1** — pedido del humano, verbatim:

> trabaja en oreden todo lo que este pendiente hay que que terminar pero ten en cuenta cono estamos trabajando

**L2** — decisiones de esta ronda: P19 se limita al binario familiar porque es el único lugar donde la
ocurrencia por aprobar ya se ve; la superficie del senior queda como decisión abierta y se le pregunta
al humano en vez de inventarla. El control se gatea por `role: 'OWNER'` leído de `GET …/caregivers`, no
por un campo nuevo: la etiqueta que HU-005 declaró informativa es la que autoriza este acto.
