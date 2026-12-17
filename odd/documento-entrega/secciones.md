# 4. ALCANCE

P El alcance de este trabajo se fija en treinta historias de usuario, agrupadas en ocho conjuntos funcionales que se corresponden con los nueve módulos del servidor y con las dos aplicaciones. La delimitación no se decidió al final sino antes de escribir código: cada historia que quedó fuera se registró con su motivo, de modo que el lector pueda distinguir entre lo que el sistema no hace por decisión de alcance y lo que todavía no hace por trabajo pendiente.

P Queda incluido en la entrega:

L Cuentas y acceso (HU-001 a HU-006): registro del familiar con consentimiento, verificación del correo, inicio de sesión con bloqueo por intentos fallidos, restablecimiento de la contraseña y sesión persistente del adulto mayor sin credenciales.

L Perfil y ficha médica (HU-007): datos del adulto mayor y la ficha que se muestra en una emergencia, con grupo sanguíneo, alergias, condiciones y medicación.

L Vinculación por código QR y red de cuidadores (HU-008 a HU-012): emisión del código del adulto, canje en el teléfono, re-vinculación, código del cuidador, invitación de otros cuidadores y reasignación de la red.

L Actividades y rutina diaria (HU-013 a HU-020): creación, repetición, edición, aprobación previa, retiro, rutina del día, recordatorios, confirmación y aviso de omisión.

L Bitácora del día (HU-021 a HU-022): nota escrita por cualquiera de los vínculos activos, con la hora y el autor puestos por el servidor, y lectura con avance por día, semana y mes.

L Emergencias (HU-023 a HU-026): tarjeta de auxilio médico, activación de la alerta con presión sostenida, ficha en pantalla y atención de la alerta por parte de la red de cuidado.

L Ubicación y conexión (HU-027 a HU-028): envío de la ubicación con consentimiento revocable, mapa para el familiar y aviso cuando el teléfono del adulto mayor deja de dar señales.

L Funcionamiento sin conexión (HU-029 a HU-030): cola local de lo pendiente y sincronización al recuperar la red.

P Queda fuera de esta versión, por decisión de alcance registrada en el anteproyecto y sostenida durante el desarrollo:

L El rol de administrador del sistema.

L La mensajería escrita entre los miembros de la red de cuidado.

L La exportación de reportes a otros formatos.

L La zona segura, es decir, el aviso por salida de un perímetro definido.

L La versión para iOS y la versión de escritorio.

L El seguimiento continuo de la ubicación: la ubicación se envía y se consulta al activar la ayuda o al conceder el permiso, nunca como vigilancia permanente.

L La detección automática de caídas: la solicitud de ayuda es manual, con presión sostenida y botón de cancelación, porque la evidencia revisada no sostiene un umbral confiable.

L La integración con instituciones de salud, con dispositivos de hardware dedicado y con servicios de inteligencia artificial.

L El envío de notificaciones con la aplicación cerrada mediante Firebase Cloud Messaging. Los avisos funcionan en tiempo real cuando la aplicación está abierta y el canal de notificaciones está implementado con entrega por registro del servidor, listo para el servicio de mensajería. Es la única pieza estructural que queda declarada como pendiente.

P El sistema tampoco promete lo que no puede cumplir, y esa renuncia también forma parte del alcance:

L No es un dispositivo médico y no emite diagnósticos ni recomendaciones clínicas.

L No sustituye los servicios de emergencia ni reemplaza la visita de la familia.

L No garantiza que la persona mayor realice la actividad: registra lo que la persona confirma y lo que la red de cuidado aprueba.

L No vigila la ubicación de forma permanente, como se declara más arriba.

L No cubre el sistema operativo iOS ni la versión de escritorio.

P Limitaciones declaradas de la entrega:

L La sincronización necesita conexión: sin red, lo pendiente espera en la cola local del teléfono y se envía cuando la conexión regresa.

L El aviso de desconexión se deriva de la actividad que el teléfono ya produce; no existe un latido propio que consuma batería.

L La accesibilidad se verifica contra umbrales numéricos y con pruebas automáticas sobre todas las pantallas y estados, pero no se auditó con un lector de pantalla real.

L El conjunto de réplicas de la base desplegada es de un solo nodo: sostiene la operación actual y no tolera la caída del servidor.

L Los límites de intentos por dirección de origen se llevan en la memoria de cada proceso, de modo que un reinicio los reinicia.

L El enlace de la aplicación al servidor se arma con la dirección pública configurada; el instalador apunta por omisión al entorno local y la dirección de producción se fija al compilar.

