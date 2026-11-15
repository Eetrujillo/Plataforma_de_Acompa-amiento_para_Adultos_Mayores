# Propuesta de reestructuración del backlog de Jira

**Estado:** propuesta pendiente de aprobación. No se ha tocado Jira.
**Fuente de verdad del alcance:** `contexto/situacion_actual.md` (contenido base real del proyecto).
**Fuente de formato:** `contexto/pre_aprobada.md` (requisitos numerados y verificables, alcance con exclusiones justificadas, trazabilidad módulo↔requisito).
**Numeración canónica:** la secuencia local `HU-01`… del repositorio manda; Jira se renumera contra ella.
**Export analizado:** `contexto/jira_hu_export.json` (56 ítems: 5 épicas, 34 HU, 16 TEC, 1 subtarea).

## 1. Fundamentos

1. `situacion_actual.md` define el modelo aceptado: **la familia es la única con cuenta** (web); el adulto mayor usa la app vinculada **sin credenciales**; el rol administrador está **explícitamente fuera de alcance**; no existen módulos separados de dosificación, citas o alertas informativas: todo es **actividad con categoría** (medicina, comida, ejercicio, cita); la ubicación se captura **solo al pedir ayuda**; el consentimiento registra fecha, hora y versión; el recordatorio local se repite a los diez minutos; texto mínimo de veinte puntos y áreas táctiles de 48 unidades.
2. `pre_aprobada.md` es de **otro proyecto** (gestión académica). Su aporte es de forma, no de contenido: requisitos numerados y verificables, exclusiones de alcance justificadas una por una, y trazabilidad módulo↔función. La redacción de las HU nuevas adopta esa disciplina (criterios observables, dependencias explícitas, reglas de negocio con valores).
3. Las HU de Jira fueron generadas con IA sin contexto correcto (decisión del equipo): por eso este análisis verifica cada una contra la fuente antes de conservarla.

## 2. Principios de la reestructuración (decididos)

- **Roles:** se conservan los roles actuales; no se crean roles nuevos salvo necesidad estricta. Las responsabilidades se reparten entre ellos.
- **Ubicación periódica:** HU-031 a HU-034 van a un epic de trabajo futuro, fuera del backlog activo (contradicen la política de ubicación de la fuente).
- **Numeración:** la secuencia local manda; el conjunto reestructurado la extiende en orden de dependencia.

## 3. Modelo de roles con reparto de responsabilidades

| Rol actual | Destino en el modelo fundamentado | Responsabilidades y privilegios |
| --- | --- | --- |
| `familiar` | **Conservado, se convierte en el rol principal** | Único con cuenta. Administra perfil, actividades, vínculos, panel, alertas y desvinculación. Absorbe la administración que hoy reparten `familiar` y `cuidador` en web. |
| `cuidador` | **Conservado sin cuenta propia** | Persona que opera presencialmente la app del adulto mayor (vinculación asistida, ayuda al marcado). Actúa sobre la app vinculada, no sobre la web. Ya no requiere registro propio. |
| `adulto_mayor` | **Conservado, sin credenciales** | Usuario final de la app vinculada: ve su agenda, recibe recordatorios, marca cumplidos, pide ayuda. Nunca escribe correo ni contraseña. |
| `administrador` | **Fuera del alcance funcional (fuente, l.117); conservado solo como cuenta de demostración** | La vista global pasa a ser privilegio exclusivo de la cuenta demo de evaluación; no forma parte de la funcionalidad entregable ni del anteproyecto. |

Ningún rol nuevo. Esta es la única decisión que contradice la fuente (la fuente elimina el administrador; la app ya lo implementa): se propone degradarlo a cuenta de demostración en lugar de eliminarlo, para no tirar trabajo aceptado.

## 4. Veredicto por ítem de Jira

### 4.1 Historias (34)

