# Registro de divergencias entre el anteproyecto y el sistema construido

## Propósito de este registro

Este documento deja constancia de **todas las divergencias** encontradas durante el análisis completo del sistema contra el documento base del proyecto («Aplicaciones móviles de acompañamiento no presencial para personas adultas mayores», anteproyecto de grado, 2026, utilizado como versión corregida y consultable del proyecto).

Cada divergencia declara tres cosas: qué preveía el anteproyecto, qué está construido y dónde está la evidencia interna que sostiene la decisión. Ninguna divergencia es un incumplimiento silencioso: todas son decisiones de desarrollo adjudicadas y sustentadas, y este registro existe para que el documento final de grado pueda narrarlas con su justificación en lugar de presentar dos documentos contradictorios.

Regla de convivencia fijada en el dossier (`docs/dossier-hus/README.md`): para el trabajo del equipo, el código y sus pruebas son la fuente de verdad; para el documento final y la sustentación, el anteproyecto es el marco prometido, y este registro es el puente entre ambos.

## Cómo se detectaron

Durante el análisis de los 216 commits integrados desde la rama `prod`, la lectura de los contratos de la API (`docs/*-api.md`), los documentos de trabajo por historia (`odd/tasks/hu-*.md`) y la verificación directa del código de `backend/src/`, cada afirmación del dossier se contrastó con el texto del anteproyecto. Se registró como divergencia toda diferencia sostenida entre lo previsto y lo construido, incluyendo:

- decisiones de tecnología o versión que cambiaron durante el desarrollo;
- parámetros de producto que el anteproyecto fijó con un valor y el código fijó con otro;
- diferencias de dirección o de actores en un flujo previsto;
- capacidades cuyo propósito declarado cambió con la implementación.

## Registro de divergencias

### D1. Capa de acceso a datos: Prisma → Mongoose

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | MongoDB 7 con **Prisma 7** como capa de acceso tipada (sección 7.3 y lista del marco tecnológico). |
| Implementación | MongoDB 7 con **Mongoose 8** como ODM (Object-Document Mapper). |
| Evidencia | `backend/package.json` (dependencia `mongoose`); `docs/backlog.md` (decisión documentada; Prisma 7 no ofrece conector MongoDB en este despliegue). |
| Por qué se decidió | Prisma ya no sostiene MongoDB en la versión prevista; la dependencia no era negociable sin cambiar el motor de base de datos, que sí es estable. |
| Alcance del efecto | Toda la persistencia: los ocho módulos usan modelos Mongoose con validación de esquemas. No cambia el motor ni el modelo conceptual (perfiles, vínculos, actividades, ocurrencias, bitácora, alertas, puntos de ubicación). |
| Estado | Adjudicada y estable. Revisar si el anteproyecto final debe reescribir esa lista de tecnologías. |

### D2. Versión del entorno Node.js

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | Backend sobre **Node.js 20** (sección 7.3). |
| Implementación | Node.js **22**, requisito de motor mínimo `>=22.18.0`. |
| Evidencia | `backend/package.json` (campo `engines`). |
| Por qué se decidió | El equipo trabaja ya con 22 y las pruebas corren con el Node Test Runner integrado; no había beneficio técnico en fijar 20. |
| Alcance del efecto | Entornos de desarrollo, pruebas y despliegue. Ninguna API del sistema cambió por esto. |
| Estado | Adjudicada y estable. |

### D3. Gracia de omisión: 20 minutos configurables → 30 minutos como constante de dominio

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | Margen de omisión de **20 minutos, configurable por el familiar** (sección 7.2, «Tolerancia de omisión»). |
| Implementación | **30 minutos** como constante del dominio del servidor (`OMISSION_GRACE_MINUTES = 30`), no ajustable desde la aplicación. |
| Evidencia | `backend/src/modules/activities/domain/omission.ts` (constante y su prueba); `docs/dossier-hus/hus/HU-020-alerta-por-omision.md`. |
| Por qué se decidió | La implementación tomó un valor único y lo trató como regla de negocio, no como preferencia de cada familia; simplifica el cálculo de omisiones y evita que cada familiar defina una escala distinta del "vencida". |
| Alcance del efecto | HU-020 (alerta por omisión) y la columna "Vencida" de la agenda (HU-018). |
| Estado | **Divergencia de valor de producto, no solo técnica.** Es la que más probablemente deba narrar el documento final (o el anteproyecto debe respirar hacia los 30 minutos). |

