# Historias de Usuario — Plataforma de Acompañamiento para Adultos Mayores

**Producto:** plataforma web y aplicación móvil de acompañamiento no presencial para personas adultas mayores, con rutinas y actividades por categorías (medicina, comida, ejercicio, cita), recordatorios, panel web del familiar, alertas de emergencia con ubicación consentida y funcionamiento sin conexión.
**Alcance de este documento:** secuencia canónica de **38 historias de usuario**, resultado de la reestructuración del backlog descrita en `docs/propuesta-reestructuracion-jira.md`. El contenido del modelo (adulto mayor sin credenciales, único familiar con cuenta, actividades genéricas con categorías, ubicación capturada solo al pedir ayuda) está fundamentado en `contexto/situacion_actual.md`; la disciplina de redacción (criterios observables, dependencias explícitas, reglas de negocio con valores) toma de `contexto/pre_aprobada.md` su forma, no su contenido.
**Numeración:** la secuencia local del repositorio manda y se extiende de 30 a 38; las historias de Jira se renumeran contra ella (ver «Renumeración 30 → 38» y la nota del mapeo de Jira).
**Criterio de orden:** las historias están numeradas en el orden en que deben desarrollarse (dependencias primero), no en el orden en que se descubrieron.
**Entrega:** cada historia entra en producción como un slice revisable; el corte, los tamaños y las ramas están en `docs/plan-de-slices.md`.

## Cómo se ordenó el backlog

El orden responde a tres reglas aplicadas en este orden de prelación:

1. **Dependencia técnica primero.** Ninguna historia aparece antes de aquello que necesita para existir: no hay capa de datos sin base de datos conectada, no hay panel web sin sesión, no hay actividades del día sin vinculación ni consentimiento, y no hay alertas recibidas sin botón de ayuda.
2. **Riesgo de retrabajo.** Se adelanta lo que, si se deja para el final, obliga a rehacer trabajo ya hecho: la capa de datos contra la base externa va antes que los módulos, y el consentimiento va antes que cualquier captura de datos.
3. **Valor para el usuario antes que presentación.** El núcleo del cuidado (rutinas, recordatorios, cumplimiento, emergencias) precede a la vitrina (presentación, botón de acceso) y al soporte de pruebas (usuarios demo, contenidos).

Escala de prioridad usada:

| Prioridad | Significado |
| --- | --- |
| **P0** | Bloqueante: sin esto no existe producto, ni datos persistentes, ni acceso seguro. |
| **P1** | Núcleo: funcionalidad central del acompañamiento. |
| **P2** | Soporte: facilita el uso, las pruebas o la comunicación, pero el producto funciona sin ello. |
| **P3** | Cierre: depende de una decisión externa o de material provisto por terceros. |

Estados: `Implementada (local, modelo anterior)` (existe un equivalente funcional sobre almacenamiento provisional, construido antes de la reestructuración), `Pendiente de rediseño` (existe un equivalente funcional que contradice el modelo fundamentado y debe rehacerse) y `Pendiente` (no implementada). Solo el acceso y la lectura del panel tienen equivalentes implementados sobre almacenamiento provisional; ninguna de esas implementaciones es la fuente de verdad hasta cerrar la capa de datos externa.

### Secuencia por épicas

| Grupo | Historias | Foco |
| --- | --- | --- |
| Fundaciones de datos | HU-01, HU-02, HU-15 | Base externa, conexión segura y persistencia contra ella |
| Épica 1 — Identidad y vinculación | HU-03 a HU-14 | Cuenta del familiar, correo, sesión, perfil, código de vinculación, consentimiento y desvinculación |
| Épica 2 — Rutinas y cumplimiento | HU-16 a HU-23 | Agenda del adulto mayor, gestión de actividades, recordatorios y funcionamiento sin conexión |
| Épica 2 — Panel web del familiar | HU-24 a HU-27 | Estado y avance del día, historial y aviso de incumplimiento |
| Épica 3 — Alertas y botón SOS | HU-28 a HU-34 | Botón de ayuda, envío con mala conexión, alertas, ubicación al pedir ayuda y notificaciones |
| Cierre | HU-35 a HU-38 | Validación en dispositivo físico, presentación, usuarios demo y contenidos |

## Parámetros de arquitectura (restricciones del proyecto)

Estos parámetros son decisiones de diseño ya tomadas y condicionan todas las historias; ninguna solución puede contradecirlos.

| Parámetro | Definición |
| --- | --- |
| **P1 — Base de datos externa independiente** | La información del sistema reside en una base de datos propia, externa a la aplicación, con la que el sistema se comunica a través de su capa de servicios. La base de datos no forma parte del cliente: la aplicación no la embebe ni la replica como fuente de verdad. Su aprovisionamiento y su conexión se gestionan como historias de usuario propias (HU-01 y HU-02). |
| **P2 — Persistencia local no es la fuente de verdad** | El almacenamiento del dispositivo se admite solo como caché o como apoyo de desarrollo, nunca como repositorio definitivo de los datos del adulto mayor. |
| **P3 — Contrato único de acceso a datos** | Web y móvil consumen el mismo contrato de servicios; el detalle de la base de datos queda encapsulado del lado del servidor y no se expone al cliente. |
| **P4 — Sin acceso directo del cliente a la base** | Ningún cliente abre conexiones a la base de datos: toda lectura y escritura pasa por la API del backend, que aplica validación y control de acceso. |

## Actores y roles

Se conservan los roles existentes; no se crean roles nuevos. Las responsabilidades y privilegios se reparten entre ellos según el modelo fundamentado (`docs/propuesta-reestructuracion-jira.md`, sección 3):

| Rol | Destino en el modelo | Responsabilidades y privilegios |
| --- | --- | --- |
| `familiar` | **Conservado; es el rol principal** | Único con cuenta. Administra perfil, actividades, vínculos, panel, alertas y desvinculación. Absorbe la administración que antes se repartía con el cuidador en la web. |
| `cuidador` | **Conservado, sin cuenta propia** | Persona que opera presencialmente la app del adulto mayor (vinculación asistida, ayuda al marcado). Actúa sobre la app vinculada, no sobre la web. Ya no requiere registro propio. |
| `adulto_mayor` | **Conservado, sin credenciales** | Usuario final de la app vinculada: ve su agenda, recibe recordatorios, marca cumplidos, pide ayuda. Nunca escribe correo ni contraseña. |
| `administrador` | **Fuera del alcance funcional; conservado solo como cuenta de demostración** | La vista global pasa a ser privilegio exclusivo de la cuenta demo de evaluación; no forma parte de la funcionalidad entregable ni del anteproyecto. |

