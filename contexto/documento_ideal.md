APLICACIÓN MÓVIL CON AGENTE CONVERSACIONAL COMO APOYO ACADÉMICO PARA LAS PRUEBAS SABER 11: APLICADA EN LA INSTITUCIÓN EDUCATIVA AGROPECUARIA MARISCAL SUCRE 





Documento de Trabajo de Grado














JHON JANER GALINDEZ PIPICANO
JANIER JAIR HOYOS ANACONA


Institución Universitaria Colegio Mayor Del Cauca
Facultad De Ingeniería
Tecnología en Desarrollo de Software
Popayán-Cauca
2026 
APLICACIÓN MÓVIL CON AGENTE CONVERSACIONAL COMO APOYO ACADÉMICO PARA LAS PRUEBAS SABER 11: APLICADA EN LA INSTITUCIÓN EDUCATIVA AGROPECUARIA MARISCAL SUCRE 




Anteproyecto de grado para optar al título en tecnólogo en desarrollo de software.












Asesor 
VICTOR HUGO PINTO RODRIGUEZ
Asesor
MANUEL ARTURO MELO LEGARDA






Institución Universitaria Colegio Mayor Del Cauca
Facultad De Ingeniería
Tecnología  en Desarrollo de Software
Popayán-Cauca
2026 
CONTENIDO
1 DEFINICIÓN DEL PROBLEMA	5
2 JUSTIFICACIÓN	8
3 OBJETIVOS	9
3.1 OBJETIVO GENERAL	9
3.2 OBJETIVOS ESPECÍFICOS	9
4 ALCANCE	10
5 METODOLOGÍA	15
            5.1  Sprint 1: Planificación y Definición del Product Backlog	15
5.2  Sprint 2: Desarrollo Iterativo de la Aplicación Móvil	16
5.3  Sprint 3. Validación funcional, usabilidad y percepción de utilidad.	17
6 CONDICIÓN ENTREGA	18
7 MARCO DE TRABAJO	19
7.1  MARCO TEÓRICO	19
7.2  MARCO CONCEPTUAL	22
8 CRONOGRAMA DE ACTIVIDADES	24
9 RECURSOS Y PRESUPUESTO	25
9.1  Recursos Humanos	25
9.2 Recursos Hardware y Software	25
9.3  Otros Recursos	26
9.4  Resumen de los Recursos	26
10 BIBLIOGRAFÍA	27














ÍNDICE DE FIGURAS
Figura 1. Institucion Educativa Agropecuaria Mariscal Sucre	6
Figura 2. Flujo pedagógico estructurado del sistema de preparación Saber 11.	10
Figura 3. Estructura de contenidos organizados por materia y tema.	11
Figura 4. Resumen del alcance del Proyecto.	14
Figura 5. Marco de trabajo de la metodología Scrum.	15
Figura 6 . System Usability Scale (SUS)	21
Figura 7 . Esquema  general de la aplicación	22

ÍNDICE DE TABLAS
Tabla 1: Sprints y actividades del proyecto	17
Tabla 2: Cronograma de Actividades	24
Tabla 3. Recursos Humanos. Fuente: Propia.	25
Tabla 4. Recursos Hardware y Software. Fuente: Propio	26
Tabla 5. Otros Recursos. Fuente: Propia.	26
Tabla 6. Resumen de los Recursos. Fuente: Propia.	26
















1.	DEFINICIÓN DEL PROBLEMA
El panorama educativo colombiano enfrenta un desafío persistente relacionado con el desempeño de los estudiantes de undécimo grado en las pruebas Saber 11 realizadas por el Instituto Colombiano para la Evaluación de la Educación (ICFES). A pesar de los esfuerzos realizados en diversas instituciones educativas del país, muchas comunidades rurales presentan resultados por debajo de los promedios nacionales, lo que limita las oportunidades de acceso a educación superior de los jóvenes [1]. Este fenómeno es particularmente evidente en instituciones con recursos limitados, donde la falta de material didáctico actualizado, la escasa disponibilidad de docentes especializados y la ausencia de herramientas tecnológicas modernas dificultan la preparación efectiva de los estudiantes.
La Institución Educativa Agropecuaria Mariscal Sucre Figura 1, no es ajena a esta realidad. Ubicada al sur del departamento del Cauca en una zona de conflicto armado y con acceso limitado a recursos educativos digitales, enfrenta dificultades para brindar acompañamiento continuo y personalizado en la preparación de sus estudiantes para estas pruebas estandarizadas. El énfasis agropecuario es una fortaleza institucional pedagógica desaprovechada, los estudiantes aprenden contenidos académicos generales sin que estos se conecten con su experiencia cotidiana en el entorno rural productivo. Más allá de la falta de recursos materiales, existe una problemática metodológica fundamental, y es que los estudiantes no cuentan con orientación clara sobre cómo iniciar su preparación, desconocen cuál es la secuencia lógica de estudio para cada materia, y carecen de una ruta introductoria que los apoye a elegir en qué orden se deben abordar los temas para optimizar su aprendizaje. Esta desorientación genera frustración, pérdida de tiempo valioso y estudio sin coherencia pedagógica [2].
 
