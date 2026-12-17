# TRABAJOS FUTUROS

P Las líneas que quedan abiertas se ordenan de la más cercana a la entrega actual a la más lejana, de modo que quien retome el proyecto sepa por dónde empezar.

L Notificaciones con la aplicación cerrada. El contrato del canal de notificaciones ya está definido y su entrega se resuelve hoy con un registro en el servidor. El trabajo consiste en implementar el servicio de mensajería de Firebase Cloud Messaging, registrar el identificador del dispositivo y cargar las credenciales del proyecto en el entorno desplegado. Con eso, las alertas de emergencia, los avisos de omisión y el aviso de desconexión llegarían con la aplicación cerrada, que es el único caso que hoy depende del canal en tiempo real.

L Evaluación con participantes. Un estudio de usabilidad moderado por una guía de tareas, con personas mayores reales, un cuestionario previo y otro posterior de aceptación tecnológica, daría la medida de satisfacción percibida que este trabajo declara como límite. La misma línea incluye la auditoría con lector de pantalla, que revela defectos de orden de foco y de anuncio que las pruebas automáticas no observan.

L Detección automática de caídas. La revisión de la literatura mostró sensibilidades declaradas de entre el 60,4 % y el 99,3 %, medidas con caídas simuladas por personas jóvenes. Incorporarla exige una validación propia con personas mayores y un umbral de falsas alarmas aceptable para la red de cuidado.

L Seguimiento continuo de la ubicación y zona segura. Con consentimiento explícito, límites de retención y aviso de salida de un perímetro definido, es la ampliación natural del módulo de ubicación actual, que sólo registra cuando la persona concede el permiso o pide ayuda.

L Integración con instituciones de salud y dispositivos vestibles. La ficha médica es hoy declarada por la familia; una integración con historia clínica o con dispositivos de signos vitales exigiría un tratamiento de datos sensibles distinto del actual y un acuerdo con la institución.

L Mensajería escrita entre los miembros de la red, exportación de reportes y versión para iOS y escritorio: las tres piezas que quedaron fuera del alcance por decisión registrada.

L Escalado del despliegue. El conjunto de réplicas de la base desplegada es de un solo nodo; el siguiente paso es medir latencia bajo carga con varios perfiles activos, ampliar el conjunto de réplicas y probar el reinicio de los contenedores sin pérdida de alertas en cola.

L Estudio comparativo de adherencia. La literatura revisada muestra que avisar no basta; medir si una rutina con aprobación de la familia mejora la adherencia frente a recordatorios aislados es la pregunta de investigación que este trabajo deja planteada.

# ANEXO A. CONTRATOS DE LA INTERFAZ HTTP

P El servidor expone un contrato único que las dos aplicaciones consumen. Todas las rutas comparten la misma forma de error, con un código estable y un mensaje, y las rutas de un perfil ajeno responden con el código de recurso inexistente (404) antes que con un rechazo de permiso, para no confirmar la existencia de un identificador. La tabla siguiente inventaría las rutas por módulo; el detalle de cada campo, su validación y sus códigos de respuesta se entrega con el repositorio del proyecto.

T Tabla 10. Inventario de rutas del servidor por módulo

| Módulo | Prefijo | Rutas principales |
| --- | --- | --- |
| Cuentas y acceso | /api/auth | POST /register, POST /verify-email, POST /resend-verification, POST /login, POST /forgot-password, POST /reset-password, GET /me |
| Perfiles y ficha médica | /api/seniors | POST /, GET /, GET /:id, GET /:id/medical, GET /:id/caregivers, PUT /:id/primary-caregiver, DELETE /:id/caregivers/:caregiverId |
| Invitaciones | /api/seniors y /api/invitations | POST /:id/invitations, GET /:id/invitations, DELETE /:id/invitations/:invitationId, POST /accept |
| Asignaciones | /api/seniors | POST /:id/assignments, GET /:id/assignments, PUT /:id/assignments/:caregiverId, DELETE /:id/assignments/:caregiverId |
| Vinculación | /api/pairing | POST /qr, POST /redeem |
| Red de cuidadores | /api/network | POST /qr, POST /redeem, GET /caregivers, GET /familiars, GET /assignments, DELETE /caregivers/:caregiverId |
| Actividades | /api/seniors | POST /:id/activities, GET /:id/activities, PATCH /:id/activities/:activityId, DELETE /:id/activities/:activityId, PUT /:id/activities/:activityId/approval, PUT /:id/activities/:activityId/completion, DELETE /:id/activities/:activityId/completion, GET /:id/omissions |
| Bitácora | /api/seniors | POST /:id/logbook, GET /:id/logbook, GET /:id/progress |
| Emergencias | /api/seniors | POST /:id/sos, GET /:id/sos, POST /:id/sos/attend |
| Ubicación | /api/seniors | POST /:id/location, GET /:id/location, POST /:id/location-consent, DELETE /:id/location-consent |
| Dispositivo | /api/seniors | DELETE /:id/device |

