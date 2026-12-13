# HU-025 · Tarjeta de auxilio médico (solo pantalla)

## Resumen

Una vista de la aplicación del adulto mayor que muestra su ficha médica (grupo sanguíneo, condiciones, medicamentos, contacto) legible de un vistazo, pensada para mostrarse a un tercero en una emergencia.

## Quién la usa

El adulto mayor (la muestra) y cualquier persona que la atienda (la lee).

## Qué problema resuelve

En una urgencia real, la información médica útil debe estar disponible **sin credenciales** (una mujer inconsciente no puede "iniciar sesión") y de preferencia **sin conexión** (la urgencia no espera a la red). Se decidió que esta tarjeta sea una vista del dispositivo, alimentada por la ficha.

## Cómo está hecho

- No hay pieza de servidor nueva: la ficha médica ya se sirve por su ruta (`GET /api/seniors/:id/medical`, creada en HU-005/007), y el sistema descargó y guardó la ficha en la aplicación (copia local para consulta sin red).
- **Sin documento de tarea propio**: no hay trabajo de servidor; el detalle de miembro quiénes ven qué campo ya lo resuelve la proyección del servidor (la ficha médica está excluida de la proyección pública del perfil).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Vista de pantalla, no página web pública | La ficha es un dato sensible de salud: no es una URL que se comparta, es una vista del teléfono del titular, la persona la lleva consigo. |
| La proyección pública del perfil no incluye la ficha médica | El dato clínico viaja solo por su ruta protegida; jamás dentro del "perfil público". |
| Copia local (sin conexión) | La urgencia no espera; El precio es que la copia puede estar desactualizada, y se acepta y se documenta. |
| Solo los campos que el titular consintió compartir | Coherente con el modelo de consentimiento de la Ley 1581 del proyecto: el titular decide qué compartir de su ficha. |

## Estado

Cliente móvil pendiente.

## Con qué se conecta

- Lee la ficha médica servida desde **HU-005/HU-007**.
- Complementa el SOS (**HU-024**): la alerta avisa a la familia; la tarjeta informa a quien está atendiendo.