Figura 1. Institucion Educativa Agropecuaria Mariscal Sucre
fuente: Google Maps  
En los últimos años ha crecido el uso de dispositivos móviles inteligentes, incluso en zonas rurales, este fenómeno, ha abierto nuevas posibilidades para democratizar el acceso a recursos educativos de calidad [3]. Las aplicaciones móviles educativas se han consolidado como herramientas efectivas para el aprendizaje autónomo, ofreciendo no solo contenidos adaptables y retroalimentación inmediata, sino también rutas de aprendizaje estructuradas que guían al estudiante paso a paso en su proceso formativo [4]. Sin embargo la mayoría de las aplicaciones disponibles son costosas, si bien existen aplicaciones educativas gratuitas, las evidencias indican que estas pueden tener menor calidad pedagógica que las versiones de pago, debido a la inclusión de distracciones comerciales y falta de diseño instruccional [5]. Además en contextos de bajos recursos, incluso si el costo es relativamente bajo, puede reducir en un porcentaje muy alto su uso.  
Otro factor limitante del uso de aplicaciones educativas es que no tienen orientación metodológica clara sobre el orden de estudio, investigaciones sobre la calidad educativa del software, si bien no se han actualizado sistemáticamente para el ecosistema actual de aplicaciones móviles comerciales, han señalado que muchas aplicaciones educativas no cuentan con un diseño que lleve un orden pedagógico [6].
Además, los avances recientes en inteligencia artificial conversacional han demostrado un enorme potencial en el campo educativo. Los agentes conversacionales basados en modelos de lenguaje de gran escala (LLM) pueden ofrecer ayuda pedagógica interactiva, resolver dudas y brindar explicaciones contextualizadas que simulan el acompañamiento de un tutor [7]. Cuando se integran directamente dentro de las actividades de aprendizaje, como evaluaciones por tema o quizzes interactivos, se potencia significativamente la experiencia educativa al proporcionar ayuda justo en el momento en que el estudiante la necesita, fortaleciendo así el aprendizaje autónomo y personalizado [2].
Las anteriores reflexiones permiten formular la siguiente pregunta de investigación:
¿Es posible desarrollar una aplicación móvil que funcione como guía de estudio inicial, integrada con quizzes por temas y un agente conversacional inteligente contextualizado, ayudar en el entendimiento en el proceso de preparación para las pruebas Saber 11 en estudiantes de la Institución Educativa Agropecuaria Mariscal Sucre?



















2.	JUSTIFICACIÓN
El presente proyecto se justifica en la necesidad de atender una problemática educativa concreta, por medio de oportunidades tecnológicas actualmente accesibles. En el ámbito social, la diferencia educativa entre zonas urbanas y rurales en Colombia persiste como un factor de desigualdad en este ámbito, particularmente evidenciada en los resultados de las pruebas Saber 11, donde instituciones como la Institución Educativa Agropecuaria Mariscal Sucre reflejan limitaciones históricas en cuanto a recursos didácticos, acompañamiento docente especializado y herramientas de estudio actualizadas [1], [2]. 
La población de esta institución, ubicada en una zona de conflicto armado al sur del departamento del Cauca, enfrenta no solo condiciones socioeconómicas adversas sino también una desconexión entre los contenidos académicos guiados y su contexto productivo agropecuario, desaprovechando así el capital pedagógico que su propio entorno ofrece. En este sentido, el proyecto no solo busca proveer una herramienta tecnológica, sino hacerlo bajo un enfoque  que reconozca y valore el conocimiento situado de los estudiantes, atendiendo una necesidad de los estudiantes.



















3.	OBJETIVOS 
3.1 OBJETIVO GENERAL
Desarrollar una aplicación móvil de apoyo académico para la preparación de las pruebas Saber 11, con el uso de un agente conversacional inteligente contextualizado.
3.2 OBJETIVOS ESPECÍFICOS 
●	Identificar los requisitos de la aplicación móvil mediante el análisis de las necesidades académicas de los estudiantes de la Institución Educativa Agropecuaria Mariscal Sucre.
●	Desarrollar una aplicación móvil con módulos de rutas de aprendizaje, evaluaciones formativas y un agente conversacional inteligente para la resolución de dudas durante el proceso de estudio.
●	Evaluar la Pertinencia funcional de la aplicación móvil en espacios de pruebas con los estudiantes de la Institución Educativa Agropecuaria Mariscal Sucre.
















4.	ALCANCE 
El presente proyecto comprende el diseño, desarrollo e implementación de una aplicación móvil educativa como guía de estudio introductorio para la preparación de las pruebas Saber 11, fundamentada en la integración de tecnologías móviles y agentes conversacionales basados en modelos de lenguaje de gran escala (LLM). El sistema se puede utilizar como una herramienta de apoyo pedagógico que proporciona contenidos académicos introductorios y que también orienta a los estudiantes sobre cómo iniciar su preparación, en qué orden abordar los temas de cada materia, además de evaluar su progreso mediante quizzes formativos integrados con asistencia inteligente contextualizada durante los mismos [7]. 
El producto tecnológico desarrollado corresponde a una aplicación móvil multiplataforma construida con React Native y Expo, garantizando compatibilidad con dispositivos Android e iOS. La aplicación estará estructurada en módulos funcionales que proporcionarán una experiencia de aprendizaje introductorio guiado y progresivo, atendiendo las necesidades específicas del proceso de preparación para las pruebas Saber 11.
La experiencia de usuario seguirá un flujo pedagógico que garantiza coherencia metodológica: (1) Evaluación diagnóstica inicial para identificar el nivel de conocimientos previos, (2) Guía de estudio ordenada que presenta materias con sus temas en secuencia pedagógica, (3) Quizzes formativos por tema con retroalimentación inmediata y acceso contextualizado al agente conversacional, y (4) Prueba tipo ICFES final para evaluar el progreso global.
 
