PLATAFORMA WEB Y APLICACIÓN MÓVIL DE ACOMPAÑAMIENTO NO PRESENCIAL PARA PERSONAS ADULTAS MAYORES CON RUTINAS, ALERTAS SOS Y UBICACIÓN CONSENTIDA

Documento de Trabajo de Grado



Eduardo Esteban Trujillo Pizo
Jesus Aldayr Ramirez Erazo
Kevin Giancarlo Cobo Narvaez

Institución Universitaria Colegio Mayor del Cauca
Facultad de Ingeniería
Tecnología en Desarrollo de Software
Popayán, Cauca
2026
PLATAFORMA WEB Y APLICACIÓN MÓVIL DE ACOMPAÑAMIENTO NO PRESENCIAL PARA PERSONAS ADULTAS MAYORES CON RUTINAS, ALERTAS SOS Y UBICACIÓN CONSENTIDA

Anteproyecto de grado para optar al título en tecnólogo en desarrollo de software.



Asesor
VICTOR HUGO PINTO RODRIGUEZ
Asesor
ERVIN HERNÁN ANDRADE HOYOS




Institución Universitaria Colegio Mayor del Cauca
Facultad de Ingeniería
Tecnología en Desarrollo de Software
Popayán, Cauca
2026
CONTENIDO
1. INTRODUCCIÓN	6
2. PLANTEAMIENTO Y FORMULACIÓN DEL PROBLEMA	7
3. JUSTIFICACIÓN	9
4. OBJETIVOS	10
5. ALCANCE Y DELIMITACIÓN	11
6. ESTADO DEL ARTE Y ANTECEDENTES	15
7. MARCO REFERENCIAL	17
8. METODOLOGÍA	20
9. CONDICIÓN DE ENTREGA	21
10. CRONOGRAMA DE ACTIVIDADES	22
11. RECURSOS Y PRESUPUESTO	23
12. REFERENCIAS BIBLIOGRÁFICAS	24
ÍNDICE DE FIGURAS
Figura 1. Flujo de la solución propuesta	14
Figura 2. Cronograma de actividades del proyecto por semana	23
ÍNDICE DE TABLAS
Tabla 1: Módulos de la solución y HU que cubre cada uno	11
Tabla 2: Fases, objetivos específicos, historias de usuario y entregables	21
Tabla 3: Cronograma de actividades por fase y sprint	22
Tabla 4: Recursos humanos	23
Tabla 5: Equipos de trabajo (hardware y software)	23
Tabla 6: Servicios de nube y hosting	24
Tabla 7: Imprevistos y materiales	24
Tabla 8: Resumen del presupuesto	24
1. INTRODUCCIÓN
El envejecimiento de la población dejó de ser una proyección y pasó a ser el contexto inmediato del cuidado: la población de sesenta años o más pasará de 1.000 millones en 2020 a 2.100 millones en 2050 [1], y en Colombia ese aumento ya se refleja en la estructura de los hogares y en la demanda de servicios de atención [2]. El acompañamiento cotidiano de quien envejece deja de ser una tarea ocasional y se convierte en una necesidad sostenida, que las familias atienden con el tiempo y los recursos de que disponen.
La Política Pública Nacional de Envejecimiento y Vejez 2022-2031 fija como propósito una vejez digna, autónoma e independiente [3], y ese propósito tiene una consecuencia directa sobre el diseño de tecnología: el sistema debe sostener la decisión de la persona mayor y no sustituirla. La carga del cuidador familiar, documentada en sus dimensiones física, emocional y financiera [4], muestra que el problema tampoco se agota en la persona mayor, porque quien coordina necesita estructura y apoyo para sostener ese rol.
Las aplicaciones disponibles no cierran esa brecha. Las revisiones sistemáticas sobre diseño para mayores de sesenta años señalan que la navegación simplificada, el tamaño de los controles y la tolerancia al error son condiciones de aceptación y no mejoras opcionales [5], [6], [9]. Las alarmas con ubicación que existen suelen depender de hardware dedicado [13], y los antecedentes regionales cubren funciones aisladas, sin integrar la rutina, el monitoreo familiar y la solicitud de ayuda en una misma solución [15], [16].
Sobre ese diagnóstico se formula la propuesta: una plataforma web y una aplicación móvil de acompañamiento no presencial que organizan las rutinas diarias, emiten recordatorios, registran el avance del día y permiten a la persona mayor solicitar ayuda con su ubicación, siempre con consentimiento previo y registrado [7]. El desarrollo parte de las treinta historias de usuario del proyecto, agrupadas en seis módulos y tres sprints [8], y se ordena con una arquitectura hexagonal por rebanadas verticales, con una base de código compartida entre la aplicación móvil y el panel del cuidador.
El trabajo se delimita en tres dimensiones: se ejecuta en Popayán, en el marco del programa de Tecnología en Desarrollo de Software, y se dirige a las familias del departamento del Cauca; ocupa las dieciséis semanas de un periodo académico; y su alcance funcional corresponde exactamente a las treinta historias de usuario referidas [8]. El sistema no emite diagnósticos ni reemplaza la atención clínica: organiza el acompañamiento y acorta el tiempo entre la solicitud de ayuda y la respuesta.
El documento continúa con once secciones. La sección 2 plantea y formula el problema; la 3 expone la justificación social, familiar y normativa; la 4 declara el objetivo general y los objetivos específicos; la 5 delimita el alcance, los módulos incluidos y las limitaciones; la 6 revisa el estado del arte y los antecedentes; la 7 reúne los marcos teórico, conceptual y tecnológico; la 8 describe la metodología; la 9 enumera las condiciones de entrega; la 10 presenta el cronograma; la 11 detalla los recursos y el presupuesto; y la 12 cierra con las referencias bibliográficas.
2. PLANTEAMIENTO Y FORMULACIÓN DEL PROBLEMA
El envejecimiento de la población mundial avanza a un ritmo que ninguna sociedad había enfrentado antes. La Organización Mundial de la Salud estima que la población de 60 años o más pasará de 1.000 millones en 2020 a 1.400 millones en 2030 y a 2.100 millones en 2050, de modo que una de cada seis personas tendrá 60 años o más al final de esta década [1]. Ese cambio demográfico modifica la estructura de las familias y de los servicios sociales, porque el acompañamiento de las personas mayores deja de ser una tarea ocasional y se convierte en una necesidad cotidiana y sostenida [1]. Colombia atraviesa esa transformación con cifras propias. El Departamento Administrativo Nacional de Estadística estimó para 2021 una población de 7,1 millones de personas de 60 años o más, equivalente al 13,9 % del total nacional, y proyectó que en 2030 serán 9,7 millones, es decir el 17,5 % de la población del país [2].
En un país donde esa proporción crece de forma sostenida, las decisiones sobre cuidado, salud y atención domiciliaria ganan peso dentro de la agenda pública [2]. El Estado colombiano reconoció ese escenario con la Política Pública Nacional de Envejecimiento y Vejez 2022–2031, adoptada mediante el Decreto 681 de 2022, cuyo propósito es garantizar condiciones para un envejecimiento saludable y una vejez digna, autónoma e independiente [3]. La política fija un horizonte de diez años y ubica a la persona mayor como sujeto de derechos, no como destinataria pasiva de asistencia [3]. Un horizonte de esa extensión exige herramientas concretas que sostengan la autonomía en la vida diaria, no sólo declaraciones de principio. En la práctica, ese acompañamiento recae en familiares que muchas veces trabajan, viven en otra ciudad o atienden a más de una persona a la vez.
La literatura clínica sobre carga del cuidador describe ese rol como una fuente de estrés físico, emocional y financiero que afecta la salud de quien cuida y también la calidad del cuidado que presta [4]. En esos hogares, el seguimiento de la medicación, las citas médicas, la alimentación y la actividad física suele depender de llamadas telefónicas, mensajes y visitas ocasionales, sin un registro compartido de lo ocurrido. Los mecanismos informales de seguimiento sirven para comunicarse, pero no para sostener un proceso. Una llamada confirma que la persona está bien en ese momento y luego se pierde como evidencia; un mensaje no genera ningún aviso cuando la actividad no se cumple; y cuando intervienen varios familiares, ninguno dispone de una versión común de la rutina ni del cumplimiento. En ese punto aparece el cuello de botella del acompañamiento familiar: no falta voluntad, falta una estructura que registre, avise y coordine.
Las aplicaciones digitales podrían aportar esa estructura, pero las que existen no fueron pensadas para quienes las usarían. La revisión sistemática de Gómez-Hernández, Ferré, Moral y Villalba-Mora analizó 40 estudios y consolidó 27 recomendaciones de diseño que insisten en simplificar la navegación, reducir la carga cognitiva y aumentar el tamaño y la separación de los controles [5]. Liu et al. revisaron 74 estudios y encontraron que la aceptación de estas aplicaciones depende de ajustes en percepción, coordinación motora y memoria, aspectos que las interfaces convencionales no consideran [6]. Una interfaz que exige muchos pasos, textos pequeños o iconografía ambigua termina excluyendo al usuario que debía beneficiarse. Existe una segunda razón por la cual la solución no puede improvisarse: el sistema maneja datos personales de personas mayores, entre ellos rutinas, eventos de cumplimiento, alertas y, cuando se autoriza, su ubicación.
La Ley Estatutaria 1581 de 2012 somete ese tratamiento a consentimiento previo, finalidad determinada y principios de seguridad y confidencialidad [7]. Sin un diseño explícito de consentimiento, autorización por roles y minimización de datos, una herramienta de seguimiento puede vulnerar los derechos de la persona que dice proteger [7]. Si el acompañamiento continúa dependiendo de acuerdos verbales, el pronóstico es previsible. La toma de medicamentos se verifica tarde o no se verifica, las citas se olvidan, los desacuerdos entre familiares se resuelven sobre la marcha y la carga de quien cuida se acumula hasta volverse insostenible [4]. Frente a una emergencia, la ausencia de un canal inmediato y de una ubicación conocida amplía el tiempo de respuesta. La situación se agrava a medida que la persona mayor gana dependencia, porque cada nueva tarea añade coordinación.
El control a ese pronóstico es una plataforma de acompañamiento que centralice la información y los avisos: una aplicación móvil para la persona adulta mayor y una plataforma web para familiares y cuidadores, conectadas a una API común. Las treinta historias de usuario del proyecto definen el contenido de esa solución [8]: registro, autenticación y consentimiento (HU-001 a HU-011); rutinas y actividades con recordatorios que funcionan sin internet (HU-012 a HU-019); monitoreo del cumplimiento y del avance diario (HU-020 a HU-022); y alertas de emergencia con ubicación compartida sólo durante una solicitud de ayuda (HU-023 a HU-030) [8]. La interfaz del adulto mayor asume accesibilidad estricta, con texto mínimo de veinte puntos y áreas táctiles amplias [8].
De lo anterior se deriva la pregunta que orienta esta propuesta: ¿Cómo desarrollar una plataforma web y aplicación móvil accesible que integre rutinas, recordatorios, alertas de emergencia y ubicación consentida, de modo que familiares y cuidadores puedan acompañar de forma no presencial a personas adultas mayores?
3. JUSTIFICACIÓN
La justificación social del proyecto parte de un hecho demográfico documentado. La población de 60 años o más crece de forma sostenida en el mundo y en Colombia [1], [2], mientras el acompañamiento cotidiano sigue dependiendo de arreglos familiares que no siempre pueden sostenerlo. La Política Pública Nacional de Envejecimiento y Vejez 2022–2031 fijó como propósito una vejez digna, autónoma e independiente [3], y ese propósito admite herramientas concretas que ayuden a organizar la vida diaria sin decidir por la persona mayor. El impacto social se mide también en quien cuida. La carga del cuidador familiar tiene consecuencias físicas, emocionales y financieras [4], y con frecuencia recae en una sola persona que coordina lo que debería repartirse entre varios.
Al hacer visible el estado de las actividades del día (HU-020 y HU-021) y al distribuir los avisos entre los familiares autorizados (HU-005 a HU-010), la plataforma convierte un esfuerzo individual en una responsabilidad compartida y registrada [8]. La justificación tecnológica se apoya en un hecho observable: las funciones que el proyecto integra están hoy dispersas entre llamadas, aplicaciones de mensajería, calendarios y libretas. Ninguna de esas herramientas conserva un historial verificable de cumplimiento ni emite un aviso cuando una actividad no se realiza. La plataforma reúne rutinas, confirmaciones, monitoreo y alertas en un mismo registro, de modo que la información deja de depender de la memoria de cada familiar [8]. La pertinencia tecnológica depende de que la interfaz sea usable por quien tiene menos experiencia digital.
Las revisiones sistemáticas de Gómez-Hernández et al. y de Liu et al. documentan que la aceptación de estas aplicaciones está condicionada por la percepción, la coordinación motora y la memoria [5], [6]. Por eso la accesibilidad no se trata como un ajuste final: el texto mínimo de veinte puntos, las áreas táctiles amplias y la ausencia de credenciales para el adulto mayor son requisitos verificables en los criterios de aceptación de las HU [8]. El impacto económico se entiende desde el costo de no automatizar. Cuando el seguimiento depende de llamadas y visitas, el tiempo del cuidador se consume en verificaciones que un registro compartido resolvería, y la carga financiera asociada al cuidado se suma a la de los hogares [4]. La plataforma no elimina el cuidado, pero reduce el tiempo dedicado a comprobar y repetir información, y permite que varias personas coordinen sin duplicar llamadas ni visitas. La viabilidad financiera del proyecto es favorable porque no exige infraestructura paga.
Las herramientas del stack son de código abierto, el backend y la base de datos se despliegan en planes gratuitos sujetos a los límites de cada proveedor, y la aplicación móvil se empaqueta como APK para Android sin costo de licencia [8]. Esa decisión lleva el gasto en servicios de nube a cero durante el desarrollo, a cambio de asumir las restricciones de disponibilidad y consumo propias de esos planes. La viabilidad técnica descansa en tres condiciones concretas. El equipo ya trabaja con el mismo stack que el proyecto emplea [8]; el modelo de datos se resuelve con las entidades que las HU describen —cuenta, perfil, vinculación, actividad, ocurrencia, evento de cumplimiento, alerta y consentimiento—; y la organización por rebanadas verticales permite entregar cada módulo completo sin esperar a los demás.
A ello se suma una exigencia legal: el tratamiento de datos de personas mayores obliga a consentimiento previo y minimización conforme a la Ley 1581 de 2012 [7], condición que el proyecto asume desde el primer sprint (HU-008). El aporte a la región se expresa en dos planos. El primero corresponde a las familias del departamento del Cauca, para quienes la solución queda disponible como herramienta sin costo de licencia. El segundo es académico: el proyecto aplica competencias del programa de Tecnología en Desarrollo de Software —levantamiento de requisitos, arquitectura, desarrollo web y móvil, API, base de datos, autenticación, pruebas y despliegue— sobre un problema social verificable. En síntesis, el proyecto se justifica porque responde a un problema documentado [1], [2], [3], porque su diseño atiende la evidencia sobre usabilidad en personas mayores [5], [6], porque su operación no depende de infraestructura paga y porque transforma un acompañamiento informal en un proceso registrado y coordinado [8].
4. OBJETIVOS
4.1 OBJETIVO GENERAL
Desarrollar una plataforma web y una aplicación móvil accesible para el acompañamiento no presencial de personas adultas mayores en el departamento del Cauca, mediante la gestión de rutinas, recordatorios, alertas de emergencia y ubicación consentida, aplicando una metodología ágil y criterios de accesibilidad, seguridad y protección de datos [8].
4.2 OBJETIVOS ESPECÍFICOS
Identificar y priorizar los requerimientos funcionales y no funcionales del sistema a partir de las treinta historias de usuario del proyecto, agrupándolas por módulo y asignándolas a los sprints de trabajo [8]. Diseñar la arquitectura de software por rebanadas verticales con separación hexagonal y el modelo de datos en MongoDB, de modo que sostengan la aplicación móvil, la plataforma web y la API central [8]. Implementar los módulos de autenticación y consentimiento, gestión de rutinas y actividades, monitoreo del cumplimiento y alertas de emergencia con ubicación, junto con una interfaz móvil accesible para la persona adulta mayor [8].
5. ALCANCE Y DELIMITACIÓN
5.1 Delimitación espacial, temporal y funcional
El alcance del proyecto se delimita en tres dimensiones. En lo espacial, la solución se desarrolla en Popayán, en el marco del programa de Tecnología en Desarrollo de Software, y se dirige a las familias del departamento del Cauca. En lo temporal, el trabajo ocupa las dieciséis semanas de un periodo académico, con dos informes parciales y un documento final. En lo funcional, el alcance corresponde exactamente a las treinta historias de usuario de los sprints uno a tres [8]; ninguna funcionalidad ajena a ese conjunto se considera parte de la entrega.
5.2 Módulos que incluye la solución
Los treinta requerimientos se agrupan en seis módulos que siguen el recorrido de uso del sistema. La Tabla 1 indica qué historias cubre cada módulo y qué función resuelve, de modo que la trazabilidad entre el requisito y la entrega quede explícita para la revisión y la evaluación.
Tabla 1: Módulos de la solución y HU que cubre cada uno
Módulo
Historias de usuario
Función que resuelve
Autenticación y cuentas
HU-001 a HU-004, HU-011
Registro del familiar, confirmación de correo, inicio y recuperación de sesión, cierre con PIN
Perfiles, vinculación y consentimiento
HU-005 a HU-010
Perfil del adulto mayor, código QR, vinculación del dispositivo, consentimiento y desvinculación
Rutinas y recordatorios
HU-012 a HU-016
Creación, repetición, edición y eliminación de actividades, con recordatorios locales
App del adulto mayor
HU-017 a HU-019
Agenda del día, marcado de cumplimiento y funcionamiento sin conexión
Monitoreo y avance
HU-020 a HU-022
Estado del día, porcentaje de avance e historial de cumplimiento
Alertas de emergencia y ubicación
HU-023 a HU-030
Botón SOS, reintentos sin red, avisos al cuidador, marcado como atendida y mapa