P Protección de datos y consideraciones éticas. El sistema asume la Ley Estatutaria 1581 de 2012 desde el diseño: el consentimiento se pide antes de tratar los datos y su evidencia —fecha, hora, versión del documento e identificador de origen— queda en el servidor; el consentimiento se puede rechazar y el sistema no continúa sin él; los datos de salud se tratan por finalidad separada y la ubicación se concede y se revoca por separado de las demás finalidades. No se almacenan datos clínicos producidos por el sistema ni perfiles de diagnóstico, y los resultados de las pruebas se presentan agregados, sin datos personales de ninguna persona.

# 5. METODOLOGÍA

P El trabajo es una investigación aplicada con componente de desarrollo tecnológico: no busca describir un fenómeno sino construir y verificar un sistema que responde a un problema concreto del cuidado no presencial. El método se organizó en cinco etapas, cada una con un producto verificable, de modo que el avance no dependiera de la apreciación del equipo sino de un entregable que se pudiera revisar:

L Levantamiento de requisitos: las treinta historias de usuario con sus criterios de aceptación verificables, priorizadas en una lista de requisitos del producto.

L Diseño de la arquitectura y del modelo de datos: los nueve módulos del servidor, el contrato de cada uno y las colecciones de la base.

L Desarrollo iterativo en tres sprints, con el ciclo completo de cada historia —interfaz, lógica, persistencia y prueba— dentro del mismo corte.

L Despliegue en un servidor virtual con contenedores y un proxy inverso, con despliegue automático desde la rama de producción.

L Documentación y verificación: la trazabilidad de cada historia a su prueba y la verificación funcional de los criterios de aceptación sobre el sistema desplegado.

P Como marco de gestión se empleó Scrum [21]. El equipo ocupó los tres roles del marco —responsable del producto, responsable del proceso y responsables del desarrollo, uno por integrante—, con el asesor como interesado. La lista de requisitos del producto fueron las treinta historias de usuario, ordenadas por valor para el usuario y por riesgo técnico; el trabajo se repartió en tres sprints de tres semanas que respetaron el orden de dependencia del sistema: primero la base de confianza del acceso y la vinculación, después el ciclo del día a día y por último lo que no puede fallar. Cada sprint cerró con una revisión y una retrospectiva, y con entregables verificados en el sistema desplegado en lugar de demostraciones parciales. El reparto en cortes verticales —cada historia con su parte de presentación, su lógica y su persistencia— fue lo que permitió que tres integrantes trabajaran en paralelo sin bloquearse entre sí.

P Al marco de gestión se sumó el diseño centrado en el ser humano de la norma ISO 9241-210 [19], que aportó las tres actividades que Scrum no cubre: la comprensión del contexto de uso, la definición de los requisitos a partir de ese contexto y el prototipado de las soluciones antes de construir. El contexto se reconstruyó con la revisión documental de la literatura sobre diseño para personas mayores y con la observación del escenario de cuidado; los requisitos se fijaron en umbrales numéricos verificables —tamaño de texto, área táctil, contraste, número de acciones por tarea— y los prototipos se resolvieron como maquetas de las pantallas antes de escribir la primera línea de la aplicación. No hubo sesiones presenciales con participantes, limitación que se declara en el capítulo 3 y en el anexo de evaluación.

P Las técnicas de recolección fueron tres: la revisión documental de la evidencia disponible, el análisis de las historias de usuario como fuente primaria de los requisitos y la revisión de accesibilidad contra los umbrales declarados. La verificación, por su parte, combinó el desarrollo guiado por pruebas en el servidor, las pruebas de componente en las aplicaciones, la verificación de tipos de los dos proyectos y la verificación funcional de cada criterio de aceptación sobre el sistema desplegado, con capturas tomadas en dos teléfonos reales. El capítulo 3 describe los tres niveles y el anexo E contiene el instrumento de evaluación del cuarto objetivo.

P El trabajo se planificó en dieciséis semanas según el cronograma del anteproyecto aprobado, con los hitos que exige el Acuerdo 011 de 2018 [12]: dos informes parciales, el documento final y la sustentación. El desarrollo efectivo respetó el orden de los tres incrementos previstos, con un ajuste declarado: la entrega de notificaciones con la aplicación cerrada no se cerró en el tercer sprint y quedó como la pieza pendiente del alcance, según se explica en el capítulo 2 y en la discusión del capítulo 3.