### D4. Dirección de la aprobación de actividades

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | Aprobación como **control previo del familiar** sobre actividades creadas por un cuidador, con tres estados: pendiente, aprobada, rechazada (sección 7.2, «Aprobación»). |
| Implementación | La actividad la **crea el familiar** y nace pendiente; la **aprueba el adulto mayor** (o el familiar con rol de cuidador principal). No existe estado "rechazada": una actividad no deseada se **retira con retiro suave** (borrado lógico con evidencia de quién y cuándo). |
| Evidencia | `odd/tasks/hu-013-crear-actividad.md` (la actividad nace `PENDING_APPROVAL`); `odd/tasks/hu-017-aprobar-actividad.md` (quién aprueba); `odd/tasks/hu-016-eliminar-actividad.md` (retiro suave en lugar de rechazo). |
| Por qué se decidió | La doble puerta se reorientó como decisión de consentimiento y dignidad (el anteproyecto mismo, en su marco teórico, exige «sostener la decisión de la persona mayor y no sustituirla»): la persona mayor valida su propia agenda; el familiar proponer. El «rechazo» queda cubierto por el retiro, que es reversible y deja evidencia. |
| Alcance del efecto | HU-013, HU-016, HU-017 y el vocabulario de estados visible en la pantalla. |
| Estado | Adjudicada, con sustento en el propio marco teórico del anteproyecto. |

### D5. Panel dual con roles diferenciados → familiar vinculado + cuidador de confianza

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | Panel **dual con roles diferenciados**: familiar y cuidador, con permisos equivalentes de todos los vinculados y el cuidador asignado con rasgos propios (secciones 1, 5.2, Tabla 1). |
| Implementación | El rol del sistema es el **familiar vinculado** (todos los vinculados tienen permisos equivalentes), más la figura del **cuidador de confianza** (el cuidador principal, uno solo activo por perfil, con permisos ampliados: aprobar la agenda, transferencia del cargo obligatoria antes de desvincular). |
| Evidencia | `odd/tasks/hu-005-seniors-vinculos.md` (vínculos con roles); `odd/tasks/hu-011-red-cuidadores.md` (etiqueta `OWNER`); `odd/tasks/hu-017-aprobar-actividad.md` (guardo de confianza). |
| Por qué se decidió | La red familiar real no distingue "familiar" de "cuidador" en casi ningún caso, y el modelo de vínculos ya resuelve la autorización por relación; la figura de confianza cubre los casos donde hace falta una decisión final. |
| Alcance del efecto | HU-005, HU-011, HU-012, HU-017 y la exigencia del anteproyecto de «panel dual» queda resuelta como dos aplicaciones con roles dentro del mismo esquema de vínculos. |
| Estado | Adjudicada. El vocabulario del documento final conviene ajustarlo ("cuidador principal", "cuidador de confianza"). |

### D6. Propósito del Replica Set rs0

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | MongoDB como **Replica Set rs0 para que la lectura y la escritura sobrevivan a la caída de un nodo** (sección 7.3 y lista del marco tecnológico). |
| Implementación | El clúster de **única réplica** (`rs0`) existe para sostener las **escrituras del motor** (las transacciones de Mongoose exigen un replica set); la disponibilidad real es de un solo nodo en el despliegue actual. |
| Evidencia | `backend/docs/database.md`; mensaje del error `DATABASE_NOT_READY` en `docs/error-handling.md`; `backend/env.sample`. |
| Por qué se decidió | El despliegue es un único contenedor de base de datos; el replica set con un solo nodo es el requisito técnico de las escrituras de Mongoose, no una estrategia de alta disponibilidad (que añadiría segundo y tercer nodo al presupuesto y a la operación). |
| Alcance del efecto | Infraestructura de despliegue y narrativa de contingencia del documento final (la copia de respaldo es el mecanismo declarado, no la replicación automática). |
| Estado | Adjudicada. Si el documento final promete sobrevivir a la caída de un nodo por replicación, debe corregirse. |

