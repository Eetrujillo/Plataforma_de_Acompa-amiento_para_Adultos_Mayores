# Dossier completo — Plataforma de Acompañamiento para Adultos Mayores

> **Este archivo es compilatorio**: contiene, íntegro y sin resumir, el contenido de todos los archivos del dossier (`README.md`, `DIVERGENCIAS-ANTEPROYECTO.md`, `00-decisiones-transversales.md` y los 27 archivos de `hus/`), concatenados en el orden del índice.
>
> La versión navegable (un archivo por tema) vive en la misma carpeta `docs/dossier-hus/`. Este compilado existe para lectura continua, impresión o entrega como documento único.

## Índice del dossier compilado

- [`README.md`](#dossier-de-las-historias-de-usuario-hu-plataforma-de-acompanamiento-para-adultos-mayores)
- [`DIVERGENCIAS-ANTEPROYECTO.md`](#registro-de-divergencias-entre-el-anteproyecto-y-el-sistema-construido)
- [`00-decisiones-transversales.md`](#decisiones-transversales-del-proyecto)
- [`hus/HU-001-registro-del-familiar.md`](#hu-001-registro-del-familiar)
- [`hus/HU-002-confirmacion-del-correo.md`](#hu-002-confirmacion-del-correo-electronico)
- [`hus/HU-003-inicio-de-sesion.md`](#hu-003-inicio-de-sesion-con-bloqueo-por-intentos)
- [`hus/HU-004-recuperacion-de-contrasena.md`](#hu-004-recuperacion-de-contrasena)
- [`hus/HU-005-y-HU-007-perfil-y-multiples-familiares.md`](#hu-005-varios-familiares-por-cada-adulto-mayor)
- [`hus/HU-006-sesion-persistente.md`](#hu-006-sesion-persistente-del-familiar-solo-pantalla)
- [`hus/HU-008-y-HU-010-emision-y-regeneracion-del-QR.md`](#hu-008-emision-del-codigo-qr-de-vinculacion-hu-010-regenerar-el-qr)
- [`hus/HU-009-canje-del-QR-y-consentimiento.md`](#hu-009-canje-del-qr-y-consentimiento-del-titular)
- [`hus/HU-011-red-de-cuidadores.md`](#hu-011-red-de-cuidadores-por-invitacion)
- [`hus/HU-012-reasignacion-y-desvinculacion.md`](#hu-012-reasignacion-y-desvinculacion)
- [`hus/HU-013-crear-una-actividad.md`](#hu-013-crear-una-actividad)
- [`hus/HU-014-repetir-una-actividad.md`](#hu-014-repetir-una-actividad)
- [`hus/HU-015-editar-una-actividad.md`](#hu-015-editar-una-actividad)
- [`hus/HU-016-retirar-una-actividad.md`](#hu-016-retirar-eliminar-una-actividad)
- [`hus/HU-017-aprobar-la-actividad.md`](#hu-017-aprobar-la-actividad-y-cuidador-de-confianza)
- [`hus/HU-018-agenda-del-dia.md`](#hu-018-agenda-del-dia-y-recordatorios)
- [`hus/HU-019-confirmar-una-actividad-cumplida.md`](#hu-019-confirmar-una-actividad-cumplida)
- [`hus/HU-020-alerta-por-omision.md`](#hu-020-alerta-por-omision-de-actividades)
- [`hus/HU-021-nota-en-la-bitacora.md`](#hu-021-registrar-una-nota-en-la-bitacora)
- [`hus/HU-022-bitacora-del-dia-y-avance.md`](#hu-022-bitacora-del-dia-avance-e-historial)
- [`hus/HU-023-boton-de-llamada.md`](#hu-023-boton-de-llamada-solo-pantalla)
- [`hus/HU-024-alerta-sos.md`](#hu-024-alerta-sos-por-presion-sostenida)
- [`hus/HU-025-tarjeta-de-auxilio.md`](#hu-025-tarjeta-de-auxilio-medico-solo-pantalla)
- [`hus/HU-026-recibir-y-atender-la-alerta.md`](#hu-026-recibir-y-atender-la-alerta-sos-canal-autenticado-en-tiempo-real)
- [`hus/HU-027-ubicacion-y-seguimiento.md`](#hu-027-ubicacion-del-adulto-mayor-con-consentimiento-y-retencion)
- [`hus/HU-028-aviso-de-desconexion.md`](#hu-028-aviso-de-desconexion-del-dispositivo)
- [`hus/HU-029-y-HU-030-funcionamiento-sin-conexion.md`](#hu-029-y-hu-030-funcionamiento-sin-conexion-cola-local-solo-cliente)


## Metodología de compilación

- El contenido se copió **literalmente** de cada archivo, sin resumen ni paráfrasis; ni siquiera se retocó el formato interno.
- El orden sigue el del índice: primero la raíz del dossier (índice, registro de divergencias y decisiones transversales) y luego las historias en orden numérico.
- Los anclas del índice siguen la convención de encabezados de GitHub (minúsculas, sin acentos, guiones por espacios).
- Los separadores en comentarios HTML (`<!-- BEGIN: ruta -->` / `<!-- END: ruta -->`) permiten auditar de qué archivo proviene cada bloque y re-ensamblar el dossier si hiciera falta.



<!-- ============ BEGIN: README.md ============ -->

# Dossier de las historias de usuario (HU) — Plataforma de Acompañamiento para Adultos Mayores

## Propósito de este dossier

Este dossier explica, en lenguaje sencillo y neutro, cada historia de usuario (HU) del proyecto: qué problema resuelve, por qué se decidió construirla, cómo está hecha por dentro, con qué otras partes del sistema se conecta y qué decisiones de diseño se tomaron y por qué.

Sirve como material de sustentación para quien necesite presentar, revisar o defender el trabajo: docentes, evaluadores, nuevos integrantes del equipo o cualquier persona que quiera entender el sistema sin leer el código de origen.

No reemplaza la documentación técnica de detalle (`docs/*-api.md` para los contratos de la API, y `odd/tasks/hu-*.md` para las especificaciones de trabajo); la complementa con la mirada del "por qué".

## Cómo está organizado

| Archivo | Contenido |
| --- | --- |
| `README.md` | Este archivo: índice, mapa de conexión entre historias y guía de lectura. |
| `00-decisiones-transversales.md` | Decisiones técnicas que no pertenecen a una sola historia: arquitectura, base de datos, seguridad, tiempos reales, protección de datos personales. |
| `hus/HU-001-registro-del-familiar.md` … `hus/HU-029-y-HU-030-funcionamiento-sin-conexion.md` | Un archivo por historia de usuario, con la misma estructura en todos. |

Las historias siguen el orden en que se planificaron y construyeron, agrupadas en tres etapas del proyecto:

1. **Identidad y vínculos** (HU-001 a HU-012): cuentas, sesiones, correos, vínculos entre familiares y el adulto mayor, y la conexión del teléfono mediante códigos QR.
2. **Rutina diaria y registro** (HU-013 a HU-022): creación y seguimiento de actividades, avisos de omisión y bitácora compartida.
3. **Seguridad personal y estado del dispositivo** (HU-023 a HU-028): botón de llamada, alertas de emergencia (SOS), ubicación consentida y aviso de desconexión.
4. **Funcionamiento sin conexión** (HU-029 y HU-030): cola local del teléfono del adulto mayor para seguir funcionando sin señal; es infraestructura de cliente construida junto a las rutinas diarias.

## Mapa general: cómo se conectan las historias

El sistema gira alrededor de dos figuras: el **familiar** (quien administra y acompaña desde su teléfono vía la aplicación web o el panel) y el **adulto mayor** (quien recibe el acompañamiento desde su propio teléfono). La cadena de dependencias es la siguiente:

```
Cuenta del familiar          Conexión del dispositivo         Rutina diaria
HU-001  Registro             HU-008  Emitir QR                HU-013  Crear actividad
  └─ HU-002 Confirmar correo │  └─ HU-010 Regenerar QR        │  └─ HU-014 Repetir
  └─ HU-003 Iniciar sesión   │  └─ HU-009 Canje del QR        │  └─ HU-015 Editar
  └─ HU-004 Recuperar clave  │      (consentimiento del      │  └─ HU-016 Retirar
                             │       adulto mayor)            │  └─ HU-017 Aprobar
Vínculos entre personas      └─ HU-012 Reasignar/desvincular  │  └─ HU-019 Confirmar que
HU-005  Varios familiares         HU-011 Red de cuidadores    │      se hizo
HU-007  Perfil del adulto                                         └─ HU-018 Agenda del día
                                                                          │
                ┌─────────────────────────────────────────────────────────┘
                ▼
Registro y acompañamiento            Seguridad personal
HU-020  Alerta por omisión           HU-023  Botón Llamar (pantalla)
HU-021  Escribir nota en bitácora    HU-024  Alerta SOS (presión sostenida)
HU-022  Bitácora del día y avance    HU-026  Recibir y atender la alerta
HU-025  Tarjeta de auxilio (pantalla) HU-027  Ubicación y seguimiento consentidos
HU-006  Sesión persistente (pantalla) HU-028  Aviso de desconexión
```

Lectura del mapa en tres pasos:

- **Todo parte de la cuenta**: sin registro ni inicio de sesión (HU-001 a HU-004) no hay forma de autorizar nada más. El sistema usa una sesión firmada que además puede invalidarse por completo (por ejemplo, al cambiar la contraseña) sin necesitar una lista negra de tokens.
- **Los vínculos son la llave de autorización**: casi todas las rutas del sistema responden a la pregunta "¿este familiar está vinculado a este adulto mayor?". Esa relación vive en una colección propia (HU-005) y se alimenta de las invitaciones (HU-011) y del canje del código QR del dispositivo (HU-009).
- **La rutina y el cuidado dependen de lo anterior**: para crear o confirmar una actividad (HU-013 a HU-019), registrar una nota (HU-021) o recibir una alerta de emergencia (HU-024 y HU-026) hace falta un vínculo válido. La ubicación (HU-027) y el aviso de desconexión (HU-028) solo funcionan mientras el dispositivo esté vinculado.

## Alineamiento con el anteproyecto

Este dossier se redactó sobre el estado real del código y los documentos internos del repositorio, y se verificó punto por punto contra el documento base del proyecto («Aplicaciones móviles de acompañamiento no presencial para personas adultas mayores», anteproyecto de grado, 2026). El alineamiento es el siguiente:

**Coincidencias directas** (el anteproyecto declara lo que el código implementa):

- La numeración y agrupación de historias por módulos (Tabla 1 del anteproyecto) corresponde a la de este dossier: cuentas (HU-001 a HU-006), perfil y ficha médica (HU-007), vinculación por QR y red de cuidadores (HU-008 a HU-012), actividades (HU-013 a HU-020), bitácora (HU-021 y HU-022), comunicación y emergencias (HU-023 a HU-026), ubicación y desconexión (HU-027 y HU-028); y el modo sin conexión (HU-029 y HU-030), documentado aquí también.
- Accesibilidad del adulto mayor: texto mínimo de veinte puntos y áreas táctiles de 48 por 48 píxeles CSS; sin credenciales para esa persona.
- Consentimientos de la Ley 1581 de 2012 registrados en el servidor, con fecha, hora y versión del documento aceptado.
- Ubicación con consentimiento revocable, retención acotada por purga (el anteproyecto fija el envío cada treinta minutos; la purga actual de treinta días complementa esa decisión).
- Botón de llamada sin pieza de servidor, SOS con presión sostenida y cancelación, aviso por desvinculación sin borrar el historial.
- Arquitectura hexagonal con vertical slicing y una API central compartida por las dos aplicaciones.
- Notificaciones push vía Firebase Cloud Messaging preparadas por puerto con adaptador de consola (el anteproyecto las declara en el marco tecnológico).

**Divergencias adjudicadas** (el código tomó una decisión distinta a la del documento base, siempre con su sustento en la propia documentación interna):

| Tema | Anteproyecto | Implementación actual | Sustento interno |
| --- | --- | --- | --- |
| Capa de datos | MongoDB 7 con Prisma 7 como capa de acceso | MongoDB 7 con Mongoose | El proyecto descartó Prisma porque su versión 7 no tiene conector para MongoDB en este despliegue (`docs/backlog.md`) |
| Versión de Node | Node.js 20 | Node.js 22 (motor mínimo 22.18) | `backend/package.json` |
| Gracia de omisión | Veinte minutos, configurable por el familiar | Treinta minutos, constante del dominio | `backend/src/modules/activities/domain/omission.ts` |
| Aprobación de actividades | Control previo del familiar sobre actividades creadas por un cuidador, con estados pendiente/aprobada/rechazada | La actividad la crea el familiar y la aprueba el adulto mayor (o el cuidador de confianza), sin estado de rechazo: se retira con retiro suave | Documento de trabajo `odd/tasks/hu-017-aprobar-actividad.md` y su revisión |
| Rol cuidador | Panel dual con roles diferenciados (familiar y cuidador) | El rol del sistema es el familiar vinculado; el «cuidador de confianza» es el educado principal con permisos ampliados | `odd/tasks/hu-011-red-cuidadores.md` |
| Replicación de base | Replica Set rs0 para sobrevivir a la caída de un nodo | El clúster de única réplica existe para sostener las escrituras del motor; la disponibilidad es de un solo nodo | `backend/docs/database.md` |

Estas divergencias no son incumplimientos del anteproyecto: son el resultado del trabajo de desarrollo, susttaniadas en los documentos internos citados. Si el documento final académico debe narrar las dos versiones (la prevista y la construida), esta tabla es la base de esa narración.

## Qué significa cada estado

Al cierre de este análisis el código del servidor (backend) está terminado para todas las historias que le corresponden; lo que sigue pendiente son las pantallas del teléfono (el cliente móvil). En cada archivo se indica:

- **Estado del servidor**: implementado y con pruebas.
- **Estado en pantalla**: pendiente, o que no requiere trabajo del servidor porque es solo de la aplicación.
- **Historias solo de pantalla**: HU-006, HU-023, HU-025 y el bloque sin conexión (HU-029 y HU-030) no tienen lógica de servidor propia ni documento de tarea en el repositorio; se documentan igualmente porque explican decisiones de la aplicación.

## Guía de lectura sugerida

- Si le interesan **los fundamentos técnicos**, empiece por `00-decisiones-transversales.md`.
- Si le interesa **una historia concreta**, vaya directo a su archivo en `hus/`; cada archivo es autónomo y lista las dependencias de otras historias.
- Si le interesa **entender el sistema completo en orden**, lea el mapa de arriba y luego las historias en orden numérico, que es también el orden de construcción.

## Glosario mínimo

Términos propios del proyecto que aparecen repetidamente en los archivos:

- **Vínculo**: la relación registrada entre un familiar y un adulto mayor. Es la base de todas las autorizaciones: si no hay vínculo, eventualmente los datos no existen (el servidor responde 404, nunca que "no tiene permiso").
- **Canje del QR**: el acto de escanear el código QR desde el teléfono del adulto mayor y quedar conectado a él, sin que esa persona necesite un correo ni una contraseña.
- **Hora local (o "hora de pared")**: la hora que el usuario ve en su reloj (por ejemplo, 14:30) frente al instante universal (la hora "física" del servidor). El sistema guarda el instante universal y la zona horaria original, para que la hora que el usuario programó nunca se corra.
- **Retiro suave (soft delete)**: en lugar de borrar un registro se marca con una fecha de retiro; el pasado queda como historial auditable.
- **Contrato de la API**: el documento que describe qué peticiones acepta el servidor, qué responde en cada caso y qué códigos de error puede devolver. Cada módulo tiene el suyo en `docs/`.
- **ODD (Organic Driven Development)**: el método de trabajo del equipo; para cada historia se guarda un documento de trabajo con la especificación, las tareas y el registro de decisiones. Ver `docs/flujo-de-trabajo.md`.
- **Ley 1581 de 2012 (Colombia)**: norma de protección de datos personales. El sistema pide y registra el consentimiento de las personas en cada punto donde maneja sus datos y aplica límites de tiempo de conservación, en particular con la ubicación.
- **SOS**: la alerta de emergencia del adulto mayor; se activa manteniendo presionado un botón unos segundos, y el familiar la recibe en tiempo real.

## Nota sobre las fuentes

Cada archivo cita los documentos internos que sustentan sus afirmaciones (por ejemplo `docs/sos-api.md` o `odd/tasks/hu-024-sos-presion-sostenida.md`). Esas rutas son relativas a la raíz del repositorio y sirven para verificar cualquier afirmación en el código y los documentos del proyecto.

<!-- ============ END: README.md ============ -->


<!-- ============ BEGIN: DIVERGENCIAS-ANTEPROYECTO.md ============ -->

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

<!-- ============ END: DIVERGENCIAS-ANTEPROYECTO.md ============ -->


<!-- ============ BEGIN: 00-decisiones-transversales.md ============ -->

# Decisiones transversales del proyecto

Estas decisiones no pertenecen a una sola historia de usuario: son las reglas de la casa que hacen que las 28 HUs se entiendan entre sí. Cada una cita los documentos internos donde se debate y se prueba.

## 1. Arquitectura: sectores verticales sobre una arquitectura hexagonal

**Qué se eligió**: el servidor se organiza en módulos por dominio (auth, seniors, pairing, activities, logbook, sos, location, device), y cada módulo se divide en tres capas:

- `domain/`: las reglas de negocio puras. No importa Express, Mongoose ni librerías externas.
- `application/`: los casos de uso (las acciones del sistema). Reciben las dependencias por **puertos** (interfaces).
- `infrastructure/`: los adaptadores que implementan los puertos:.repositories MongoDB, envío de correo, firma de tokens, codificador del código QR.

**Por qué**: los adaptadores se instancian solo en el "root de composición" (`backend/src/server.ts`), de modo que ni el dominio ni los casos de uso conocen la tecnología. Las consecuencias prácticas que se pagan como valor:

- Las pruebas del dominio y de los casos de uso no usan red ni base de datos: son rápidas y deterministas, con relojes congelados y repositorios de memoria.
- Cambiar una tecnología (el lector del QR, el notificador, la base) no reescribe el negocio.
- Un módulo vecino se cruza por un "puerto angosto" (por ejemplo `AccessibleSeniorPort` que responde "¿qué puede hacer este actor?"), nunca leyendo las colecciones del vecino (`odd/tasks/hu-017-aprobar-actividad.md`).

## 2. Base de datos: MongoDB con Mongoose, y escrituras condicionales en lugar de transacciones

**Qué se eligió**: MongoDB 7 con Mongoose, y clúster de única réplica (`rs0`) en el entorno de producción embebido (Docker Compose), porque la configuración de base de datos de Prisma no tiene conector para MongoDB en su versión actual por lo que se descartó Prisma (ver `docs/backlog.md`).

**Por qué las transacciones son raras en este proyecto**: los casos de concurrencia (dos canjes del mismo QR, dos revocaciones simultáneas, dos alertas SOS al mismo senior) se cierran con **escrituras condicionales atómicas** (el filtro del `updateOne` incluye el estado esperado) y con **índices únicos parciales** ("exigiría clúster de réplica en todos los entornos de prueba", `odd/tasks/hu-008-qr-vinculacion.md`). Cuando el filtro no puede resolverlo, la excepción del índice único se traduce en el 409 del contrato. El coste de esta decisión es que el modo de fallo se documenta caso a caso (la alta en dos pasos del perfil sin transacción, por ejemplo), y ese documento es la garantía de que nadie lo olvide.

## 3. Errores: un catálogo único, respuestas uniformes y sin revelación

**Qué se eligió**: todo error de la API responde con la misma forma: `{ error: { code, message, details } }`, con un identificador de solicitud (`X-Request-Id`) para trazabilidad (`docs/error-handling.md`).

**Por qué**:

- El catálogo de ~49 códigos estables (`docs/estado-del-proyecto.md`) convierte el manejo de errores en un contrato: el cliente puede decidir por código y no parseando textos.
- Los errores internos no operativos se enmascaran como `500 INTERNAL_ERROR` genérico: un fallo de la base no revela su mensaje crudo al cliente.
- Los errores de "no está" vs. "no te corresponde" se tiparon deliberadamente: **404 para quien no está vinculado** (no se confirma que el recurso existe), 403 solo cuando el actor está vinculado y el permiso especifico es más fino (por ejemplo, no ser el cuidador principal).

## 4. Seguridad: token de sesión con versión, y nada de listas negras

**Qué se eligió**: la sesión es un JWT firmado con HS256, con los claims mínimos (`sub`, `role`, `email`, `sv`), donde `sv` es la versión de sesión del usuario.

**Por qué**: subir la versión de sesión (`sessionVersion`) invalida todas las sesiones anteriores **sin** una tabla de tokens revocados. Es la misma idea con la que cerrar la sesión al cambiar la contraseña (HU-004) o al desvincular un dispositivo (HU-012). El bloqueo de login (HU-003) es persistido y cuenta con límite por IP adicional para no fabricar bloqueos de terceros. Y sin `JWT_SECRET` en producción el servidor no arranca (falla cerrado, no abre con un secreto por defecto).

## 5. Datos sensibles y Ley 1581 de 2012 (Colombia)

**Qué se eligió**: evidencia servidor-grabada de cada consentimiento, centrada en tres actos separados:

1. **La cuenta** (HU-001): con la aceptación de términos al registrarse, con fecha, versión del texto e IP.
2. **El titular en el canje** (HU-009): el adulto mayor acepta mientras escanea su QR; la evidencia queda junto al vínculo ("nunca un vínculo sin consentimiento ni un consentimiento sin vínculo").
3. **La ubicación** (HU-027): consentimiento independiente, granular y revocable, con retención de 30 días para los puntos de seguimiento y sin límite para el punto pegado a una alerta de emergencia.

**Por qué**: la ley exige que el consentimiento sea informado, específico y revocable; separar los tres actos es exactamente eso. La retención vive en una constante del dominio y una prueba lee el texto de los contratos para exigir que coincidan con la constante: el documento para humanos y el código no se desincronizan.

## 6. Tiempo real: un canal autenticado, con sala calculada al publicar

**Qué se eligió**: Socket.IO sobre el mismo servidor HTTP, con handshake que exige el JWT (misma firma y misma versión de sesión que el guard HTTP), sala por vínculos y audiencia calculada en el momento de publicar cada evento.

**Por qué**: la lección de un incidente (un canal sin auth que entregó alertas auidores existentes) se convirtió en regla dura del flujo de trabajo: "un canal sin autenticación no expone alertas de una persona a un usuario ajeno" (`docs/flujo-de-trabajo.md`). El canal es una optimización del aviso, nunca la autoridad: la ruta de lectura sigue siendo la fuente de verdad (HU-026). Y el uso del canal no está asociado a un "quién escucha ahora": la audiencia se recalcula al publicar, de modo que la desvinculación de un familiar lo excluye desde el evento siguiente.

## 7. Retiro suave y pasado inmutable

**Qué se eligió**: solo en actividades el borrado es lógico (`deletedAt`/`deletedBy` escritos por el dominio); la bitácora escribe `createdAt` una vez y ninguna lectura lo reescribe; el cumplimiento de una actividad solo se marca/deshace **hoy**.

**Por qué**: el pasado es historial del cuidado (y material clínico cuando lo lee un profesional): se consulta la HU-022, no se reescribe. El retiro suave permite depurar errores de dedo y deja evidencia de quién retiró. La frontera del "hoy" siempre se lee con la zona horaria guardada de la persona cuidada, no con la del que consulta.

## 8. Tiempo y zonas horarias: instante UTC + copia fotográfica de la zona

**Qué se eligió**: toda hora programada se guarda como instante universal (UTC) **más** la zona horaria del perfil al crear; la "hora de reloj" que el usuario programó se re-resuelve por día contra esa zona guardada.

**Por qué**: una pastilla "a las 8" es una hora de reloj, no un instante físico: si se guardara solo el instante, un cambio de horario de verano la correría. Si se recalculara contra la zona de hoy (no la de cuando se creó), un cambio de política de zona horaria también corrompería el programa. La copia fotográfica evita ambos. Cuando una hora programada cae en el hueco del cambio (una hora que ese día no existe), el sistema la salta con un aviso (`OCCURRENCE_SKIPPED`), nunca la inventa.

## 9. Flujo de trabajo: ODD con documentos por HU y commits revisables

**Qué se eligió**: cada HU vive como un documento de feature en `odd/tasks/` con tres secciones: `## Specs` (criterios del producto citados textualmente), `## Tasks` (las tareas) y `## Log` (el registro de decisiones y correcciones, sin resumir). El trabajo avanza por commits revisables de unas 400 líneas, con pruebas y documentación en cada unidad, y la revisión técnica por lentes (riesgo, confiabilidad, legibilidad, resiliencia) para las piezas de mayor riesgo (`docs/estado-del-proyecto.md`).

**Por qué**: el documento es la memoria del por qué. Cuando meses después alguien pregunta "¿por qué se decidió así?", la respuesta está en el `Log` de la HU, con la cita del criterio original, y no en la memoria de quien lo hizo. El método también define rama por tarea, `npm test` y `npm run typecheck` obligatorios antes de integrar a la rama principal, y promoción a producción con confirmación humana (`docs/flujo-de-trabajo.md`).

## 10. Notificaciones: puerto preparado para notificaciones móviles reales

**Qué se eligió**: los avisos (tiempo real y notificaciones móviles) salen por un puerto (`PushNotifierPort`) cuyo adaptador actual escribe en la consola del servidor.

**Por qué**: el caso de uso no cambia cuando entra la infraestructura real de notificaciones (Firebase Cloud Messaging), tal como la declara el anteproyecto en su marco tecnológico: solo se cambia el adaptador. Se decidió no fingir la entrega con un mock ambiental antes de que exista el proyecto de nube; el estado del proyecto lo lleva documentado (HU-026/HU-028) y la pieza que falta es operativa, no de diseño.

## 11. El anteproyecto y este dossier: qué hacer cuando difieren

El anteproyecto es el documento académico base del proyecto, y este dossier documenta el sistema tal como está construido. Para el trabajo del equipo, el código y sus pruebas son la fuente de verdad; para el documento final de grado y la sustentación, el anteproyecto es el marco prometido. Cuando ambos difieren, el dossier registra la divergencia con su sustento interno en la sección «Alineamiento con el anteproyecto» del `README.md`, con una tabla temática y las referencias internas que la sostienen, para que el documento final pueda narrar la decisión (qué se previó, qué se construyó y por qué cambió) en lugar de presentar dos documentos contradictorios.

<!-- ============ END: 00-decisiones-transversales.md ============ -->


<!-- ============ BEGIN: hus/HU-001-registro-del-familiar.md ============ -->

# HU-001 · Registro del familiar

## Resumen

El familiar crea su cuenta en la plataforma con su nombre, correo y contraseña. Es el punto de entrada del sistema: sin esta cuenta no existe ninguna otra acción.

## Quién la usa

El **familiar** (cuidador principal u otro miembro de la familia) que quiere empezar a usar la plataforma para acompañar a un adulto mayor.

## Qué problema resuelve y por qué se decidió

El proyecto necesitaba un punto de partida mínimo: el cliente web no podía compilarse hasta que existiera el primer módulo del servidor y su herramienta de base de datos, y esa pieza inicial se eligió ser el registro (`odd/tasks/hu-001-registro-familiar.md`). Se decidió construir primero el registro porque:

- valida la identidad de una persona real y trae consigo el **primer registro de consentimiento legal** (ver más abajo);
- define el patrón que copiarían todas las demás historias: caso de uso en el dominio, adaptadores externos, pruebas por criterio.

En un endurecimiento posterior (`odd/tasks/hu-001-advisory-hardening.md`) se reforzó cómo se captura la dirección de red (IP) como evidencia del consentimiento: el servidor solo confía en las direcciones reportadas por su propio proxy cuando la configuración lo declara, para que esa evidencia legal no se pueda falsificar desde fuera.

## Cómo está hecho

- **Módulo**: `auth` (autenticación), construido con arquitectura hexagonal (capa de dominio, capa de aplicación, capa de infraestructura).
- **Ruta**: `POST /api/auth/register` (ver `docs/auth-api.md`).
- **Dominio aislado**: la capa de dominio no importa Express, Mongoose ni bcrypt; recibe el repositorio de usuarios y la función de hash a través de puertos (interfaces) que el módulo de infraestructura satisface (`odd/tasks/hu-001-registro-familiar.md`).
- **Persistencia**: colección de usuarios en MongoDB (motor elegido a nivel de proyecto, ver `00-decisiones-transversales.md`).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Contraseña guardada con bcrypt (factor de costo 10) | Es el equilibrio estándar entre seguridad y tiempo de respuesta para verificación de contraseñas. |
| Normalización del correo antes de validar duplicidad | Evita que `Pepe@Gmail.com` y `pepe@gmail.com` creen dos cuentas disfrazadas frente a un mismo buzón. La condición de carrera se traduce en el error `EMAIL_ALREADY_REGISTERED` (400) si dos registros compiten. |
| "Un error de validación no escribe nada" | Un intento de registro con datos inválidos no deja registros parciales en la base de datos. |
| Evidencia del consentimiento | Al crear la cuenta se guardan `acceptedTermsAt`, `termsVersion` e `ipAddress`: la prueba de que la persona aceptó el tratamiento de datos, necesaria frente a la Ley 1581 de 2012 de Colombia. |
## Con qué se conecta

- **La alimenta a todo el sistema**: la sesión (HU-003), los vínculos (HU-005) y toda ruta privada dependen de que exista la cuenta.
- **HU-002** toma el relevo: un registro recién creado no puede iniciar sesión hasta confirmar su correo.

<!-- ============ END: hus/HU-001-registro-del-familiar.md ============ -->


<!-- ============ BEGIN: hus/HU-002-confirmacion-del-correo.md ============ -->

# HU-002 · Confirmación del correo electrónico

## Resumen

Después de registrarse, el familiar recibe un correo con un enlace de verificación. Confirmar el correo es lo que habilita la cuenta para iniciar sesión.

## Quién la usa

El familiar que acaba de registrarse.

## Qué problema resuelve y por qué se decidió

Alguien podría crear una cuenta con el correo de otra persona. Verificar que esa dirección realmente pertenece a quien dice tenerla evita cuentas falsas y es requisito para poder enviarle en el futuro correos sensibles (como la recuperación de contraseña, HU-004). Además fue "la primera historia de usuario con envío de correo y con límite de tasa" (`odd/tasks/hu-002-confirmacion-correo.md`): abrió el patrón de los correos del sistema y de la protección contra abuso.

## Cómo está hecho

- **Módulo**: `auth`.
- **Rutas**: `POST /api/auth/verify-email` (confirma el token) y `POST /api/auth/resend-verification` (vuelve a enviar el correo), ver `docs/auth-api.md`.
- **Almacenamiento del token**: el token de verificación vive dentro del documento del usuario y nunca viaja en las consultas normales (`select: false` en Mongoose); en la base solo se guarda el resumen criptográfico (SHA-256) del token con un índice para búsquedas rápidas.
- **Envío real**: adaptador de correo con nodemailer (SMTP). Si el servidor no tiene configurado un servidor de correo, el adaptador cambia a un canal de consola para desarrollo.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Tiempo de vida del token configurable (`EMAIL_VERIFICATION_TTL_HOURS`, 24 h por defecto) | La caducidad limita la ventana en la que un token filtrado sirve; el valor se ajusta sin tocar código. |
| Respuestas idénticas para token vencido, ya usado o malformado | No se le da a un atacante información para distinguir cuál de los tres falló: si todos fallan igual, no hay nada que inferir. |
| Solo se guarda el hash del token | Si llegaran a leak de la base de datos, los tokens no servirían: quien lee el hash no puede reconstruir el enlace. |
| Marcar el correo como verificado es una escritura condicional (atómica) | Dos clics casi simultáneos en el mismo enlace no causan estados inconsistentes. |
| El límite de tasa cuenta también intentos con correos inexistentes | Así no se puede usar el "reenviar" para adivinar qué correos están registrados. Se responde 429 (demasiadas peticiones) igual. |
| Envío del correo con tiempo de espera acotado | Un servidor de correo lento no congela la respuesta del registro. |

## Con qué se conecta

- **HU-001** emite el token al final del registro.
- **HU-003** exige la cuenta verificada antes de permitir iniciar sesión; la cuenta no verificada no entra.
- **HU-004** reutiliza el adaptador de correo y el límite de tasa creados aquí.

<!-- ============ END: hus/HU-002-confirmacion-del-correo.md ============ -->


<!-- ============ BEGIN: hus/HU-003-inicio-de-sesion.md ============ -->

# HU-003 · Inicio de sesión con bloqueo por intentos

## Resumen

El familiar entra a la plataforma con su correo y contraseña y recibe una sesión firmada (token JWT). Tras cinco intentos fallidos en 15 minutos la cuenta queda bloqueada temporalmente.

## Quién la usa

El familiar registrado y verificado.

## Qué problema resuelve y por qué se decidió

Es la defensa para ataques de fuerza bruta: alguien que pruebe contraseñas una y otra vez contra una cuenta. La historia fue "la primera que firmó tokens y la primera que expuso una ruta privada" (`odd/tasks/hu-003-login-bloqueo.md`), así que fijó el patrón de sesión y de protección de rutas de todo el sistema.

## Cómo está hecho

- **Módulo**: `auth`.
- **Rutas**: `POST /api/auth/login` y `GET /api/auth/me` (identidad propia), ver `docs/auth-api.md`.
- **Caso de uso** con puertos separados: consulta de credenciales, firma del token y contadores de protección.
- **Bloqueo atómico**: el contador de intentos se incrementa con una operación `$inc` de MongoDB dentro del documento del usuario; las reglas (cuándo bloquear, cuándo expira) son lógica pura en `domain/loginLockout.ts`.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| 5 intentos fallidos en 15 minutos, guardados en la base | El bloqueo sobrevive a un reinicio del servidor y se aplica en todos los servidores si hubiera varios. |
| Error idéntico (byte a byte) para correo inexistente y contraseña incorrecta | Si se distinguieran, un atacante podría saber qué correos están registrados (fuga de información). Con respuestas iguales no hay manera de adivinar. |
| Claims mínimos en el token: `sub`, `role`, `email`, `sv` | El token viaja en cada petición y es legible por quien lo tenga; se limita a lo necesario para autorizar. |
| `sv` (versión de sesión) | Comparar la versión del token contra la del usuario permite invalidar **todas** las sesiones de una cuenta de golpe (por ejemplo, al cambiar la contraseña) sinningar tabla de tokens revocados. |
| Contraataque por IP además del bloqueo por cuenta | Evita que alguien bloquee la cuenta de otra persona a propósito (el bloqueo por cuenta, si fuera el único, sería un arma). |

## Con qué se conecta

- Dá la sesión que toda ruta privada exige.
- **HU-004** sube la versión de sesión al restablecer la contraseña, cerrando todas las sesiones anteriores.

<!-- ============ END: hus/HU-003-inicio-de-sesion.md ============ -->


<!-- ============ BEGIN: hus/HU-004-recuperacion-de-contrasena.md ============ -->

# HU-004 · Recuperación de contraseña

## Resumen

Si el familiar olvidó su contraseña, pide un enlace de restablecimiento por correo. El enlace es de un solo uso y vence en 60 minutos; al usarlo elige una contraseña nueva.

## Quién la usa

El familiar que ya tiene cuenta pero no recuerda su contraseña.

## Qué problema resuelve y por qué se decidió

Autonomía del usuario: recuperar el acceso sin depender de soporte humano. Se decidió usar una **colección propia para estos tokens en lugar de reutilizar el mecanismo de verificación de correo**: "un enlace de verificación de correo no puede cambiar la contraseña" (`odd/tasks/hu-004-recuperacion-password.md`). Mantener ambos flujos separados evita que un token de menor poder (verificar el correo) sirva para uno mayor (tomar la cuenta).

## Cómo está hecho

- **Módulo**: `auth`.
- **Rutas**: `POST /api/auth/forgot-password` y `POST /api/auth/reset-password`, ver `docs/auth-api.md`.
- **Colección dedicada** `PasswordResetToken` con el hash del token e índice único por correo (solo hay una solicitud activa por correo).
- **Consumo atómico**: el restablecimiento es una escritura condicional del tipo `updateOne({ tokenHash, usedAt: null, expiresAt: { $gt: ahora } })`.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Respuesta genérica y siempre 202 | El sistema no revela si el correo existe o no; un atacante no puede usar esta ruta para enumerar cuentas. La dirección solo se escribió si era correcta. |
| Tiempo de vida de 60 minutos | El enlace debe ser cómodo (recuperarse ahora) pero corto (ventana de abuso mínima). |
| Enlace de un solo uso y sin distinguir "vencido" de "usado" | Respuestas uniformes; el token no puede reutilizarse ni ser adivinado. |
| Si la escritura de la contraseña falla, "la cuenta queda intacta" | El token consume al final; un fallo posterior deja el sistema en el estado previo, no en uno a medias. |
| Sube la versión de sesión | Al cambiar la contraseña, todas las sesiones anteriores quedan inválidas: si alguien tenía acceso con la contraseña vieja, lo pierde. |

## Con qué se conecta

- Reutiliza el adaptador de correo y el límite de tasa de **HU-002**.
- Sube la `sessionVersion` que **HU-003** define en el token, cerrando sesiones activas.

<!-- ============ END: hus/HU-004-recuperacion-de-contrasena.md ============ -->


<!-- ============ BEGIN: hus/HU-005-y-HU-007-perfil-y-multiples-familiares.md ============ -->

# HU-005 · Varios familiares por cada adulto mayor

## Resumen

Un mismo adulto mayor puede tener varios familiares vinculados, cada uno con su propia cuenta y permisos equivalentes. La relación entre personas ya no se guarda dentro del perfil: es una colección de vínculos.

## Quién la usa

Los familiares vinculados al adulto mayor.

## Qué problema resuelve y por qué se decidió

El diseño original tenía un solo cuidador por adulto mayor (el campo `caregiverId` dentro del perfil). La realidad familiar es otra: varios hijos o nietos acompañan a la misma persona. El cambio de modelo fue pasar "de un `caregiverId` por perfil a una colección de vínculos" (documento del cambio registrado en `odd/tasks/hu-005-seniors-vinculos.md`). Este documento también cubre el perfil del adulto mayor con su ficha médica (HU-007), que se creó con la misma pieza.

## Cómo está hecho

- **Módulo**: `seniors`.
- **Colección** `seniorlinks` (vínculos): cada documento guarda `seniorId`, `caregiverId`, el rol dentro del vínculo y su estado.
- **Ficha médica** expuesta en su propia ruta (`GET /api/seniors/:id/medical`), separada del perfil público.
- **Repositorio propio** (`SeniorRepositoryPort`): las demás partes del sistema no leen las colecciones de perfiles directamente.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El vínculo en colección propia; `caregiverId` deja de leerse para autorizar | Una única fuente de verdad: autorizar significa "hay un vínculo activo", no "un campo antiguo". El campo viejo se deja de escribir para no dejar dos verdades. |
| El alta del adulto mayor es en dos pasos (perfil y luego vínculo), sin transacción | Las transacciones de MongoDB exigen un clúster de réplica en todos los entornos; se prefirió una escritura simple con el modo de fallo documentado (ver `00-decisiones-transversales.md`, base de datos). |
| A un ajeno se le responde 404, nunca 403 | Si a quien no está vinculado se le dijera "no tienes permiso" (403), estaríamos confirmando que el adulto mayor existe. Responder 404 ("no existe") no revela nada. |
| La proyección pública del perfil excluye los campos de la ficha médica | Datos del historial clínico solo viajan por su ruta específica, no dentro de la ficha general. |

## Decisiones propias de la HU-007 (perfil del adulto mayor con ficha médica)

Se cubren con el mismo documento porque nacieron de la misma pieza:

- **Sin PIN/contraseña para el adulto mayor**: el perfil no guarda claves ni exige credenciales. El acceso del adulto mayor no es por "login propio" sino por su teléfono vinculado (HU-008/HU-009): una persona mayor no debería manejar contraseñas.
- **Zona horaria por perfil** (por defecto `America/Bogota`): las actividades y la agenda dependen de saber qué hora "de reloj" ve el adulto mayor; la zona es un dato del perfil y no de cada petición.
- **Fábrica única `User.createSenior`**: tanto el alta desde el panel como el canje del dispositivo crean el perfil por el mismo camino, evitando dos formas de crear la misma cosa.
- El **consentimiento del titular** (que el adulto mayor acepte el tratamiento de sus datos) se recoge después, en el canje del dispositivo (HU-009).

## Estado

Servidor implementado y con pruebas. Las pantallas correspondientes pertenecen al cliente móvil.

## Con qué se conecta

- **HU-001**: sin cuenta del familiar no hay quién vincule.
- **HU-011** (red de cuidadores) y **HU-017** (aprobación con cuidador de confianza) construyen sobre esta colección.
- El 404 uniforme por no vinculación es el patrón que copian todos los módulos.

<!-- ============ END: hus/HU-005-y-HU-007-perfil-y-multiples-familiares.md ============ -->


<!-- ============ BEGIN: hus/HU-006-sesion-persistente.md ============ -->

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

<!-- ============ END: hus/HU-006-sesion-persistente.md ============ -->


<!-- ============ BEGIN: hus/HU-008-y-HU-010-emision-y-regeneracion-del-QR.md ============ -->

# HU-008 · Emisión del código QR de vinculación  ·  HU-010 · Regenerar el QR

(Estas dos historias comparten la misma pieza de servidor; se explican juntas y aclaran la diferencia entre ambas en las secciones finales.)

## Resumen

El familiar genera un código QR desde el panel. El adulto mayor lo escanea con su teléfono y, en un solo paso, su dispositivo queda conectado a su propio perfil (esa conexión se detalla en HU-009). Regenerar el QR invalida los anteriores sin usar: es la misma ruta.

## Quién las usa

- **HU-008**: el familiar vinculado, que emite el QR y se lo muestra al adulto mayor.
- **HU-010**: el mismo familiar, cuando el código ya no sirve (venció, se perdió, o quiere forzar un nuevo canje).

## Qué problema resuelve y por qué se decidió

Una persona mayor no debería
- crear una cuenta con correo y contraseña,
- teclear largas claves, ni
- escribir identificadores a mano.

Se decidió un**token aleatorio de seguridad** representado como imagen QR que el familiar genera y el adulto mayor solo escanea. La decisión de reemplazar el QR antiguo (derivado del correo, "mal para emitir") por un token criptográfico aleatorio está registrada como corrección del modelo (`odd/tasks/hu-008-qr-vinculacion.md`): un token derivado del correo sería adivinable; uno aleatorio de 32 bytes no.

## Cómo está hecho

- **Módulo**: `pairing` (emparejamiento de dispositivo), creado como módulo nuevo a propósito (no se metió dentro de `auth` ni `seniors`).
- **Ruta**: `POST /api/pairing/qr` (ver `docs/pairing-api.md`).
- **Dos puertos** que el caso de uso usa para no saber cómo se materializan: uno para guardar tokens (`PairingTokenRepositoryPort`) y otro para dibujar el QR (`PairingQrEncoderPort`).
- **Colección** `pairing_tokens` con índice único del hash del token.
- **Escaneo simultáneo**: si dosConsultas simultáneas compiten por canjear el mismo token, el índice único y la escritura condicional resuelven la carrera sin transacciones (ver transversal).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Token aleatorio de 32 bytes en formato base64url | 256 bits de entropía: no adivinable ni por fuerza bruta razonable. |
| Solo el hash (SHA-256) del token se guarda en base | Si llegara a filtrarse la base, el filtrado no da el token en claro, que es lo único que vale. |
| El token en claro no aparece en la respuesta ni en los logs | "La única copia en claro es la imagen del QR": el ataque de esta pieza es físico (que alguien vea o robe el papel/pantalla donde está el QR), no digital. |
| Falla del codificador → 503 sin invalidar el QR anterior | Un problema al dibujar la imagen no debe romper el vínculo ya funcionando: se validation el nuevo token pero se conserva el anterior. |
| Emitir invalida los anteriores sin usar (es la HU-010) | Evita la confusión de varios QR vivos a la vez; también resetea los intentos de canje del último. |
| Caducidad configurable (`PAIRING_TTL_MINUTES`, 1440 minutos = 24 h por defecto) | Ventanada deliberadamente cómoda: el familiar genera el código durante la visita con el adulto mayor. |
| Sin transacción de base de datos | Se decidió resolver la concurrencia con escrituras condicionales e índices, porque las transacciones exigen un clúster de réplica en todos los entornos, incluso en pruebas (ver transversal). |

## Diferencia entre HU-008 y HU-010

- **HU-008** es la primera emisión del QR: crea el token y su imagen.
- **HU-010** es la reemisión: el mismo endpoint vuelve a generar el token, invalida los anteriores sin usar y devuelve una caducidad real (no un texto fijo). El panel que muestra fecha de vencimiento es de pantallas.

## Estado

Servidor implementado y probado en ambos casos.

## Con qué se conecta

- **HU-009** es el paso siguiente (el canje por parte del teléfono del adulto mayor).
- **HU-012** (desvinculación) invierte el efecto de este canje.
- **HU-005** (vínculos): el canje consulta y usa la colección de vínculos.

<!-- ============ END: hus/HU-008-y-HU-010-emision-y-regeneracion-del-QR.md ============ -->


<!-- ============ BEGIN: hus/HU-009-canje-del-QR-y-consentimiento.md ============ -->

# HU-009 · Canje del QR y consentimiento del titular

## Resumen

El adulto mayor escanea con su teléfono el código QR mostrado por el familiar. Con un solo escaneo, su dispositivo queda vinculado a su perfil y recibe una sesión de la aplicación del adulto mayor. Al mismo tiempo registra el consentimiento legal de la persona sobre el uso de esos datos.

## Quién la usa

El adulto mayor, escaneando desde su teléfono. El servidor hace el trabajo.

## Qué problema resuelve y por qué se decidió

Vincular el teléfono del adulto mayor **sin que esa persona tenga credenciales** (correo y contraseña). Se decidió combinar la acción de canje con la recogida del consentimiento de la Ley 1581 en un momento único y físico (la visita del familiar): "sin esta bandera (`acceptedTerms`), el servidor estaría fabricando evidencia de una aceptación" (`odd/tasks/hu-009-canje-qr.md`). Que el adulto mayor esté delante y acepta explicitamente en el momento del canje es lo que hace esa evidencia recluable.

## Cómo está hecho

- **Módulo**: `pairing`.
- **Ruta**: `POST /api/pairing/redeem` (ver `docs/pairing-api.md`).
- **Orden de operaciones del caso de uso**: reclamar el token atómicamente → crear/vincular el perfil → escribir la evidencia del consentimiento junto al vínculo → devolver la sesión del tipo `SENIOR`.
- **Un único escritor del estado del vínculo** (`MongoosePairingSeniorWriter`): ninguna otra módulo cambia el estado del vínculo directamente.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El reclamo del token es una única escritura condicional | Si dos teléfonos escanearan el QR a la vez (por ejemplo, si el papel fuera replicado), uno gana y los demás reciben 409: no hay doble vínculo. |
| El consentimiento y el vínculo se graban juntos | "Nunca un vínculo sin consentimiento ni un consentimiento sin vínculo": la evidencia legal no puede caminar sola. |
| Intentos fallidos de canje también se bloquean y hay límite por IP | Un QR puede fotografiarse; el sistema limita cuántas veces se puede intentar canjear, tanto por dispositivo como por IP. |
| Respuesta `SENIOR` en la misma llamada | El adulto mayor nunca ve un formulario de configuración: scanear y listo. La sesión resultante se usa para la aplicación del adulto mayor. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-008/HU-010** (el QR que se canjea).
- **HU-012** (la desvinculación pasa por el mismo escritor único de `linkStatus`).
- **HU-027** (el consentimiento de ubicación es un permiso separado que se otorga después).

<!-- ============ END: hus/HU-009-canje-del-QR-y-consentimiento.md ============ -->


<!-- ============ BEGIN: hus/HU-011-red-de-cuidadores.md ============ -->

# HU-011 · Red de cuidadores por invitación

## Resumen

Un familiar ya vinculado puede invitar a otro familiar al mismo adulto mayor. La invitación viaja por correo con un token propio, nunca mediante el QR del dispositivo.

## Quién la usa

El familiar vinculado (invita) y el familiar invitado (acepta desde su propia cuenta).

## Qué problema resuelve y por qué se decidió

Familias reales: la hija que administra manda la invitación al hermano que vive lejos. Se decidió que la invitación tenga **su propio token** y no reuse el QR del adulto mayor, porque ese QR significa "este es su dispositivo" (`docs/backlog.md`) y usarlo como invitación confundiría dos actos distintos: conectar el teléfono de la persona mayor y sumar un cuidador.

## Cómo está hecho

- **Módulo**: `seniors`.
- **Cinco rutas** (ver `docs/seniors-api.md`): crear invitación, listar, revocar, aceptar y designar cuidador principal.
- **Colección** `caregiverinvitations` con hash SHA-256 del token y tiempo de vida de 72 horas.
- **Índice parcial único** sobre pares `(seniorId, correo)` pero **solo entre las pendientes**: puede existir una invitación anterior ya usada y a la vez una nueva pendiente para el mismo correo.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Responder 202 siempre, exista o no la cuenta del invitado | Igual que en la recuperación de contraseña: no se revela a un atacante qué correos están asociados a la familia. |
| Aceptación atómica con la sesión del **invitado** | Quien acepta es quien demuestra que le pertenece la invitación; si dos clics compiten, uno gana y el otro recibe `409 INVITATION_NOT_USABLE`. |
| Un solo código de error `409 INVITATION_NOT_USABLE` para usada/vencida/revocada/desconocida | Todas las formas de "no sirve" parecen iguales por fuera; no se da información de cuál fue la razón. |
| 404 para quien no está vinculado a ese adulto mayor | Coherente con el patrón del sistema (HU-005): no se confirma la existencia del perfil. |
| Límite de tasa en el pedido de invitación | Protege el envío de correo real contra abuso, igual que en HU-002. |
| Designar cuidador principal (`OWNER`) | Da a la familia una figura de referencia con permisos ampliados (ver HU-017), y permite hacer transferencia en caso de que esa persona deje de participar. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-005** (la colección de vínculos sobre la que trabaja).
- **HU-017** (la figura del cuidador de confianza/principal con permisos de aprobación ampliados).
- **HU-012** (revocar un vínculo también saca al cuidador de confianza).

<!-- ============ END: hus/HU-011-red-de-cuidadores.md ============ -->


<!-- ============ BEGIN: hus/HU-012-reasignacion-y-desvinculacion.md ============ -->

# HU-012 · Reasignación y desvinculación

## Resumen

El familiar puede desvincular el dispositivo del adulto mayor o a otro familiar. Desvincular corta el acceso pero **no borra el perfil ni el historial**; para cambiar al cuidador principal primero hay que transferirle el cargo a otra persona.

## Quién la usa

El familiar vinculado, desde el panel.

## Qué problema resuelve y por qué se decidió

El ciclo de vida real: celulares se pierden o se cambian, familiares dejó de participar, aparatos fallan. El principio que guio toda la historia es: "desvincular no borra el perfil ni sus datos históricos" (`odd/tasks/hu-012-reasignacion-desvinculacion.md`). El historial (actividades, bitácora, notas) es memoria de la vida de la persona y no debe destruirse por un cambio de teléfono.

## Cómo está hecho

- **Módulos**: `seniors` y `pairing` (colaboran pero cada uno con su responsabilidad).
- **Rutas**: `DELETE /api/seniors/:id/device` (quita el dispositivo) y `DELETE /api/seniors/:id/caregivers/:caregiverId` (quita a un familiar), ver `docs/seniors-api.md`.
- **Estado de la vinculación** (`linkStatus`) tiene un único escritor (`MongoosePairingSeniorWriter`): las transiciones válidas del estado son reglas del propio documento.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Transición del estado por documento, "sin conteos, sin deshacer y sin transacción" | Cada estado del vínculo (vinculado, pendiente, desvinculado) tiene sus reglas como datos, no como código de módulo que cuente casos. |
| La revocación de vínculo es una escritura condicional | Si dos personas presionan "revocar" al mismo tiempo, la segunda encuentra el estado ya cambiado y no repite efectos. Se pasó de un modelo leer-decidir-escribir (raco en concurrencia) a una escritura condicional segura. |
| `409 CURRENT_OWNER` si se intenta quitar al cuidador principal | La familia siempre queda con una persona responsable; el flujo correcto es transferir el cargo primero (HU-011). |
| Desvincular el dispositivo sube la versión de sesión | La sesión del teléfono desvinculado deja de servir de inmediato, incluso si la app sigue abierta. También detiene el envío de ubicación (HU-027) y el latido (HU-028). |
| La desvinculación no graba su propia evidencia de consentimiento | No se trata de un tratamiento nuevo de datos sino de una revocación; la evidencia legal disponible es la del consentimiento original. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- Invierte los efectos de **HU-009** (canje del QR) y de **HU-011** (invitaciones).
- Detiene eventos dependientes del dispositivo: **HU-027** (ubicación) y **HU-028** (latido).
- Reabre las aprobaciones de **HU-017** solo si se movió el cuidador principal.

<!-- ============ END: hus/HU-012-reasignacion-y-desvinculacion.md ============ -->


<!-- ============ BEGIN: hus/HU-013-crear-una-actividad.md ============ -->

# HU-013 · Crear una actividad

## Resumen

El familiar programa una actividad para el adulto mayor (por ejemplo, "tomar la pastilla a las 8 a. m." o "caminar 20 minutos") con fecha, hora y descripción. La actividad nace pendiente de aprobación: la recibe el adulto mayor cuando se aprueba.

## Quién la usa

El familiar vinculado, desde el panel. El adulto mayor la recibe en su agenda.

## Qué problema resuelve y por qué se decidió

Es la primera historia del bloque de rutina diaria: "abre el modelo de actividades" (`odd/tasks/hu-013-crear-actividad.md`). Toda la propuesta de valor del producto (agenda, recordatorios, alertas por omisión, bitácora) depende de que exista una rutina registrada, y esto es su pieza fundacional.

## Cómo está hecho

- **Módulo nuevo**: `activities`, creado a propósito como módulo independiente.
- **Ruta**: `POST /api/seniors/:id/activities` como sub-recurso del perfil (ver `docs/activities-api.md`).
- **Colección** `activities` con índice por `(seniorId, scheduledAt)` para consultas eficientes por día.
- **Estado inicial** `PENDING_APPROVAL`: nace esperando la aprobación de HU-017.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| El servidor resuelve la hora contra la zona horaria del perfil, no la del cliente | La autoridad de "qué hora es para esa persona" es el perfil del adulto mayor y su zona; el cliente solo dice "a las 8". Así se evita que un teléfono mal configurado corra la agenda de toda la familia. |
| Se guarda el instante universal (UTC) **más** la zona horaria original (una "copia fotográfica" de la zona al crear) | Una actividad creada hoy a las 8:00 sigue siendo "a las 8:00" dentro de un año, aunque las reglas de horario de verano cambien: se re-resuelve cada día contra la zona guardada. |
| Un horario que cae en el hueco del cambio de horario no es un error | Se rechaza o se toma la primera hora real; no se "ahorca" inventar una hora que ese día no existe. |
| Fecha en el pasado se crea con advertencia, no rechazo | El familiar puede estar registrando algo que ya pasó hoy mismo (una visita que se hizo); el servidor responde 201 con el aviso `SCHEDULED_IN_PAST`. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-014** (repetición) extiende esta creación.
- **HU-017** (aprobación) hace visible la actividad al adulto mayor.
- **HU-005**: un ajeno no vinculado recibe 404, patrón uniforme del sistema.

<!-- ============ END: hus/HU-013-crear-una-actividad.md ============ -->


<!-- ============ BEGIN: hus/HU-014-repetir-una-actividad.md ============ -->

# HU-014 · Repetir una actividad

## Resumen

Al crear una actividad, el familiar puede marcar que se repite diariamente, en días de la semana elegidos, o cada cierto número de días. Una sola creación genera la serie con un tope, no ocurrencias infinitas.

## Quién la usa

El familiar, al programar la rutina.

## Qué problema resuelve y por qué se decidió

Una rutina de cuidado es por naturaleza repetitiva (medicamentos, caminatas, comidas). Crear la misma actividad día a día a mano es inviable. El tope sobre las repeticiones fue una decisión deliberada del producto: "no se generan ocurrencias indefinidas" (`odd/tasks/hu-014-repetir-actividad.md`, criterio del backlog). Generar el infinito no es posible y lo «casi infinito» (cinco años de documentos) degrada la base de datos; el tope obliga a que la rutina se revise periódicamente, lo cual además es sano para un plan de cuidado real.

## Cómo está hecho

- **Módulo**: `activities`.
- **Petición**: el campo `repeat` en la misma creación de HU-013.
- **Persistencia**: cada ocurrencia es un documento propio con un identificador de serie (`seriesId`) y la regla de repetición persistida; hay índice por serie.
- **Expansión en la lectura**: la agenda pide un rango y responde con las ocurrencias ya generadas; no se inventan actividades "fantasma" al leer.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Tres modos de repetición y su tope son constantes del dominio | El conjunto de modos admitidos es una regla de negocio, no texto de configuración: un modo erróneo se rechaza con un error claro, no se interpreta "de buena fe". |
| La hora del reloj se conserva y el instante se re-resuelve por día | Nunca se calcula "la anterior más 24 horas", porque un cambio de horario desalinearía la rutina: la segunda pastilla saldría a las 7 o a las 9 según el día. |
| Un día que cae en el hueco del cambio de horario se registra con `OCCURRENCE_SKIPPED` | El sistema confiesa el salto en vez de callarlo y desalinear la serie. |
| Inserción en bloque (una escritura con todas las ocurrencias del tope) | Una escritura menos atomizada que las transacciones, documentada en el puerto como decisión consciente del modo de fallo. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-013** (la creación base, de la que extiende).
- La agenda y la aprobación (**HU-017/HU-018**).
- Las alertas por omisión (**HU-020**) miden las ocurrencias de la serie.

<!-- ============ END: hus/HU-014-repetir-una-actividad.md ============ -->


<!-- ============ BEGIN: hus/HU-015-editar-una-actividad.md ============ -->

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

<!-- ============ END: hus/HU-015-editar-una-actividad.md ============ -->


<!-- ============ BEGIN: hus/HU-016-retirar-una-actividad.md ============ -->

# HU-016 · Retirar (eliminar) una actividad

## Resumen

El familiar retira una actividad de la rutina. El retiro no destruye datos: marca la ocurrencia con quién y cuándo la retiró; el pasado queda como historial reversible a nivel de datos.

## Quién la usa

El familiar vinculado, desde el panel.

## Qué problema resuelve y por qué se decidió

"Un `DELETE` que **retira** la actividad de la rutina sin destruir nada, porque el pasado es historial auditable" (`odd/tasks/hu-016-eliminar-actividad.md`). Se decidió el retiro suave (soft delete) frente al borrado real por tres razones: el historial del cuidado tiene valor narrativo y clínico; un error de dedo no debe ser irreversible; y la evidencia de la operación (quién retiró) respalda el uso responsable del panel.

## Cómo está hecho

- **Ruta**: `DELETE /api/seniors/:id/activities/:activityId` (ver `docs/activities-api.md`).
- **Dominio puro** `softDelete`: escribe `deletedAt` y `deletedBy` desde el dominio, no desde el adaptador.
- **Frontera**: el "hoy" se lee en la zona horaria guardada, igual que en la edición.
- La agenda con fecha y la bitácora ignoran las retiradas.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Retiro suave en lugar de borrado físico | Preserva la historia del cuidado, permite depurar errores y deja evidencia de quién retiró. |
| `204` idempotente | Retirar dos veces la misma actividad no es un error: la segunda llamada ve que ya está retirada y responde con éxito. El panel puede reintentar con seguridad. |
| La confirmación previa "¿está seguro?" es del panel, no del servidor | El servidor no gasta un token ni un estado para confirmaciones de pantalla; el contrato lo deja como responsabilidad del cliente y así está documentado. |
| El `PATCH` de una ocurrencia pasado y las ediciones responden 404 idéntico | Un intento de editar el pasado ni siquiera revela por qué no se puede; protege la integridad del historial sin dar pistas. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-020**: una actividad retirada no genera alerta por omisión.
- **HU-015**: comparte frontera y pareja de reglas (serie + presente/futuro).
- **HU-018**: la agenda nunca muestra las retiradas.

<!-- ============ END: hus/HU-016-retirar-una-actividad.md ============ -->


<!-- ============ BEGIN: hus/HU-017-aprobar-la-actividad.md ============ -->

# HU-017 · Aprobar la actividad y cuidador de confianza

## Resumen

La actividad pasa de "pendiente de aprobación" a "aprobada" cuando la confirma el adulto mayor o el familiar con el rol de **cuidador de confianza** (el cuidador principal). Solo las aprobadas (y no retiradas) forman la rutina visible del día.

## Quién la usa

- El **adulto mayor**, desde su teléfono: aprueba la actividad propuesta.
- El **cuidador principal**, desde el panel: puede aprobar en nombre del adulto mayor (por ejemplo, si este acaba de ser vinculado o no ha entrado hoy).

## Qué problema resuelve y por qué se decidió

"Es la que **transita** el estado que HU-013 solo supo crear" (`odd/tasks/hu-017-aprobar-actividad.md`). La doble puerta (crear → aprobar) es una decisión de consentimiento y de dignidad: el adulto mayor no recibe órdenes impuestas en su agenda, sino propuestas que él valida. El rol de cuidador de confianza viene de la red de cuidadores (HU-011): del conjunto de vinculados, **uno solo** activo es el principal.

## Cómo está hecho

- **Ruta**: `PUT /api/seniors/:id/activities/:activityId/approval` (ver `docs/activities-api.md`).
- **La rutina del día** se expone por `GET /api/seniors/:id/activities?date=YYYY-MM-DD` y muestra solo aprobadas sin retirar.
- **Puerto angosto entre módulos**: las actividades no recalcuan permisos; reciben la respuesta de "¿qué puede hacer este actor?" por el puerto compartido `AccessibleSeniorPort` (`odd/tasks/hu-017-aprobar-actividad.md`).
- **Índice** `{seniorId, status, scheduledAt}` para la consulta del día.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| La aprobar es idempotente y no reescribible | Aprobar lo ya aprobado no cambia nada y no es error; desaprobar no es posible (se retira la actividad en su lugar, HU-016). |
| Transferencia del cargo de cuidador principal con filtro escritura condicional | Un cambio de dueño concurrente no deja el sistema con dos dueños: la segunda escritura ya no encuentra el estado anterior. Se lo documentó como punto mejorado en el panel de advisories del proyecto. |
| `403 NOT_TRUSTED_CAREGIVER` al familiar que no es el principal | Distingue la autorización refinada de este endpoint frente al patrón general: no es un 404 (el recurso existe y el actor está vinculado), es un permiso más fino que se niega con su código propio. |
| La cuota de un único cuidador principal vive en la base (índice y filtro) | Asegura del lado de los datos que nunca haya dos principales activos, incluso con escrituras concurrentes. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- El rol de `OWNER` lo nombra **HU-011** y lo resetea **HU-012** (al desvincular al principal).
- Alimenta la agenda del día (**HU-018**) y al confirmar el cumplimiento (**HU-019**).

<!-- ============ END: hus/HU-017-aprobar-la-actividad.md ============ -->


<!-- ============ BEGIN: hus/HU-018-agenda-del-dia.md ============ -->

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

<!-- ============ END: hus/HU-018-agenda-del-dia.md ============ -->


<!-- ============ BEGIN: hus/HU-019-confirmar-una-actividad-cumplida.md ============ -->

# HU-019 · Confirmar una actividad cumplida

## Resumen

El adulto mayor marca una actividad de hoy como hecha ("la cumplí"). El familiar de confianza puede deshacer esa marca el mismo día; el pasado no se toca.

## Quién la usa

El adulto mayor, con un toque en su agenda. El familiar de confianza (cuidador principal) en casos justificados.

## Qué problema resuelve y por qué se decidió

"Primera HU que escribe **cumplimiento**. Hasta hoy el sistema no sabía si se hizo" (`odd/tasks/hu-019-confirmar-actividad.md`). Toda la propuesta del producto se sostiene en saber si la rutina se cumple: las alertas por omisión (HU-020), el avance (HU-022) y la propia confianza en la alerta SOS (HU-026) necesitan esta marca. Y corresponde al adulto mayor hacerla: el producto no organiza a la persona, la acompaña.

## Cómo está hecho

- **Rutas**: `PUT` y `DELETE` sobre `/api/seniors/:id/activities/:activityId/completion` (ver `docs/activities-api.md`).
- **Reloj inyectado**: la marca se escribe con el reloj del caso de uso, no con el reloj automático de la biblioteca de persistencia ("como en todo el slice") para que la hora registrada sea la del dominio, probado con relojes congelados.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Solo la ocurrencia aprobada del día local de hoy | Se marca lo que corresponde a HOY para esa persona (con su zona horaria); nada de marcar "por adelantado" ni lo de otras fechas. |
| Idempotente y no reescribible en el día | Dos toques no dejan dos marcas; y una vez marcada hoy, la hora no se mueve (quién la marcó antes queda como evidencia). |
| `409 ACTIVITY_DAY_CLOSED` para el pasado | El pasado es historial: no se abre a reescritura. |
| `409 ACTIVITY_COMPLETION_CONFLICT` por carrera | Si dos actores marcan o deshacen a la vez, la segunda escritura condicional falla con un error claro; no hay estado ambiguo. |
| Deshojar solo hoy | El deshacer es un correctivo de la cerrar del día; el pasado pertenece a la bitácora y al historial médico. |

## Estado

Servidor implementado y probado. Detalles de la pantalla (botón grande, feedback visual) van para el cliente móvil.

## Con qué se conecta

- **HU-017** (solo se marca una actividad aprobada) y la agenda de **HU-018**.
- **HU-020**: la omisión se define por falta de esta marca.
- **HU-022**: el avance del día/semana/mes se computa con estas marcas.

<!-- ============ END: hus/HU-019-confirmar-una-actividad-cumplida.md ============ -->


<!-- ============ BEGIN: hus/HU-020-alerta-por-omision.md ============ -->

# HU-020 · Alerta por omisión de actividades

## Resumen

El familiar puede consultar, para un día dado, qué actividades aprobadas del adulto mayor no se marcaron como cumplidas tras su hora más un margen de gracia configurable. Es la lista de "vencidas".

## Quién la usa

El familiar, desde el panel, para el día en curso u otro día.

## Qué problema resuelve y por qué se decidió

El cuidado por comprometido a reaccionar: si la pastilla de las 8 no se marca a las 8:30, el familiar debe enterarse. El sistema "clasifica la agenda del día en **Pendiente / Completada / Vencida** y expone el conjunto de actividades omitidas" (`odd/tasks/hu-020-alerta-omision.md`). Se decidió calcular la omisión en el servidor (sigue lecturas, no inventa estados) y no falsificar notificaciones.

## Cómo está hecho

- **Módulo**: `activities`.
- **Ruta**: `GET /api/seniors/:id/omissions?date=YYYY-MM-DD` (ver `docs/activities-api.md`).
- **Margen de gracia configurable**: `OMISSION_GRACE_MINUTES` es una constante del dominio del servidor (`OMISSION_GRACE_MINUTES = 30` en `backend/src/modules/activities/domain/omission.ts`): minutos que se le dan al adulto mayor después de la hora antes de declarar la omisión. El anteproyecto preveía veinte minutos ajustables por el familiar; la implementación actual los fijó en treinta como constante de dominio (ver la sección de alineamiento del `README.md` del dossier).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Sin instalación de canales en este paso | "El backend hoy no tiene tiempo real y fingir un push es mentir la entrega": la entrega de la alerta (por el canal autenticado o notificaciones) se suma cuando la fase de entrega está lista; no se inventa una promesa que el sistema no sostiene. (La entrega real de avisos llega con el canal de HU-026/HU-028.) |
| Lectura idempotente: no marca "avisado" | El punto es un dato, no un suceso: se le puede preguntar dos veces y responde igual. El aviso visual del panel no depende de una marca persistida. |
| Margen de gracia configurable, no fijo | Un laboratorio no es leve igual para todos: la gracia se ajusta por configuración sin cambios de código. |
| Una actividad retirada no genera omisión |Coherencia con el soft-delete de HU-016: lo retirado no es parte de la rutina. |

## Estado

Servidor implementado y probado. La entrega como notificación al teléfono del familiar queda ligada al canal en tiempo real.

## Con qué se conecta

- Lee ausencias de marcas de **HU-019** sobre actividad aprobada de **HU-017**.
- Comparte módulo y sesión con la agenda (**HU-018**) y la bitácora (**HU-022**).

<!-- ============ END: hus/HU-020-alerta-por-omision.md ============ -->


<!-- ============ BEGIN: hus/HU-021-nota-en-la-bitacora.md ============ -->

# HU-021 · Registrar una nota en la bitácora

## Resumen

El familiar escribe una nota de lo que pasó con el adulto mayor (cómo durmió, qué comió, un comentario del médico). La nota se guarda en la bitácora, con la fecha del día y quiénes la escribieron.

## Quién la usa

El familiar vinculado (cualquier rol del vínculo, no solo el cuidador principal). La nota la verán los demás familiares y el propio adulto mayor.

## Qué problema resuelve y por qué se decidió

"En el sistema no había ningún lugar donde un familiar escribiera lo que pasó" (`odd/tasks/hu-021-nota-bitacora.md`). La memoria compartida de la familia es parte del cuidado: enterarse de lo que otro familiar ya hizo evita duplicar esfuerzos y sostiene el seguimiento médico (HU-022 lo convierte en avance e historial).

## Cómo está hecho

- **Módulo nuevo**: `logbook` (bitácora), con su propio módulo hexagonal.
- **Ruta**: `POST /api/seniors/:id/logbook`, cuerpo con `{ content }` y opcional `date` (ver `docs/logbook-api.md`).
- **Colección** `logentries` con marcas de tiempo manuales (`timestamps: false`): `createdAt` se escribe una sola vez al crear y ninguna lectura lo reescribe.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Notas de 1 a 1000 caracteres, validado en el servidor | El límite protege la base y la pantalla; el servidor no confía en el cliente para aplicarlo. |
| `createdAt` y `createdBy` los pone el servidor | La autoría y el momento de una nota médica no se piden al cliente: son una sola escritura por pedido, sin replicas posibles. |
| Cualquier rol del vínculo puede escribir | La familia es un equipo; restringir la escritura al cuidador principal desincentivaba el uso. La moderación la resuelven las personas editando borrar si hiciese falta. |
| Campo inesperado en el cuerpo → `400 INVALID_BODY` con el detalle del campo | El contrato es estricto: una nota no puede mentir sobre quién la escribe ni cuándo; el error explica qué campo sobró. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- **HU-022** es su lectura (bitácora del día, avance e historial).
- Usa el mismo guard de actor por vínculo que el bloque de actividades y la bitácora.

<!-- ============ END: hus/HU-021-nota-en-la-bitacora.md ============ -->


<!-- ============ BEGIN: hus/HU-022-bitacora-del-dia-y-avance.md ============ -->

# HU-022 · Bitácora del día, avance e historial

## Resumen

El familiar (y el adulto mayor) pueden leer las notas de un día, y consultar el avance de cumplimiento de la rutina por día, semana o mes. El pasado queda consultable como historial.

## Quién la usa

El familiar, desde el panel. El adulto mayor puede consultar las notas en su aplicación.

## Qué problema resuelve y por qué se decidió

Cierra el par de la bitácora: es la **lectura** de lo que HU-021 abrió para escribir. Y añade la mirada longitudinal: "¿cómo ha ido el cumplimiento esta semana? ¿qué días se saltó la caminata?". Ese dato es el que se muestra a un médico o a un apoyo profesional, y por eso se decidió computar el avance desde la zona del perfil del propio adulto mayor, nunca desde la del familiar que consulta.

## Cómo está hecho

- **Rutas** (ver `docs/logbook-api.md`):
  - `GET /api/seniors/:id/logbook?date=` → notas del día.
  - `GET /api/seniors/:id/progress?period=day|week|month&date=` → avance de cumplimiento.
- **Índice** `{seniorId, date, createdAt}` para la lectura por día ordenada.
- El detalle de un día pasado se sirve con la misma ruta (parámetro de fecha), sin ruta extra.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Orden de las notas explícito por `createdAt` | El orden de la bitácora es parte del sentido de la narrativa; se fijó en el contrato y se probó, no se lo deja a la voluntad de la base de datos. |
| El periodo inválido se rechaza antes de la autorización | Preguntar "¿puedo leer esto?" con un `period=annum` no tiene sentido: el error de forma se resuelve primero, con `400 INVALID_PERIOD`. |
| Avance computado desde la zona del perfil | El "día" del adulto mayor no es el del familiar (que puede viajar o vivir en otra zona); la medición se centra en la persona cuidada. |
| Los tres periodos (día/semana/mes) y no más | Suficiente para el seguimiento real; añadir granularidades introduce consultas caras y sin demanda comprobada. |

## Estado

Servidor implementado y probado.

## Con qué se conecta

- Lee las notas de **HU-021**, las marcas de **HU-019** y las omisiones de **HU-020**.
- Esta lectura es la que se comparte con un profesional externo (soporte histórico del cuidado).

<!-- ============ END: hus/HU-022-bitacora-del-dia-y-avance.md ============ -->


<!-- ============ BEGIN: hus/HU-023-boton-de-llamada.md ============ -->

# HU-023 · Botón de llamada (solo pantalla)

## Resumen

El adulto mayor tiene siempre a mano un botón grande que abre el teléfono de su su aplicación (o del dispositivo) con el número de su contacto de emergencia ya marcado.

## Quién la usa

El adulto mayor, desde la pantalla principal de su aplicación.

## Qué problema resuelve

La emergencia más común no es digital: es llamar. La persona mayor no navega menús ni recuerda números; el botón permanente y grande reduce la llamada a dos toques.

## Cómo está hecho

- No hay **ninguna pieza de servidor ni modelo nuevo**: el contacto de emergencia ya vive en el perfil del adulto mayor (se carga con el perfil, HU-007), y abrir el marcador del teléfono también es función del sistema operativo.
- Es cronológicamente la historia más simple del bloque de seguridad: botón permanente (48 unidades mínimas de área táctil, más grande que el estándar habitual por accesibilidad), solo pantalla, sin permisos extra.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Sin pieza de servidor | No hay nada que un servidor pueda ofrecer: llamar es del teléfono. Añadir una API sería infraestructura sin propósito. |
| No mostrar el botón si no hay contacto registrado | Un botón que no funciona es una trampa cruel para una persona mayor; si el perfil no tiene contacto, el botón no se pinta (regla de la pantalla, `docs/backlog.md`). |
| Sin permisos extra del teléfono | Abrir el marcador con el número es una acción pública de la plataforma; no se pide al usuario conceder nada. |

## Estado

Cliente móvil pendiente. **Sin documento de tarea propio** en el repositorio (no hay trabajo de servidor); se documenta para completar el mapa.

## Con qué se conecta

- Lee el contacto de emergencia del perfil (HU-007).
- Complementa, no reemplaza, la alerta SOS (**HU-024**): llamar es para la emergencia humana; la alerta SOS es para que la familia se entere aunque el adulto mayor no pueda hablar.

<!-- ============ END: hus/HU-023-boton-de-llamada.md ============ -->


<!-- ============ BEGIN: hus/HU-024-alerta-sos.md ============ -->

# HU-024 · Alerta SOS por presión sostenida

## Resumen

El adulto mayor mantiene presionado un botón unos segundos y la alerta de emergencia queda registrada en el servidor, con su hora de activación. Solo puede existir **una** alerta abierta por adulto mayor: la segunda activación mientras hay una abierta no la duplica.

## Quién la usa

El adulto mayor dispara la alerta. El familiar la detecta (y las coordinaciones con la HU-026 la llevan a su teléfono en tiempo real).

## Qué problema resuelve y por qué se decidió

"La alerta llega al servidor con su hora de activación y puede leerse" (`odd/tasks/hu-024-sos-presion-sostenida.md`, criterio del backlog). Para una primera entrega se decidió que la **persistencia y legibilidad** del aviso de emergencia fuera sólida y verificada, y no prometer la entrega instantánea a un canal que aún no existía: ni obrar de más (notificar en falso) ni de menos (no poder responder la pregunta "¿hay una emergencia abierta?").

## Cómo está hecho

- **Módulo nuevo**: `sos`.
- **Rutas** (ver `docs/sos-api.md`): `POST /api/seniors/:id/sos` con `activatedAt` opcional en formato ISO-8601, y `GET /api/seniors/:id/sos` de lectura.
- **Colección** `sosalerts` con escritura condicional.
- **Índice único parcial** `{seniorId, status}` solo sobre las alertas activas: hace imposible, a nivel de base de datos, tener dos alertas abiertas.
- La presión sostenida y su cancelación son de la aplicación móvil; el servidor recibe la activación.

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| La alerta queda persistida y legible: "ni push, ni socket, ni correo" en este paso | Honestidad de entrega: la persistencia es lo verificable con pruebas; la entrega aparece en HU-026 sobre esa base. |
| Índice único parcial para la alerta activa única + traducción del conflicto de base a `null` | "No hay segunda abierta" es una garantía del motor y no una pensionado leída antes de escribir (leer-decidir-escribir permitía carreras); la carrera de dos SOS simultáneos al mismo senior queda cerrada por la base. |
| La hora de activación llega del cliente y se preserva en dos formatos | El teléfono del adulto mayor puede ser tocado sin conexión: la alerta reenvía su hora original. El servidor respeta esa hora (no la sustituye por la hora de llegada) para que la línea de tiempo sea la real. |
| Aceptación de presionado por un solo botón, cancelable en 3 segundos | El adulto mayor tiene temblores: un toque corto accidental no debe activar; pero cancelButton en la pantalla, no en el servidor, por rapidez. |

## Estado

Servidor implementado y probado (la cancelación es de pantalla).

## Con qué se conecta

- **HU-026** construye sobre esta alerta el canal en tiempo real y la atención.
- **HU-027**: la ubicación del momento de la alerta viaja embebida con el SOS.

<!-- ============ END: hus/HU-024-alerta-sos.md ============ -->


<!-- ============ BEGIN: hus/HU-025-tarjeta-de-auxilio.md ============ -->

# HU-025 · Tarjeta de auxilio médico (solo pantalla)

## Resumen

Una vista de la aplicación del adulto mayor que muestra su ficha médica (grupo sanguíneo, condiciones, medicamentos, contacto) legible de un vistazo, pensada para mostrarse a un tercero en una emergencia.

## Quién la usa

El adulto mayor (la muestra) y cualquier persona que la atienda (la lee).

## Qué problema resuelve

En una urgencia real, la información médica útil debe estar disponible **sin credenciales** (una mujer inconsciente no puede "iniciar sesión") y de preferencia **sin conexión** (la urgencia no espera a la red). Se decidió que esta tarjeta sea una vista del dispositivo, alimentada por la ficha.

## Cómo está hecho

- No hay pieza de servidor nueva: la ficha médica ya se sirve por su ruta (`GET /api/seniors/:id/medical`, creada en HU-005/007), y el sistema descargó y guardó la ficha en la aplicación (copia local para consulta sin red).
- **Sin documento de tarea propio**: no hay trabajo de servidor; el detalle de miembro quiénes ven qué campo ya lo resuelve la proyección del servidor (la ficha médica está excluida de la proyección pública del perfil).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Vista de pantalla, no página web pública | La ficha es un dato sensible de salud: no es una URL que se comparta, es una vista del teléfono del titular, la persona la lleva consigo. |
| La proyección pública del perfil no incluye la ficha médica | El dato clínico viaja solo por su ruta protegida; jamás dentro del "perfil público". |
| Copia local (sin conexión) | La urgencia no espera; El precio es que la copia puede estar desactualizada, y se acepta y se documenta. |
| Solo los campos que el titular consintió compartir | Coherente con el modelo de consentimiento de la Ley 1581 del proyecto: el titular decide qué compartir de su ficha. |

## Estado

Cliente móvil pendiente.

## Con qué se conecta

- Lee la ficha médica servida desde **HU-005/HU-007**.
- Complementa el SOS (**HU-024**): la alerta avisa a la familia; la tarjeta informa a quien está atendiendo.

<!-- ============ END: hus/HU-025-tarjeta-de-auxilio.md ============ -->


<!-- ============ BEGIN: hus/HU-026-recibir-y-atender-la-alerta.md ============ -->

# HU-026 · Recibir y atender la alerta SOS (canal autenticado en tiempo real)

## Resumen

Cuando el adulto mayor dispara la alerta SOS, el familiar la recibe en su teléfono en tiempo real. Puede marcarla como atendida (con quién y cuándo). El canal por el que llega la alerta está autenticado: ninguna alerta llega a un cuidador ajeno.

## Quién la usa

El familiar vinculado, desde su aplicación. El servidor ejecuta la atención y el envío por el canal.

## Qué problema resuelve y por qué se decidió

"Un canal en tiempo real **AUTENTICADO** donde ninguna alerta llega a un cuidador ajeno" (`odd/tasks/hu-026-recibir-atender-alerta.md`, criterio del proyecto). La urgencia se sabe al instante o no sirve: una alerta que se consulta "cuando se acuerde uno" no es una alerta. Y además la identidad del que escucha se verifica: un ataque que suplantara un cuidador no puede recibir alertas de una persona que no es su vínculo.

## Cómo está hecho

- **Módulo**: `sos`.
- **Ruta**: `POST /api/seniors/:id/sos/attend` — idempotente: atender ya atendida es un éxito sin efectos, y recibe quién atendió y cuándo.
- **Canal en tiempo real**: Socket.IO sobre el mismo servidor web (HTTP), con un **handshake que exige el token JWT** — la misma verificación de firma y de versión de sesión que el guard HTTP — y una sala por conjunto de vínculos.
- **Evento `sos-alert`** con la misma representación que la respuesta HTTP, publicado tras una escritura exitosa.
- La audiencia de la sala se calcula al momento de publicar: quien se acaba de desvincular no recibe el siguiente evento (probado).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Reutilización del guard del HTTP para el canal | Ya existe un mecanismo verificado de identidad; duplicarlo para el socket habría sido introduce dos versiones de la misma seguridad. El canal que una vez filtró alertas entre cuidadores sin auth es lección incorporada como regla dura del flujo de trabajo. |
| La sala es por vínculos, calculada en el momento de publicar | Si dependiera de "quién está conectado", un familiar que entró antes de un cambio no estaría: se calcula audiencia fresca en cada publicación. |
| El evento sale tras una escritura exitosa, no antes | Se envía la alerta cuando el sistema ya está seguro de que la alerta es real y legible en la base; no se emite "optimista" y se corrige después. |
| El canal no reemplaza la lectura | La ruta `GET …/sos` sigue siendo la fuente de verdad; si el canal falla, la app refresca por lectura. Un canal es una optimización del aviso, no una autoridad. |
| Notificaciones móviles vía puerto `PushNotifierPort` | La infraestructura de notificaciones (Firebase Cloud Messaging) entrará cuando exista el proyecto cloud; hoy el adaptador de consola sirve para desarrollo. El cambio es de adaptador, el caso de uso no se toca. |

## Estado

Servidor implementado y probado (atención, canal autenticado, audiencia, idempotencia). Notificación push real pendiente del proyecto de nube.

## Con qué se conecta

- Consume la alerta de **HU-024**.
- Usa la sesión y la versión de sesión de **HU-003** y la audiencia de vínculos de **HU-005/HU-011/HU-012**.
- El mismo `io` y el patrón de audiencia alimenta el aviso de desconexión de **HU-028**.

<!-- ============ END: hus/HU-026-recibir-y-atender-la-alerta.md ============ -->


<!-- ============ BEGIN: hus/HU-027-ubicacion-y-seguimiento.md ============ -->

# HU-027 · Ubicación del adulto mayor, con consentimiento y retención

## Resumen

Con el consentimiento previo del adulto mayor, el teléfono envía periódicamente su ubicación —el anteproyecto fija la cadencia en **cada treinta minutos** (secciones 5.2, 5.4 y 5.6)—, y la del momento exacto de la alerta viaja también pegada a la alerta SOS. El familiar puede verla. Los puntos de seguimiento se **purgan a los 30 días**; el punto pegado a una alerta de emergencia no entra en esa purga. El titular puede revocar el consentimiento en cualquier momento.

## Quién la usa

El adulto mayor envía la ubicación desde su teléfono; el familiar la consulta en el mapa del panel.

## Qué problema resuelve y por qué se decidió

En una emergencia, saber dónde está la persona es la información que decide la respuesta (a qué hospital llevarla, a qué barrio ir). Pero la ubicación es uno de los datos más sensibles de la Ley 1581 de 2012 (Colombia): se decidió entonces que la ubicación será **unan ventaja opt-in granular** ("los puntos de seguimiento se purgan a los **30 días**... la ubicación adjunta a una alerta SOS **no** entra en esa purga", `odd/tasks/hu-027-ubicacion-seguimiento.md`), con consentimiento revocable, retención acotada y solo el punto de emergencia conservado sin plazo porque sostiene la evidencia de la urgencia.

## Cómo está hecho

- **Módulo nuevo**: `location` (aparte de `sos`, porque las reglas del dato son distintas).
- **Colección** `locationpoints` con índice por `(seniorId, capturedAt)` para consultas, y por `capturedAt` para la purga.
- **Rutas** (ver `docs/location-api.md`): `POST /api/seniors/:id/location` (enviar punto); `POST /api/seniors/:id/location-consent` y su `DELETE` (otorgar/revocar).
- **Purga**: caso de uso `PurgeLocationPoints` con reloj inyectado, expuesto también como script en `backend/scripts/` para que un programador de tareas del sistema (cron) lo dispare.
- La ubicación de la emergencia va embebida en la creación del SOS (`POST /api/seniors/:id/sos`).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| Retención en una sola constante del dominio (`LOCATION_RETENTION_DAYS = 30`) compartida por la purga y la ventana de aceptación de puntos | Una sola definición evita que el plazo se disocie: un punto más viejo que 30 días se rechaza al enviarlo, no se guarda "para purgarlo luego". |
| Una prueba lee el texto de los contratos y exige que diga el mismo plazo que la constante | El documento para humanos y el código no se reconcilian a mano: una prueba los llamado a coincidir, de modo que cambiar uno sin el otro rompe la prueba. |
| Revocar el consentimiento borra **solo los puntos de seguimiento** de ese perfil, no los de la alerta SOS | El compartimiento consentido se retira porque la persona lo pide; la evidencia de la emergencia se conserva con su justificación legal independiente. |
| Sin índice TTL ni barrido interno: "la purga es un script idempotente que dispara un cron" | La eliminación el la retención es una decisión operativa (el despliegue decide cuándo); un barrido interno del proceso añadiría concurrencia dentro del servidor sin beneficiar a la familia. Lo comprobado es que el script puede ejecutarse sin cometer daen dos veces seguidas. |
| Un solo código `400 INVALID_LOCATION` para toda la validación del punto | La ubicación es un par (latitud, longitud) con rangos fijos; el detalle del fallo no le sirve al emisor, y un error único hace el contrato más simple. |
| Desvincular el dispositivo detiene el latido y por tanto la ubicación, y sube la versión de sesión | Coherencia del ciclo de vida: sin vínculo, no hay segumiento ni credenciales de envío. |

## Estado

Servidor implementado y probado. Pantalla del mapa pendiente del cliente móvil.

## Con qué se conecta

- Requiere el vínculo y el consentimiento de **HU-009** (canje) y aporta consentimiento revocable propio.
- Registra el latido que **HU-028** lee (también lo marca el envío de ubicación).
- La emergencia con ubicación va con **HU-024**.
- Desvincular el teléfono (**HU-012**) detiene el seguimiento.

<!-- ============ END: hus/HU-027-ubicacion-y-seguimiento.md ============ -->


<!-- ============ BEGIN: hus/HU-028-aviso-de-desconexion.md ============ -->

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

<!-- ============ END: hus/HU-028-aviso-de-desconexion.md ============ -->


<!-- ============ BEGIN: hus/HU-029-y-HU-030-funcionamiento-sin-conexion.md ============ -->

# HU-029 y HU-030 · Funcionamiento sin conexión (cola local, solo cliente)

## Resumen

Lo que el teléfono del adulto mayor deba enviar (cumplimientos de actividades, notas de estado, la ubicación pendiente) se guarda primero en una cola local dentro del dispositivo; si no hay red, espera; cuando la señal vuelve, la cola se vacía enviando todo en orden, y el aviso de desconexión (HU-028) entra en acción mientras tanto.

## Quién la usa

El adulto mayor, sin darse cuenta: su aplicación sigue funcionando igual con o sin señal; el familiar solo nota que los datos llegan tarde cuando la conexión regresa.

## Qué problema resuelve y por qué se decidió

En las zonas rurales del Cauca la cobertura es irregular. Sin esta capacidad, una conexión inestable convertiría la agenda en algo también inestable: un cumplimiento que no se registra se convierte en una falsa alerta por omisión, y una ubicación perdida en una emergencia fallida. El anteproyecto la integra **de forma explícita en el alcance** ("Funcionamiento sin conexión con cola local, HU-029 a HU-030", sección 5.2, Tabla 1) y la asigna al sprint 2, junto con las actividades y la bitácora, "porque es la infraestructura que ambas necesitan".

## Cómo está hecho

- **Todo el trabajo es del cliente móvil** (React Native): la cola vive en el almacenamiento local del teléfono y la sincronización es un proceso de la aplicación, no del servidor.
- **Del servidor** no se agrega nada: la sincronización es cola FIFO (primero entra, primero sale) sobre los mismos endpoints ya existentes; el servidor tampoco puede saber que un mensaje llegó "con retraso" salvo por su propia marca de tiempo.
- La conectividad a la API por HTTPS y el aviso de desconexión del servidor (HU-028) complementan la otra cara del problema (informar al familiar de la caída de señal).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| La cola es del cliente, no del servidor | El servidor no puede retener datos que no han llegado; la cola tiene que vivir donde nace el dato (el teléfono). |
| Se construye junto a actividades y bitácora | El anteproyecto lo declara así en su Tabla 2: no es un módulo aislado, es la infraestructura que sostiene el uso cotidiano. |
| La sincronización respeta el orden de envío | El cumplimiento de "a las 8" no puede llegar después de que el servidor procese el de "a las 9": el orden de la rutina es parte del registro. |
| El aviso de desconexión se deriva del silencio del latido (HU-028) | La cola y el latido se coordinan: mientras hay cola pendiente, es señal de que faltó conexión; el familiar puede enterarse sin esperar a que la app se sincronice. |

## Estado

Cliente móvil pendiente; este es uno de los entregables clave de la aplicación del adulto mayor. Al cierre de este análisis no había lógica de servidor que implementar (por diseño).

## Con qué se conecta

- Alimenta HU-019 (cumplimientos entre varios intentos), HU-021 (el envío de ubicación pendiente) y HU-009/HU-012 (vínculo y desvinculación: la cola no envía datos si el vínculo ya no existe).
- El anteproyecto la declara en los límites de conectividad de la sección 5.6.

<!-- ============ END: hus/HU-029-y-HU-030-funcionamiento-sin-conexion.md ============ -->