P El desarrollo se apoyó en un arnés de agentes de inteligencia artificial: la redacción del código y de las pruebas se hizo con asistencia de inteligencia artificial bajo la especificación escrita del proyecto —las historias de usuario con sus criterios de aceptación, los contratos HTTP y las reglas de cada módulo—, mientras las personas del equipo fijaron el alcance, tomaron las decisiones de producto y aceptaron o rechazaron cada resultado. El apartado 3.9 explica cómo se planearon y evaluaron las pruebas con ese apoyo, y qué límites tiene la evidencia que producen.

# 6. MARCOS DE REFERENCIA

## 6.1 Marco teórico

P Envejecimiento y política pública. El envejecimiento de la población es una tendencia mundial sostenida que la Organización Mundial de la Salud documenta junto con el aumento de las enfermedades crónicas y de la dependencia funcional [1]. Colombia registra esa tendencia en sus estadísticas de población mayor [2] y cuenta con una política pública de envejecimiento y vejez que reconoce el derecho a una vejez digna y autónoma y la necesidad de acompañar a quien cuida [3], en el marco de la Ley 1251 de 2008, que fija la protección de las personas mayores y define legalmente a quién alcanza esa protección [20]. De ese marco se desprende el problema que este trabajo aborda: la autonomía que se desea preservar y la vigilancia que la familia necesita ejercer no se resuelven solas.

P Carga del cuidador. La coordinación del cuidado recae con frecuencia sobre una sola persona de la familia, casi siempre una mujer. La literatura clínica documenta que la carga sostenida del cuidador tiene dimensiones físicas, emocionales y financieras, y que deteriora tanto la salud de quien cuida como la calidad del cuidado que brinda [4]. El dato es relevante para el diseño: si el sistema se limita a registrar datos, traslada la carga de la vigilancia a la misma persona que ya está sobrecargada.

P Usabilidad. Se adopta la definición de la norma ISO 9241-11 [18], que entiende la usabilidad como la medida en que un sistema permite alcanzar objetivos con efectividad, eficiencia y satisfacción en un contexto de uso determinado. La norma da las tres dimensiones con las que este trabajo evalúa su cuarto objetivo y evita el error de tratar la usabilidad como una apreciación estética.

P Accesibilidad. Se adoptan las Pautas de Accesibilidad para el Contenido Web, versión 2.2, en el nivel AA [14], que fijan umbrales verificables: contraste mínimo de 4,5 a 1 para el texto normal, área de objetivo táctil mínima, cambio de tamaño de texto sin pérdida de contenido y uso del color que no dependa exclusivamente de él. La aplicación del adulto mayor añade un umbral propio más exigente que el de la norma, con un cuerpo de texto de veinte puntos y áreas táctiles de 48 por 48 píxeles.

P Diseño para personas mayores. Las revisiones de diseño para personas mayores coinciden en un conjunto reducido de condiciones de adopción: navegación simple, texto y controles ampliados, tolerancia al error, reducción de la carga cognitiva y vocabulario cotidiano [5], [7], [6]. La evidencia sobre evaluación de aplicaciones de salud móvil para personas mayores muestra, además, que las dimensiones que más se miden son la satisfacción y la facilidad de aprendizaje, y que la memorabilidad casi no se mide [15]. El diseño centrado en el ser humano de la norma ISO 9241-210 [19] aporta el proceso: comprender el contexto de uso, definir los requisitos, prototipar y evaluar con quienes usan el sistema.

## 6.2 Marco conceptual

P Los términos que el documento usa en su sentido propio se definen a continuación, con la fuente que los fija cuando existe una norma o una ley:

L Persona adulta mayor: según el artículo 3 de la Ley 1251 de 2008, es la persona mayor de sesenta años [20]. En el documento se usa «adulto mayor» como forma corriente y «persona adulta mayor» en el texto formal.

L Acompañamiento no presencial: el conjunto de acciones de una red de cuidado familiar sobre una persona mayor que no convive necesariamente con ella, mediadas por un sistema que registra y avisa.

L Red de cuidado: el conjunto de vínculos activos entre una persona mayor y sus familiares o cuidadores. Cada vínculo tiene un rol y todos los vínculos activos de una misma persona tienen permisos equivalentes sobre su cuidado.

L Rutina: el conjunto de actividades de una persona para un día local. Cada actividad tiene un título, una hora de pared y una regla de repetición, y la repetición genera ocurrencias para días concretos.

L Recordatorio: el aviso local que el teléfono muestra cuando llega la hora de una ocurrencia.

L Vinculación: el acto por el cual un teléfono queda asociado al perfil de una persona mayor, mediante el canje de un código QR de un solo uso con vigencia de veinticuatro horas.