Fuente: elaboración propia a partir del backlog del proyecto [8].
5.3 Fuera del alcance de esta versión
Quedan fuera las funcionalidades que no tienen respaldo en las historias de usuario o que no caben en el periodo académico. En cada caso la exclusión responde a una razón de viabilidad concreta y no a un olvido, de modo que el límite quede documentado para versiones posteriores.
Rol administrador: ninguna HU define permisos distintos de los del familiar propietario (HU-005), y crearlo exigiría un modelo de autorización adicional.
Chat o mensajería interna: el acompañamiento se resuelve con rutinas, avisos y alertas; no existe HU que describa conversación.
Notificaciones push mediante proveedor externo: se sustituyen por notificaciones locales (HU-016) y del navegador (HU-025), que no dependen de un servicio pago.
Versión para iOS: se entrega un APK para Android, porque publicar en App Store exige cuenta de desarrollador paga y un equipo macOS.
Check-in diario, geocercas, integración con dispositivos IoT, análisis con inteligencia artificial e integración con instituciones de salud: no figuran en el backlog y exceden las dieciséis semanas.
Exportación de reportes a PDF o Excel: HU-022 pide consulta en pantalla y la exportación no está especificada.
5.4 Ética y protección de datos
El proyecto trata datos personales de personas mayores y asume la Ley Estatutaria 1581 de 2012 desde el diseño [7]. El consentimiento se registra con fecha, hora y versión del documento aceptado (HU-008), y puede rechazarse sin que el sistema almacene información. La ubicación se captura únicamente cuando la persona activa el botón de ayuda (HU-029) y nunca de forma continua. No se recogen datos clínicos ni diagnósticos, y los resultados de las pruebas se presentan de forma agregada, sin identificar a los participantes.
5.5 Lo que el proyecto no promete
Declarar los límites con precisión evita comprometer al proyecto con resultados que el sistema no puede garantizar. Estas son las promesas que el anteproyecto no asume:
No es un dispositivo médico: no diagnostica, no monitorea signos vitales y no reemplaza la valoración profesional.
No sustituye los servicios de emergencia: la alerta avisa a la familia y no a los organismos de socorro.
No garantiza que la persona realice sus actividades: registra lo que ocurre y facilita el aviso oportuno.
No reemplaza la visita ni el vínculo familiar: organiza información, no sustituye compañía.
No vigila la ubicación de forma permanente: sólo la captura durante una solicitud de ayuda.
No cubre iOS ni computadores de escritorio en esta versión.
5.6 Flujo de la solución
La Figura 1 resume el recorrido completo, desde el registro del familiar hasta la atención de una alerta. Se distinguen los dos frentes del sistema —la plataforma web del cuidador y la aplicación móvil del adulto mayor— y el punto donde se encuentran: la API central que autentica, aplica las reglas de negocio y persiste la información.