| Jira | Veredicto | Destino canónico y fundamento |
| --- | --- | --- |
| HU-001 Registrarme como familiar | **Bien — reescribe la local HU-03** | El registro pasa a ser solo familiar (fuente: único con cuenta). Contenido Jira aprobado: validaciones, mensaje único por correo, política de privacidad, conservación del formulario sin red. |
| HU-002 Confirmar mi correo | **Bien — nueva** | La fuente no la tenía pero no la contradice; cierra el hueco de seguridad del registro. Enlace de 24 h, límite de reenvío. |
| HU-003 Iniciar sesión | **Bien — reescribe la local HU-04** | Agrega bloqueo por intentos y conservación del formulario; «solo veo mi adulto vinculado» coincide con el modelo. |
| HU-004 Recuperar mi contraseña | **Bien — nueva** | Mensaje único, enlace de un solo uso de 60 min, cierre de sesiones al cambiar clave. |
| HU-005 Crear el perfil de mi adulto mayor | **Bien — nueva** | Crea la entidad perfil (fuente: entidades cuenta/perfil). Deja abiertas dos decisiones pendientes (uso del PIN, cuántos adultos por familiar). |
| HU-006 Generar un código de vinculación | **Bien — reescribe la local HU-19** | Código aleatorio de un solo uso con vencimiento de 24 h (TEC-03); más seguro que el QR derivado del correo. Coincide con la fuente (vigencia 24 h). |
| HU-007 Vincular mi app con el código | **Bien — reescribe la local HU-20** | El adulto escribe o escanea; límite de intentos; sin cuenta propia. La dirección del flujo (código del familiar → app del adulto) coincide con la fuente. |
| HU-008 Aceptar o rechazar el consentimiento | **Bien — reescribe la local HU-08** | Idéntico a la fuente (fecha, hora, versión; rechazo sin almacenar; reaceptación si cambia el texto). TEC-16 lo materializa. |
| HU-009 Mantener mi sesión abierta en la app | **Bien — nueva** | Materializa «elimina las credenciales para la persona mayor» (fuente, accesibilidad). |
| HU-010 Desvincular a mi adulto mayor | **Bien — nueva** | Coincide con la fuente (desvinculación incluida en vinculación). Deja pendiente el destino del historial. |
| HU-011 Cerrar sesión con mi PIN | **Decisión pendiente — propuesta: descartar** | La propia HU dice «si no se confirma, se elimina». El principio de acciones mínimas del adulto (fuente) juega en contra; el cierre accidental se mitiga mejor con confirmación simple. |
| HU-012 Crear una actividad | **Bien — reescribe la local HU-12** | Actividad genérica con categorías (fuente: no hay módulos separados; medicación y citas son categorías). |
| HU-013 Repetir una actividad | **Bien — nueva** | Repetición diaria o por días; decisión pendiente sobre fecha de finalización. |
| HU-014 Editar una actividad | **Bien — nueva** | Regla de edición «desde hoy, el pasado se conserva» — correcta y verificable. |
| HU-015 Eliminar una actividad | **Bien — nueva** | Historial conservado, sin aviso de incumplimiento por eliminada. |
| HU-016 Recibir recordatorio | **Reescribir** | La promesa funcional está bien (hora + repetición a 10 min, sin red); hay que separar el mecanismo (TEC-08) y resolver la decisión pendiente del segundo aviso. |
| HU-017 Ver mis actividades del día | **Bien — absorbe la local HU-11 (panel del adulto)** | Agenda del día con accesibilidad explícita (20 sp, contraste). |
| HU-018 Marcar una actividad como completada | **Reescribir** | Concepto correcto (absorbe locales HU-14/17/18); «medida mínima definida por diseño» → fijar 48 unidades táctiles (fuente). |
| HU-019 Completar actividades sin internet | **Bien — reescribe la local HU-26** | Cola local con hora real del toque; coincide con TEC-09. |
| HU-020 Ver el estado de las actividades del día | **Bien — nueva (panel web)** | Cubre la parte de estado de la local HU-25 con criterios medibles (10 s, vencida a los 30 min). |
| HU-021 Ver el avance del día | **Bien — nueva** | Cubre el avance de la local HU-25. |
| HU-022 Consultar el historial de cumplimiento | **Bien — nueva** | Extiende la local HU-25 (semana/mes); marcada «Fase 2» — respetar ese orden. |
| HU-023 Pedir ayuda con el botón SOS | **Bien — reescribe la local HU-23** | Idéntica a la fuente (5 s, cancelación, manual). |
| HU-024 Enviar el SOS con mala conexión | **Bien — nueva** | Reintentos y hora real; coincide con la fuente (cola local, reintento). |
| HU-025 Activar notificaciones del navegador | **Bien — nueva** | Único canal de aviso declarado, con el riesgo documentado; coincide con la fuente (notificaciones locales y del navegador). |
| HU-026 Recibir una alerta de SOS | **Bien — reescribe la local HU-24 (parte 1)** | Recepción destacada con sonido, persistente hasta atender. |
| HU-027 Marcar una alerta como atendida | **Bien — reescribe la local HU-24 (parte 2)** | Constancia con nombre y hora; coincide con la fuente. |
| HU-028 Aviso de actividad no cumplida | **Bien — nueva** | 30 minutos, un solo aviso, anulación si se completó a tiempo; coincide con el espíritu de la fuente (aviso cuando no se cumple). |
| HU-029 Compartir mi ubicación al pedir ayuda | **Bien — reescribe la local HU-23 (parte de ubicación)** | Captura puntual, permiso solo mientras se usa, alerta sin ubicación si no hay permiso: exactamente la política de la fuente. |
| HU-030 Ver en un mapa al pedir ayuda | **Bien — nueva** | Mapa solo con alertas que traigan ubicación; coincide con la fuente (Leaflet/OpenStreetMap). |
| HU-031 Compartir ubicación periódica | **Descartar de esta versión → epic futuro** | Contradice «nunca de forma continua» (fuente) y la minimización de la Ley 1581 de 2012. |
| HU-032 Ver la ubicación en un mapa (permanente) | **Descartar de esta versión → epic futuro** | Ídem. |
| HU-033 Pausar el uso de mi ubicación | **Descartar de esta versión → epic futuro** | Solo tiene sentido con envío periódico. |
| HU-034 Ver la última ubicación conocida | **Descartar de esta versión → epic futuro** | Depende del envío periódico; la última conocida del SOS ya queda cubierta por HU-030. |

