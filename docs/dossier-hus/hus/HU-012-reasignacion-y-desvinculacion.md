# HU-012 · Reasignación y desvinculación

## Resumen

El familiar puede desvincular el dispositivo del adulto mayor o a otro familiar. Desvincular corta el acceso pero **no borra el perfil ni el historial**; para cambiar al cuidador principal primero hay que transferirle el cargo a otra persona.

## Quién la usa

El familiar vinculado, desde el panel.

## Qué problema resuelve y por qué se decidió

El ciclo de vida real: celulares se pierden o se cambian, familiares dejó de participar, aparatos fallan. El principio que guio toda la historia es: "desvincular no borra el perfil ni sus datos históricos" (`odd/tasks/hu-012-reasignacion-desvinculacion.md`). El historial (actividades, bitácora, notas) es memoria de la vida de la persona y no debe destruirse por un cambio de teléfono.

## Cómo está hecho

- **Módulos**: `seniors` y `pairing` (colaboran pero cada uno con su responsabilidad).
- **Rutas**: `DELETE /api/seniors/:id/device` (quita el dispositivo) y `DELETE /api/seniors/:id/caregivers/:caregiverId` (quita a un familiar), ver `docs/seniors-api.md`.
- **Estado de la vinculación** (`linkStatus`) tiene un único escritor (`MongoosePairingSeniorWriter`): las transiciones válidas del estado son reglas del propio documento.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Transición del estado por documento, "sin conteos, sin deshacer y sin transacción" | Cada estado del vínculo (vinculado, pendiente, desvinculado) tiene sus reglas como datos, no como código de módulo que cuente casos. |
| La revocación de vínculo es una escritura condicional | Si dos personas presionan "revocar" al mismo tiempo, la segunda encuentra el estado ya cambiado y no repite efectos. Se pasó de un modelo leer-decidir-escribir (raco en concurrencia) a una escritura condicional segura. |
| `409 CURRENT_OWNER` si se intenta quitar al cuidador principal | La familia siempre queda con una persona responsable; el flujo correcto es transferir el cargo primero (HU-011). |
| Desvincular el dispositivo sube la versión de sesión | La sesión del teléfono desvinculado deja de servir de inmediato, incluso si la app sigue abierta. También detiene el envío de ubicación (HU-027) y el latido (HU-028). |
| La desvinculación no graba su propia evidencia de consentimiento | No se trata de un tratamiento nuevo de datos sino de una revocación; la evidencia legal disponible es la del consentimiento original. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- Invierte los efectos de **HU-009** (canje del QR) y de **HU-011** (invitaciones).
- Detiene eventos dependientes del dispositivo: **HU-027** (ubicación) y **HU-028** (latido).
- Reabre las aprobaciones de **HU-017** solo si se movió el cuidador principal.