L Consentimiento informado: la autorización previa y expresa de la persona para tratar sus datos con una finalidad determinada, con evidencia en el servidor de la fecha, la hora y la versión del documento aceptado [11].

L Alerta de emergencia (SOS): el aviso que la persona mayor activa a mano alzada, con presión sostenida y cuenta regresiva, y que la red de cuidado atiende desde la aplicación del familiar.

L Funcionamiento sin conexión: la capacidad de la aplicación del adulto mayor de registrar lo que ocurre sin red y de enviarlo cuando la conexión regresa, sin descartar una alerta.

L Historia de usuario: el requisito expresado en formato de rol, acción y beneficio, con criterios de aceptación verificables. Se numera con la sigla HU seguida de tres dígitos (HU-001 a HU-030).

L Sprint, lista de requisitos del producto e incremento: los términos del marco Scrum [21]. El sprint es la iteración de duración fija; la lista de requisitos del producto es la lista priorizada de lo que el sistema debe hacer; el incremento es el resultado usable al cierre de cada sprint.

L Arquitectura de puertos y adaptadores: el estilo arquitectónico que separa las reglas del negocio de los detalles de tecnología, de modo que el dominio no dependa de la base ni del marco de trabajo [22].

## 6.3 Marco tecnológico

P Se eligió TypeScript como lenguaje único en todo el proyecto, con tipado estricto y sin tipo dinámico salvo justificación escrita. El servidor se construyó sobre Node.js [23] con el marco Express, y la persistencia sobre MongoDB en su versión 7, con el conjunto de réplicas como forma de garantizar escrituras consistentes, y sobre Mongoose como capa de modelado. El anteproyecto preveía Prisma; al momento de implementar se verificó que su versión 7 no ofrece conector estable para MongoDB y la decisión se cambió con la causa documentada, según se explica en el capítulo 2.

P Las dos aplicaciones móviles se construyeron con React Native sobre una única base de código, sin componentes de interfaz ni navegación compartidos, de modo que un mismo repositorio produce los dos instalables. Los avisos en tiempo real usan Socket.IO sobre el mismo servidor del contrato, y los mapas usan las teselas abiertas de OpenStreetMap. El despliegue se resolvió con contenedores Docker Compose, nginx como proxy inverso y un flujo automático de integración y despliegue en GitHub Actions.

P Criterio de elección. Todas las piezas son de código abierto o de plan gratuito; el costo operativo se limita a un servidor virtual. Los nombres de producto se conservan en el documento porque hacen reproducible la construcción; todo lo que no es nombre propio se escribe en español y se explica la primera vez que aparece.

## 6.4 Estado del arte

P La evidencia técnica sobre aplicaciones de cuidado y salud móvil para personas mayores se revisa a continuación con un criterio: qué problema resuelve cada antecedente, qué deja abierto y qué aporta o no a la decisión de este trabajo. La revisión se ordena de lo más general —las revisiones sistemáticas— a lo más particular —los estudios de caso y las aplicaciones concretas—.

P Revisiones sistemáticas. Amouzadeh y colaboradores revisaron mil quinientos cincuenta y seis registros y filtraron ciento treinta y dos estudios con un instrumento de valoración metodológica; concluyen que la navegación simple, los objetivos táctiles ampliados, la voz y la tolerancia al error explican el éxito, y que el diseño participativo mejora la usabilidad percibida [7]. Wang y colaboradores revisaron noventa y seis artículos sobre evaluación de usabilidad de aplicaciones de salud móvil para personas mayores y encontraron que la satisfacción y la facilidad de aprendizaje son las dimensiones más medidas y la memorabilidad casi no se mide [15]. Liu y colaboradores sintetizan el estado de las aplicaciones de salud móvil para personas mayores con énfasis en el diseño tolerante al error [6]. Las tres revisiones aportan criterios de diseño y de evaluación, no un sistema; ninguna resuelve la coordinación del cuidado entre varias personas.

P Gestión de medicación. Goldstein y colaboradores realizaron un ensayo controlado con sesenta adultos con insuficiencia cardíaca durante veintiocho días: la adherencia se mantuvo en un 78 % y los recordatorios no la mejoraron, aunque los participantes prefirieron la alternativa móvil frente a la telefónica [16]. Poorcheraghi y colaboradores ejecutaron en Teherán un ensayo aleatorizado con ciento noventa y dos adultos polimedicados durante ocho semanas y midieron la adherencia con la escala de Morisky: hubo mejora en la adherencia y reducción de las rehospitalizaciones [17]. El primero muestra que avisar no basta; el segundo, que el recordatorio rinde cuando el público y la tarea están acotados. Ambos se limitan a la medicación, no a la rutina completa, y ninguno coordina a la familia.