---

# Fundaciones de datos

Sin base de datos creada y conectada no hay dónde persistir nada, y todo lo demás se construiría sobre almacenamiento local, que es desechable. La capa de persistencia (HU-15) se construye antes de los módulos para que todos los CRUD se apoyen en ella.

## HU-01 — Crear y aprovisionar la base de datos externa

**Como** responsable técnico del proyecto,
**quiero** crear y aprovisionar una base de datos externa e independiente para la plataforma,
**para** que la información del adulto mayor tenga un repositorio propio, duradero y separado de las aplicaciones cliente.

**Criterios de aceptación**

1. Existe una instancia de base de datos dedicada al proyecto, alojada fuera del cliente web y de la aplicación móvil, alcanzable solo desde el backend.
2. Se define y versiona el esquema de datos de las entidades del modelo: cuenta, perfil, vinculación, actividad, ocurrencia, evento de cumplimiento, alerta y consentimiento.
3. El esquema se aplica de forma reproducible sobre el motor declarado en `backend/prisma/schema.prisma`; una instancia nueva se deja operativa con un único procedimiento documentado y versionado, sin pasos manuales no registrados.
4. El esquema declara las restricciones de integridad necesarias: correo único por cuenta, referencias obligatorias al perfil del adulto mayor en los registros vinculados y borrado coherente de los datos dependientes.
5. Se crea un usuario de aplicación con permisos mínimos sobre el esquema, distinto del usuario administrador, y no se reutilizan credenciales de otros entornos.
6. Existen entornos separados para desarrollo y producción, y la base de producción no se usa con datos de prueba.
7. El procedimiento de creación y aprovisionamiento queda documentado en el repositorio, incluyendo cómo restaurar una copia de respaldo.

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** nada (primer paso del proyecto)

## HU-02 — Conectar el backend con la base de datos externa

**Como** responsable técnico del proyecto,
**quiero** que el backend establezca y administre la conexión con la base de datos externa,
**para** que la aplicación lea y escriba información de forma segura, sin exponer credenciales ni detalles de la base al cliente.

**Criterios de aceptación**

1. La cadena de conexión y las credenciales se leen de variables de entorno del servidor; no existen en el código, en el cliente ni en archivos versionados del repositorio.
2. El repositorio incluye un archivo de ejemplo de variables de entorno con todas las claves necesarias y valores vacíos o de ejemplo.
3. La conexión se establece al iniciar el backend, se reutiliza de forma controlada y se cierra de forma ordenada al detener el proceso.
4. Existe una verificación de salud de la conexión que responde en estado correcto o en falla, y el arranque informa con claridad si la base de datos no está accesible.
5. Los errores de conexión se registran sin exponer credenciales ni cadenas de conexión completas, y producen una respuesta de error controlada en lugar de una caída del servicio.
6. La conexión viaja cifrada y las credenciales pueden rotarse sin cambios de código, solo actualizando las variables de entorno.
7. La aplicación cliente nunca establece conexión directa con la base de datos: todo acceso se resuelve a través de la API del backend (parámetro P4).

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** HU-01

---

# Épica 1 — Identidad y vinculación

Todo dato del adulto mayor pertenece a alguien, no debe ser visible para cualquiera y no se guarda sin consentimiento registrado. La familia es la única con cuenta; el adulto mayor se vincula sin credenciales.

## HU-03 — Registrarme como familiar

**Como** familiar de un adulto mayor,
**quiero** crear mi cuenta con mi correo y una contraseña,
**para** administrar las actividades y alertas de mi familiar.

**Criterios de aceptación**

1. Con un correo y una contraseña válidos, se crea la cuenta y se ve un mensaje de bienvenida.
2. Si el correo tiene un formato inválido, se ve «Escribe un correo válido» y no se crea la cuenta.
3. Si el correo ya tiene una cuenta, se ve «Este correo ya tiene una cuenta» con un enlace para iniciar sesión.
4. La contraseña debe tener mínimo 8 caracteres, con letras y números; si no los cumple, se ve la regla explicada.
5. No se puede terminar el registro sin aceptar la política de privacidad y el tratamiento de datos.
6. Si se pierde la conexión al enviar el formulario, se ve un mensaje de error y se conserva lo escrito.

**Regla de negocio:** un correo solo puede tener una cuenta (sin distinguir mayúsculas). Se registra la fecha y la versión de la política aceptada.

**Prioridad:** P0 · **Estado:** Implementada (local, modelo anterior) · **Depende de:** HU-01, HU-02 (para la versión definitiva)

## HU-04 — Confirmar mi correo electrónico

**Como** familiar recién registrado,
**quiero** confirmar mi correo con un enlace,
**para** demostrar que la cuenta es mía y poder recuperarla si olvido mi contraseña.

**Criterios de aceptación**

1. Después de registrarse, se recibe el correo con el enlace en menos de 5 minutos.
2. Al abrir el enlace, el correo queda confirmado y se ve un mensaje que lo indica.
3. Si el enlace venció (más de 24 horas) o ya fue usado, se ve un mensaje y se puede pedir uno nuevo.
4. Se puede pedir un nuevo enlace máximo 3 veces por hora; al pasar ese límite se ve cuánto hay que esperar.
5. Mientras no se confirme, el panel muestra un aviso visible con la opción de reenviar el correo.

**Regla de negocio:** decisión pendiente sobre si no confirmar el correo bloquea alguna función (ver «Decisiones pendientes»).

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** HU-03

## HU-05 — Iniciar sesión

**Como** familiar registrado,
**quiero** iniciar sesión con mi correo y contraseña,
**para** consultar el panel de mi adulto mayor.

**Criterios de aceptación**

1. Con datos correctos, se entra al panel.
2. Con datos incorrectos, se ve «Correo o contraseña incorrectos» sin que se indique cuál falló.
3. Después de 5 intentos fallidos seguidos, no se puede iniciar sesión durante 15 minutos y se ve el tiempo restante.
4. Si se abre una página del panel sin haber iniciado sesión, se lleva a la pantalla de inicio de sesión.
5. Solo se ve la información del adulto mayor vinculado a la cuenta.

**Regla de negocio:** el familiar entra por la plataforma web; el adulto mayor no usa esta pantalla (HU-11 y HU-13).

