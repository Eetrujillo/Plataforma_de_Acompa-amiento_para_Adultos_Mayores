# HU-006 · Sesión persistente del familiar (solo pantalla)

## Resumen

El familiar no escribe su contraseña cada vez que abre la aplicación: la sesión permanece activa en su teléfono durante semanas.

## Quién la usa

El familiar, desde su teléfono.

## Qué problema resuelve

Comodidad real de uso: pedir credenciales a cada apertura haría que la aplicación se abandonara. Es la diferencia entre "entrar de vez en cuando" y "usarla todos los días", y este producto solo tiene valor si se usa a diario.

## Cómo está hecho (y qué es del servidor, qué de pantalla)

- **Del servidor** ya existe y está probado: la sesión firmada (JWT) con una duración configurable de 7 días por defecto (`JWT_EXPIRES_IN` en la configuración del backend), junto con la versión de sesión `sv` que permite invalidar todo si hay un cambio de contraseña.
- **De la pantalla** (pendiente, es parte del cliente móvil): guardar el token de forma cifrada en el dispositivo con MMKV, una librería de almacenamiento acelerado, y refrescar la sesión silenciosamente. Verificación pendiente marcada en `docs/estado-del-proyecto.md`.

## Decisiones de diseño y su justificación

- El **adulto mayor nunca pasa por este flujo**: su acceso no depende de una contraseña sino del vínculo de su dispositivo (criterio del backlog de HU-006). Este fue una decisión de accesibilidad deliberada, no una omisión: pedirle una contraseña a la persona que más necesita la aplicación es el error clásico que este producto quiere evitar.
- La duración larga de la sesión (7 días) es deliberada porque el uso real es diario con visitas esporádicas.

## Estado

Servidor listo; persistencia cifrada en el dispositivo pendiente, es trabajo del cliente móvil.

## Con qué se conecta

- **HU-003** (la sesión que persiste).
- **HU-004** (cuando la contraseña cambia, la sesión persistente muere con la versión de sesión).