Figura 2. Flujo pedagógico estructurado del sistema de preparación Saber 11. 
Fuente: Elaboración basada en metodologías de aprendizaje adaptativo.

La interfaz guiará al estudiante indicando un orden sugerido de estudio basado en criterios del ICFES [8], complejidad progresiva y relaciones entre temas. Se implementarán primeramente 3 materias evaluadas en las pruebas Saber 11, las cuales son matemáticas, sociales y ciudadanías e inglés, se busca priorizar estas materias pensando a futuro la posibilidad de incorporar las materias de ciencias naturales y lectura crítica, cada una con sus respectivos temas o componentes como se conoce en las pruebas Saber 11. Matemáticas abarca cuatro temas principales, razonamiento cuantitativo, álgebra y funciones, geometría y medición, estadística y probabilidad; Sociales y Ciudadanas aborda el pensamiento social e histórico, el análisis de problemáticas sociales y la participación ciudadana, mientras que Inglés cubrirá áreas como Vocabulary in Context, Reading Comprehension, Communicative Purpose, Inferential Reading. De ser posible la integración de las otras materias entonces, Ciencias Naturales incluiría el uso comprensivo del conocimiento científico, la explicación de fenómenos y la indagación científica, Lectura Crítica comprendería la identificación del contenido textual, la interpretación de información implícita y la evaluación crítica del texto [8].
 
Figura 3. Estructura de contenidos organizados por materia y tema. 
Fuente: Basado en lineamientos curriculares del ICFES para pruebas Saber 11.
El módulo de evaluación diagnóstica implementará pruebas iniciales breves compuestas por aproximadamente siete preguntas por tema, diseñadas para identificar el nivel de conocimiento previo del estudiante en cada área temática antes de comenzar el estudio introductorio. Estos instrumentos de diagnóstico proporcionarán información valiosa para el estudiante, permitiendo identificar fortalezas y necesidades de refuerzo específicas, el sistema almacenará los resultados de estas evaluaciones en la base de datos, facilitando el seguimiento del progreso individual [10].
El módulo de quizzes formativos por tema constituye el núcleo del proceso de aprendizaje guiado, una vez que el estudiante completa la evaluación diagnóstica inicial, tendrá la posibilidad de comenzar a estudiar en los módulos introductorios de cada materia, además podrá acceder a quizzes específicos para cada tema de estudio. Cada quiz incluirá preguntas de selección múltiple con única respuesta y explicaciones para reforzar el aprendizaje, la característica distintiva de este módulo es la integración del agente conversacional directamente dentro de la interfaz del quiz, en el proceso de responder cada pregunta, el estudiante puede interactuar con el agente para solicitar aclaraciones adicionales, pedir ejemplos complementarios o resolver dudas conceptuales relacionadas con el tema específico que está estudiando. Esta integración contextualizada garantiza que la asistencia inteligente esté disponible justo en el momento en que el estudiante la necesita, potenciando la retención y comprensión [11]. El sistema calculará automáticamente el puntaje obtenido, permitiendo al estudiante analizar sus resultados.
El módulo de evaluación final tipo ICFES corresponde a pruebas estructuradas con mayor cantidad de preguntas, diseñadas para simular en lo mejor posible las condiciones del examen Saber 11. 
El agente conversacional inteligente será el componente diferenciador del sistema, implementado mediante funciones serverless en Supabase Edge Functions (Deno runtime) que integran Groq API, plataforma de inferencia de alto rendimiento para modelos de lenguaje de gran escala (LLM) que ejecuta modelos como Llama 3 (Meta) o Mixtral (Mistral AI). Esta arquitectura garantiza la seguridad de las credenciales API al mantenerlas en el backend y permite procesamiento optimizado de las solicitudes conversacionales, la configuración del agente se realiza mediante un prompt personalizado que lo define como tutor especializado en las materias evaluadas en las pruebas Saber 11, optimizando sus respuestas para el contexto educativo colombiano de educación media [12]. Este agente actuará como tutor virtual accesible desde múltiples puntos de la aplicación. La arquitectura técnica del sistema emplea una combinación de tecnologías modernas y probadas. El frontend móvil será desarrollado con React Native y Expo SDK 54, garantizando rendimiento nativo y mantenibilidad del código. La navegación implementará el sistema de enrutamiento basado en archivos de Expo Router, facilitando la organización modular de las pantallas. El diseño de interfaz adoptará NativeWind (Tailwind CSS para React Native) hasta donde sea posible, permitiendo la creación de interfaces responsivas, modernas y consistentes con los estándares contemporáneos de diseño móvil [13].
Para la gestión de datos, el sistema utilizara Supabase (PostgreSQL) como backend centralizado para el almacenamiento y recuperación en tiempo real de contenidos de estudio, preguntas y resultados, también de las sesiones de los usuarios [14].
La gestión de estado y fetching de datos implementará TanStack Query (React Query), biblioteca especializada que proporciona caché optimizado, sincronización automática, manejo de estados de carga y error, y reintentos configurables. Esta elección arquitectónica mejora significativamente la experiencia de usuario en condiciones de conectividad intermitente, escenario común en contextos rurales [15].
El alcance del proyecto excluye las siguientes funcionalidades avanzadas como el análisis predictivo del rendimiento estudiantil mediante algoritmos de machine learning, sistemas de recomendación adaptativos basados en inteligencia artificial, integración con plataformas externas de gestión académica institucional. Esta delimitación responde a criterios de viabilidad en el tiempo disponible y recursos técnicos, priorizando la usabilidad de la aplicación móvil sobre las tres materias implementadas inicialmente.
La evaluación del sistema se realizará mediante pruebas piloto con un grupo de estudiantes de undécimo grado de la Institución Educativa Agropecuaria Mariscal Sucre que cumplan con criterios de inclusión predefinidos, que son estar cursando el último año de educación media, tener acceso a dispositivo móvil Android o iOS o a los dispositivos como tablets propias de la institución que soporten como versión mínima Android 7.0. Cada sesión de prueba consistirá en la interacción con el sistema a través de tareas estructuradas (completar evaluación diagnóstica, estudiar un tema, interactuar con el agente conversacional y realizar quizzes ), seguidas de la recolección de datos mediante las tareas mencionadas, se hace una encuesta, permitiendo realizar un análisis de la experiencia [16].
Todo el proceso se regirá por protocolos éticos, confidencialidad de datos personales y cumplimiento de la normativa colombiana de protección de datos (Ley 1581 de 2012). 
Es importante aclarar que estas pruebas no pretenden asegurar que los estudiantes sacarán un puntaje específico en las pruebas Saber 11 reales, ni que el uso de la aplicación sea el único motivo de sus resultados. Este enfoque reconoce que un examen oficial depende de muchos factores y, por lo tanto, esta fase del proyecto se enfoca en evaluar si la herramienta es fácil de usar, si funciona bien y si los estudiantes la sienten útil como un apoyo para su estudio. [17].
 
