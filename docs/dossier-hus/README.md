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