**Prioridad:** P0 · **Estado:** Implementada (local, modelo anterior) · **Depende de:** HU-03

## HU-06 — Recuperar mi contraseña

**Como** familiar que olvidó su contraseña,
**quiero** restablecerla desde mi correo,
**para** recuperar el acceso a mi cuenta sin pedir ayuda a nadie.

**Criterios de aceptación**

1. Al escribir el correo, se ve siempre el mismo mensaje («Si existe una cuenta, te enviamos un enlace»), exista o no.
2. El enlace recibido permite definir una contraseña nueva que cumpla las reglas de HU-03.
3. El enlace funciona una sola vez y vence a los 60 minutos; si está vencido o usado, se ve un mensaje y se puede pedir otro.
4. Al cambiar la contraseña, se cierran las sesiones anteriores.
5. Si la nueva contraseña no cumple las reglas, se ven cuáles son y no se guarda el cambio.

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** HU-03

## HU-07 — Cerrar sesión

**Como** usuario autenticado,
**quiero** cerrar sesión de forma explícita,
**para** dejar el dispositivo sin acceso a mis datos.

**Criterios de aceptación**

1. Existe una acción de cierre de sesión en el panel principal.
2. Al cerrarla se borra la sesión y se regresa a la presentación pública.
3. Las pantallas internas dejan de ser accesibles mientras no haya sesión.
4. El cierre no exige PIN ni mecanismo adicional; el cierre accidental en la app del adulto se mitiga con una confirmación simple (propuesta sobre el PIN, ver «Decisiones pendientes»).

**Prioridad:** P1 · **Estado:** Implementada (local, modelo anterior) · **Depende de:** HU-05

## HU-08 — Ser protegido contra el acceso sin sesión

**Como** responsable del producto,
**quiero** que las pantallas internas exijan una sesión válida y vigente,
**para** evitar que se exponga información del adulto mayor a terceros.

**Criterios de aceptación**

1. Cualquier ruta del panel redirige a la autenticación si no hay sesión activa.
2. Al iniciar sesión correctamente se accede al panel con la sesión ya cargada.
3. Si la sesión vence mientras se usa el panel, se pide entrar de nuevo sin perder el formulario que se estaba llenando.
4. En la versión definitiva la sesión se valida contra el backend y una sesión expirada se trata como ausencia de sesión.

**Prioridad:** P0 · **Estado:** Implementada (local, modelo anterior) · **Depende de:** HU-05

## HU-09 — Crear el perfil de mi adulto mayor

**Como** familiar,
**quiero** registrar el perfil de mi adulto mayor con su nombre, un PIN y su zona horaria,
**para** poder asignarle actividades y conectar su app.

**Criterios de aceptación**

1. Con nombre, PIN y zona horaria válidos, se crea el perfil y queda pendiente de vincular.
2. Si se dejan el nombre o el PIN vacíos, se ve qué campo falta y no se crea el perfil.
3. El PIN debe tener exactamente 4 números; si no, se ve el mensaje explicativo.
4. Si no se elige zona horaria, se usa la de Colombia (America/Bogotá) y se ve en pantalla.
5. Solo se pueden ver y editar perfiles creados desde la propia cuenta.

**Regla de negocio:** decisiones pendientes sobre el uso del PIN y sobre cuántos adultos mayores puede tener un familiar (ver «Decisiones pendientes»).

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** HU-05

## HU-10 — Generar un código de vinculación

**Como** familiar,
**quiero** generar un código (o QR) para mi adulto mayor,
**para** que conecte su app con mi cuenta sin tener que crear una cuenta propia.

**Criterios de aceptación**

1. Al generar el código, se ven el código, el QR y la fecha y hora en que vence (24 horas después).
2. Si se genera un código nuevo, el anterior deja de servir.
3. Un código ya usado no se puede volver a usar.
4. Si el adulto mayor ya está vinculado, no se ofrece generar un código.
5. Se puede copiar el código para enviarlo por otro medio.

**Regla de negocio:** el código es aleatorio, dura 24 horas y sirve una sola vez (TEC-03). Sustituye al QR derivado del correo de la versión local por ser más seguro.

**Prioridad:** P1 · **Estado:** Pendiente de rediseño · **Depende de:** HU-09

## HU-11 — Vincular mi app con el código

**Como** adulto mayor,
**quiero** escribir o escanear el código que me dio mi familiar,
**para** conectar mi app y ver mis actividades.

**Criterios de aceptación**

1. Con un código válido y vigente, y habiendo aceptado el consentimiento (HU-12), la app queda conectada y se ven las actividades.
2. Si el código está vencido o es incorrecto, se ve un mensaje sencillo: «Pídele a tu familiar un código nuevo».
3. Después de 5 intentos fallidos, no se puede intentar de nuevo por 15 minutos y se ve el aviso.
4. Si no hay internet, se ve un mensaje que explica que se necesita conexión para vincular.
5. Se puede escanear el QR con la cámara; si no se da permiso a la cámara, se puede escribir el código.

**Regla de negocio:** los textos de esta pantalla usan letra grande (mínimo 20 sp) y alto contraste.

**Prioridad:** P1 · **Estado:** Pendiente de rediseño · **Depende de:** HU-10, HU-12

## HU-12 — Aceptar o rechazar el consentimiento

**Como** adulto mayor,
**quiero** leer qué información se comparte con mi familiar y decidir si la acepto,
**para** usar la app sabiendo qué datos míos se ven.

**Criterios de aceptación**

1. Antes de terminar la vinculación, se ve en lenguaje sencillo y letra grande qué se comparte: si se cumplieron las actividades, las alertas de ayuda y la ubicación al pedir ayuda.
2. Si no se acepta, la vinculación no se completa y se ve un mensaje que dice que no se compartirá nada.
3. Si se acepta, queda registrado el día, la hora y la versión del texto aceptado (TEC-16).
4. Si el texto cambia en el futuro, se pide aceptarlo de nuevo antes de seguir usando la app.
5. Se puede volver a leer el texto desde los ajustes de la app.

**Regla de negocio:** los datos de salud y ubicación son datos sensibles (Ley 1581 de 2012, Colombia). El texto debe ser validado por un asesor jurídico antes de publicarse.

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** ninguna (se muestra durante HU-11)

## HU-13 — Mantener mi sesión abierta en la app

**Como** adulto mayor con la app vinculada,
**quiero** que la app me reconozca cada vez que la abro,
**para** no tener que recordar ni escribir claves.

