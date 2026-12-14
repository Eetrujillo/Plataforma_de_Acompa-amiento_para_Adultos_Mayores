# Brecha entre el anteproyecto y lo construido

Fuente: *Especificación Funcional Detallada: Aplicación de Cuidado del Adulto Mayor* (anteproyecto
entregado por el dueño). Según `AGENTS.md`, **el anteproyecto es la fuente de verdad del producto**; el
backlog y la app se corrigen contra él. Esta nota lista lo que falta o difiere, sin implementar nada.

## A. Modelo de roles — la brecha de fondo

El anteproyecto define **tres roles estrictos** y, para el familiar, un principio explícito:

> «**Principio de Responsabilidad Única (Un Familiar por Adulto Mayor):** Cada perfil de Adulto Mayor
> está vinculado exclusivamente a **un único Familiar** (quien crea el perfil). No existen sub-roles de
> familiares observadores ni administradores secundarios.»

Lo construido hace lo contrario:

| Anteproyecto | Construido | Dónde |
| --- | --- | --- |
| **Un** familiar por adulto mayor | **N** familiares con permisos equivalentes (HU-011) | `backend/src/modules/seniors/`, `docs/seniors-api.md` § caregivers |
| El **cuidador** es un rol aparte, con cuenta propia | **No existe**: la «red de cuidadores» del repo es la lista de familiares del perfil | `docs/backlog.md:172`, `mobile/src/familiar/perfiles/` |
| El **cuidador de confianza** es un **interruptor por cuidador** que publica sin aprobación | Es el `OWNER` único de la red familiar, y **nadie publica directo**: toda actividad nace `PENDING_APPROVAL` | `.agents/skills/project/activities-hexagonal/SKILL.md`, `docs/activities-api.md` |

**Consecuencia práctica:** el «Espacio Cuidador» del anteproyecto («Personas a quienes cuido») y toda
la vinculación cuidador↔familiar por QR **no existen**. No hay rol `CUIDADOR` en el dominio.

## B. Flujos que faltan por completo

| # | Anteproyecto | Estado |
| --- | --- | --- |
| B1 | *«Regeneración por pérdida o daño… pulsa «Regenerar código QR»: cierra automáticamente la sesión en el dispositivo anterior y genera un nuevo QR»* | **Falta.** Hoy emitir con el perfil `LINKED` da `409 SENIOR_ALREADY_LINKED` (`GeneratePairingQr.ts:113-115`) y el único camino es desvincular a mano primero. **Decidido por el dueño: permitir emitir sobre vinculado**, cortando el teléfono viejo |
| B2 | **Zonas seguras (geocercas)** + alerta al salir del perímetro | **Cero rastro**: `grep -rli "geocerca\|zona segura\|safe zone"` sobre `docs/`, `backend/src/`, `mobile/src/` → 0 resultados |
| B3 | **Vinculación cuidador ↔ familiar por QR** (QR personal del familiar, «Lista de Cuidadores Vinculados», asignación explícita a un adulto mayor, reasignación con regla de transición) | **Falta entero** |
| B4 | **Avisos al cuidador** además del familiar: «actividad pendiente por aprobar», «actividad no confirmada», SOS, desconexión | Parcial: realtime de SOS y desconexión existen; **el push es un placeholder** (`ConsolePushNotifier`) y el aviso de omisión no tiene emisor (HU-020 lo declara fuera de alcance) |
| B5 | Regla de **transición al reasignar**: las aprobadas siguen, las pendientes del cuidador saliente vuelven al familiar | **Falta** (depende de B3) |

## C. Parámetros que difieren

| # | Anteproyecto | Construido | Nota |
| --- | --- | --- | --- |
| C1 | Omisión a los **20 minutos** (configurable por el familiar) | **30 minutos**, fijo | `activities-hexagonal` §omisión; `docs/backlog.md:255` |
| C2 | Ubicación «cada 15 minutos» en segundo plano | **10 minutos** (decisión del dueño, hoy) | Decisión nueva, no brecha |
| C3 | Desconexión: **45 minutos** (tres ciclos de 15) | Umbral implementado **sin verificar** contra este texto | Revisar `device-hexagonal` y el caso de uso del detector |
| C4 | **Llamar**: dos tarjetas grandes con foto y nombre — **Familiar** y **Cuidador asignado** | Usa el contacto de emergencia de la ficha médica | `mobile/src/adulto/medico/dominio/fichaMedica.ts` |
| C5 | SOS: **3 s sostenidos *o* cuenta regresiva de 5 s con botón «Cancelar»**, y muestra la **ficha médica simultáneamente** | 3 s sostenidos; la ficha es pantalla aparte | `mobile/src/adulto/sos/` |
| C6 | Actividad **crítica vs rutinaria** (prioridad) | No existe el campo | `docs/activities-api.md` |

## D. Lo que el anteproyecto confirma y ya está

- Adulto mayor **sin credenciales**, sesión permanente tras el QR.
- Rutina del día con sólo lo aprobado, botón grande «Ya lo hice».
- Bitácora del cuidador visible para el familiar, con hora del servidor.
- SOS con presión sostenida y ficha médica en pantalla.
- Ubicación periódica y última posición en el mapa del familiar (ruta leída desplegada hoy).
- Actividad creada por un tercero nace **pendiente de aprobación**.

## E. Orden propuesto (a confirmar por el dueño)

1. **B1 — re-vincular sin perder al adulto mayor.** Decidido: emitir el QR sobre un perfil vinculado
   desconecta el teléfono anterior. Es el riesgo más caro: un adulto mayor sin forma de volver a
   vincularse queda fuera del sistema.
2. **A + B3 — el rol Cuidador y su red.** Es la brecha de modelo: sin rol `CUIDADOR`, el «Espacio
   Cuidador», la asignación y la reasignación no se pueden construir.
3. **C1..C6 — parámetros y detalles** contra el anteproyecto.
4. **B2 — zonas seguras.**
