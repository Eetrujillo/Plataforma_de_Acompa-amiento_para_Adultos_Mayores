# Modo guardia — avisos en segundo plano sin Firebase

Feature: `guardia-segundo-plano` · Rama: `feat/guardia-segundo-plano` · Base: `main` (`368ff65`)

## Specs

Pedido del humano (L1), textual:

- **S1**: «vamos con otra opción que no sea la de Firebase» — cero dependencias de Firebase/FCM.
- **S2**: opción elegida (L2): «Servicio en primer plano con socket» — el familiar activa el **modo
  guardia** y el teléfono mantiene el canal vivo con una **notificación fija** («Acompañamiento en
  guardia»); el **SOS suena al instante** aunque la app esté en segundo plano o la pantalla apagada.
- **S3**: en modo guardia, las notificaciones que llegan por el canal realtime existente se muestran
  como **notificación local** (Notifee, canal de alta importancia):
  - `sos:alert` con `kind: 'activated'` → título y cuerpo con el nombre/aviso de SOS;
  - `sos:alert` con `kind: 'attended'` → no notifica;
  - `device:disconnected` → aviso de que el teléfono del adulto mayor dejó de reportar.
- **S4**: el estado de la guardia se **persiste** (MMKV) y al abrir la app se reanuda si estaba
  activa; al cerrar sesión (logout o revocación) se **apaga**.
- **S5**: el interruptor vive en el **centro de alertas** del binario familiar, con
  accesibilidad (`accessibilityRole`, etiqueta y estado) y sin romper los pines existentes.
- **S6**: permisos Android: `POST_NOTIFICATIONS` (13+), permiso de servicio en primer plano y el
  `foregroundServiceType` que declare Notifee; `registerForegroundService` se registra en
  `mobile/index.familiar.js`.
- **S7**: el binario del adulto mayor no cambia (el adulto mayor envía; el familiar recibe).
- **S8**: sin servidor nuevo: el canal realtime (`sos:alert`, `device:disconnected`) ya existe y la
  audiencia la calcula el servidor. Backend intacto.

## Decisions

- **D1**: Notifee (ya en `mobile/package.json`) cubre el foreground service: `registerForegroundService`
  + `displayNotification` con `android.asForegroundService: true`. No se agrega dependencia nueva.
- **D2**: el aviso se dispara donde el proceso JS vive: la tarea registrada de la guardia se suscribe
  al `PuertoRealtime` (sesión leída en el handshake, nunca persistida) y muestra la notificación.
- **D3**: la lógica de «esto se notifica / esto no» y el texto son **dominio puro y testeado**; el
  adaptador de Notifee queda delgado (no se unit-testea en el runner, igual que
  `adulto/rutina/recordatorios/adaptadorNotifee.ts`).
- **D4**: nada de polling ni WorkManager: el retraso de 15 min y la fragilidad en MIUI fueron
  descartados al elegir esta opción.

## Tasks

- **T1** `mobile/src/familiar/guardia/dominio/`: decisión pura de notificación (entrada: aviso realtime;
  salida: `{titulo, cuerpo} | null`) + tests. **Commit:** junto a T2–T3.
- **T2** `mobile/src/familiar/guardia/datos/`: almacén del estado (MMKV, clave nueva en `CLAVES`) y
  adaptador Notifee del servicio en primer plano (canal de guardia + canal de alertas + registrar y
  detener el servicio). **Commit:** junto a T1/T3.
- **T3** `mobile/src/familiar/guardia/ui/` + cableo: `useGuardia` (interruptor, persistencia,
  suscripción realtime mientras está activa), interruptor en el centro de alertas, `index.familiar.js`
  registra la tarea del servicio, `AndroidManifest` con permisos, y reanudación al arrancar /
  apagado al cerrar sesión. **Commit:** `feat(guardia): foreground service keeps the channel alive`
- **T4** verificación: `npm test` + `npm run typecheck` en mobile; build de los dos APK; verificación
  del manifest (`aapt dump permissions` o grep del manifest fusionado). **Commit:** evidencia.

## Log

- **L1**: «1. Push FCM (proyecto Firebase + token + adaptador real). como asi esto no entiendo que es esta parte»
  (el humano pregunta por la pieza pendiente y se le explica).
- **L2**: «vamos con otraaa opcion que no sea la de firebase» → se ofrecen las alternativas sin FCM y
  elige **servicio en primer plano con socket** (con notificación fija y SOS al instante).
