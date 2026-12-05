# HU-023 · Botón de llamada (solo pantalla)

## Resumen

El adulto mayor tiene siempre a mano un botón grande que abre el teléfono de su su aplicación (o del dispositivo) con el número de su contacto de emergencia ya marcado.

## Quién la usa

El adulto mayor, desde la pantalla principal de su aplicación.

## Qué problema resuelve

La emergencia más común no es digital: es llamar. La persona mayor no navega menús ni recuerda números; el botón permanente y grande reduce la llamada a dos toques.

## Cómo está hecho

- No hay **ninguna pieza de servidor ni modelo nuevo**: el contacto de emergencia ya vive en el perfil del adulto mayor (se carga con el perfil, HU-007), y abrir el marcador del teléfono también es función del sistema operativo.
- Es cronológicamente la historia más simple del bloque de seguridad: botón permanente (48 unidades mínimas de área táctil, más grande que el estándar habitual por accesibilidad), solo pantalla, sin permisos extra.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Sin pieza de servidor | No hay nada que un servidor pueda ofrecer: llamar es del teléfono. Añadir una API sería infraestructura sin propósito. |
| No mostrar el botón si no hay contacto registrado | Un botón que no funciona es una trampa cruel para una persona mayor; si el perfil no tiene contacto, el botón no se pinta (regla de la pantalla, `docs/backlog.md`). |
| Sin permisos extra del teléfono | Abrir el marcador con el número es una acción pública de la plataforma; no se pide al usuario conceder nada. |

## Estado

Cliente móvil pendiente. **Sin documento de tarea propio** en el repositorio (no hay trabajo de servidor); se documenta para completar el mapa.

## Con qué se conecta

- Lee el contacto de emergencia del perfil (HU-007).
- Complementa, no reemplaza, la alerta SOS (**HU-024**): llamar es para la emergencia humana; la alerta SOS es para que la familia se entere aunque el adulto mayor no pueda hablar.