Figura 4. Resumen del alcance del Proyecto. 
Fuente: Diseño conceptual.





5.	METODOLOGÍA
 
Figura 5. Marco de trabajo de la metodología Scrum. 
Fuente: Wrike (blog sobre fases del SDLC).
El proyecto se desarrollará bajo una adaptación del marco de trabajo Scrum, una metodología ágil que permite entregas incrementales y una rápida adaptación a los cambios, dado que esta metodología es extensa, diseñado para equipos y entornos amplios, en este proyecto se adopta una versión adaptada a las características de este marco.
A continuación se describen las fases del proyecto, las cuales han sido diseñadas para alinearse con los objetivos específicos planteados. Cada fase se ejecutará mediante uno o más sprints, asegurando que los entregables sean funcionales y validados de manera incremental, tal como se detalla en la Tabla 1.
5.1  Sprint 1: Planificación y Definición del Product Backlog
Para el cumplimiento del primer objetivo esta fase inicial se centra en establecer los fundamentos técnicos y las necesidades del usuario para construir la lista maestra de tareas (Product Backlog).
●	Levantamiento de requisitos funcionales y no funcionales: Mediante encuestas a estudiantes de grado 11 de la Institución Mariscal Sucre, para comprender sus hábitos de estudio,  acceso a dispositivos móviles. Además se analizarán los documentos oficiales del ICFES que especifican tipos de preguntas y temas prioritarios. Identificación de restricciones y condiciones.
●	Diseño Conceptual: A partir de los requisitos identificados, se definirán las historias de usuario y los flujos de navegación (UX). Se elaborará el diseño de las pantallas principales (evaluación diagnóstica, guía de estudio introductoria, quizzes formativos y evaluación final) y se diseñará la interacción con el agente conversacional contextualizado. Este diseño seguirá principios  de experiencia de usuario en entornos móviles educativos, priorizando simplicidad, claridad visual y accesibilidad [17].
Al finalizar este sprint se entregará un documento de especificación de requisitos que contendrá la lista priorizada de requisitos funcionales (Product Backlog inicial), requisitos no funcionales y el diseño conceptual de la aplicación (flujos, diseños y arquitectura base en Supabase/React Native). Este documento constituye la línea base para los sprints de desarrollo posteriores.
5.2  Sprint 2: Desarrollo Iterativo de la Aplicación Móvil
Para abordar el segundo objetivo con el marco de Scrum, el desarrollo se organizará en 4 actividades:
●	Infraestructura y Base del Sistema: Configuración del proyecto base con Expo y React Native [18][19], estructura modular, navegación con Expo Router e integración de NativeWind[13]. Se implementará el módulo de autenticación con Supabase y el esquema inicial de la base de datos PostgreSQL [14].
●	Módulos de Contenido y Evaluación: Desarrollo de pantallas de navegación por materias y temas, además implementar la visualización de preguntas y quizzes formativos, con sus respectivas explicaciones. Se completará el esquema de base de datos para preguntas y evaluaciones.
●	Integración del Agente Conversacional e IA: Configuración de la API de Groq del modelo de lenguaje y diseño de la interfaz del chat, con soporte para Markdown e implementación del contexto conversacional, para que el agente comprenda las consultas de los temas de estudio [20].
●	Pruebas Internas y Refinamiento: Realización de pruebas técnicas para verificar funcionalidad, rendimiento en dispositivos móviles, manejo de estados de error y ajustes de usabilidad de las interfaces.
Al finalizar este sprint se entregará un prototipo funcional estabilizado, listo para las pruebas piloto. Se entrega acompañado de un informe interno que documenta los resultados de las pruebas y defectos corregidos.
5.3  Sprint 3. Validación funcional, usabilidad y percepción de utilidad.
Para el cumplimiento del tercer objetivo, este ciclo final tiene como objetivo evaluar la usabilidad de la aplicación móvil en un entorno real con los estudiantes de grado once de la Institución Educativa Agropecuaria Mariscal Sucre.
●	 Evaluación de la usabilidad: Se aplicará el cuestionario estandarizado System Usability Scale (SUS) para obtener una medida global de la facilidad de uso percibida por los estudiantes, a la metodología de estudio [16]. Este instrumento consta de 10 ítems con escala de 5 puntos y ha sido ampliamente validado en contextos de evaluación de aplicaciones educativas.
●	Evaluación de la utilidad académica percibida: Se realizará una encuesta con el fin de saber la opinión de los estudiantes sobre la claridad de las explicaciones del agente, su utilidad para resolver dudas, la facilidad de uso de la ruta de aprendizaje y la satisfacción general. 
En este último sprint se espera obtener toda la información recolectada que se integrará en un Informe de hallazgos que incluirá: resumen de la validación funcional y defectos encontrados, resultados del cuestionario SUS, resultados de la encuesta de percepción del agente y recomendaciones para el desarrollo de futuras versiones.
Sprint 1	-	Levantamiento de requisitos funcionales y no funcionales.
-	Creación del Product Backlog 
-	Diseño conceptual de la aplicación móvil.
-	Arquitectura base de la base de datos.
Sprint 2	-	Infraestructura y Base del Sistema
-	Módulos de Contenido y Evaluación
-	Integración del Agente Conversacional e IA
-	Pruebas Internas y Refinamiento
Sprint 3	-	Evaluación de la usabilidad.
-	Evaluación de la utilidad académica percibida.
                                          Tabla 1: Sprints y actividades del proyecto




