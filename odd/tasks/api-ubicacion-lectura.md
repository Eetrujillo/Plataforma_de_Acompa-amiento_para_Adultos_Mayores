# Lectura de la ubicación para el cuidador (HU-027, lado servidor)

Rama `feat/api-ubicacion-lectura` desde `main` en `34de52c`, aparte de la rama del cliente (R3 de
`docs/backlog-front.md`). Hoy el servidor **guarda** los puntos de seguimiento pero no los devuelve:
`docs/location-api.md` lo declara —*«No hay ruta de lectura de puntos en este contrato: el índice
`{ seniorId: 1, capturedAt: -1 }` es el que sirve la lectura por perfil (la que usará la pantalla
futura)»*— y el cuidador no tiene forma de ver dónde está el adulto mayor. Esta ronda cierra ese hueco.

## Specs

**S1 — El cuidador lee los puntos del día de un perfil.** `GET /api/seniors/:id/location` responde
`200 { date, points }`: el día pedido (`?date=YYYY-MM-DD`, con la MISMA validación `isCalendarDay` y el
MISMO `400 INVALID_DATE` de la bitácora) o el **hoy del perfil** cuando falta —`todayInZone` sobre el
`timezone` del perfil, nunca el reloj del servidor en UTC—, y los puntos de ese día en orden de
`capturedAt` **ascendente**, que es la línea de tiempo.

**S2 — Cada punto sale con los mismos siete campos que la escritura devolvió.** `{ id, seniorId, lat,
lng, accuracy?, capturedAt, recordedAt }`: `accuracy` sólo cuando existe (la clave ausente, nunca
`null`) y `recordedAt` es el instante del servidor, no el del cuerpo. Ni `timezone` ni campos
derivados.

**S3 — Quién lee: las tres relaciones.** `requireSession` + `requireActivityActor` y la autoridad fina
por RELACIÓN (`SeniorActorPort`: `SENIOR_SELF`, `TRUSTED_CAREGIVER`, `CAREGIVER`), **nunca** un guard
de cuidador a secas: el adulto mayor también lee lo suyo con su sesión. Perfil ajeno, inexistente, mal
formado o el de una sesión `SENIOR` que no es la suya es el **mismo `404 SENIOR_NOT_FOUND`** uniforme,
sin `details`.

**S4 — Un día sin puntos no es error.** `200` con `"points": []`. La lectura no escribe nada: no
mueve `recordedAt`, no toca el consentimiento, no purga.

**S5 — El consentimiento no se exige para LEER, y la revocación sí borra.** Leer la ubicación del
propio perfil o de un perfil vinculado no depende de `locationConsent`: el consentimiento gobierna la
CAPTURA. El `DELETE …/location-consent` ya borra los puntos, así que tras revocar la lectura devuelve
lo que quede (nada de ese perfil). No se agrega un `403` nuevo.

**S6 — El índice que ya existe sirve la consulta.** `{ seniorId, capturedAt: -1 }` es el que el slice
declaró para esto; la consulta filtra por el rango del día en la zona del perfil (`dayWindow`, la
misma frontera de la rutina) y ordena ascendente de forma explícita.

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1..S6 | La ruta `GET …/location` en el slice `location` (caso de uso + controlador + repositorio), montada en el router de seniors junto a las otras tres, y `docs/location-api.md` con el contrato nuevo | worker | `feat(location): the caregiver reads the day's points` |

Riesgo: **item 3** de la lista (contrato que otros consumen) — se **agrega** una ruta, no se cambia ni
se quita ninguna de las tres existentes, así que no rompe consumidores; el riesgo es bajo pero la ruta
nueva queda documentada y probada antes de que el cliente la use. Sin migración de datos.

## Log

**L1** — decisión del dueño, verbatim del cuestionario: *«Para que el cuidador VEA dónde está el adulto
mayor falta una ruta de lectura que no existe. ¿La agrego?» → «Agregar lectura al cuidador»*.

**L2** — cambios de requisito de la misma tanda, ya aplicados en la rama del cliente: la cadencia de
envío pasa de 30 a **10 minutos** (decisión del dueño) y el SOS de un teléfono sin vínculo avisa que no
está vinculado en vez de encolar una alerta que no puede salir.