### 4.2 Tareas técnicas (16)

Las dieciséis se **adoptan todas**: materializan restricciones que la fuente exige y que las HU locales tenían implícitas (cifrado de credenciales, sesiones seguras, códigos de un solo uso, límite de intentos, correos, zona horaria, generación de repetidas, recordatorios sin red, cola de sincronización, actualización < 10 s, proceso de incumplimientos, mapas, notificaciones, índice de ubicación, investigación de segundo plano, consentimiento versionado). Único ajuste: **TEC-15** (ubicación en segundo plano) pasa al epic futuro junto con HU-031 a HU-034; **TEC-14** (índice de última ubicación) lo acompaña.

### 4.3 Épicas (5)

| Épica | Veredicto |
| --- | --- |
| ÉPICA 1: Cuenta, vinculación y consentimiento | **Adoptar** (HU-001 a HU-010) |
| ÉPICA 2: Rutinas y actividades | **Adoptar** (HU-012 a HU-022) |
| ÉPICA 3: Alertas y botón SOS | **Adoptar** (HU-023 a HU-030) |
| ÉPICA 4: Ubicación | **Dividir**: HU-029 y HU-030 (ubicación al pedir ayuda) pasan a ÉPICA 3; el resto (HU-031 a HU-034, TEC-14, TEC-15) se convierte en la épica **«Trabajo futuro: ubicación continua»**, fuera del backlog activo |
| Trabajo técnico | **Adoptar** (TEC-01 a TEC-13, TEC-16) |

La **subtarea SCRUM-4 («Subtarea 2.1», sin contenido)** se **descarta**: está vacía y sin padre visible.

## 5. Secuencia canónica propuesta (numeración local extendida)

Las HU locales que sobreviven conservan su identidad y orden; las de Jira se insertan en el orden de dependencia y la secuencia se numera de nuevo de forma consecutiva. El conjunto pasa de 30 a **38 HU** porque la granularidad de Jira es mayor (cada operación CRUD es una historia). Mapa resumido:

