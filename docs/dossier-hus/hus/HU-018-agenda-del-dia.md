# HU-018 · Agenda del día y recordatorios

## Resumen

El adulto mayor abre su aplicación y ve la agenda del día: las actividades aprobadas, ordenadas por hora, con la distinción entre pendiente y ya cumplida. Los recordatorios en el teléfono son locales a la aplicación (suenan aunque no haya red).

## Quién la usa

El adulto mayor (pantalla principal de su aplicación). El familiar consulta la misma agenda desde el panel.

## Qué problema resuelve y por qué se decidió

Es la pieza que hace tangible la rutina: sin agenda visible, el resto del sistema solo administra datos. La historia fue "la primera que **no agrega superficie de servidor**" (`odd/tasks/hu-018-agenda-del-dia.md`): la ruta que sirve la agenda ya existía (la de la rutina de HU-017), y lo nuevo verdadero es la experiencia (pantalla, recordatorios locales). Se decidió no inventar una ruta nueva porque habría sido duplicar la existente sin valor.

## Cómo está hecho

- **Del servidor**: nada nuevo; la agenda es la lectura existente del día, con distinción pendiente/cumplida y un día sin actividades que responde `200` con un arreglo vacío (no un error).
- **De la pantalla** (pendiente, parte del cliente móvil): la vista de la agenda y los recordatorios con alarma exacta en teléfonos Android modernos (AAP/Android 12+ requiere permiso de "alarmas exactas"), y un segundo aviso a los 10 minutos programado en el propio dispositivo.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Recordatorios locales, no notificaciones del servidor | Un adulto mayor no siempre tiene buena cobertura; una alarma local suena aun sin red y no depende de la del servidor ni de los servicios de notificación externos. |
| El día vacío es `200` con arreglo vacío | "No hay actividades hoy" es una respuesta correcta, no un error; simplifica la pantalla. |
| "Aprobada" no es "haberse hecho" | La agenda distingue propuesta aprobada de ocurrencia cumplida; la marca de cumplimiento pertenece a la HU-019. Esa separación evita que el panel muestre cumplido lo que solo fue aprobado. |
| Letra grande y elementos táctiles amplios | El estándar de accesibilidad del proyecto exige destino táctiles de al menos 20 puntos; se acordó con la guía de accesibilidad del sistema. |

## Estado

Servidor: nada pendiente (no requiere trabajo). Pantalla y recordatorios: pendientes, son del cliente móvil.

## Con qué se conecta

- Lee la rutina de **HU-017** (solo aprobadas) y las marcas de **HU-019** (pendiente vs. cumplida).
- El segmento "vencida" de la agenda alimenta las omisiones de **HU-020**.