**Criterios de aceptación**

1. Si se abre la app días o semanas después de vincularla, se entra directo a las actividades.
2. Si el familiar desvinculó, se ve un mensaje sencillo y la app lleva a la pantalla para vincular de nuevo.
3. Si no hay internet, se entra igual y se ve la última rutina guardada.
4. Si la desvinculación ocurrió mientras no había internet, al recuperar conexión se ve el aviso.

**Regla de negocio:** el adulto mayor nunca escribe correo ni contraseña.

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** HU-11

## HU-14 — Desvincular a mi adulto mayor

**Como** familiar,
**quiero** desconectar la app de mi adulto mayor de mi cuenta,
**para** dejar de compartir información si cambia el celular o ya no corresponde.

**Criterios de aceptación**

1. Antes de desvincular, se ve un mensaje que explica qué pasará y hay que confirmar.
2. Al confirmar, la app del adulto mayor deja de mostrar actividades y le aparece un aviso.
3. Después de desvincular, ya no se reciben alertas ni datos de esa app.
4. Se puede generar un nuevo código para vincular otro celular (HU-10).
5. Solo el familiar dueño de la cuenta puede desvincular.

**Regla de negocio:** decisión pendiente sobre el destino del historial de actividades tras la desvinculación (ver «Decisiones pendientes»).

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-11

---

# Fundaciones de datos — capa de persistencia

Se construye una sola vez, antes de los módulos de las épicas 2 y 3, para que todos los CRUD se apoyen en ella en lugar de implementarse sobre almacenamiento local y reescribirse después.

## HU-15 — Persistir contra la base de datos externa

**Como** usuario,
**quiero** que mis datos y mi sesión vivan en la base de datos externa del sistema,
**para** acceder a la información desde cualquier dispositivo y no perderla al cambiar de teléfono.

**Criterios de aceptación**

1. Cuentas, perfiles, vinculaciones, actividades y sus ocurrencias, eventos de cumplimiento, alertas de emergencia y consentimientos se resuelven contra la API del backend, que a su vez opera sobre la base de datos externa independiente; el almacenamiento local deja de ser la fuente de verdad (parámetros P1 y P2).
2. El cliente no abre conexiones directas a la base de datos: toda lectura y escritura pasa por el backend, que valida los datos y aplica el control de acceso (parámetro P4).
3. La capa de servicios conserva el mismo contrato para web y móvil, sin exponer el detalle de la base de datos al cliente (parámetro P3).
4. La aplicación informa con claridad la indisponibilidad del servicio y no presenta datos locales como si fueran los almacenados en la base de datos.
5. Existe manejo explícito de errores de red, de sesión expirada y de reintento de operaciones fallidas.

**Prioridad:** P0 · **Estado:** Pendiente · **Depende de:** HU-01, HU-02, HU-03

---

# Épica 2 — Rutinas y cumplimiento, y panel web del familiar

Las actividades son genéricas y por categorías: no existen módulos separados de dosificación ni de citas. El familiar administra desde la web; el adulto mayor ejecuta desde la app vinculada; el panel web es la vista del familiar.

## HU-16 — Ver mis actividades del día

**Como** adulto mayor,
**quiero** ver en una lista simple las actividades que me tocan hoy,
**para** saber qué debo hacer y cuáles ya cumplí.

**Criterios de aceptación**

1. Se ven solo las actividades de hoy, ordenadas por hora.
2. Cada actividad muestra su ícono, título y hora, y se distingue si está pendiente o completada.
3. El texto tiene mínimo 20 sp y alto contraste.
4. Si no hay actividades hoy, se ve el mensaje «Hoy no tienes actividades».
5. Si no hay internet, se ve la última lista guardada y un aviso discreto de que se está sin conexión.

**Regla de negocio:** «hoy» se calcula con la zona horaria del celular.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-13, HU-17

## HU-17 — Crear una actividad

**Como** familiar,
**quiero** crear una actividad con título, fecha, hora e ícono,
**para** que mi adulto mayor sepa qué debe hacer y a qué hora.

**Criterios de aceptación**

1. Con todos los datos completos, la actividad se guarda y aparece en la app del adulto mayor en menos de 1 minuto (si tiene internet).
2. Si se dejan el título, la fecha, la hora o el ícono vacíos, se ve qué campo falta y no se guarda.
3. El título puede tener hasta 60 caracteres; al pasar el límite se ve el aviso.
4. Si se elige una fecha y hora que ya pasaron, se ve un aviso y hay que confirmar o corregir.
5. La hora se entiende en la zona horaria del adulto mayor y se ve indicada en el formulario.
6. Solo se pueden crear actividades para el propio adulto mayor.

**Regla de negocio:** los íconos corresponden a categorías (por ejemplo medicina, comida, ejercicio, cita); la lista final la define diseño. La medicina y las citas son categorías de actividad, no módulos separados (fuente: `contexto/situacion_actual.md`).

**Prioridad:** P1 · **Estado:** Pendiente de rediseño · **Depende de:** HU-09

## HU-18 — Repetir una actividad

**Como** familiar,
**quiero** que una actividad se repita todos los días o en los días que elija,
**para** no tener que crearla de nuevo cada día.

**Criterios de aceptación**

1. Se puede elegir «una sola vez», «todos los días» o «días de la semana» al crear la actividad.
2. Si se eligen días de la semana, hay que marcar al menos uno; si no, se ve el mensaje explicativo.
3. Una actividad repetida aparece automáticamente cada día que corresponde en la app del adulto mayor.
4. En el panel se ve un texto que resume la repetición (por ejemplo «Lunes, miércoles y viernes»).

**Regla de negocio:** decisión pendiente sobre las opciones de repetición y si se necesita una fecha de finalización (ver «Decisiones pendientes»).

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-17

## HU-19 — Editar una actividad

**Como** familiar,
**quiero** cambiar los datos de una actividad,
**para** mantener la rutina de mi adulto mayor al día cuando algo cambia.

**Criterios de aceptación**

1. Al guardar los cambios, la actividad se actualiza desde hoy en adelante.
2. Los días anteriores conservan los datos con los que se cumplieron.
3. Si la actividad de hoy ya fue completada, sigue marcada como completada.
4. Si se cambia la hora, el adulto mayor ve la nueva hora en menos de 1 minuto (con internet).
5. Se aplican las mismas validaciones de HU-17.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-17

## HU-20 — Eliminar una actividad

