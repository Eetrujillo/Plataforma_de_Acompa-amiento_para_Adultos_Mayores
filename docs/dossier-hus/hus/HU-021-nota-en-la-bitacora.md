# HU-021 · Registrar una nota en la bitácora

## Resumen

El familiar escribe una nota de lo que pasó con el adulto mayor (cómo durmió, qué comió, un comentario del médico). La nota se guarda en la bitácora, con la fecha del día y quiénes la escribieron.

## Quién la usa

El familiar vinculado (cualquier rol del vínculo, no solo el cuidador principal). La nota la verán los demás familiares y el propio adulto mayor.

## Qué problema resuelve y por qué se decidió

"En el sistema no había ningún lugar donde un familiar escribiera lo que pasó" (`odd/tasks/hu-021-nota-bitacora.md`). La memoria compartida de la familia es parte del cuidado: enterarse de lo que otro familiar ya hizo evita duplicar esfuerzos y sostiene el seguimiento médico (HU-022 lo convierte en avance e historial).

## Cómo está hecho

- **Módulo nuevo**: `logbook` (bitácora), con su propio módulo hexagonal.
- **Ruta**: `POST /api/seniors/:id/logbook`, cuerpo con `{ content }` y opcional `date` (ver `docs/logbook-api.md`).
- **Colección** `logentries` con marcas de tiempo manuales (`timestamps: false`): `createdAt` se escribe una sola vez al crear y ninguna lectura lo reescribe.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Notas de 1 a 1000 caracteres, validado en el servidor | El límite protege la base y la pantalla; el servidor no confía en el cliente para aplicarlo. |
| `createdAt` y `createdBy` los pone el servidor | La autoría y el momento de una nota médica no se piden al cliente: son una sola escritura por pedido, sin replicas posibles. |
| Cualquier rol del vínculo puede escribir | La familia es un equipo; restringir la escritura al cuidador principal desincentivaba el uso. La moderación la resuelven las personas editando borrar si hiciese falta. |
| Campo inesperado en el cuerpo → `400 INVALID_BODY` con el detalle del campo | El contrato es estricto: una nota no puede mentir sobre quién la escribe ni cuándo; el error explica qué campo sobró. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-022** es su lectura (bitácora del día, avance e historial).
- Usa el mismo guard de actor por vínculo que el bloque de actividades y la bitácora.