6.	CONDICIÓN ENTREGA 
Una vez finalizado el presente proyecto, se realizará la entrega de los siguientes productos y resultados, los cuales evidencian el desarrollo completo del proceso investigativo y tecnológico propuesto:
●	Documento completo que recopile todo el proceso de investigación realizado, incluyendo el análisis de requisitos educativos, el uso de agente conversacional, el diseño metodológico y los hallazgos de usabilidad obtenidos en las pruebas piloto.
●	Aplicación móvil de aplicación móvil desarrollada con React Native y Expo, compatible con Android e iOS, que integre los módulos de contenidos de estudio, evaluaciones diagnósticas, quizzes formativos por tema, evaluación final tipo ICFES, y agente conversacional basado en LLM accesible durante el proceso de aprendizaje.
















7.	MARCO DE TRABAJO
7.1  MARCO TEÓRICO
Aprendizaje Móvil (M-Learning) y Aplicaciones Educativas 
El aprendizaje móvil o M-Learning se refiere al uso de dispositivos móviles como teléfonos inteligentes y tabletas para facilitar procesos educativos en cualquier momento y lugar [21]. Aprovecha  la capacidad de los dispositivos móviles para mejorar el acceso a recursos educativos, permitiendo experiencias de aprendizaje pre-personalizado. Las aplicaciones móviles educativas han demostrado ser herramientas efectivas para el aprendizaje autónomo, ofreciendo contenidos multimedia, retroalimentación inmediata y seguimiento del progreso individual [22]. En el contexto de la preparación para las pruebas Saber 11 del ICFES, las aplicaciones móviles permiten a los estudiantes practicar en tiempos flexibles, identificar áreas de mejora y recibir orientación adaptada a sus necesidades.
Evaluación Diagnóstica y Evaluación Formativa 
La evaluación diagnóstica es un instrumento pedagógico que permite identificar el nivel de conocimientos previos, habilidades y competencias de un estudiante antes de iniciar un proceso de aprendizaje [23]. Su propósito no es calificar, sino proporcionar información valiosa para planificar estrategias de enseñanza personalizadas a futuro. En el contexto de aplicaciones móviles educativas, las evaluaciones diagnósticas breves (entre 5 y 10 preguntas) permiten establecer una línea base del desempeño estudiantil sin generar fatiga cognitiva [24]. La evaluación formativa, por su parte, se realiza durante el proceso de aprendizaje y proporciona retroalimentación continua que guía al estudiante hacia el logro de los objetivos. Ambos tipos de evaluación son complementarios y fundamentales en sistemas educativos adaptativos.
Inteligencia Artificial en Educación y Agentes Conversacionales
La Inteligencia Artificial en educación se refiere a la aplicación de sistemas computacionales capaces de realizar tareas que normalmente requieren inteligencia humana, como el razonamiento, la adaptación y la personalización del aprendizaje [25]. Los agentes conversacionales educativos, también conocidos como chatbots pedagógicos son sistemas software que utilizan procesamiento de lenguaje natural para interactuar con los estudiantes mediante diálogo en lenguaje natural, simulando una interacción de tutor [11]. La evolución de los modelos de lenguaje de gran escala (LLM) ha permitido el desarrollo de agentes conversacionales sofisticados capaces de dialogar de manera natural, resolver dudas específicas y proporcionar acompañamiento académico personalizado, ayudando así a los estudiantes [26].
Pruebas Saber 11 y Competencias Evaluadas 
Las Pruebas Saber 11 son evaluaciones estandarizadas aplicadas por el Instituto Colombiano para la Evaluación de la Educación (ICFES) a estudiantes de último año de educación media en Colombia [27]. Su propósito es evaluar competencias fundamentales en áreas como, Matemáticas, Lectura Crítica, Sociales y Ciudadanías, Ciencias Naturales  e Inglés, proporcionando información sobre la calidad de la educación y el nivel de preparación de los estudiantes para la educación superior. Los resultados de estas pruebas son utilizados como criterio de admisión en universidades, también para la asignación de becas educativas. Cada área evalúa competencias específicas mediante preguntas de selección múltiple con única respuesta, requiriendo no solo conocimientos memorísticos sino también habilidades de razonamiento, interpretación y resolución de problemas [8].
Fundamentos Pedagógicos: Constructivismo y Aprendizaje Significativo
El proyecto se fundamenta en el constructivismo, corriente pedagógica que postula que el estudiante construye activamente su conocimiento mediante la interacción con su entorno, resolviendo problemas y recibiendo retroalimentación contextualizada. Desde esta perspectiva, la aplicación móvil actúa como mediador pedagógico que facilita la construcción de conocimiento proporcionando recursos estructurados, evaluaciones formativas y acompañamiento conversacional. El aprendizaje significativo, teoría desarrollada por David Ausubel, establece que el nuevo conocimiento se integra de manera sustantiva y no arbitraria con la estructura cognitiva preexistente del estudiante, facilitando la comprensión profunda y duradera de conceptos [28]. La función del agente conversacional es precisamente anclar nuevos conceptos con conocimientos previos mediante explicaciones adaptativas y ejemplos contextualizados.
System Usability Scale (SUS) en la Evaluación de Aplicaciones Educativas
La usabilidad es un atributo de calidad en el desarrollo de aplicaciones educativas, particularmente cuando se trata de prototipos destinados a contextos con limitaciones tecnológicas y poblaciones vulnerables. Para su medición el System Usability Scale (SUS), desarrollado por Brooke (1996), se ha consolidado como el instrumento estandarizado de mayor aceptación en la investigación sobre experiencia de usuario [16].
El SUS consiste en un cuestionario de 10 ítems con escala de 5 puntos (1 = Totalmente en desacuerdo, 5 = Totalmente de acuerdo), que alterna afirmaciones positivas e impares con negativas en los pares para minimizar sesgos de respuesta. Su aplicación produce un puntaje global en una escala de 0 a 100, un puntaje inferior a 50 se considera “No aceptable”, valores entre 50 y 70 corresponden a una percepción "Marginal", mientras que puntajes superiores a 70 se clasifican como "Aceptable" .
 