P Fuente: elaboración propia a partir del código del servidor.

P Fuera del prefijo de la interfaz existe una ruta de página, GET /verify-email, que devuelve la página con el botón de confirmación del correo: la página no confirma por sí misma, sólo ofrece el botón que llama a la interfaz. Cualquier otra ruta responde 404 con el código de recurso inexistente.

# ANEXO B. CORRIDAS DE PRUEBAS AUTOMATIZADAS

P Este anexo reúne la evidencia de las ejecuciones completas citadas en el capítulo 3. La Figura 6 muestra la corrida del servidor contra el conjunto de réplicas real; la Figura 7, la corrida de las baterías de pruebas de las aplicaciones; y la Figura 28, la verificación de tipos de los dos proyectos. Las tres salidas corresponden a la rama principal del repositorio al 15 de diciembre de 2026 y se reproducen con los comandos que el proyecto declara en su documentación.

P Las dos corridas del servidor se diferencian en la base de datos. Con el conjunto de réplicas encendido se ejecutan todos los casos; sin él, los casos que exigen persistencia real se marcan como saltados y los demás corren sobre sustitutos en memoria. La diferencia entre ambos resultados es, precisamente, la evidencia de que la persistencia se ejerce de verdad: los mismos archivos pasan en las dos condiciones y los casos saltados son exactamente los que requieren la base.

# ANEXO C. MANUAL DE DESPLIEGUE Y OPERACIÓN

P El sistema se despliega con contenedores sobre un servidor virtual. El procedimiento completo, en el orden en que se ejecuta:

L Requisitos del servidor: Docker con Docker Compose, un dominio que apunte al servidor y los puertos 80 y 443 libres para el proxy inverso.

L Configuración: copiar la plantilla de variables de entorno del proyecto a un archivo de variables de entorno fuera del control de versiones y fijar el secreto de sesión con una cadena aleatoria de al menos 32 bytes, la dirección pública de la aplicación, el origen permitido y los datos del servidor de correo. Sin secreto de sesión el servidor no arranca, y es a propósito.

L Arranque: levantar los servicios con Docker Compose. El archivo declara tres servicios —la base de datos, el servidor de la interfaz y el proxy inverso— con volúmenes persistentes para la base y verificaciones de estado.

L Despliegue automático: cada integración en la rama de producción dispara el flujo que reconstruye los contenedores por conexión segura al servidor. La rama de producción es la única que despliega.

L Verificación posterior: una ruta pública sin sesión debe responder 401 con la forma de error del contrato y una ruta inexistente debe responder 404. El registro con confirmación por correo y el canje del código QR se comprueban contra el entorno publicado.

L Operación: los registros de cada servicio se consultan con el visor del propio Docker Compose; el reinicio de un servicio no pierde datos porque la base vive en su volumen. Las copias de seguridad se toman sobre ese volumen.

# ANEXO D. CAPTURAS AMPLIADAS DE LAS PANTALLAS

P Las capturas que se incluyen en el capítulo 3 se tomaron en dos teléfonos reales contra el entorno publicado: un ZTE Z2466 con Android 14 para la aplicación del adulto mayor y un Samsung Galaxy A30 con Android 11 para la aplicación del familiar. Se presentan en el orden del guion de verificación del anexo E y con el tamaño suficiente para leer el texto de cada pantalla.

P La aplicación del adulto mayor documenta la rutina del día, la activación de la ayuda con cuenta regresiva, la tarjeta de auxilio médico con el botón de llamada, la bitácora del día y el estado del consentimiento de ubicación. La aplicación del familiar documenta el inicio de sesión, el panel del perfil, la emisión y el canje de los códigos QR, la red de cuidadores y las asignaciones, el formulario de nueva actividad, el centro de alertas antes y después de atender una emergencia, la bitácora con el avance, el aviso de desvinculación, el modo guardia y el mapa de ubicación.