**Como** familiar,
**quiero** borrar una actividad que ya no aplica,
**para** que mi adulto mayor no reciba recordatorios innecesarios.

**Criterios de aceptación**

1. Antes de borrar, se pide confirmar.
2. Al confirmar, la actividad deja de aparecer y de generar recordatorios desde hoy.
3. El historial de los días anteriores se conserva.
4. Si no hay internet en el celular del adulto mayor, la actividad desaparece al reconectarse.
5. No se genera aviso de incumplimiento (HU-27) por una actividad eliminada.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-17

## HU-21 — Recibir recordatorio de mis actividades

**Como** adulto mayor,
**quiero** recibir un aviso con sonido a la hora de mis actividades,
**para** no olvidar tomar mis medicinas ni hacer mi rutina.

**Criterios de aceptación**

1. A la hora de la actividad, se recibe un aviso con el título y el ícono, aunque la app esté cerrada.
2. Si no se marcó la actividad como completada, se recibe un segundo aviso 10 minutos después (decisión confirmada).
3. Si ya se marcó como completada, no se recibe el segundo aviso.
4. Los avisos suenan aunque no haya internet.
5. Si se cambia la hora de la actividad, el aviso se actualiza a la nueva hora.
6. Si las notificaciones del celular están bloqueadas, la app muestra un mensaje sencillo que explica cómo activarlas.

**Regla de negocio:** esta historia declara la promesa observable del recordatorio; la programación técnica de los avisos (recordatorios locales programados en el celular, sin internet) es responsabilidad de la tarea técnica TEC-08. La repetición a los 10 minutos está confirmada.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-16, HU-13

## HU-22 — Marcar una actividad como completada

**Como** adulto mayor,
**quiero** tocar un botón grande en la actividad que ya hice,
**para** que mi familia sepa que la cumplí.

**Criterios de aceptación**

1. Al tocar el botón, la actividad cambia de inmediato a «Completada» con un cambio visual claro.
2. Si se comete un error, se puede tocar «Deshacer» durante los siguientes 10 segundos y la actividad vuelve a «Pendiente».
3. Si se toca el botón dos veces seguidas, se cuenta una sola confirmación.
4. Se guarda la hora exacta en que se tocó el botón.
5. El botón tiene un área táctil de al menos 48 unidades (criterio de accesibilidad del proyecto).

**Regla de negocio:** decisión pendiente sobre si se puede marcar una actividad antes de su hora (ver «Decisiones pendientes»).

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-16

## HU-23 — Completar actividades sin internet

**Como** adulto mayor,
**quiero** poder marcar mis actividades aunque no tenga internet,
**para** no perder mi registro cuando mi conexión falla.

**Criterios de aceptación**

1. Sin internet, se puede marcar la actividad y se ve como completada en la lista.
2. Al recuperar la conexión, la confirmación llega al familiar en menos de 1 minuto.
3. El familiar ve la hora en que realmente se tocó el botón, no la hora en que se envió.
4. Si el envío falla, la app lo intenta de nuevo sin intervención del usuario.
5. Si la actividad quedó completada a tiempo, el familiar no recibe un aviso de incumplimiento (HU-27), aunque la confirmación llegue tarde.

**Regla de negocio:** la cola local y la sincronización son responsabilidad de la tarea técnica TEC-09.

**Prioridad:** P2 · **Estado:** Pendiente · **Depende de:** HU-22

## HU-24 — Ver el estado de las actividades del día

**Como** familiar,
**quiero** ver si cada actividad de hoy está pendiente, completada o vencida,
**para** saber si mi adulto mayor está cumpliendo su rutina.

**Criterios de aceptación**

1. Cada actividad aparece como Pendiente, Completada o Vencida.
2. Cuando el adulto mayor completa una actividad, el cambio se ve en menos de 10 segundos sin recargar la página (TEC-10).
3. En las completadas se ve la hora en que se marcaron.
4. Si no hay actividades hoy, se ve un mensaje con un acceso para crear una.
5. Solo se ven las actividades del propio adulto mayor.

**Regla de negocio:** una actividad es «Vencida» si pasaron 30 minutos de su hora sin ser completada.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-05, HU-22

## HU-25 — Ver el avance del día

**Como** familiar,
**quiero** ver cuántas actividades de hoy se han cumplido,
**para** entender de un vistazo cómo va el día de mi adulto mayor.

**Criterios de aceptación**

1. Se ve el avance como texto y barra (por ejemplo «3 de 5»).
2. El avance se actualiza cuando el adulto mayor completa una actividad, en menos de 10 segundos.
3. Las actividades vencidas cuentan como no completadas.
4. Si no hay actividades hoy, se ve «Sin actividades hoy» y no un 0 %.

**Regla de negocio:** avance = actividades completadas ÷ actividades del día.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-24

## HU-26 — Consultar el historial de cumplimiento

**Como** familiar,
**quiero** ver el cumplimiento de la semana y del mes,
**para** detectar si mi adulto mayor está dejando de cumplir su rutina.

**Criterios de aceptación**

1. Se puede elegir vista semanal o mensual y ver el porcentaje de cumplimiento de cada día.
2. Al seleccionar un día, se ve qué actividades se cumplieron, cuáles no y a qué hora.
3. Si no hay datos en el periodo, se ve un mensaje informativo.

**Regla de negocio:** marcada como Fase 2 en el backlog; se respeta ese orden en la planificación.

**Prioridad:** P2 · **Estado:** Pendiente · **Depende de:** HU-24

## HU-27 — Recibir aviso de una actividad no cumplida

**Como** familiar,
**quiero** que la plataforma me avise si mi adulto mayor no cumplió una actividad,
**para** llamarlo o intervenir a tiempo sin estar revisando el panel.

**Criterios de aceptación**

1. Si pasan 30 minutos desde la hora de la actividad sin que se marque como completada, se recibe un aviso con el título y la hora de esa actividad.
2. Se recibe un solo aviso por actividad, aunque siga sin cumplirse.
3. Si la actividad fue completada a tiempo (incluso sin internet y sincronizada después), no se recibe aviso; si ya se envió, se anula.
4. Si la actividad fue eliminada, no se recibe aviso.
5. El aviso se ve en el panel y como notificación del navegador, si está activada.

**Regla de negocio:** los 30 minutos son el valor inicial; decisión pendiente si el familiar podrá cambiarlo (ver «Decisiones pendientes»). El proceso programado que revisa incumplimientos sin duplicar avisos es la tarea técnica TEC-11.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-22, HU-23, HU-34

