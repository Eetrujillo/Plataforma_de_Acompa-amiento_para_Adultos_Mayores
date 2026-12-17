# Envío de ubicación en segundo plano y refresco del familiar

Servicio en primer plano de tipo `location` para que el adulto mayor siga enviando con la app
en segundo plano o la pantalla apagada, y refresco automático de la pantalla de ubicación del
familiar para que pueda consultar en cualquier momento.

## Specs

- **S1.** «y si necesito hacer envio aunque la apk este en segundo plano? es ubicacion por ende es
  algo que deveria poderse consultar en cualquier momento desde la apk del familiar» — el envío del
  adulto mayor sigue activo con la app en segundo plano o la pantalla apagada, con la cadencia
  adaptativa ya definida (5 min quieto, 2 min en movimiento, umbral 50 m).
- **S2.** Mientras comparte la ubicación, la app del adulto mayor muestra una **notificación
  persistente** («Compartiendo tu ubicación»), que es lo que Android exige para un servicio en
  primer plano de tipo ubicación. Se apaga al revocar el consentimiento o al cortarse el envío.
- **S3.** No se pide `ACCESS_BACKGROUND_LOCATION` si no hace falta: el servicio se arranca con la
  app visible (Android considera la app «en uso» con un servicio de tipo ubicación).
- **S4.** La pantalla de ubicación del familiar se **refresca sola** cada 30 segundos mientras está
  abierta, además del refresco manual que ya tiene.
- **S5.** Sin dependencias nuevas: se usa Notifee, que ya está instalado y ya levanta el servicio en
  primer plano de la guardia del familiar.
- **S6.** Reglas de siempre: pruebas y typecheck en verde, APK recompilados, commit y push a
  `origin/dev-kevin` (autorizado por el humano).

## Tasks

| ID | Specs | Ruta | Estado |
| --- | --- | --- | --- |
| T1 | S1, S2, S3, S5 | worker — `mobile/src/adulto/**` + manifiesto Android | — |
| T2 | S4 | worker — refresco automático en `mobile/src/familiar/ubicacion/**` | — |
| T3 | S6 | inline — verificación, APK, commit y push | — |

## Log

- **L1.** (pedido original, literal) «y si necesito hacer envio aunque la apk este en segundo plano?
  es ubicacion por ende es algo que deveria poderse consultar en cualquier momento desde la apk del
  familiar»
- **L2.** (decisión del humano) se implementa: opción «A · Segundo plano + refresco del familiar».
- **L3.** (evidencia) hoy el temporizador vive en un hook de React: con la app en segundo plano
  Android congela el JS y no hay envíos. `@notifee/react-native` 9.1.8 ya está instalado; el
  manifiesto declara `app.notifee.core.ForegroundService` con `foregroundServiceType="dataSync"` y
  los permisos `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`,
  `ACCESS_FINE_LOCATION` y `ACCESS_COARSE_LOCATION`. Falta `FOREGROUND_SERVICE_LOCATION` y sumar
  `location` al tipo del servicio. Notifee expone `AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION`.
- **L4.** (evidencia) `useUbicacion` del familiar hace una sola carga al montar; el refresco es
  manual (`recargar`).

- **L5.** (evidencia) T1: manifiesto con `FOREGROUND_SERVICE_LOCATION` y el servicio de Notifee como
  `dataSync|location` (sin `ACCESS_BACKGROUND_LOCATION`); adaptador
  `mobile/src/adulto/ubicacion/datos/servicioUbicacion.ts` con canal de baja importancia, permiso de
  notificaciones sólo si falta, notificación persistente «Compartiendo tu ubicación» (id fijo,
  `asForegroundService`, tipo `LOCATION`), `detenerServicioUbicacion` y silencio total ante fallos;
  `useEnvioUbicacion` lo enciende cuando el envío queda `activo` y lo apaga en `sinPermiso`,
  `sinConsentimiento` y al desmontar.
- **L6.** (defecto corregido) el adaptador no registraba la tarea del servicio
  (`notifee.registerForegroundService`): sin una promesa pendiente Notifee resuelve la tarea al
  instante y Android apaga el servicio. Se agregó la tarea perezosa con promesa viva, resuelta al
  detener, y `registerForegroundService` en los mocks de las suites que lo necesitan.
- **L7.** (incidente) el escritor del familiar falló con `getaddrinfo ENOTFOUND api.nan.builders`
  (red del proveedor) DESPUÉS de dejar el trabajo aplicado: `useUbicacion` con
  `INTERVALO_REFRESCO_UBICACION_MS = 30_000`, temporizador inyectable, recarga sin apilar pedidos y
  cancelación al desmontar, con 6 tests nuevos. Verificado por el padre: 3 suites / 33 tests.
