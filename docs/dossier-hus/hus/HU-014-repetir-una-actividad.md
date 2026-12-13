# HU-014 · Repetir una actividad

## Resumen

Al crear una actividad, el familiar puede marcar que se repite diariamente, en días de la semana elegidos, o cada cierto número de días. Una sola creación genera la serie con un tope, no ocurrencias infinitas.

## Quién la usa

El familiar, al programar la rutina.

## Qué problema resuelve y por qué se decidió

Una rutina de cuidado es por naturaleza repetitiva (medicamentos, caminatas, comidas). Crear la misma actividad día a día a mano es inviable. El tope sobre las repeticiones fue una decisión deliberada del producto: "no se generan ocurrencias indefinidas" (`odd/tasks/hu-014-repetir-actividad.md`, criterio del backlog). Generar el infinito no es posible y lo «casi infinito» (cinco años de documentos) degrada la base de datos; el tope obliga a que la rutina se revise periódicamente, lo cual además es sano para un plan de cuidado real.

## Cómo está hecho

- **Módulo**: `activities`.
- **Petición**: el campo `repeat` en la misma creación de HU-013.
- **Persistencia**: cada ocurrencia es un documento propio con un identificador de serie (`seriesId`) y la regla de repetición persistida; hay índice por serie.
- **Expansión en la lectura**: la agenda pide un rango y responde con las ocurrencias ya generadas; no se inventan actividades "fantasma" al leer.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Tres modos de repetición y su tope son constantes del dominio | El conjunto de modos admitidos es una regla de negocio, no texto de configuración: un modo erróneo se rechaza con un error claro, no se interpreta "de buena fe". |
| La hora del reloj se conserva y el instante se re-resuelve por día | Nunca se calcula "la anterior más 24 horas", porque un cambio de horario desalinearía la rutina: la segunda pastilla saldría a las 7 o a las 9 según el día. |
| Un día que cae en el hueco del cambio de horario se registra con `OCCURRENCE_SKIPPED` | El sistema confiesa el salto en vez de callarlo y desalinear la serie. |
| Inserción en bloque (una escritura con todas las ocurrencias del tope) | Una escritura menos atomizada que las transacciones, documentada en el puerto como decisión consciente del modo de fallo. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-013** (la creación base, de la que extiende).
- La agenda y la aprobación (**HU-017/HU-018**).
- Las alertas por omisión (**HU-020**) miden las ocurrencias de la serie.
