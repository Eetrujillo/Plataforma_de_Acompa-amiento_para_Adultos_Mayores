# HU-029/HU-030 — Offline: cola de confirmaciones y del SOS

Feature: `hu-029-030-offline` · Rama: `feat/offline-cola-confirmaciones` · Corte: `origin/main` `d204412`

## Specs

Del criterio de aceptación de `docs/backlog.md` (líneas 286–302), citado textual:

- **S1** (HU-029): «Guarda los eventos de marcado en una cola local si el dispositivo no tiene red.»
- **S2** (HU-029): «Sincroniza automáticamente los eventos pendientes al reconectarse.»
- **S3** (HU-029): «Transmite al servidor la hora real en que se tocó el botón, no la de sincronización.»
- **S4** (HU-029): «La agenda abre con la última rutina guardada localmente, con señal o sin ella.»
- **S5** (HU-030): «Muestra "Sin conexión. Reintentando..." si falla el envío inicial.»
- **S6** (HU-030): «Reintenta cada 15 segundos hasta tener respuesta del servidor.»
- **S7** (HU-030): «Preserva la hora de activación original en el payload enviado.»
- **S8** (HU-030): «Una alerta encolada nunca se descarta por reintentos agotados: se entrega al recuperar red.»

Spec adicional derivada de la decisión del humano (L5):

- **S9**: el `PUT /api/seniors/:id/activities/:activityId/completion` acepta un cuerpo opcional
  `{ "completedAt": "<instante>" }`; sin campo, el cuerpo vacío `{}` sigue siendo válido y el
  servidor sella su reloj (retrocompatible). Con campo, el instante viaja y el servidor lo valida con
  las reglas declaradas del SOS (ISO-8601 con zona, no más de 60 s en el futuro, no más de 24 h en el
  pasado, un solo código de error, sin escribir nada ante un rechazo).

## Estado real del código (medido, no heredado de los .md)

- **S4 y HU-030 ya están implementadas** en `main`: `mobile/src/adulto/rutina/datos/almacenRutina.ts`
  (SN-13: abre del almacén y revalida), `mobile/src/adulto/sos/datos/colaSos.ts` y
  `mobile/src/adulto/sos/ui/useSos.ts` (P14: cola persistida antes de la red, reintento 15 s fijo,
  instante original preservado, nada se descarta ni con 401, frase «Sin conexión. Reintentando…»).
  Lo que queda de HU-030 es la política en pantalla de una alerta encolada fuera de la ventana del
  contrato (hoy: no se despacha, frase `FRASE_COLA_VIEJA`, se queda pendiente).
- **Hace falta:** la cola de confirmaciones de HU-029 (S1–S3) y la extensión de contrato (S9). Hoy
  `useRutina.confirmar` sin red revierte la marca optimista y el evento se pierde.
- Contrato vigente (`docs/activities-api.md` §«La marca la pone el servidor»): el cuerpo de `PUT`
  está vacío y `completedAt` viajando es `400 INVALID_BODY`. S9 lo cambia por decisión del humano.

## Decisions

1. Almacenamiento local: **MMKV** (ya está en producción); NO SQLite. La skill
   `mobile-storage-sqlite-powersync` que nombra el backlog queda descartada para esta pieza.
2. S3 se resuelve **extendiendo el contrato** del servidor (S9), no desviándolo.
3. Detección de reconexión: sin dependencia nueva — reintento periódico (patrón del SOS, 15 s) +
   reintento al volver al primer plano (`AppState` de RN). No se agrega `NetInfo`.
4. (Para el trabajo futuro del panel del cuidador, registrado acá por el humano: el cuidador
   asignado ve en solo lectura y puede solicitar agregar actividades, que quedan pendientes de
   aprobación del familiar.)

## Tasks

- **T1** (S9) `backend`: validar el instante opcional en el PUT de completion — application (regla,
  reuso del patrón de `sos`), infraestructura, tests contra Mongo. Requiere leer las skills
  `activities-hexagonal` y `sos-hexagonal` antes de tocar código. **Commit:** `feat(activities): accept an optional completedAt instant on completion PUT`
- **T2** (S9) `docs/activities-api.md`: actualizar la sección «La marca la pone el servidor» con la
  segunda excepción declarada (patrón del §9 del sos-api). **Commit:** junto a T1.
- **T3** (S1) `mobile/src/adulto/rutina/datos/`: `colaConfirmaciones.ts` sobre `Almacen` (MMKV):
  evento con `{activityId, completedAt}` capturado al toque, persistir ANTES de la red, retirar sólo
  por respuesta del contrato. Tests al lado. **Commit:** `feat(rutina): queue confirmations offline`
- **T4** (S1–S3) `mobile/src/adulto/rutina/ui/useRutina.ts`: en ErrorSinConexion la marca optimista
  queda y el evento entra en cola; reenvío periódico + al volver al primer plano; el reenvío manda
  `{completedAt}` del toque (S3); la respuesta del contrato retira la marca y entra la verdad del
  servidor. Tests de hook. **Commit:** junto a T3.
- **T5** (S8) `mobile/src/adulto/sos/ui/useSos.ts`: resolver la política de la alerta fuera de
  ventana en pantalla (queda pendiente, jamás descartada, con su frase; si el contrato la aceptara de
  nuevo, se entrega). Tests. **Commit:** `feat(sos): keep out-of-window queued alert pending`
- **T6** (S1–S8) verificación: `npm test` y `npm run typecheck` en backend y mobile en verde,
  criterios S1–S9 verificados uno por uno. **Commit:** `test(offline): pin HU-029/HU-030 criteria`

### Evidencia de T6 (13/12/2026, rama `feat/offline-cola-confirmaciones`)

- Backend con Mongo real (`chk-hu029`, `directConnection=true`): **910/910, 0 fail**;
  typecheck limpio.
- Mobile: **1005/1005** (88 suites); typecheck limpio.
- Commits: `51f404b` (T1+T2 servidor+contrato), `9ea1d43` (T3 cola+adaptador), `fcb7265` (T4 hook),
  `c73d133` (T5 pin S8), `62e20c5` (cherry-pick del fix de teardowns).
- Criterios verificados: S1 cola antes de la red (colaConfirmaciones.test + useRutina «encola ANTES
  de agendar»), S2 sincroniza al reconectar (reintento 15 s + arranque + primer plano, 3 tests),
  S3 hora real del toque (reenvío manda `(id, toque)`; línea sin `completedAt`), S4 agenda abre de la
  copia (preexistente, SN-13), S5 frase «Sin conexión. Reintentando…» (preexistente, P14), S6
  reintento 15 s (pin con programador inyectado), S7 instante original preservado (preexistente y
  re-pinado), S8 jamás se descarta (pin + 3 tests fuera de ventana), S9 contrato extendido con
  `INVALID_COMPLETED_AT` (18 dominio + 22 API + 10 Mongo).

## Log

- **L1** (pedido original, textual): «hya unas anotaciones de cosas que quedaron pendientes miralas y antes de inicar me contextualizas de que vas a realizar»
- **L2**: el humano eligió arrancar por HU-029/HU-030 (offline) sobre las otras piezas pendientes.
- **L3**: para el panel del cuidador (otra pieza): cuidador asignado = lectura + solicitar actividades.
- **L4**: almacenamiento local = MMKV (decisión del humano, contra la sugerencia de skill del backlog).
- **L5**: S3 se resuelve extendiendo el contrato del servidor (decisión del humano). El cuerpo del
  PUT acepta `completedAt` opcional con las reglas de instante del SOS.
