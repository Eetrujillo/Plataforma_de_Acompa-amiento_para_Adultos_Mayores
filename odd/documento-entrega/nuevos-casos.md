## 1.2.1 Las treinta historias de usuario
P Cada una de las treinta historias de usuario del proyecto tiene un identificador, un nombre, un actor y un sprint. El identificador conserva la numeración propia del proyecto, de HU-001 a HU-030, y es la referencia con la que se trazan los criterios de aceptación, los documentos de diseño y las pruebas que los cubren; el nombre es el título con el que la historia quedó registrada en el registro de requisitos del proyecto; el actor es quien obtiene el resultado observable de la historia, y el sprint es el corte de tres semanas en el que se construyó. La Tabla 99 reúne las treinta historias con esos cuatro datos. El actor se dedujo del nombre de la historia y del módulo al que pertenece: la persona adulta mayor, el familiar o cuidador con vínculo activo y el sistema cuando el aviso lo produce el propio servidor sin intervención de una persona.
C Tabla 99. Las treinta historias de usuario, con su actor y su sprint
| Id | Historia | Actor | Sprint |
| HU-001 | Registro de familiar con correo y contraseña | Familiar o cuidador | 1 |
| HU-002 | Confirmación del correo electrónico | Familiar o cuidador | 1 |
| HU-003 | Inicio de sesión con bloqueo por intentos | Familiar o cuidador | 1 |
| HU-004 | Recuperación de contraseña | Familiar o cuidador | 1 |
| HU-005 | Varios familiares por adulto mayor con permisos equivalentes | Familiar o cuidador | 1 |
| HU-006 | Sesión persistente del familiar | Familiar o cuidador | 1 |
| HU-007 | Perfil del adulto mayor con ficha médica | Familiar o cuidador | 1 |
| HU-008 | Generar el QR de vinculación | Familiar o cuidador | 1 |
| HU-009 | Vincular el dispositivo con consentimiento previo | Persona adulta mayor | 1 |
| HU-010 | Regenerar el QR | Familiar o cuidador | 1 |
| HU-011 | Red de cuidadores y asignación | Familiar o cuidador | 1 |
| HU-012 | Reasignación y desvinculación del dispositivo | Familiar o cuidador | 1 |
| HU-013 | Crear una actividad | Familiar o cuidador | 2 |
| HU-014 | Repetir una actividad | Familiar o cuidador | 2 |
| HU-015 | Editar una actividad | Familiar o cuidador | 2 |
| HU-016 | Eliminar una actividad | Familiar o cuidador | 2 |
| HU-017 | Aprobar la actividad y cuidador de confianza | Persona adulta mayor y familiar o cuidador | 2 |
| HU-018 | Ver la agenda del día y recibir recordatorios locales | Persona adulta mayor | 2 |
| HU-019 | Confirmar una actividad cumplida | Persona adulta mayor | 2 |
| HU-020 | Alerta de omisión a los 30 minutos | Sistema | 2 |
| HU-021 | Registrar una nota en la bitácora | Familiar o cuidador | 2 |
| HU-022 | Ver la bitácora del día con avance e historial | Familiar o cuidador | 2 |
| HU-023 | Botón Llamar | Persona adulta mayor | 3 |
| HU-024 | SOS con presión sostenida | Persona adulta mayor | 3 |
| HU-025 | Tarjeta de auxilio médico en pantalla | Persona adulta mayor | 3 |
| HU-026 | Recibir y atender la alerta SOS | Familiar o cuidador | 3 |
| HU-027 | Ubicación periódica y ubicación con la alerta | Persona adulta mayor | 3 |
| HU-028 | Aviso de desconexión del dispositivo | Sistema | 3 |
| HU-029 | Cola local de actividades confirmadas sin red | Persona adulta mayor | 2 |
| HU-030 | Cola local del SOS y la ubicación | Persona adulta mayor | 2 |
P Fuente: elaboración propia a partir del registro de requisitos del proyecto.
## 1.5 Casos de uso
P Un caso de uso es, en este documento, un conjunto de interacciones entre un actor y el sistema que produce un resultado observable para quien lo ejecuta. Los actores son tres: la persona adulta mayor, que opera su aplicación sin escribir credenciales; el familiar o cuidador con vínculo activo sobre el perfil, que administra la rutina, la bitácora, la red de cuidado y las alertas; y el sistema, que produce por sí mismo dos de los resultados descritos, el aviso de omisión de una actividad y el aviso de desconexión del teléfono. Cada caso de uso reúne las historias de usuario que lo sostienen y se describe con su precondición, su flujo principal, sus flujos alternos y su postcondición, de modo que el resultado observable de cada uno se pueda verificar por separado.
P Las dos aplicaciones no comparten pantallas ni navegación: la de la persona adulta mayor se organiza como un tablero de una sola pantalla inicial, con la rutina del día y el botón de ayuda siempre visibles, y la del familiar o cuidador como un panel de coordinación con las entradas de rutina, bitácora, alertas, ubicación y red de cuidadores. Por esa razón los casos de uso se presentan por aplicación: la Figura 29 reúne los de la aplicación del adulto mayor y la Figura 30 los de la aplicación del familiar o cuidador. Los casos que cruzan las dos aplicaciones —la vinculación del teléfono, la activación y la atención de una emergencia y la consulta de la ubicación— aparecen en las dos figuras con la parte que a cada aplicación corresponde.
IMG adulto
C Figura 29. Casos de uso de la aplicación del adulto mayor. Fuente: elaboración propia.
IMG familiar
C Figura 30. Casos de uso de la aplicación del familiar o cuidador. Fuente: elaboración propia.
### Caso 1. Vincular el teléfono de la persona adulta mayor
B Actor: La persona adulta mayor y el familiar que emite el código.
B Historia: HU-008, HU-009, HU-010.
B Precondición: El perfil existe, lo creó un familiar y no está vinculado.
B Flujo principal: 1. El familiar genera el código QR, de un solo uso y válido veinticuatro horas. 2. La persona lo escanea con la cámara de su aplicación. 3. La aplicación muestra el consentimiento y la persona lo acepta. 4. El servidor canjea el código, registra la fecha, la hora y la versión aceptada, vincula el dispositivo y guarda la sesión cifrada. 5. La aplicación abre la rutina del día.
B Flujos alternos: Si la persona rechaza el consentimiento, no se guarda nada. Si el código está vencido o usado, la aplicación pide uno nuevo. Tras cinco fallos se bloquea el canje durante quince minutos. Regenerar el código invalida el anterior.
B Postcondición: El teléfono queda vinculado y la persona no escribe credenciales.
### Caso 2. Confirmar una actividad del día y deshacer la confirmación
B Actor: La persona adulta mayor.
B Historia: HU-018, HU-019.
B Precondición: El dispositivo está vinculado y hay una actividad aprobada cuya hora llegó.
B Flujo principal: 1. La aplicación lista las actividades de hoy ordenadas por hora. 2. Cada tarjeta indica por texto, ícono y forma si está pendiente o completada. 3. La persona toca la tarjeta de la actividad realizada. 4. La tarjeta cambia a completada de inmediato y ofrece deshacer durante diez segundos. 5. El servidor registra la marca de tiempo del toque.
B Flujos alternos: Si la agenda está vacía, la pantalla lo indica. El teléfono muestra un recordatorio local a la hora y repite el aviso diez minutos después si sigue pendiente. Sin red, la confirmación espera en la cola local. Si la persona deshace dentro de la ventana, la actividad vuelve a pendiente.
B Postcondición: La actividad queda registrada como cumplida con su marca de tiempo.
### Caso 3. Activar la alerta de emergencia
B Actor: La persona adulta mayor.
B Historia: HU-023, HU-024, HU-025, HU-027.
B Precondición: El dispositivo está vinculado y el botón de ayuda está visible.
B Flujo principal: 1. La persona mantiene presionado el botón rojo de ayuda tres segundos, con la cuenta regresiva visible. 2. La aplicación envía la alerta al servidor con la hora de activación. 3. Adjunta las coordenadas disponibles en el teléfono. 4. La persona puede abrir la tarjeta de auxilio médico con sus datos críticos y llamar al contacto de emergencia con el botón Llamar. 5. El servidor abre la alerta y la entrega a los familiares vinculados.
B Flujos alternos: Una presión más corta cancela sin enviar. Si el GPS está apagado o excede el tiempo límite, la alerta se envía sin coordenadas y conserva la hora. Sin red, la alerta espera en la cola local, se reintenta cada quince segundos y nunca se descarta.
B Postcondición: Queda una alerta abierta con su hora de activación y la ubicación.
### Caso 4. Atender una alerta de emergencia
B Actor: El familiar o cuidador.
B Historia: HU-026.
B Precondición: El perfil está vinculado, la alerta está activa y la aplicación del familiar está abierta.
B Flujo principal: 1. El servidor publica la alerta en el canal en tiempo real, limitado a los vínculos del perfil. 2. El centro de alertas muestra la emergencia con el nombre y la hora de activación. 3. El familiar ve la ubicación recibida sobre el mapa. 4. El familiar marca la alerta como atendida y el servidor guarda quién la atendió y cuándo.
B Flujos alternos: Si la alerta llegó sin coordenadas, la pantalla indica que la ubicación no está disponible. La alerta permanece fija hasta que alguien la marque como atendida. Atender dos veces no reescribe nada.
B Postcondición: La alerta queda cerrada con el autor y la hora de la atención.
### Caso 5. Crear, aprobar y retirar una actividad
B Actor: El familiar o cuidador.
B Historia: HU-013 a HU-017.
B Precondición: El familiar tiene un perfil vinculado.
B Flujo principal: 1. El familiar crea la actividad con título, fecha y hora, y una repetición: una sola vez, diaria o por días, siempre con fin o tope de ocurrencias. 2. El servidor la guarda en la zona horaria del perfil y la deja por aprobar. 3. La persona adulta mayor o el cuidador de confianza aprueba la ocurrencia, que aparece en la rutina del día.
B Flujos alternos: Un título vacío o de más de sesenta caracteres se rechaza, y una fecha pasada se advierte. Editar la serie cambia las ocurrencias presentes y futuras y deja intacto el pasado. Retirar pide confirmación, la saca de la rutina y conserva el historial. Si el cuidador de confianza se desvincula, quedan por aprobar.
B Postcondición: La ocurrencia queda aprobada en la rutina o retirada sin borrar el pasado.
### Caso 6. Registrar y leer la bitácora del día
B Actor: El familiar o cuidador; el sistema avisa la omisión.
B Historia: HU-020, HU-021, HU-022.
B Precondición: El perfil está vinculado y tiene actividades agendadas.
B Flujo principal: 1. El familiar abre la bitácora y elige una fecha. 2. La pantalla muestra el avance del día, con las vencidas fuera del conteo. 3. El familiar escribe la nota. 4. El servidor asigna la hora y el autor y rechaza notas vacías o de más de mil caracteres. 5. La nota queda visible también para la persona adulta mayor, y la pantalla cambia entre día, semana y mes y abre el detalle de días pasados.
B Flujos alternos: Si una actividad pasa treinta minutos sin confirmación, el sistema la marca vencida y avisa una vez a la familia. Si la confirmación llega tarde desde la cola local, el aviso se anula.
B Postcondición: La nota queda registrada con la hora y el autor del servidor.
### Caso 7. Invitar cuidadores y asignar el perfil
B Actor: El familiar o cuidador con vínculo activo.
B Historia: HU-005, HU-011, HU-012.
B Precondición: Hay un perfil vinculado y un familiar activo que invita.
B Flujo principal: 1. El familiar abre la red de cuidadores del perfil. 2. Emite una invitación: el servidor genera un código propio, distinto del QR del adulto mayor, válido setenta y dos horas, y envía el enlace por correo. 3. La persona invitada acepta con su propia cuenta. 4. El servidor crea el vínculo sin modificar los existentes. 5. El familiar designa un cuidador principal y asigna el perfil a la red.
B Flujos alternos: El pedido de invitación responde igual exista o no esa cuenta. Un código usado, vencido o revocado responde el mismo error. El invitador puede revocar una invitación pendiente. Desvincular pide confirmación y conserva el perfil y su historial.
B Postcondición: El nuevo familiar queda en la red con permisos equivalentes y los vínculos previos intactos.
### Caso 8. Consultar la ubicación y recibir el aviso de desconexión
B Actor: El familiar o cuidador; el sistema produce el aviso.
B Historia: HU-027, HU-028.
B Precondición: El perfil está vinculado y el titular concedió el permiso.
B Flujo principal: 1. El familiar abre la ubicación del perfil. 2. La pantalla muestra la última ubicación y los puntos del día sobre el mapa. 3. El servidor conserva los puntos de seguimiento treinta días y los purga de forma programada; los de una alerta viven con ella. 4. Si el dispositivo deja de reportar durante el umbral configurado, el servidor avisa al familiar en tiempo real.
B Flujos alternos: Si el titular revoca el consentimiento, se borran los puntos de ese perfil y se conservan el vínculo y las actividades. Si el dispositivo vuelve a reportar, el aviso pendiente se limpia y no se repite. Desvincular el dispositivo detiene el seguimiento.
B Postcondición: El familiar ve la última ubicación consentida y recibe un único aviso.
P Los ocho casos de uso anteriores son la vista funcional de la arquitectura que se describe en el capítulo 2: todos se sostienen en un único contrato HTTP servido por los nueve módulos del servidor, en los avisos que viajan en tiempo real por Socket.IO y en la persistencia sobre MongoDB con conjunto de réplicas. La aplicación del adulto mayor y la del familiar o cuidador consumen ese mismo contrato, de modo que lo que este apartado describe como interacción entre un actor y el sistema corresponde, en el capítulo siguiente, a la ruta, al caso de uso y al adaptador que lo hacen posible.