Figura 1. Flujo de la solución propuesta
Fuente: elaboración propia.
5.7 Limitaciones del alcance
Las limitaciones se derivan del alcance definido por las treinta historias de usuario y no de una falta de previsión: lo que no está en el backlog no se entrega en esta versión [8].
Alcance funcional: se entregan los módulos de los sprints uno a tres; el rol administrador, la mensajería interna, la exportación de reportes y la versión para iOS quedan fuera.
Geolocalización: la ubicación se captura sólo cuando la persona activa el botón de ayuda y con consentimiento previo (HU-008, HU-029); no hay seguimiento continuo ni geocercas.
Conectividad: el marcado de actividades y las alertas funcionan sin red mediante una cola local (HU-019, HU-024), pero la sincronización y el aviso al cuidador requieren conexión; sin red, la alerta llega cuando el dispositivo recupera señal.
Notificaciones: son locales y del navegador (HU-016, HU-025); si la persona silencia el equipo o el familiar niega el permiso, el aviso no se muestra.
Detección de caídas: no se implementa; la solicitud de ayuda es manual y con confirmación de cinco segundos (HU-023), porque la evidencia disponible se basa en caídas simuladas con participantes jóvenes [14].
Accesibilidad: se cumplen los umbrales de contraste y de tamaño táctil [18], pero no se certifica conformidad total con las WCAG, porque no se audita con lectores de pantalla.
Tiempo y equipo: dieciséis semanas y tres integrantes son la restricción que fijó el alcance; cualquier funcionalidad adicional exige un periodo académico más.
6. ESTADO DEL ARTE Y ANTECEDENTES
El estado del arte se organiza en cuatro líneas: el diseño y la usabilidad de aplicaciones para personas mayores, el monitoreo remoto y la adherencia a rutinas y medicación, las alertas de emergencia con ubicación y la producción académica de la región. Las dos revisiones sistemáticas citadas en el planteamiento delimitan las recomendaciones de diseño y las condiciones de aceptación [5], [6]. Los trabajos que siguen permiten precisar qué resuelve cada línea y qué queda sin resolver frente a esta propuesta. Amouzadeh, Dianat, Faradmal y Babamiri publicaron en 2025 una revisión sistemática que tamizó 1.556 registros y analizó 132 estudios sobre diseño de aplicaciones para mayores de 60 años, evaluados con la herramienta MMAT [9]. Identificaron como elementos críticos la navegación simplificada, el texto y los objetivos táctiles ampliados, la interacción por voz y las interfaces tolerantes al error, y comprobaron que el diseño participativo mejora la usabilidad percibida [9].
El trabajo aporta criterios, no una solución implementada. El diferencial de esta propuesta es traducir esos criterios en requisitos verificables dentro de una plataforma concreta y comprobarlos en el sistema construido. Wang, Liu, Zhou y colaboradores realizaron en 2022 una revisión de alcance sobre métodos de evaluación de usabilidad en aplicaciones mHealth para personas mayores, con 96 artículos distribuidos entre Europa, América, Asia y Australia [10]. Encontraron que la satisfacción y la facilidad de aprendizaje son las medidas más evaluadas, mientras que la memorabilidad casi no se mide, y clasificaron los instrumentos según tres etapas del ciclo de evaluación [10]. Su aporte es metodológico. Esta propuesta toma esa clasificación como marco para definir sus propios criterios de verificación funcional. Goldstein y colaboradores evaluaron en 2014, mediante un ensayo controlado aleatorizado de factibilidad con 60 adultos mayores con insuficiencia cardíaca, dos sistemas de recordatorio de medicación durante 28 días [11].
La adherencia global fue del 78 % y los recordatorios no la mejoraron, aunque los participantes prefirieron la alternativa móvil [11]. El resultado advierte que avisar no basta. El diferencial de esta propuesta no es mejorar la adherencia: es registrar el cumplimiento y hacerlo visible al cuidador, de modo que la ausencia de confirmación genere un aviso concreto. Poorcheraghi, Negarandeh, Pashaeypoor y Jorian realizaron en 2023 un ensayo controlado aleatorizado en Teherán con 192 adultos mayores polimedicados, durante ocho semanas, usando una aplicación de gestión de medicamentos y la escala de Morisky [12]. La aplicación mejoró la adherencia de forma significativa y redujo eventos adversos y rehospitalizaciones [12]. El estudio se limita a la medicación. Esta propuesta cubre rutinas generales —alimentación, ejercicio, citas y actividad recreativa— y las expone en un panel que el familiar consulta, en lugar de restringirse a un esquema farmacológico.
Ehn, Richardson, Landerdahl Stridsberg, Redekop y Wamala-Andersson revisaron en 2021 la evidencia sobre alarmas móviles con GPS en el cuidado de personas mayores, a partir de 986 registros de los cuales incluyeron 16 [13]. Concluyeron que la evidencia de efectividad clínica es insuficiente, aunque la aceptabilidad de los usuarios es alta, y observaron que la mayoría de los dispositivos son hardware dedicado [13]. Ese hallazgo sostiene una decisión de diseño de esta propuesta: el botón de ayuda vive dentro de la misma aplicación que la persona ya usa para sus rutinas, sin un dispositivo adicional que cargar ni mantener. Stampfler, Elgendi y Fletcher revisaron en 2022 quince aplicaciones de detección de caídas basadas en el acelerómetro del teléfono, con sensibilidades reportadas entre 60,4 % y 99,3 % [14]. Señalaron que las pruebas se hicieron con caídas simuladas por participantes jóvenes, lo que limita la validez de los resultados en personas mayores [14].
Esta propuesta no incluye detección automática de caídas: ofrece una activación manual con cuenta regresiva y cancelación, y declara esa exclusión entre sus límites. La decisión evita prometer una capacidad cuyo desempeño real en esta población aún no está demostrado. En Colombia, Valencia Daza desarrolló como trabajo de grado una aplicación Android de apoyo al cuidado del adulto mayor, aplicando diseño centrado en el usuario y una evaluación de usabilidad con la escala SUS (System Usability Scale) que alcanzó 75,5 puntos sobre 100 [15]. El trabajo confirma la pertinencia del enfoque y deja abiertas las funciones de coordinación familiar. Esta propuesta agrega el monitoreo remoto desde una plataforma web, las alertas de emergencia con ubicación consentida, el funcionamiento sin conexión y una base de código compartida entre la aplicación móvil y el panel del cuidador.
Brites, Caldas, da Motta y colaboradores evaluaron en 2020 un sistema móvil de asistencia a personas mayores en Río de Janeiro, con 20 cuidadores familiares y 5 profesionales de salud, en un contexto de atención a la demencia [16]. Las funciones más usadas fueron los recordatorios de medicación, la mensajería y la cámara, y el sistema no se diseñó para emergencias [16]. El antecedente es clínico y está acotado a la demencia. Esta propuesta se dirige a personas mayores sin condición clínica específica, incorpora la solicitud de ayuda y no depende de una institución que opere el sistema. En conjunto, los antecedentes cubren cada pieza por separado: pautas de diseño, métodos de evaluación, adherencia, emergencias y experiencias regionales. Ninguno integra en una misma plataforma la rutina del adulto mayor, el monitoreo del familiar, la solicitud de ayuda con ubicación consentida y el funcionamiento sin conexión, ni declara sus límites con la precisión que aquí se propone. Ese vacío, y no la novedad de cada función aislada, es el diferencial que este anteproyecto sostiene.
7. MARCO REFERENCIAL
7.1 MARCO TEÓRICO
El marco normativo colombiano fija el horizonte del proyecto. La Política Pública Nacional de Envejecimiento y Vejez 2022–2031 tiene como propósito garantizar condiciones para un envejecimiento saludable y una vejez digna, autónoma e independiente [3]. De ese propósito se desprende un criterio de diseño: la tecnología debe sostener la autonomía de la persona mayor y no sustituir su decisión, de modo que el sistema informa y organiza, pero no impone. El cuidado ocurre dentro de una red de apoyo, y esa red también es objeto de estudio. La revisión clínica de Adelman y colaboradores describe la carga del cuidador como un fenómeno con consecuencias físicas, emocionales y financieras, que se agrava cuando una sola persona asume la coordinación [4]. El proyecto trata esa coordinación como parte del problema técnico y no como un asunto privado de cada familia.
La usabilidad aporta el criterio para juzgar la interacción. La norma ISO 9241-11 la define como el grado en que un sistema puede ser usado por usuarios determinados para alcanzar objetivos concretos con efectividad, eficiencia y satisfacción en un contexto de uso específico [17]. Las tres dimensiones son verificables por separado; el proyecto las asume como criterio de diseño. La accesibilidad fija umbrales numéricos que el diseño debe cumplir. Las WCAG 2.2 del W3C exigen una relación de contraste mínima de 4,5 a 1 para el texto (nivel AA), un tamaño de objetivo táctil de al menos 24 por 24 píxeles CSS (nivel AA) y de 44 por 44 píxeles CSS (nivel AAA), y permiten ampliar el texto hasta el 200 % sin pérdida de contenido [18]. Las áreas táctiles de 48 unidades que fija el proyecto superan el umbral del nivel AAA.
El diseño centrado en el ser humano ordena el proceso. La norma ISO 9241-210 establece requisitos y recomendaciones para los principios y actividades de diseño centrado en las personas a lo largo del ciclo de vida de los sistemas interactivos [19]. El proyecto la aplica al combinar Scrum con actividades de comprensión del contexto, definición de requisitos y prototipado. La evidencia específica sobre personas mayores concreta lo anterior. Las revisiones de Gómez-Hernández et al. y de Amouzadeh et al. coinciden en simplificar la navegación, ampliar texto y controles, tolerar el error y reducir la carga cognitiva [5], [9]. De ahí que el proyecto fije un tamaño base de veinte unidades escalables, elimine las credenciales para la persona mayor y reduzca sus acciones al mínimo necesario.
7.2 MARCO CONCEPTUAL
Adulto mayor: persona que cuenta con sesenta años de edad o más, según la definición del artículo 3 de la Ley 1251 de 2008 [20]. El proyecto adopta ese umbral y no añade condiciones clínicas. Rutina y actividad: la rutina es el conjunto de actividades programadas para una persona; la actividad es cada tarea con título, fecha, hora e ícono, tal como la definen las historias de usuario del proyecto [8]. Recordatorio: notificación local que el dispositivo emite a la hora programada de una actividad y que se repite diez minutos después si la tarea sigue pendiente (HU-016) [8]. Vinculación: proceso por el cual la aplicación móvil del adulto mayor se conecta con la cuenta de un familiar mediante un código de seis dígitos o un código QR con vigencia de veinticuatro horas (HU-006, HU-007) [8]. Consentimiento informado: autorización previa, expresa e informada del titular para el tratamiento de sus datos personales, con registro de la fecha, la hora y la versión del documento aceptado [7], [8].
Alerta de emergencia: evento que la persona mayor activa de forma manual desde el botón SOS, con cuenta regresiva de cinco segundos, que se envía a la API con la hora de activación y, si está disponible, con la ubicación (HU-023, HU-029) [8]. Funcionamiento sin conexión: capacidad de la aplicación de operar sin red, guardando localmente los eventos de cumplimiento y las alertas para sincronizarlos cuando la conexión se restablece (HU-019, HU-024) [8]. Product Backlog, Sprint e Incremento: el Product Backlog es la lista ordenada de lo necesario para mejorar el producto; el Sprint es el ciclo de trabajo de duración fija; el Incremento es el resultado usable que se añade en cada ciclo [21].
7.3 MARCO TECNOLÓGICO
La arquitectura se organiza en puertos y adaptadores. El patrón hexagonal permite que la aplicación sea conducida por usuarios, programas o pruebas, y que se desarrolle y pruebe con independencia de sus dispositivos y bases de datos definitivos [22]. Sobre esa base, el proyecto trabaja por rebanadas verticales: cada módulo incluye su ruta, su lógica y su persistencia, de modo que una historia de usuario se entrega completa [8]. El backend se construye sobre Node.js y Express. Node.js es un entorno de ejecución de JavaScript asíncrono y orientado a eventos, diseñado para construir aplicaciones de red escalables [23]; Express es un framework web minimalista y flexible que aporta funciones para aplicaciones web y móviles [24]. La combinación reduce el código de infraestructura y concentra el esfuerzo en las reglas de negocio. La persistencia usa MongoDB con Prisma.
MongoDB es una base de datos de documentos que almacena registros en documentos con estructura de campos y valores, similares a objetos JSON [25], lo que se ajusta a entidades como actividades, ocurrencias y eventos de cumplimiento. Prisma documenta una capa de datos tipada, con consultas y migraciones para PostgreSQL, MongoDB y SQLite [26]. La interfaz se escribe una vez y se empaqueta dos veces. React es una biblioteca para construir interfaces de usuario a partir de componentes escritos en JavaScript [27]; Capacitor es un entorno de ejecución nativo multiplataforma que permite ejecutar aplicaciones web como aplicaciones móviles nativas en iOS y Android [28]. Con esas dos piezas, el panel del cuidador se sirve en el navegador y la aplicación del adulto mayor se distribuye como APK. Los mapas se resuelven con Leaflet. Leaflet es una biblioteca de JavaScript de código abierto para construir mapas interactivos, de unos 40 KB y con funcionamiento en escritorio y en móvil [29].
La elección evita depender de un servicio de mapas con costo por consumo, en coherencia con la viabilidad financiera declarada. La metodología es Scrum, aplicada con las historias de usuario como Product Backlog. El marco se define como un marco liviano que ayuda a las personas y a los equipos a generar valor mediante soluciones adaptativas para problemas complejos [21]. Cada sprint entrega un incremento usable, verificable contra los criterios de aceptación de las historias de usuario [8]. El conjunto se justifica por una razón práctica y una económica. Una sola base de código sirve al panel web y a la aplicación móvil, el equipo ya trabaja con ese stack y todas las piezas son de código abierto o de uso gratuito [8]. Eso reduce la curva de aprendizaje y el costo operativo, que son las dos restricciones que la justificación identificó como decisivas.
Pila tecnológica del proyecto, componente por componente:
Aplicación móvil: React con Capacitor, empaquetada como APK para Android.
Plataforma web: React con Vite, servida por Nginx.
Backend: Node.js con Express, organizado en rebanadas verticales.
Persistencia: MongoDB con Prisma como capa de acceso tipada.
Mapas: Leaflet sobre teselas de OpenStreetMap.
Despliegue: contenedores Docker sobre un servidor VPS, con control de versiones en GitHub.
8. METODOLOGÍA
8.1 Tipo de investigación y etapas
La investigación es aplicada, con componente de desarrollo tecnológico: no busca producir teoría nueva, sino resolver un problema concreto —la coordinación de rutinas y la solicitud de ayuda de una persona adulta mayor— mediante un sistema construido, verificado y documentado. Esa caracterización es propia de este anteproyecto. El proceso tiene cinco etapas: levantamiento de requisitos desde las historias de usuario [8]; diseño de la arquitectura hexagonal y del modelo de datos; desarrollo iterativo; despliegue; y documentación. El diseño centrado en el ser humano complementa a Scrum [19]: los sprints ordenan la entrega y las actividades de diseño se apoyan en el contexto de uso documentado, sin sesiones presenciales en esta versión.
8.2 Método de desarrollo: Scrum
Scrum es un marco liviano que ayuda a las personas y a los equipos a generar valor mediante soluciones adaptativas para problemas complejos [21]. El proyecto lo adopta porque el problema se precisa mientras se construye. El marco distingue tres responsabilidades. El Product Owner maximiza el valor del producto. El Scrum Master establece Scrum tal como está definido y elimina los obstáculos del equipo. Los Developers crean cualquier aspecto de un incremento usable en cada sprint [21]. El equipo de tres integrantes asume esos tres roles, uno cada uno, y el asesor actúa como interesado que valida cada incremento. Los artefactos se concretan así: el Product Backlog son las treinta historias de usuario del proyecto [8]; el Sprint Backlog es la selección de historias y el plan de la iteración; el Incremento es el resultado usable que queda al cierre de cada sprint [21]. Los sprints duran dos semanas y cierran con revisión y retrospectiva.
8.3 Técnicas de recolección de información
Revisión documental: construye el estado del arte y el marco normativo, y sustenta las decisiones de diseño [5], [9].
Análisis del backlog: las treinta historias de usuario se leen como fuente primaria de requisitos, con sus criterios de aceptación [8].
Revisión de accesibilidad: contrasta la interfaz móvil con los umbrales de contraste y tamaño táctil adoptados por el proyecto [8].
8.4 Fases, sprints y entregables por objetivo
Las tres fases traducen los objetivos específicos en trabajo verificable y asignan a cada una las historias de usuario que la alimentan. La Tabla 2 resume esa relación, el entregable de cada fase y su ventana de semanas.
Tabla 2: Fases, objetivos específicos, historias de usuario y entregables
Fase
Objetivo específico
Historias de usuario
Entregable
Semanas
Fase 1. Requisitos
Identificar y priorizar requerimientos desde las HU
HU-001 a HU-030
Product Backlog priorizado y criterios de aceptación
1-3
Fase 2. Arquitectura
Diseñar arquitectura hexagonal y modelo de datos
HU-005, HU-012, HU-019, HU-023
Documento de arquitectura, modelo de datos y prototipos de interfaz
4-6
Fase 3. Desarrollo
Implementar los módulos del sistema
Sprint 1: HU-001 a HU-011 · Sprint 2: HU-012 a HU-022 · Sprint 3: HU-023 a HU-030
Tres incrementos usables, uno por sprint
7-13