### D7. HU-029 y HU-030 (sin conexión): previstas, no implementadas todavía

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | Dos historias de sin conexión (cola local y sincronización) integradas al Sprint 2 como infraestructura de actividades y bitácora (secciones 5.2 y 8.4). |
| Implementación | **Pendiente**: el alcance del servidor está terminado, pero el cliente móvil (donde vive esa cola) no existe aún en el repositorio; está registrada como trabajo de cliente en el dossier. |
| Evidencia | `docs/dossier-hus/hus/HU-029-y-HU-030-funcionamiento-sin-conexion.md`; `docs/estado-del-proyecto.md` (estado 🟡 de la pieza cliente). |
| Por qué se decidió | No es divergencia de decisión sino de avance: el servidor no tiene pieza que agregar (por diseño, la cola es del teléfono). |
| Alcance del efecto | HU-018 (agenda sin conexión), HU-019 (cumplimiento en cola), HU-021 (nota de estado), HU-027 (ubicación pendiente). |
| Estado | **Abierta.** Es la divergencia más importante del planning: cicerra el proyecto requiere el binario del adulto mayor. |

### D8. HU-006, HU-023 y HU-025: historias solo de pantalla, sin documento de tarea

| Aspecto | Detalle |
| --- | --- |
| Anteproyecto | Las incluye en los módulos y sprints como parte de la entrega. |
| Implementación | Son **solo de pantalla** (sesión persistente del familiar vía MMKV, botón Llamar, tarjeta de auxilio); no tienen peza de servidor ni documento de tarea propio (`odd/tasks/`), y se documentan en el dossier por completo pero sin backend. |
| Evidencia | `docs/dossier-hus/hus/HU-006-sesion-persistente.md`, `hus/HU-023-boton-de-llamada.md`, `hus/HU-025-tarjeta-de-auxilio.md`; `odd/tasks/` (no existen sus task files). |
| Por qué se decidió | No es una divergencia de decisión: es la consecuencia del corte entre backend terminado y cliente pendiente. |
| Estado | Abiertas, todas pendientes del binario. |

## Resumen categorizado

| Tipo | Divergencias | Consecuencia para el documento final |
| --- | --- | --- |
| **Tecnología adoptada distinta** | D1 (Prisma → Mongoose), D2 (Node 20 → 22) | Actualizar la lista del marco tecnológico o narrar el cambio con su motivo. |
| **Valor de producto distinto** | D3 (gracia 20 → 30 min) | Decidir si el producto se ajusta a la norma contable de 20 min o el documento describe el valor entregado. |
| **Dirección de un flujo distinta** | D4 (aprobación), D5 (roles) | Ajustar el vocabulario del documento final (¿quién aprueba, quién es el cuidador?) a lo construido. |
| **Propósito de la infraestructura** | D6 (replica set) | Corregir la narrativa de alta disponibilidad (copias de resplado, no replicación). |
| **Avance pendiente (no decisión)** | D7 (sin conexión), D8 (historias de pantalla) | Presentar como trabajo en curso, no como decisión de diseño. |

## Divergencias evaluadas y descartadas

Durante el análisis se contrastaron además los siguientes puntos y **no** constituyen divergencias: el anteproyecto preveía lo mismo que el código construyó:

- La accesibilidad (20 pt, 48×48, sin credenciales): coincide.
- Los tres consentimientos Ley 1581 grabados en el servidor con fecha, hora y versión: coincide.
- Ubicación con consentimiento revocable: coincide (el anteproyecto añade la cadencia de treinta minutos, que el código respeta al recibirla; la purga de 30 días es una decisión adicional de retención, complementaria, no contradictoria).
- SOS con presión sostenida, cancelación, una sola alerta abierta: coincide.
- Desvinculación sin borrar el historial: coincide.
- Notificaciones push vía Firebase Cloud Messaging: coincide en el diseño (puerto con adaptador pendiente del proyecto de nube).
- Arquitectura hexagonal con vertical slicing y API central: coincide.

## Cómo mantener este registro

- **Cada nueva divergencia** se agrega con su identificador correlativo (D9, D10…), su tabla de los cinco campos (anteproyecto, implementación, evidencia, por qué, estado) y su entrada en el resumen categorizado.
- **Si una divergencia se resuelve** (por ejemplo, el anteproyecto final se corrige o el código se ajusta), se actualiza su fila en el resumen y se anota en su tabla la fecha y la decisión, sin borrar el original: el registro es histórico.
- **Si surge una divergencia nueva no detectada aquí**, no se renumera lo existente.