---

# Épica 3 — Alertas y botón SOS

El título del proyecto lo exige: la persona mayor debe poder pedir ayuda y la familia debe recibirla. La ubicación se captura solo al pedir ayuda, nunca de forma continua (las historias de ubicación periódica de Jira pasaron al epic «Trabajo futuro: ubicación continua», fuera del backlog activo).

## HU-28 — Pedir ayuda con el botón SOS

**Como** adulto mayor,
**quiero** un botón de ayuda siempre visible,
**para** avisar a mi familia rápidamente si tengo una emergencia.

**Criterios de aceptación**

1. El botón rojo «SOS» se ve en la pantalla principal en todo momento.
2. Al tocarlo, aparece una cuenta regresiva de 5 segundos con un botón grande «Cancelar».
3. Si no se cancela, al terminar la cuenta se envía la alerta y se ve «Alerta enviada. Tu familia fue avisada».
4. Si se toca «Cancelar», no se envía nada y se vuelve a la pantalla.
5. Si se cierra la app durante la cuenta regresiva, no se envía la alerta.

**Regla de negocio:** la cuenta regresiva dura 5 segundos.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-13

## HU-29 — Enviar el SOS aunque tenga mala conexión

**Como** adulto mayor,
**quiero** que mi alerta de ayuda se envíe apenas tenga conexión,
**para** que mi familia se entere aunque mi señal falle en ese momento.

**Criterios de aceptación**

1. Si no hay internet al terminar la cuenta regresiva, se ve «No se pudo enviar. Lo intentaremos de nuevo».
2. La app reintenta el envío cada 15 segundos hasta lograrlo.
3. Cuando se envía, se ve el mensaje «Alerta enviada».
4. El familiar ve la hora en que se presionó el botón, no la hora en que llegó.
5. Si se cierra la app antes de que se envíe, la alerta pendiente se envía al volver a abrirla.

**Regla de negocio:** intervalo de reintento propuesto: 15 segundos (por confirmar).

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-28

## HU-30 — Recibir una alerta de SOS

**Como** familiar,
**quiero** recibir un aviso inmediato cuando mi adulto mayor pida ayuda,
**para** reaccionar lo más rápido posible.

**Criterios de aceptación**

1. Se ve una alerta destacada, visual y con sonido, en menos de 10 segundos desde que el SOS llega.
2. La alerta muestra el nombre del adulto mayor y la hora en que pidió ayuda.
3. La alerta permanece visible hasta que se marque como atendida (HU-31).
4. Si hubo desconexión, al volver se ven las alertas que no se habían visto.
5. Solo se reciben alertas del propio adulto mayor.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-28, HU-34

## HU-31 — Marcar una alerta como atendida

**Como** familiar,
**quiero** indicar que ya atendí una alerta,
**para** dejar constancia de que alguien se ocupó y no seguir viéndola como pendiente.

**Criterios de aceptación**

1. Al tocar «Atendida», la alerta queda registrada con el nombre y la hora.
2. Al abrir una alerta atendida, se ve quién la atendió y cuándo.
3. Mientras esté sin atender, la alerta sigue destacada en el panel.
4. No se puede marcar como atendida una alerta de otro adulto mayor.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-30

## HU-32 — Compartir mi ubicación al pedir ayuda

**Como** adulto mayor,
**quiero** que mi ubicación se envíe junto con mi alerta de ayuda,
**para** que mi familia sepa dónde estoy cuando más lo necesito.

**Criterios de aceptación**

1. La app pide permiso de ubicación solo mientras se usa, con un texto sencillo que explica para qué.
2. Con el permiso dado, la ubicación actual se adjunta a la alerta de SOS.
3. Si no se dio permiso o no se puede obtener la ubicación, la alerta se envía igual, sin ubicación.
4. Si obtener la ubicación tarda más de 5 segundos, la alerta se envía sin esperarla.
5. La ubicación se toma únicamente al pedir ayuda, no en otros momentos.

**Regla de negocio:** en esta versión la ubicación solo se comparte al enviar un SOS.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-28, HU-12

## HU-33 — Ver en un mapa al pedir ayuda

**Como** familiar,
**quiero** ver en un mapa la ubicación desde donde mi adulto mayor pidió ayuda,
**para** llegar hasta él o indicar a alguien cercano dónde ir.

**Criterios de aceptación**

1. Si la alerta incluye ubicación, al abrirla se ve un mapa con el punto marcado y la hora en que se tomó.
2. Si la alerta no incluye ubicación, se ve el mensaje «Ubicación no disponible».
3. Si el mapa no carga, se ve un mensaje de error y se puede reintentar.
4. Solo se pueden ver ubicaciones del propio adulto mayor.

**Regla de negocio:** mapas base de OpenStreetMap con Leaflet (TEC-12).

**Prioridad:** P2 · **Estado:** Pendiente · **Depende de:** HU-30, HU-32

## HU-34 — Activar las notificaciones en el navegador

**Como** familiar,
**quiero** autorizar las notificaciones de mi navegador,
**para** enterarme de un SOS aunque no esté mirando la plataforma.

**Criterios de aceptación**

1. La primera vez que se entra, se ve una explicación clara de por qué son importantes y un botón para activarlas.
2. Si se activan, se recibe una notificación de prueba que confirma que funcionan.
3. Si se rechazan, se ve un aviso permanente en el panel que explica el riesgo y cómo activarlas.
4. Si el navegador no las permite, se ve un mensaje que lo indica.

**Regla de negocio:** por ahora las notificaciones del navegador son el único canal de aviso. Riesgo documentado: si el navegador está cerrado o sin permiso, el familiar puede no enterarse. Se recomienda agregar correo o SMS como respaldo cuanto antes (TEC-13).

**Prioridad:** P2 · **Estado:** Pendiente · **Depende de:** HU-05

---

# Cierre — calidad, presentación y soporte

## HU-35 — Validar el escaneo y vínculo en dispositivo físico

**Como** equipo de calidad,
**quiero** probar la vinculación por código en un teléfono real con Expo Go,
**para** confirmar el comportamiento de la vinculación (con credencial de cámara y con código escrito) en el dispositivo.

**Criterios de aceptación**