Fuente: elaboración propia.
Las treinta historias de usuario se ejecutan en tres sprints de desarrollo dentro de la fase 3, de modo que cada sprint cierra con un incremento usable. El detalle semanal está en el cronograma de la sección 10.
9. CONDICIÓN DE ENTREGA
Al cierre del periodo académico el proyecto entrega dos productos: el documento final del trabajo de grado y el software funcionando. La entrega se acompaña de los dos informes parciales exigidos.
Documento final: informe completo con el planteamiento, la justificación, los objetivos, el alcance, los marcos referenciales, la metodología, los resultados de la verificación funcional, el presupuesto y las referencias.
Aplicación móvil para Android en formato APK, con los módulos de cuentas, rutinas, monitoreo y alertas [8].
Plataforma web para familiares y cuidadores, con el panel de avance del día y el centro de alertas [8].
API central y base de datos desplegadas en un entorno accesible, con el código fuente en el repositorio del proyecto.
Manual básico de usuario, uno para la persona adulta mayor y otro para el familiar o cuidador.
Dos informes parciales de avance y la sustentación pública ante el jurado.
10. CRONOGRAMA DE ACTIVIDADES
El cronograma ocupa las dieciséis semanas de un periodo académico y respeta los hitos del Acuerdo 011 de 2018: dos informes parciales, el documento final y la sustentación. La Tabla 3 distribuye fases y sprints, y la Figura 2 los representa en el tiempo.
Tabla 3: Cronograma de actividades por fase y sprint
Semanas
Fase o sprint
Actividades principales
Historias de usuario
Entregable
1-2
Fase 1 · Requisitos
Entrevistas a familiares, revisión documental y priorización del backlog
HU-001 a HU-030
Backlog priorizado y criterios de aceptación
3-5
Fase 2 · Arquitectura y datos
Arquitectura hexagonal, modelo de datos, prototipos y política de tratamiento de datos
HU-005, HU-008, HU-012, HU-019, HU-023
Documento de arquitectura, prototipos y consentimiento
6-7
Sprint 1 · Cuentas y vinculación
Registro, sesión, perfiles, código QR y PIN
HU-001 a HU-011
Incremento 1 e informe parcial 1
8-10
Sprint 2 · Rutinas y monitoreo
Rutinas, recordatorios, funcionamiento sin red, avance e historial
HU-012 a HU-022
Incremento 2
11-13
Sprint 3 · Alertas y ubicación
Botón SOS, reintentos, notificaciones y mapa
HU-023 a HU-030
Incremento 3 e informe parcial 2
14-15
Cierre documental
Ajustes finales y redacción del documento
—
Documento final
16
Sustentación
Preparación y defensa ante el jurado
—
Sustentación

