# HU-028 · Aviso de desconexión del dispositivo

## Resumen

El teléfono del adulto mayor emite un "latido" (heartbeat) al usar el sistema (enviar ubicación, activar el SOS). Si el servidor deja de recibir ese latido durante un tiempo configurado, el familiar recibe un aviso de desconexión por el canal en tiempo real. Cuando el dispositivo vuelve, el aviso se cancela solo, sin intervención.

## Quién la usa

El familiar (recibe el aviso). El adulto mayor no hace nada: es un aviso automático.

## Qué problema resuelve y por qué se decidió

Diferenciar "sin conexión temporal" de "el teléfono no ha reportado nada en horas": la segunda es la que requiere reacción. "El aviso se basa en el silencio del latido, no en un único evento" (`odd/tasks/hu-028-aviso-desconexion.md`). Un solo paquete perdido no significa nada; el silencio prolongado sí. Se decidió basarlo en el silencio acumulado, no en eventos de red del teléfono, porque el estado real de verdad solo lo conoce el servidor que ve (o deja de ver) el latido.

## Cómo está hecho

- **Módulo nuevo**: `device`, último módulo del backend.
- **El latido no es un endpoint nuevo**: se marca como efecto de las escrituras que ya ocurren naturalmente (enviar ubicación, activar SOS).
- **Configuración**: `DEVICE_SILENCE_ALERT_MINUTES` (45 minutos por defecto; el umbral de silencio que dispara el aviso) y `DEVICE_SILENCE_SCAN_MINUTES` (5 minutos por defecto; con `0` se apaga el barrido).
- **El barrido vive dentro del proceso** del servidor (no en un script aparte): el aviso de desconexión emite canal en tiempo real **dentro del proceso**, y moverlo fuera obligaría a coordinar otro servicio.
- **Evento `device:disconnected`** sobre el mismo canal Socket.IO autenticado de HU-026; notificación por el puerto `PushNotifierPort` (adaptador de consola hoy, notificaciones móviles reales cuando exista el proyecto de nube).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El latido es efecto de las escrituras naturales, no un ping aparte | Cada ping extra es una batería consumida y un punto de fallo; si el teléfono ya envía datos, ESE dato es la prueba de actividad. |
| El token de latido limpia `silenceNotifiedAt` (aviso desaparece solo) | La vuelta de la conexión es también automática: la misma escritura que señala vida cancela el aviso; nadie tiene que cerrar a mano la alerta y nadie confunde "ya volvió" con "sigue el problema". |
| No repetir el aviso en cada ciclo de barrido | El barrido corre cada 5 minutos; repetir el mismo aviso sin cambios sería ruido que termina en el familiar ignorando el canal. Se avisa una vez por episodio de silencio. |
| Barrido dentro del proceso, con la decisión registrada en el documento de la HU | El aviso emite realtime y push DENTRO del proceso; separar en otro servicio era costo de despliegue sin ganancia para este tamaño de proyecto. |
| Umbral por configuración (`DEVICE_SILENCE_ALERT_MINUTES`) | Cada familia y cada rutina tienen una tolerancia distinta; el umbral se ajusta sin tocar código. |

## Estado

Servidor implementado y probado. Notificación push real pendiente del proyecto de nube (como en HU-026).

## Con qué se conecta

- **HU-027** y **HU-024** aportan el latido con sus escrituras naturales.
- **HU-026** aporta el canal autenticado y el patrón de audiencia.
- **HU-012**: al desvincular el dispositivo, cesa el ciclo de latido y aviso (sesión inválida).