Figura 6 . System Usability Scale (SUS)
(UXABLES, tomado en 2026)
Experiencia de Usuario en Aplicaciones Móviles Educativas
La Experiencia de Usuario (UX) en contextos educativos móviles considera la experiencia estética (atractivo y claridad visual del sistema), la experiencia significativa (valor educativo y relevancia percibida) y la experiencia de engagement (motivación y compromiso sostenido) [29]. En aplicaciones educativas dirigidas a adolescentes, el diseño de interfaz debe balancear simplicidad de navegación, atractivo visual contemporáneo y claridad informativa, evitando distractores innecesarios que incrementen la carga cognitiva. Evaluar la UX permite comprender no solo si el sistema es usable, sino si es motivador, emocionalmente positivo y pedagógicamente efectivo en contextos reales de uso.
7.2  MARCO CONCEPTUAL







Figura 7 . Esquema  general de la aplicación
Fuente: Elaboración propia
Aplicación Móvil Educativa 
Software diseñado específicamente para dispositivos móviles (smartphones y tablets) cuyo propósito es facilitar procesos de enseñanza y aprendizaje mediante contenidos interactivos, evaluaciones, retroalimentación y herramientas de seguimiento del progreso [21].
React Native
Framework de desarrollo de aplicaciones móviles multiplataforma creado por Meta (Facebook), que permite construir aplicaciones nativas para iOS y Android utilizando JavaScript o typescript y React, compartiendo una única base de código [19].
Expo 
Plataforma y conjunto de herramientas construidas sobre React Native que simplifican significativamente el desarrollo, prueba y despliegue de aplicaciones móviles, proporcionando APIs unificadas para funcionalidades nativas comunes [18].
Modelo de Lenguaje de Gran Escala (LLM) 
Arquitectura de inteligencia artificial entrenada en cantidad de volúmenes de datos textuales, capaz de comprender, generar y manipular lenguaje natural de manera avanzada. Se utiliza como núcleo cognitivo de agentes conversacionales [4].
Groq API 
Plataforma de inferencia de alto rendimiento especializada en la ejecución acelerada de modelos de lenguaje de gran escala (LLM) como Llama 3 y Mixtral, proporcionando latencias ultra-bajas para aplicaciones de inteligencia artificial conversacional [20].
Agente Conversacional (Chatbot Educativo) 
Sistema de software que emplea procesamiento de lenguaje natural para interactuar con usuarios mediante diálogo textual, simulando conversaciones humanas con propósito pedagógico específico [26].
Pruebas Saber 11 
Evaluaciones estandarizadas aplicadas por el ICFES en Colombia para medir competencias de estudiantes de último año de educación media en áreas fundamentales del conocimiento [27].
Evaluación Diagnóstica
Instrumento de medición aplicado antes de un proceso de aprendizaje para identificar conocimientos previos, fortalezas y áreas de mejora del estudiante, orientando estrategias pedagógicas personalizadas [30].
Evaluación de Validación (Evaluación Sumativa)
Instrumento de medición aplicado al finalizar un proceso de aprendizaje para determinar el grado de logro de objetivos educativos, permitiendo comparar progreso respecto a la evaluación diagnóstica inicial [10].
Supabase
Plataforma de backend como servicio (BaaS) de código abierto que proporciona base de datos PostgreSQL, autenticación, almacenamiento y APIs en tiempo real para aplicaciones modernas [14].
TanStack Query (React Query)
Biblioteca especializada para gestión de estado asíncrono en aplicaciones React, proporcionando caché optimizado, sincronización automática, manejo de estados de carga y error, y reintentos configurables [15].
NativeWind
Biblioteca que implementa el sistema de utilidades de Tailwind CSS en React Native, permitiendo desarrollo rápido de interfaces mediante clases de estilo declarativas [13].


 
8.	CRONOGRAMA DE ACTIVIDADES
 
                                                                            Tabla 2: Cronograma de Actividades                                                                                              



 