Fuente: elaboración propia.
Las treinta historias caben en las dieciséis semanas porque las dos primeras fases no dependen del desarrollo y el tercer sprint concentra los ocho requerimientos de alertas. Si un sprint se retrasa, el margen de la semana quince absorbe el ajuste antes de la entrega del documento final.

Figura 2. Cronograma de actividades del proyecto por semana
Fuente: elaboración propia.
11. RECURSOS Y PRESUPUESTO
El presupuesto se calcula sobre horas de trabajo declaradas: 240 horas por integrante para el desarrollo y 24 horas de asesoría por asesor. Los valores de hora son supuestos de trabajo que deben confirmarse con la escala vigente de la Facultad antes de la presentación; no provienen de una tabla salarial verificada.
Tabla 4: Recursos humanos
Rol
Personas
Horas por persona
Valor hora (COP)
Total (COP)
Estudiantes desarrolladores
3
240
12.000
8.640.000
Asesores docentes
2
24
45.000
2.160.000
Subtotal






10.800.000

Fuente: elaboración propia.
Tabla 5: Equipos de trabajo (hardware y software)
Recurso
Cantidad
Valor unitario (COP)
Total (COP)
Computadores portátiles (valorizados, ya disponibles)
3
2.500.000
7.500.000
Dispositivo Android de pruebas
1
700.000
700.000
Herramientas de desarrollo de código abierto
1
0
0
Subtotal




