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
| `hus/HU-001-registro-del-familiar.md` … `hus/HU-028-aviso-de-desconexion.md` | Un archivo por historia de usuario, con la misma estructura en todos. |

Las historias siguen el orden en que se planificaron y construyeron, agrupadas en tres etapas del proyecto:

1. **Identidad y vínculos** (HU-001 a HU-012): cuentas, sesiones, correos, vínculos entre familiares y el adulto mayor, y la conexión del teléfono mediante códigos QR.
2. **Rutina diaria y registro** (HU-013 a HU-022): creación y seguimiento de actividades, avisos de omisión y bitácora compartida.
3. **Seguridad personal y estado del dispositivo** (HU-023 a HU-028): botón de llamada, alertas de emergencia (SOS), ubicación consentida y aviso de desconexión.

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

## Qué significa cada estado

Al cierre de este análisis el código del servidor (backend) está terminado para todas las historias que le corresponden; lo que sigue pendiente son las pantallas del teléfono (el cliente móvil). En cada archivo se indica:

- **Estado del servidor**: implementado y con pruebas.
- **Estado en pantalla**: pendiente, o que no requiere trabajo del servidor porque es solo de la aplicación.
- **Historias solo de pantalla**: HU-006, HU-023 y HU-025 no tienen lógica de servidor propia ni documento de tarea en el repositorio; se documentan igualmente porque explican decisiones de la aplicación.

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
