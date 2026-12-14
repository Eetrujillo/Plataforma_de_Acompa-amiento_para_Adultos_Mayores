# Ver dónde está el adulto mayor, desde el binario del familiar (HU-027)

Ronda sobre `feat/bitacora-front`. La ruta `GET /api/seniors/:id/location` ya existe en
`feat/api-ubicacion-lectura` (spec `odd/tasks/api-ubicacion-lectura.md`, contrato en
`docs/location-api.md`): devuelve `{ date, points }` del día, ascendente, con los siete campos del
punto. Esta ronda es la pantalla que faltaba para que el cuidador lo vea. Gobierna
`docs/pantallas-front.md` §1 (RG-1..RG-6) y el mapa ya escrito (`mobile/src/familiar/sos/ui/MapaDeAlerta.tsx`).

## Specs

**S1 — El cuidador ve la última posición conocida del día.** La pantalla lee `GET …/location` del
perfil elegido y muestra, sobre el mapa, el **último** punto del día —el de `capturedAt` mayor—, con su
hora formateada en la zona del perfil (RG-5) y cuántos puntos hay ese día. El orden lo decide el
servidor; la pantalla no reordena ni recalcula.

**S2 — Un día sin puntos no es un error.** `{ points: [] }` se muestra como estado vacío con texto
accionable («Todavía no hay ubicaciones de este día»), no como fallo, y sin mapa.

**S3 — Se puede mirar otro día.** Los mismos dos controles de la bitácora (día anterior / día
siguiente) anclados al `date` que devolvió el servidor: el cliente no calcula el hoy del perfil.

**S4 — Los cuatro estados y la accesibilidad del binario familiar.** Carga con texto, vacío, error con
UNA salida y éxito (RG-4); todo control con `accessibilityRole`, `accessibilityLabel` y
`accessibilityHint` (RG-6); el mensaje del error es el del sobre (RG-2), incluido el `404` uniforme como
«no encontrado», nunca «sin permiso».

**S5 — El mapa se comparte, no se duplica.** El componente del mapa pasa a una pieza del binario
familiar reutilizable por el centro de alertas y por esta pantalla: no dos copias del mismo `MapView`.
Las teselas siguen siendo OSM y la clave sigue sin entrar al JavaScript.

**S6 — Se llega desde la tarjeta del perfil** con un botón rotulado («Ubicación»), y la pantalla vuelve
al panel sin perder la lista.

## Tasks

| ID | Specs | Tarea | Ruta | Commit |
| --- | --- | --- | --- | --- |
| T1 | S5 | Extraer el mapa a una pieza compartida del binario familiar y hacer que el centro de alertas la use | worker | `refactor(sos): the map becomes one shared piece of the caregiver app` |
| T2 | S1..S4, S6 | Slice `mobile/src/familiar/ubicacion/` (puerto + gancho + pantalla) y la entrada desde la tarjeta del perfil | worker | `feat(ubicacion): the caregiver sees where the adult is` |

Riesgo: front puro sobre un contrato ya probado en el servidor (`Risk: none`). La verificación es la
suite de Jest del módulo más `typecheck` y `lint`; la prueba en dispositivo queda declarada.

## Log

**L1** — decisión del dueño, verbatim: *«Para que el cuidador VEA dónde está el adulto mayor falta una
ruta de lectura que no existe. ¿La agrego?» → «Agregar lectura al cuidador»*.