P Alarmas de seguridad y caídas. Ehn y colaboradores revisaron novecientos ochenta y seis registros sobre alarmas con localización satelital en el cuidado de personas mayores y seleccionaron dieciséis estudios: la evidencia clínica es insuficiente, la aceptabilidad es alta y la mayoría depende de hardware dedicado [8]. Stampfler y colaboradores revisaron quince aplicaciones de detección de caídas por acelerómetro, con una sensibilidad reportada de entre el 60,4 % y el 99,3 %, y probadas con caídas simuladas por personas jóvenes [13]. Las dos revisiones sostienen dos decisiones de este trabajo: poner el botón de ayuda dentro de la aplicación, sin hardware adicional, y no incluir detección automática de caídas.

P Aplicaciones y sistemas concretos. Valencia Daza construyó en Colombia una aplicación Android para el cuidado del adulto mayor con diseño centrado en el usuario y obtuvo una puntuación de 75,5 sobre cien en la prueba de usabilidad [9]; el trabajo deja abierta la coordinación familiar. Brites y colaboradores implantaron en Río de Janeiro un sistema móvil con veinte cuidadores y cinco profesionales en el contexto de la demencia: las funciones más usadas fueron el recordatorio, la mensajería y la cámara, y el sistema no se diseñó para emergencias [10].

P Cierre del estado del arte. Ninguno de los antecedentes revisados integra en un solo sistema la rutina del día con aprobación de la familia, la red de cuidadores con permisos equivalentes, la solicitud de ayuda con ubicación consentida, la bitácora compartida y el funcionamiento sin conexión. Ese vacío es el que este trabajo ocupa, y es también el que justifica la arquitectura de nueve módulos descrita en el capítulo 2.

## 6.5 Estado de comparación

P Para comparar los antecedentes con la propuesta se fijaron cinco criterios que responden a las tensiones planteadas en el capítulo 1: la población y el contexto del estudio, el alcance funcional que cubre, si atiende emergencias y con qué dependencia de hardware, si reúne a varios cuidadores en una misma red y si evalúa su resultado. La tabla siguiente resume la comparación; la última fila es este trabajo.

T Tabla 1. Comparación de los antecedentes con la propuesta

| Trabajo | Población y contexto | Alcance funcional | Emergencias y ubicación | Red de cuidado y sin conexión |
| --- | --- | --- | --- | --- |
| Goldstein et al. [16] | 60 adultos con insuficiencia cardíaca; ensayo controlado de 28 días | Recordatorio de medicación y llamadas telefónicas | No se reporta | No se reporta |
| Poorcheraghi et al. [17] | 192 adultos polimedicados; Teherán; ensayo aleatorizado de 8 semanas | Gestión de medicación con adherencia medida | No se reporta | No se reporta |
| Ehn et al. [8] | Revisión de 16 estudios sobre alarmas con localización satelital | Aviso de seguridad | Sí, con hardware dedicado y localización | No se reporta |
| Stampfler et al. [13] | Revisión de 15 aplicaciones; caídas simuladas por personas jóvenes | Detección automática de caídas | Detección, sin ubicación | No se reporta |
| Valencia Daza [9] | Colombia; aplicación Android con usuarios | Cuidado y acompañamiento del adulto mayor | No se reporta | Coordinación familiar abierta |
| Brites et al. [10] | 20 cuidadores y 5 profesionales; Río de Janeiro; contexto de demencia | Recordatorios, mensajería y cámara | No diseñado para emergencias | Varios cuidadores; sin conexión no se reporta |
| Este trabajo | 3 integrantes; dos teléfonos reales; verificación funcional por historia | Rutina con aprobación, bitácora, ficha médica, alertas, ubicación, red de cuidadores | Sí: botón en la aplicación, ubicación consentida y revocable, sin hardware adicional | Sí: vínculos con permisos equivalentes, cola local de lo pendiente |

P La comparación muestra el diferencial con precisión: los antecedentes cubren una pieza del problema y la resuelven con evaluaciones diseñadas para esa pieza; esta propuesta cubre la integración de todas las piezas, con el costo de una evaluación por umbrales e inspección experta en lugar de un ensayo con usuarios. Las dos opciones son complementarias: la evaluación con personas mayores es la recomendación principal del capítulo final.

P Fuente: elaboración propia a partir de los estudios citados en el estado del arte; la última fila resume este trabajo.