8.200.000

Fuente: elaboración propia.
Tabla 6: Servicios de nube y hosting
Servicio
Periodo
Valor unitario (COP)
Total (COP)
Servidor VPS para contenedores
4 meses
60.000 mensual
240.000
Dominio web
1 año
50.000 anual
50.000
Base de datos y backend en plan gratuito
4 meses
0
0
Subtotal




290.000

Fuente: elaboración propia.
Tabla 7: Imprevistos y materiales
Concepto
Justificación
Total (COP)
Papelería e impresiones
Formatos de consentimiento informado y socialización
120.000
Desplazamientos
Reuniones de asesoría y trámites de radicación
180.000
Contingencia técnica
2 % del subtotal de las tres tablas anteriores (19.290.000)
386.000
Subtotal


686.000

Fuente: elaboración propia.
Tabla 8: Resumen del presupuesto
Categoría
Total (COP)
Porcentaje
Recursos humanos
10.800.000
54,06 %
Equipos
8.200.000
41,05 %
Servicios
290.000
1,45 %
Imprevistos
686.000
3,43 %
Total
19.976.000
100,00 %

Fuente: elaboración propia.
El desembolso efectivo es menor que el total valorizado. Si los tres computadores ya están disponibles, el gasto real durante el proyecto baja a 11.776.000 pesos y corresponde a horas de trabajo, dispositivo de pruebas, servicios y contingencias. Las sumas de las cuatro tablas y del resumen se comprobaron antes de la entrega y cierran en 19.976.000 pesos.
12. REFERENCIAS BIBLIOGRÁFICAS
[1] World Health Organization, «Ageing and health», hoja informativa, 1 oct. 2025. [En línea]. Disponible en: https://www.who.int/news-room/fact-sheets/detail/ageing-and-health
[2] Departamento Administrativo Nacional de Estadística (DANE), «Personas mayores en Colombia: hacia la inclusión y la participación», nota estadística, oct. 2022. [En línea]. Disponible en: https://www.dane.gov.co/files/investigaciones/notas-estadisticas/oct-2022-nota-estadistica-personas-mayores-en-colombia.pdf
[3] Presidencia de la República de Colombia y Ministerio de Salud y Protección Social, «Decreto 681 de 2022 (2 de mayo de 2022), por medio del cual se adiciona el Capítulo 7 al Título 2 de la Parte 9 del Libro 2 del Decreto 780 de 2016, relativo a la Política Pública Nacional de Envejecimiento y Vejez 2022–2031», Diario Oficial 52.136. [En línea]. Disponible en: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=186407
[4] R. D. Adelman, L. L. Tmanova, D. Delgado, S. Dion y M. S. Lachs, «Caregiver Burden: A Clinical Review», JAMA, vol. 311, n.º 10, p. 1052, 2014, doi: 10.1001/jama.2014.304.
[5] M. Gómez-Hernández, X. Ferré, C. Moral y E. Villalba-Mora, «Design Guidelines of Mobile Apps for Older Adults: Systematic Review and Thematic Analysis», JMIR mHealth and uHealth, vol. 11, art. e43186, 2023, doi: 10.2196/43186.
[6] N. Liu, J. Yin, S. S.-L. Tan, K. Y. Ngiam y H. H. Teo, «Mobile health applications for older adults: a systematic review of interface and persuasive feature design», Journal of the American Medical Informatics Association, vol. 28, n.º 11, pp. 2483–2501, 2021, doi: 10.1093/jamia/ocab151.
[7] Congreso de la República de Colombia, «Ley Estatutaria 1581 de 2012 (17 de octubre), por la cual se dictan disposiciones generales para la protección de datos personales», Diario Oficial 48.587, 18 oct. 2012. [En línea]. Disponible en: http://secretariasenado.gov.co/senado/basedoc/ley_1581_2012.html
[8] Equipo del proyecto, «Backlog del proyecto y reglas de desarrollo: historias de usuario HU-001 a HU-030», documento interno, Popayán, Colombia, 2025.
[9] E. Amouzadeh, I. Dianat, J. Faradmal y M. Babamiri, «Optimizing mobile app design for older adults: systematic review of age-friendly design», Aging Clinical and Experimental Research, vol. 37, art. 248, 2025, doi: 10.1007/s40520-025-03157-7.
[10] Q. Wang, J. Liu, L. Zhou et al., «Usability evaluation of mHealth apps for elderly individuals: a scoping review», BMC Medical Informatics and Decision Making, vol. 22, art. 302, 2022, doi: 10.1186/s12911-022-02064-5.
[11] C. M. Goldstein, E. C. Gathright, M. A. Dolansky, J. Gunstad, A. Sterns, J. D. Redle, R. Josephson y J. W. Hughes, «Randomized controlled feasibility trial of two telemedicine medication reminder systems for older adults with heart failure», Journal of Telemedicine and Telecare, vol. 20, n.º 6, pp. 293–299, 2014, doi: 10.1177/1357633X14541039.
[12] H. Poorcheraghi, R. Negarandeh, S. Pashaeypoor y J. Jorian, «Effect of using a mobile drug management application on medication adherence and hospital readmission among elderly patients with polypharmacy: a randomized controlled trial», BMC Health Services Research, vol. 23, art. 1192, 2023, doi: 10.1186/s12913-023-10177-4.
[13] M. Ehn, M. X. Richardson, S. Landerdahl Stridsberg, K. Redekop y S. Wamala-Andersson, «Mobile Safety Alarms Based on GPS Technology in the Care of Older Adults: Systematic Review of Evidence Based on a General Evidence Framework for Digital Health Technologies», Journal of Medical Internet Research, vol. 23, n.º 10, e27267, 2021, doi: 10.2196/27267.
[14] T. Stampfler, M. Elgendi y R. R. Fletcher, «Fall Detection Using Accelerometer-Based Smartphones: Where Do We Go From Here?», Frontiers in Public Health, vol. 10, art. 996021, 2022, doi: 10.3389/fpubh.2022.996021.
[15] V. Valencia Daza, «Diseño y desarrollo de una aplicación móvil para el apoyo en el cuidado del adulto mayor», trabajo de grado, Universidad del Rosario, Bogotá, Colombia, 2020. [En línea]. Disponible en: https://repository.urosario.edu.co/handle/10336/30707
[16] A. da S. Brites, C. P. Caldas, L. B. da Motta, D. S. do Carmo, A. Sztajnberg y M. C. Stutzel, «Mobile Care System for Older Adults: perceptions about its use in caring for people with dementia», Revista Brasileira de Geriatria e Gerontologia, vol. 23, n.º 1, e190277, 2020, doi: 10.1590/1981-22562020023.190277.
[17] International Organization for Standardization, «Ergonomics of human-system interaction — Part 11: Usability: Definitions and concepts», ISO 9241-11:2018, 2.ª ed., Ginebra, Suiza, 2018.
[18] World Wide Web Consortium (W3C), «Web Content Accessibility Guidelines (WCAG) 2.2», W3C Recommendation, 5 oct. 2023. [En línea]. Disponible en: https://www.w3.org/TR/WCAG22/
[19] International Organization for Standardization, «Ergonomics of human-system interaction — Part 210: Human-centred design for interactive systems», ISO 9241-210:2019, 2.ª ed., Ginebra, Suiza, 2019.
[20] Congreso de la República de Colombia, «Ley 1251 de 2008, por la cual se dictan normas tendientes a procurar la protección, promoción y defensa de los derechos de los adultos mayores», Diario Oficial 47.186, 27 nov. 2008. [En línea]. Disponible en: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=33964
[21] K. Schwaber y J. Sutherland, «The Scrum Guide: The Definitive Guide to Scrum», 2020. [En línea]. Disponible en: https://scrumguides.org/scrum-guide.html
[22] A. Cockburn, «Hexagonal Architecture (Ports and Adapters)». [En línea]. Disponible en: https://alistair.cockburn.us/hexagonal-architecture/
[23] OpenJS Foundation, «Node.js». [En línea]. Disponible en: https://nodejs.org/
[24] OpenJS Foundation, «Express.js — Node.js web application framework». [En línea]. Disponible en: https://expressjs.com/
[25] MongoDB, Inc., «What is MongoDB?», MongoDB Manual. [En línea]. Disponible en: https://www.mongodb.com/docs/manual/
[26] Prisma, «Prisma ORM», Prisma Documentation. [En línea]. Disponible en: https://www.prisma.io/docs/orm
[27] Meta Platforms, «React: The library for web and native user interfaces». [En línea]. Disponible en: https://react.dev/
[28] Ionic, «Capacitor Documentation: Cross-platform Native Runtime for Web Apps». [En línea]. Disponible en: https://capacitorjs.com/docs
[29] V. Agafonkin, «Leaflet — an open-source JavaScript library for interactive maps». [En línea]. Disponible en: https://leafletjs.com/