1. Con un código válido y vigente, la app del adulto mayor queda vinculada a la cuenta del familiar sin crear cuenta ni credenciales (HU-11).
2. Un código vencido, usado o incorrecto muestra el mensaje de error y no crea vínculo.
3. Tras 5 intentos fallidos se aplica el bloqueo de 15 minutos y se ve el aviso (HU-11).
4. Se registra la evidencia de la prueba (capturas y resultado) en el repositorio.

**Prioridad:** P1 · **Estado:** Pendiente · **Depende de:** HU-11

## HU-36 — Conocer la propuesta del producto

**Como** visitante,
**quiero** acceder a una página de presentación con la visión, la misión y la información del producto, y un botón visible de inicio de sesión o registro,
**para** entender qué ofrece la plataforma y llegar al formulario de acceso sin recorrer toda la página.

**Criterios de aceptación**

1. La página de inicio muestra una barra de navegación con las secciones *Visión*, *Misión* e *Información*.
2. Cada sección presenta contenido legible y textos de marcador de posición reemplazables.
3. La página se adapta a navegador de escritorio y a pantalla de teléfono; en dispositivo móvil se sirve una versión simplificada, con tipografía grande y menos elementos por pantalla.
4. El botón de *Iniciar sesión / Registrarme* aparece en la esquina de la barra de navegación, tanto en web como en móvil.
5. Al pulsarlo se navega a la pantalla de autenticación (`/auth`).
6. En web el botón es clicable en toda su superficie, sin zonas muertas.

**Prioridad:** P2 · **Estado:** Implementada (local, modelo anterior) · **Depende de:** nada

## HU-37 — Contar con usuarios de demostración

**Como** evaluador o integrante del equipo,
**quiero** que el sistema siembre los usuarios de demostración en cada arranque,
**para** probar el sistema completo sin crear cuentas manualmente.

**Criterios de aceptación**

1. Se crea, de forma idempotente, la cuenta de familiar de demostración (`familiar@aam.demo` / `familiar123`): la única cuenta del modelo; el adulto mayor usa la app vinculada sin credenciales.
2. Reiniciar la aplicación no duplica usuarios ni pisa contraseñas ya existentes.
3. La app del adulto mayor de demostración queda lista para vincularse con el código del familiar sin escribir correo ni contraseña (HU-10 y HU-11).
4. El rol administrador se conserva únicamente como cuenta de demostración fuera del alcance funcional (sección «Actores y roles»); no forma parte de la funcionalidad entregable.

**Prioridad:** P2 · **Estado:** Pendiente de rediseño · **Depende de:** HU-03

## HU-38 — Contar con contenidos definitivos

**Como** responsable del producto,
**quiero** reemplazar los textos provisionales de visión, misión e información,
**para** publicar la propuesta real acordada con el cliente.

**Criterios de aceptación**

1. Los textos de presentación contienen la versión aprobada, sin marcadores de posición.
2. La revisión de contenido cubre web y móvil.

**Prioridad:** P3 · **Estado:** Pendiente (depende de definición del cliente) · **Depende de:** HU-36

---

## Matriz de trazabilidad

| Grupo | Historias | Estado consolidado |
| --- | --- | --- |
| Fundaciones de datos | HU-01, HU-02, HU-15 | Pendiente (bloqueante); el esquema de HU-01 está definido y versionado en el repositorio |
| Épica 1 — Identidad y vinculación | HU-03 a HU-14 | HU-03, HU-05, HU-07 y HU-08 implementadas sobre almacenamiento provisional; HU-04, HU-06, HU-09, HU-12, HU-13 y HU-14 pendientes; HU-10 y HU-11 pendientes de rediseño (el QR derivado del correo se sustituye por el código aleatorio de TEC-03) |
| Épica 2 — Rutinas y cumplimiento | HU-16 a HU-23 | Pendiente; los módulos locales de dosificación, citas, alertas y tareas se retiran como pantallas separadas y la medicina y las citas quedan como categorías de actividad (HU-17) |
| Épica 2 — Panel web del familiar | HU-24 a HU-27 | Pendiente |
| Épica 3 — Alertas y botón SOS | HU-28 a HU-34 | Pendiente |
| Cierre | HU-35 a HU-38 | HU-36 implementada (local, modelo anterior); HU-35, HU-37 y HU-38 pendientes |

Restricciones transversales: los parámetros P1–P4 (base de datos externa independiente, persistencia local no definitiva, contrato único de servicios y acceso exclusivo vía backend) condicionan el diseño de todas las historias. Todo lo implementado sobre almacenamiento provisional deja de ser fuente de verdad al cerrar HU-15.

### Camino crítico

`HU-01 → HU-02 → HU-03 → HU-05 → HU-09 → HU-10 → HU-11 → HU-12 → HU-15 → HU-17 → HU-16 → HU-22 → HU-24 → HU-28 → HU-30 → HU-32 → HU-33`

Del núcleo ya construido (HU-03, HU-05, HU-07, HU-08 y HU-36) todo corre sobre almacenamiento local del modelo anterior: hasta que HU-01, HU-02 y HU-15 estén cerradas, esos datos solo existen en el dispositivo donde se crearon. Las historias pendientes se construyen directamente contra la capa de datos externa, para no repetir el ciclo de implementar en local y reescribir.

## Renumeración 30 → 38

El conjunto pasa de 30 a 38 historias porque la granularidad del backlog de Jira es mayor (cada operación de gestión de actividades es una historia). Las locales que sobreviven conservan su identidad; las de Jira se insertan en orden de dependencia.

