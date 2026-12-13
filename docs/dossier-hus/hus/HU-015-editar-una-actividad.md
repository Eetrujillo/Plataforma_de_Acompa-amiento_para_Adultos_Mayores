# HU-015 · Editar una actividad

## Resumen

El familiar puede corregir una actividad (hora, descripción, repetición). La edición reescribe las ocurrencias **presentes y futuras**, deja el pasado intacto y no altera el estado de ninguna ocurrencia (si ya fue aprobada o confirmada, sigue siéndolo).

## Quién la usa

El familiar vinculado, desde el panel.

## Qué problema resuelve y por qué se decidió

Las rutinas cambian: la caminata pasa de las 8 a las 9, la visita es ahora semanal. Y lo ya vivido no cambia: "un `PATCH` que reescribe las ocurrencias presentes y futuras... deja intacto el pasado y no toca el estado de ninguna ocurrencia" (`odd/tasks/hu-015-editar-actividad.md`). El pasado es una memoria real del cuidado y la bitácora (HU-022) lo explota; reescribirlo sería falsificar la historia.

## Cómo está hecho

- **Ruta**: `PATCH /api/seniors/:id/activities/:activityId` (ver `docs/activities-api.md`).
- **Frontera del "hoy"**: se lee con la zona horaria guardada de la propia ocurrencia; el presente es el día local, no «a partir de ahora mismo».

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El historial pasado no cambia ni un campo | Coherencia con la bitácora: lo vivido es histórico, no editable. |
| La edición se aplica **en el mismo documento** (mismo `id`) | Si la edición reemplazara documentos, la marca de "ya cumplida" de HU-019 se perdería. Mantener el identificador garantiza que una actividad confirmada siga confirmada si su hora se corrige. |
| `409 ACTIVITY_EDIT_CLOSED` cuando no queda nada editable | Toda la serie está en el pasado: la edición no tiene sobre qué trabajar y el error lo dice en lugar de aceptar el cambio en silencio sin efecto. |
| La zona horaria de la ocurrencia no se reescribe al editar | La "copia fotográfica" de la zona es del alta; cambiarla al editar rompería la promesa de estabilidad de la hora del reloj para los días futuros. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- Hereda la serie de **HU-014** y preserva la marca de **HU-019**.
- deja preparado el retiro suave de **HU-016** (misma frontera de día local).