9.	RECURSOS Y PRESUPUESTO
A continuación se presenta la estimación de los recursos humanos, tecnológicos y materiales necesarios para la ejecución del proyecto durante 4 meses. Los costos horarios del personal se han calculado con base en la escala salarial vigente de la Institución Universitaria Colegio Mayor del Cauca [31].
9.1  Recursos Humanos
El equipo de trabajo está conformado por dos asesores y dos estudiantes desarrolladores. Los asesores dedicarán 7 horas mensuales al acompañamiento, revisión y orientación metodológica y técnica del proyecto. Los estudiantes dedicarán 240 horas mensuales distribuidas en actividades de análisis, diseño, programación, pruebas y documentación. El costo total estimado para el recurso humano es de $18.530.000 COP, tal como se detalla en la Tabla 3.
Rol	Cantidad 	Horas mensuales 	Costo Hora	Total proyecto (4 meses)
Asesores	2	7	$44.800	$1.250.000
 Estudiantes 	2	240 	$18.000	$17.280.000
Subtotal recursos humanos		$18.530.000
Tabla 3. Recursos Humanos. Fuente: Propia.
9.2 Recursos Hardware y Software
Para el desarrollo y pruebas de la aplicación móvil se requieren dos computadores portátiles de gama media, con capacidad suficiente para ejecutar entornos de desarrollo integrado (IDE), se contempla además la suscripción a la API de Groq durante cuatro meses, necesaria para la inferencia de los modelos de lenguaje (Llama 3 o Mixtral) que soportan al agente conversacional, también se incluye la suscripción al plan Pro de Supabase, que garantiza los límites de uso necesarios para la base de datos en tiempo real y las funciones edge durante la fase de pruebas piloto. La plataforma GitHub se utiliza como repositorio de código sin costo asociado. El subtotal estimado para hardware y software es de $7.400.000 COP (Tabla 4).
Recurso	Cantidad	Valor unitario	Valor total
Computador portátil desarrollo	2	$2.500.000	$5.000.000
Suscripción API LLM (4 meses)	1	$50.000/mes	$200.000
Suscripción Supabase Pro (4 meses)	1	$100.000/mes	$400.000
GitHub	1	$0	$0
Subtotal hardware y software	$7.400.000
Tabla 4. Recursos Hardware y Software. Fuente: Propio
9.3  Otros Recursos
Se han considerado recursos complementarios para el desarrollo del proyecto: papelería para formatos de consentimiento informado y socialización de resultados, servicio de internet para garantizar conectividad estable durante las jornadas de desarrollo y pruebas y una partida de contingencia equivalente al 2% del presupuesto total, destinada a cubrir posibles imprevistos técnicos, reemplazo de componentes o ajustes de última hora. El costo estimado para esta categoría asciende a $950.000 COP, como se muestra en la Tabla 5.
Recurso	Descripción	Valor Total
Materiales y suministros	Papelería, impresiones	$50.000
Servicios de internet	Conectividad para desarrollo	$400.000
Contingencia	Imprevistos técnicos	$500.000
Total 	$950.000
Tabla 5. Otros Recursos. Fuente: Propia.
9.4  Resumen de los Recursos
Categoría	Costo
Recursos Humanos	$18.530.000
Hardware y Software	$7.400.000
Otros Recursos	$950.000
Total	$26.880.000
Tabla 6. Resumen de los Recursos. Fuente: Propia.

