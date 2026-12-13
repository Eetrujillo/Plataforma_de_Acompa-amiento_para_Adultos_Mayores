ANTEPROYECTO DE PROYECTO DE SOFTWARE
SISTEMA WEB INTEGRAL DE GESTIÓN Y SEGUIMIENTO ACADÉMICO DE ESTUDIANTES UNIVERSITARIOS
Modalidad: Proyecto de desarrollo de software
Equipo de trabajo: 3 integrantes
Programa académico: ______________________________
Institución: ______________________________
Director / asesor: ______________________________
Popayán, Cauca — 2026

 Contenido
1. Título
2. Resumen
3. Planteamiento del problema
4. Pregunta de investigación / desarrollo
5. Justificación
6. Objetivos
7. Alcance y delimitación
8. Propuesta de solución
9. Arquitectura y componentes
10. Requerimientos funcionales
11. Requerimientos no funcionales
12. Distribución del trabajo para tres integrantes
13. Viabilidad
14. Metodología
15. Cronograma preliminar
16. Entregables
17. Riesgos y mitigaciones
18. Resultados esperados
19. Referencias de soporte

 1. Título
Sistema web integral de gestión y seguimiento académico de estudiantes universitarios.
2. Resumen
El presente anteproyecto propone el diseño y desarrollo de un sistema web orientado a centralizar y apoyar la gestión de información estudiantil y académica de una institución universitaria. La solución contempla tres áreas funcionales relacionadas: gestión estudiantil, gestión académica y gestión de matrículas, seguimiento y analítica. El sistema permitirá administrar información de estudiantes, programas, asignaturas, docentes, grupos, horarios, matrículas, inscripciones y calificaciones, además de ofrecer validaciones académicas, reportes y mecanismos básicos de seguimiento del rendimiento.
El proyecto se plantea con una arquitectura cliente-servidor, utilizando Angular para la interfaz web, NestJS para los servicios backend y PostgreSQL como base de datos relacional. El alcance se delimita a un prototipo funcional académico y no pretende sustituir ni integrarse directamente con los sistemas institucionales reales.
3. Planteamiento del problema
Las instituciones universitarias manejan información relacionada con estudiantes, programas académicos, asignaturas, docentes, horarios, matrículas y resultados académicos. Cuando estos procesos se gestionan mediante herramientas independientes o procedimientos manuales, puede resultar difícil mantener una visión integrada del estudiante y aplicar de manera consistente reglas como prerrequisitos, disponibilidad de cupos, conflictos de horario o seguimiento del desempeño.
El problema que aborda este proyecto no consiste únicamente en almacenar datos de estudiantes, sino en integrar diferentes procesos académicos que dependen entre sí. La inscripción de una asignatura, por ejemplo, depende del programa del estudiante, del plan académico, de los prerrequisitos, del grupo disponible y del horario. Las calificaciones, a su vez, alimentan el historial académico y pueden utilizarse para generar indicadores de seguimiento.
Por lo anterior, se propone desarrollar un sistema web modular que centralice estos procesos dentro de un mismo entorno, estableciendo reglas de negocio y relaciones entre los diferentes componentes. El alcance se mantiene controlado para que sea realizable como proyecto académico por un equipo de tres personas.
4. Pregunta de investigación / desarrollo
¿Cómo diseñar y desarrollar un sistema web modular que permita gestionar la información estudiantil, los procesos académicos y la matrícula universitaria, incorporando validaciones, seguimiento del rendimiento y reportes, de manera que los componentes puedan desarrollarse de forma paralela por un equipo de tres integrantes?
5. Justificación
La propuesta es pertinente porque aborda un proceso que requiere integrar información de diferentes áreas académicas. El desarrollo permite aplicar análisis de requisitos, modelado de datos, desarrollo frontend y backend, autenticación, control de acceso, reglas de negocio, pruebas e integración.
La dimensión del proyecto se define en tres áreas funcionales con responsabilidades técnicas diferenciadas. La primera se concentra en el expediente y gestión del estudiante; la segunda en la estructura académica y sus reglas; y la tercera en matrícula, seguimiento, analítica y reportes. Cada área contiene entidades, procesos, validaciones, interfaces y pruebas propias, además de requerir integración con las otras.
Como soporte contextual, las especificaciones de sistemas universitarios suelen contemplar gestión de estudiantes, cursos o asignaturas, docentes, horarios, calificaciones y reportes. Una referencia académica de requisitos para sistemas universitarios, por ejemplo, incluye gestión de estudiantes, docentes, cursos, calificaciones y horarios. Otra especificación reciente de Student Management System incluye registro de cursos, calificaciones y seguimiento del progreso académico. Estas referencias respaldan la pertinencia del conjunto funcional propuesto, aunque el presente anteproyecto mantiene un alcance menor y controlado.
6. Objetivos
6.1 Objetivo general
Desarrollar un sistema web integral para la gestión y seguimiento académico de estudiantes universitarios, que centralice la información estudiantil, la estructura académica y los procesos de matrícula e inscripción, incorporando validaciones, seguimiento del rendimiento y generación de reportes.
6.2 Objetivos específicos
• Analizar los procesos y necesidades funcionales relacionados con la gestión de estudiantes, estructura académica y matrícula universitaria.
• Diseñar el modelo de datos y la arquitectura de una solución web modular que permita relacionar estudiantes, programas, asignaturas, grupos, horarios, matrículas e inscripciones.
• Implementar un módulo de gestión estudiantil para administrar datos personales, estado, expediente e historial académico.
• Implementar un módulo de gestión académica para administrar programas, asignaturas, prerrequisitos, docentes, grupos, horarios y calificaciones.
• Implementar un módulo de matrícula, seguimiento y analítica que permita gestionar inscripciones, validar reglas académicas y generar indicadores y reportes.
• Integrar los módulos mediante una API REST y establecer mecanismos de autenticación, autorización, validación de datos y control de errores.
• Realizar pruebas unitarias, de integración y funcionales para verificar el comportamiento de los módulos y su interacción.
• Documentar la solución, sus requisitos, arquitectura, modelo de datos, pruebas y resultados.
7. Alcance y delimitación
El sistema incluirá:
• Gestión de estudiantes y expedientes académicos.
• Gestión de programas y planes académicos.
• Gestión de asignaturas y prerrequisitos.
• Gestión básica de docentes, grupos y horarios.
• Gestión de periodos académicos.
• Matrícula e inscripción de asignaturas.
• Validación de prerrequisitos, cupos y conflictos de horario.
• Registro y consulta de calificaciones.
• Seguimiento básico del rendimiento académico.
• Dashboard e indicadores básicos.
• Reportes y exportación de información seleccionada.
• Autenticación y control de acceso por roles.
• API REST y persistencia en base de datos relacional.
Quedan fuera del alcance: pagos y facturación, nómina, biblioteca, bienestar universitario, integración con sistemas gubernamentales, aplicación móvil nativa, biometría, inteligencia artificial avanzada y sustitución de los sistemas institucionales reales. Estas exclusiones protegen la viabilidad del proyecto.
8. Propuesta de solución
Se propone una aplicación web compuesta por frontend, backend y base de datos. Angular gestionará las interfaces y flujos de usuario; NestJS expondrá servicios REST y concentrará reglas de negocio; PostgreSQL almacenará la información estructurada.
La solución se organizará en tres módulos principales:
Módulo	Funciones principales	Complejidad	Responsable
Gestión estudiantil	Estudiantes, expediente, estado, historial, consultas y datos personales.	Media	Integrante 1
Gestión académica	Programas, asignaturas, prerrequisitos, docentes, grupos, horarios y calificaciones.	Media/Alta	Integrante 2
Matrícula, seguimiento y analítica	Matrícula, inscripción, validaciones, seguimiento, dashboard y reportes.	Media/Alta	Integrante 3
9. Arquitectura y componentes
La arquitectura propuesta será de tres capas:
• Presentación: Angular, componentes, formularios, navegación, dashboards y consumo de API.
• Lógica de aplicación: NestJS, controladores, servicios, DTO, validaciones, autenticación, autorización y reglas de negocio.
• Persistencia: PostgreSQL, entidades, relaciones, restricciones, índices y consultas.
Flujo general: Usuario → Angular → API REST/NestJS → Servicios y reglas de negocio → PostgreSQL.
La separación por módulos permite trabajo paralelo, pero la integración es necesaria para procesos como inscripción, donde intervienen estudiante, programa, asignatura, grupo, horario y prerrequisitos.
10. Requerimientos funcionales
• RF-01. El sistema deberá permitir autenticación de usuarios.
• RF-02. El sistema deberá manejar permisos según el rol del usuario.
• RF-03. El sistema deberá registrar, consultar, actualizar y administrar estudiantes.
• RF-04. El sistema deberá consultar el expediente e historial académico.
• RF-05. El sistema deberá administrar programas académicos y su estructura curricular.
• RF-06. El sistema deberá administrar asignaturas y prerrequisitos.
• RF-07. El sistema deberá administrar docentes, grupos y horarios.
• RF-08. El sistema deberá registrar periodos académicos.
• RF-09. El sistema deberá permitir crear y consultar matrículas.
• RF-10. El sistema deberá permitir inscribir asignaturas.
• RF-11. El sistema deberá validar prerrequisitos antes de una inscripción.
• RF-12. El sistema deberá validar cupos disponibles.
• RF-13. El sistema deberá detectar conflictos de horario.
• RF-14. El sistema deberá registrar y consultar calificaciones.
• RF-15. El sistema deberá calcular indicadores académicos básicos.
• RF-16. El sistema deberá generar reportes administrativos y académicos.
• RF-17. El sistema deberá permitir búsquedas y filtros.
• RF-18. El sistema deberá registrar operaciones relevantes para facilitar trazabilidad.
11. Requerimientos no funcionales
• RNF-01 Seguridad: las funciones deberán estar protegidas mediante autenticación y autorización.
• RNF-02 Integridad: la base de datos deberá aplicar claves primarias, foráneas y restricciones necesarias.
• RNF-03 Usabilidad: las interfaces deberán presentar formularios y mensajes claros.
• RNF-04 Mantenibilidad: el backend deberá organizarse por módulos y responsabilidades.
• RNF-05 Rendimiento: las consultas frecuentes deberán diseñarse evitando operaciones innecesariamente costosas.
• RNF-06 Compatibilidad: la aplicación deberá funcionar en navegadores web modernos.
• RNF-07 Pruebas: los módulos principales deberán contar con pruebas unitarias y de integración.
• RNF-08 Escalabilidad: la arquitectura deberá permitir agregar módulos posteriores sin reescribir la totalidad del sistema.
12. Distribución del trabajo para tres integrantes
La asignación se basa en áreas de responsabilidad técnica y funcional. Cada integrante tendrá entregables verificables y participará en la integración general.
Integrante	Área	Responsabilidades	Entregables	Dependencias
1	Gestión estudiantil y seguridad	Modelo de estudiante, expediente, estados, consultas, usuarios y autenticación/autorización inicial.	Módulo de estudiantes, endpoints, pruebas y documentación.	Integración con programa y matrícula.
2	Gestión académica	Programas, pensum, asignaturas, prerrequisitos, docentes, grupos, horarios y calificaciones.	Módulo académico, endpoints, reglas académicas y pruebas.	Información consumida por matrícula.
3	Matrícula, seguimiento y frontend	Flujo de matrícula, inscripciones, validaciones, dashboard, reportes e integración Angular.	Módulo de matrícula/analítica, interfaces, reportes y pruebas de integración.	Información de estudiantes y oferta académica.
Justificación de la necesidad de tres integrantes: el alcance contiene tres dominios funcionales diferenciados, con modelos de datos, reglas de negocio, interfaces, endpoints y pruebas propias. Además, existen tareas transversales de integración, documentación y pruebas que requieren coordinación entre los tres responsables. El proyecto no se limita a operaciones CRUD independientes: la matrícula aplica reglas del módulo académico y utiliza información del estudiante; el seguimiento depende de las calificaciones e historial; y los reportes integran información de varias entidades.
13. Viabilidad
13.1 Viabilidad técnica
El proyecto puede desarrollarse con Angular, NestJS y PostgreSQL. Estas tecnologías permiten una separación clara entre presentación, lógica de negocio y persistencia.
13.2 Viabilidad operativa
El prototipo utilizará datos de prueba y no requiere acceso a información real de estudiantes ni modificaciones sobre sistemas institucionales.
13.3 Viabilidad económica
Se priorizarán herramientas de desarrollo que no requieran licencias comerciales para la implementación académica. El proyecto puede ejecutarse en equipos de cómputo convencionales y desplegarse inicialmente en un entorno local o de prueba.
13.4 Viabilidad de tiempo y equipo
El alcance está delimitado y dividido en tres módulos que pueden desarrollarse en paralelo. Las funciones avanzadas no incluidas se consideran trabajo futuro. La distribución por áreas reduce la dependencia secuencial y permite que cada integrante mantenga un conjunto de entregables claramente identificable.
14. Metodología
Se propone una metodología ágil basada en iteraciones cortas. El equipo mantendrá un backlog de historias de usuario, realizará planificación periódica, desarrollo por ramas, revisión de código, integración y pruebas.
• Levantamiento y priorización de requisitos.
• Diseño de arquitectura y modelo de datos.
• Desarrollo incremental de los tres módulos.
• Integración mediante API REST.
• Pruebas unitarias y de integración.
• Validación funcional con escenarios definidos.
• Documentación y presentación del prototipo.
15. Cronograma preliminar
Fase	Sem. 1-2	Sem. 3-5	Sem. 6-9	Sem. 10-12
Análisis y requisitos	●			
Diseño BD y arquitectura	●	●		
Desarrollo módulos		●	●	
Integración			●	●
Pruebas			●	●
Documentación			●	●
Presentación				●
16. Entregables
• Documento de requisitos.
• Modelo entidad-relación y modelo lógico de datos.
• Diseño de arquitectura.
• API REST en NestJS.
• Aplicación web en Angular.
• Base de datos PostgreSQL.
• Módulos funcionales de estudiantes, académico y matrícula/seguimiento.
• Pruebas documentadas.
• Manual técnico y manual básico de usuario.
• Prototipo funcional y presentación final.
17. Riesgos y mitigaciones
Riesgo	Impacto	Mitigación
Crecimiento del alcance	Alto	Aplicar las delimitaciones y priorizar funcionalidades esenciales.
Dificultades de integración	Medio/Alto	Definir contratos de API, DTO y convenciones desde el inicio.
Dependencia entre módulos	Medio	Acordar modelos de datos y endpoints antes del desarrollo.
Falta de experiencia en backend	Medio	Realizar una iteración inicial de aprendizaje y prototipo técnico.
Problemas de calidad	Medio	Aplicar control de versiones, revisión de código y pruebas.
18. Resultados esperados
• Un prototipo web funcional para gestionar información estudiantil y académica.
• Una API modular con responsabilidades separadas.
• Una base de datos relacional con integridad referencial.
• Un proceso de matrícula con validaciones académicas.
• Indicadores y reportes básicos para seguimiento.
• Documentación técnica y funcional.
• Evidencia de trabajo distribuido entre tres integrantes mediante módulos y entregables diferenciados.
19. Referencias de soporte
Software Engineering / Software Requirements Specification for University System. Universidad de Kashmir. Referencia sobre estructura de SRS y gestión de estudiantes, docentes, cursos, calificaciones y horarios: https://cs.uok.edu.in/Files/79755f07-9550-4aeb-bd6f-5d802d56b46d/Custom/Software_EngineeringT.pdf
Student Requirements Specification for Student Management System, Release 1.0 (2026). Referencia sobre registro de cursos, calificaciones, seguimiento y requisitos de calidad: https://www.studocu.vn/vn/document/truong-dai-hoc-cong-nghe-thong-tin-dai-hoc-quoc-gia-thanh-pho-ho-chi-minh/nhap-mon-cong-nghe-phan-mem/sms-srs-student-management-system-requirements-specification-v10/159059018
Software Requirements Specification for College Management System. Referencia de requisitos, usuarios, estudiantes, docentes, asignaturas, asistencia, resultados y reportes: https://www.studocu.com/in/document/dr-apj-abdul-kalam-technical-university/software-project-management/software-requirements-specification-srs-for-college-management-system/158015710
Nota: adaptar portada, normas de citación, metodología institucional y criterios de evaluación al formato oficial de la universidad.