| Historia de la versión de 30 HU | Historia canónica | Motivo |
| --- | --- | --- |
| HU-01 Crear base de datos | **HU-01** | Sin cambio |
| HU-02 Conectar backend | **HU-02** | Sin cambio |
| HU-03 Registrarme como usuario nuevo | **HU-03** | Reescrita con el contenido de Jira HU-001 (registro solo de familiar) |
| HU-04 Iniciar sesión | **HU-05** | Reescrita con Jira HU-003; HU-04 queda para la confirmación de correo (nueva) |
| HU-05 Cerrar sesión | **HU-07** | Sin PIN; la opción de cierre con PIN se descarta |
| HU-06 Protección sin sesión | **HU-08** | Fundida con los criterios de sesión vencida de Jira HU-003 |
| HU-08 Consentimiento | **HU-12** | Reescrita con Jira HU-008 + TEC-16 |
| HU-10 Persistir contra la base externa | **HU-15** | Corrimiento por las historias nuevas de identidad |
| HU-11 Panel del adulto | **HU-16** | Reescrita con Jira HU-017 (agenda del día con accesibilidad) |
| HU-12 Rutinas | **HU-17** | Reescrita con Jira HU-012 (actividad genérica con categorías) |
| HU-13 Recordatorios | **HU-21** | Reescrita con Jira HU-016 (repetición a 10 minutos confirmada) |
| HU-18 Cumplimiento | **HU-22** | Reescrita con Jira HU-018 (área táctil de 48 unidades) |
| HU-19 Mostrar QR | **HU-10** | Reescrita con Jira HU-006 (código aleatorio de un solo uso, vigencia 24 h) |
| HU-20 Escanear QR | **HU-11** | Reescrita con Jira HU-007 |
| HU-21 Validar escaneo físico | **HU-35** | Cierre de calidad; creada en Jira como SCRUM-60 |
| HU-22 Filtrar por vínculo | — (criterio transversal) | Se materializa como criterio 5 de HU-05 y criterio 5 de HU-24 |
| HU-23 Botón de emergencia | **HU-28** | Reescrita con Jira HU-023; la parte de ubicación pasa a HU-32 |
| HU-24 Emergencia en web | **HU-30 y HU-31** | Dividida en recepción (Jira HU-026) y atención (Jira HU-027) |
| HU-25 Panel web | **HU-24, HU-25 y HU-26** | Dividida en estado (Jira HU-020), avance (Jira HU-021) e historial (Jira HU-022) |
| HU-26 Sin conexión | **HU-23** | Reescrita con Jira HU-019 + TEC-09 |
| HU-27 Landing | **HU-36** | Fundida con el botón de acceso (HU-28 local) en una sola historia de presentación |
| HU-28 Botón de acceso | **HU-36** | Fundida con la landing |
| HU-29 Usuarios demo | **HU-37** | Ajustada al modelo nuevo: solo el familiar tiene cuenta; la app del adulto se vincula sin credenciales |
| HU-30 Contenidos definitivos | **HU-38** | Sin cambio de contenido |
| *(nuevas)* HU-04, HU-06, HU-09, HU-13, HU-14, HU-18, HU-19, HU-20, HU-24, HU-25, HU-26, HU-27, HU-29, HU-31, HU-32, HU-33, HU-34 | — | Historias nuevas adoptadas del backlog de Jira |
| *(retiradas)* HU-09 Política de roles | — | Resuelta en la sección «Actores y roles», deja de ser historia abierta |
| *(retiradas)* HU-14 Dosificaciones, HU-15 Citas, HU-16 Alertas informativas | — | La medicina y las citas se convierten en categorías de actividad (HU-17); las alertas informativas quedan cubiertas por el aviso de incumplimiento (HU-27) |

### Nota del mapeo de HU-001…HU-034 de Jira

Según la propuesta (`docs/propuesta-reestructuracion-jira.md`, sección 5):

| Jira | Canónica | Jira | Canónica |
| --- | --- | --- | --- |
| HU-001 | HU-03 | HU-002 | HU-04 |
| HU-003 | HU-05 (CA de sesión vencida → HU-08) | HU-004 | HU-06 |
| HU-005 | HU-09 | HU-006 | HU-10 |
| HU-007 | HU-11 | HU-008 | HU-12 |
| HU-009 | HU-13 | HU-010 | HU-14 |
| HU-011 (PIN) | Propuesta de descarte (decisión pendiente 1) | HU-012 | HU-17 |
| HU-013 | HU-18 | HU-014 | HU-19 |
| HU-015 | HU-20 | HU-016 | HU-21 |
| HU-017 | HU-16 | HU-018 | HU-22 |
| HU-019 | HU-23 | HU-020 | HU-24 |
| HU-021 | HU-25 | HU-022 | HU-26 |
| HU-023 | HU-28 | HU-024 | HU-29 |
| HU-025 | HU-34 | HU-026 | HU-30 |
| HU-027 | HU-31 | HU-028 | HU-27 |
| HU-029 | HU-32 | HU-030 | HU-33 |
| HU-031 a HU-034 | Epic «Trabajo futuro: ubicación continua» (con TEC-14 y TEC-15), fuera del backlog activo | Subtarea SCRUM-4 | Descartada (vacía) |

Las tareas técnicas TEC-01 a TEC-13 y TEC-16 se adoptan todas y acompañan a las historias canónicas que materializan; TEC-14 y TEC-15 pasan al epic de ubicación continua con HU-031 a HU-034.

## Decisiones pendientes (confirmar con el equipo)

1. **Uso del PIN (HU-005/HU-011 de Jira):** propuesta — descartar el PIN y el cierre de sesión con PIN; el cierre accidental se mitiga con una confirmación simple (HU-07).
2. **Cuántos adultos mayores puede tener un familiar** (HU-005 de Jira → HU-09): sin definir.
3. **Opciones de repetición y fecha de finalización** (HU-013 de Jira → HU-18): sin definir.
4. **Destino del historial tras la desvinculación** (HU-010 de Jira → HU-14): sin definir.
5. **Segundo aviso del recordatorio a los 10 minutos** (HU-016 de Jira → HU-21): confirmado; la repetición a los 10 minutos queda fijada en el criterio 2 de HU-21.
6. **Si el familiar puede cambiar el umbral de 30 minutos del aviso de incumplimiento** (HU-027 de Jira → HU-27): sin definir.

## Notas de alcance

- La persistencia actual (AsyncStorage en móvil, `localStorage` en web) es un apoyo provisional de desarrollo construido sobre el modelo anterior; su sustitución es el objeto de HU-15 y ninguna de las implementaciones vigentes es fuente de verdad.
- El esquema del backend (`backend/prisma/schema.prisma`) todavía declara los modelos del modelo anterior (`Dosificacion`, `Alerta`, `Tarea`, `Cita`); su reconciliación con las entidades del modelo canónico (cuenta, perfil, vinculación, actividad, ocurrencia, evento de cumplimiento, alerta y consentimiento) se hace dentro de HU-01.
- La captura de ubicación existe únicamente dentro de la alerta de emergencia (HU-28 y HU-32) y está precedida por el consentimiento informado (HU-12), conforme a la Ley 1581 de 2012.
- Las verificaciones ya realizadas sobre la versión implementada (comprobación de tipos, análisis estático, compilación web y recorrido funcional en navegador) aplican a las historias marcadas «Implementada (local, modelo anterior)»; ninguna cubre aún los criterios de la versión definitiva.