| # propuesta | Historia | Origen |
| --- | --- | --- |
| HU-01, HU-02 | Aprovisionar y conectar la base externa | Locales, sin cambio (no contradicen la fuente) |
| HU-03 | Registrarme como familiar | Jira HU-001 |
| HU-04 | Confirmar mi correo | Jira HU-002 |
| HU-05 | Iniciar sesión | Jira HU-003 |
| HU-06 | Recuperar mi contraseña | Jira HU-004 |
| HU-07 | Cerrar sesión | Local HU-05 (sin PIN) |
| HU-08 | Protección contra acceso sin sesión | Local HU-06 + CA 4-5 de Jira HU-003 fundidos |
| HU-09 | Crear el perfil de mi adulto mayor | Jira HU-005 |
| HU-10 | Generar un código de vinculación | Jira HU-006 |
| HU-11 | Vincular mi app con el código | Jira HU-007 |
| HU-12 | Aceptar o rechazar el consentimiento | Jira HU-008 + TEC-16 |
| HU-13 | Mantener mi sesión abierta en la app | Jira HU-009 |
| HU-14 | Desvincular a mi adulto mayor | Jira HU-010 |
| HU-15 | Persistir contra la base externa | Local HU-10, sin cambio |
| HU-16 | Ver mis actividades del día | Jira HU-017 |
| HU-17 | Crear una actividad | Jira HU-012 |
| HU-18 | Repetir una actividad | Jira HU-013 |
| HU-19 | Editar una actividad | Jira HU-014 |
| HU-20 | Eliminar una actividad | Jira HU-015 |
| HU-21 | Recibir recordatorio de mis actividades | Jira HU-016 (reescribir) |
| HU-22 | Marcar una actividad como completada | Jira HU-018 (reescribir, 48 unidades) |
| HU-23 | Completar actividades sin internet | Jira HU-019 + TEC-09 |
| HU-24 | Ver el estado de las actividades del día | Jira HU-020 |
| HU-25 | Ver el avance del día | Jira HU-021 |
| HU-26 | Consultar el historial de cumplimiento | Jira HU-022 |
| HU-27 | Recibir aviso de una actividad no cumplida | Jira HU-028 |
| HU-28 | Pedir ayuda con el botón SOS | Jira HU-023 |
| HU-29 | Enviar el SOS con mala conexión | Jira HU-024 |
| HU-30 | Recibir una alerta de SOS | Jira HU-026 |
| HU-31 | Marcar una alerta como atendida | Jira HU-027 |
| HU-32 | Compartir mi ubicación al pedir ayuda | Jira HU-029 |
| HU-33 | Ver en un mapa al pedir ayuda | Jira HU-030 |
| HU-34 | Activar notificaciones del navegador | Jira HU-025 |
| HU-35 | Validar el escaneo y vínculo en dispositivo físico | Local HU-21 (nueva en Jira, cierre de calidad) |
| HU-36 | Conocer la propuesta del producto (presentación + botón de acceso) | Locales HU-27 y HU-28 fundidas |
| HU-37 | Contar con usuarios de demostración | Local HU-29, ajustada al nuevo modelo (familiar + app vinculada) |
| HU-38 | Contar con contenidos definitivos | Local HU-30 |

Las locales HU-14 (dosificaciones), HU-15 (citas) y HU-16 (alertas informativas) **no tienen equivalente en la fuente**: la medicina y las citas se convierten en categorías de actividad (HU-17) y las alertas informativas quedan cubiertas por el aviso de incumplimiento (HU-27). La local HU-09 (política de roles) se resuelve en la sección 3 de esta propuesta y desaparece como historia abierta.

## 6. Decisiones pendientes que Jira ya tiene marcadas (confirmar con el equipo)

1. Uso del PIN (HU-005/HU-011): propuesta — descartar el PIN y el cierre con PIN (HU-011).
2. Cuántos adultos mayores puede tener un familiar (HU-005).
3. Opciones de repetición y fecha de finalización (HU-013).
4. Destino del historial tras desvinculación (HU-010).
5. Segundo aviso del recordatorio a los 10 minutos (HU-016).
6. Si el familiar puede cambiar el umbral de 30 minutos del aviso (HU-027).

## 7. Efecto sobre el anteproyecto (docx) — tras la aprobación

La fuente (`situacion_actual.md`) ya sostiene el texto actual del docx (actividades genéricas, ubicación puntual, sin credenciales para el adulto, notificaciones locales). Solo quedarán pendientes de regenerar: la Tabla 1 de módulos y las Tablas 2/3 con la nueva numeración, el párrafo de avance con los nuevos números, y la definición de vinculación (ya dice «código QR con identificador y token de un solo uso»: compatible con el código aleatorio de TEC-03).

## 8. Plan de aplicación (bloqueado por aprobación)

1. Renombrar y renumerar en Jira (API): títulos «HU-001»… → «HU-03»… según el mapa de la sección 5; mover HU-031–034 + TEC-14/15 al epic futuro; reasignar épicas; descartar la subtarea vacía; crear HU-35 (validación en dispositivo).
2. Reescribir `docs/historias-de-usuario.md` con la secuencia canónica de 38 HU (contenido de Jira aprobado + locales conservadas) y su tabla de renumeración.
3. Regenerar el docx (tablas 1-3, avance, marco conceptual si toca).