10.	BIBLIOGRAFÍA 
[1] Instituto Colombiano para la Evaluación de la Educación (ICFES), Resultados Agregados 2024-2 (Saber 11°) Archivo de datos en Excel, Feb. 13, 2025. [En línea]. Disponible en: https://www.icfes.gov.co/web/guest/resultados-agregados-saber-11. 
[2] D. P. Sáenz Castro y S. Toro Vélez, "Acciones de mejora para la educación secundaria basadas en el análisis de los resultados de Saber 11," 2023. 
[En línea]. Disponible en: http://www.scielo.org.co/scielo.php?pid=S2216-01592023000400010&script=sci_arttext
[3] M. A. Almaiah et al., "Mobile Learning in Higher Education: A Systematic Literature Review,"
Sustainability, vol. 15, no. 18, p. 13566, Sep. 2023. doi: 10.3390/su151813566.
[4] R. Bommasani et al., "On the Opportunities and Risks of Foundation Models," arXiv:2108.07258, 2022. [En línea]. Disponible en: https://arxiv.org/abs/2108.07258
[5] The Access Group, "Free vs. paid educational learning platforms: Which one is right for you?," Access Education Resources, 2025.[En línea]. Disponible en: https://www.theaccessgroup.com/en-gb/education/software/education-resources/free-vs-paid-educational-learning-platforms/.
[6] L. Furlong, T. Serry, S. Erickson, et al., "Finding the needle in the haystack: A quality appraisal of mobile applications for foundational literacy skills, " Early Child. Educ. J., 2025.
[7] UNESCO, "Guidance for Generative AI in Education and Research," París, Francia: UNESCO Publishing, 2023.
[8] Instituto Colombiano para la Evaluación de la Educación (ICFES), 
"Guía de Orientación Saber 11° 2025," Bogotá D.C., Colombia, Nov. 2024. [En línea]. Disponible en: https://www.icfes.gov.co/wp-content/uploads/2024/11/07-Noviembre_Guìa-de-Orientaciòn-Saber-11.o-2025-1.pdf
[9] K. VanLehn, "The Relative Effectiveness of Human Tutoring, Intelligent Tutoring Systems, and Other Tutoring Systems," Educ. Psychol. vol. 46, 2011.
[10] D. R. Sadler, "Formative Assessment and the Design of Instructional Systems," Instr. Sci., vol. 18, no. 2, pp. 119-144, 1989.
[11] M. A. Kuhail, N. Alturki, S. Alramlawi y K. Alhejori, "Interacting with educational chatbots: A systematic review," Educ. vol. 28, 2023.
[12] Supabase, "Edge Functions: Globally Distributed TypeScript Functions," Supabase Documentation, 2025. [En línea]. 
Disponible en: https://supabase.com/docs/guides/functions.

[13] NativeWind Team, "NativeWind: Tailwind CSS for React Native," [Online]. 
Disponible en: https://www.nativewind.dev/.
[14] Supabase Inc., "Supabase: The Postgres Development Platform," Supabase, 2025. [En línea]. 
Disponible en: https://supabase.com/.
[15] TanStack, "TanStack Query: React Query Documentation," TanStack Open Source, 2025. [En línea]. 
Disponible en: https://tanstack.com/query/latest/docs/framework/react/overview.
[16] J. Brooke, "SUS: A 'Quick and Dirty' Usability Scale," en Usability Evaluation in Industry, P. W. Jordan, B. Thomas, B. A. Weerdmeester, y I. L. McClelland, Eds.  Londres, UK: Taylor & Francis, 1996, pp. 189-194.
[17] J. Lazar, J. H. Feng, y H. Hochheiser, "Research Methods in Human-Computer Interaction," 2ª ed. Cambridge, MA, USA: Morgan Kaufmann, 2017.
[18] Expo, "Expo Documentation: Build one codebase for any web, iOS, and Android device," Expo Open Source, 2026. [En línea]. 
Disponible en: https://docs.expo.dev/.
[19] Meta Platforms, Inc., "React Native: Learn once, write anywhere, React Native Documentation, 2025. [En línea]. 
Disponible en: https://reactnative.dev/.
[20] Groq Inc., "GroqCloud Documentation: API Reference and Models," Groq Inc., 2025. [En línea]. 
Disponible en: https://console.groq.com/docs/api-reference.
[21] J. Traxler, "Defining, Discussing and Evaluating Mobile Learning: The Moving Finger Writes and Having Writ...," International Review of Research in Open and Distance Learning, vol. 8, no. 2, 2022. 
[22] C. Pimmer et al., "Mobile Learning in Resource-Constrained Environments: A Review," Educational Technology Research and Development, vol. 69, no. 1, pp. 253-276, 2021. 
[23] J. Hattie y H. Timperley, "The Power of Feedback," Review of Educational Research, vol. 77, no. 1, pp. 81-112, 2021. 
[24] P. Black y D. Wiliam, "Assessment and Classroom Learning," Assessment in Education: Principles, Policy & Practice, vol. 5, no. 1, pp. 7-74, 2022.
[25] R. Luckin et al., "Intelligence Unleashed: An Argument for AI in Education," Pearson Education, 2022. 
[26] IBM, "Chatbots," en Carbon Design System v10, IBM Corp., 2025. [En línea]. 
Disponible en : https://carbondesignsystem.com/community/patterns/chatbot/overview/.
[27] ICFES, "Lineamientos Generales para la Presentación del Examen de Estado de la Educación Media Saber 11," Instituto Colombiano para la Evaluación de la Educación, 2024. 
[28] D. P. Ausubel, "The Acquisition and Retention of Knowledge: A Cognitive View," Springer, 2020.
[29] M. Hassenzahl, "User Experience and Experience Design," The Encyclopedia of Human-Computer Interaction, 2nd ed., 2021.
[30] IRIS Center, "Page 5: Diagnostic Assessment," en High-Quality Mathematics Instruction: What Teachers Should Know. Nashville, TN, USA: Vanderbilt University, 2015.[En línea]. 
Disponible en: https://iris.peabody.vanderbilt.edu/module/dbi2/cresource/q2/p05/.
[31] Consejo Directivo del Colegio Mayor del Cauca Institución Universitaria, "Acuerdo No. 005 de 2024," Popayán, Colombia, 20-Mar-2024.




