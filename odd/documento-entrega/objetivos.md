## 3.7 Cumplimiento de los objetivos

P El anteproyecto aprobado fijó un objetivo general y cuatro objetivos específicos. La tabla siguiente los reúne con el apartado del documento donde se responden y con la evidencia que los sostiene, de modo que el cumplimiento no dependa de la lectura completa del informe.

C Tabla 91. Cumplimiento de los objetivos del anteproyecto aprobado

| Objetivo | Dónde se responde | Evidencia |
| --- | --- | --- |
| General: desarrollar dos aplicaciones móviles para el acompañamiento no presencial de personas adultas mayores, aplicando una metodología ágil y criterios de accesibilidad, seguridad y protección de datos | Capítulos 1 a 3, 4 Alcance y 5 Metodología | Treinta historias en tres sprints; nueve módulos del servidor; dos aplicaciones instalables; 910 casos de prueba en el servidor y 118 baterías en las aplicaciones; sistema desplegado en producción |
| 1. Identificar y priorizar los requerimientos funcionales y no funcionales del sistema, agrupándolos por módulo y asignándolos a los sprints de trabajo | 1.1, 1.2, 1.2.1 y 1.3 | Tabla 2 (requisitos no funcionales y su criterio verificable), Tabla 3 (módulos y su cobertura) y Tabla 4 (las treinta historias con actor y sprint) |
| 2. Desarrollar el servidor de la aplicación móvil, aplicando el enfoque de desarrollo guiado por pruebas | 2.2, 2.3, 2.5, 2.6, 2.7 y 3.2 | Arquitectura hexagonal de nueve módulos; 28 archivos de pruebas contra el conjunto de réplicas real; 910 casos que pasan y 150 que se saltan sin base, que son exactamente las pruebas de persistencia |
| 3. Desarrollar las aplicaciones móviles para los usuarios cuidador, familiar y adulto mayor, de tal forma que se comuniquen mediante el mismo servidor | 2.4, 3.3 y 3.5 | Dos aplicaciones instalables desde una sola base de código; verificación funcional con capturas tomadas en dos teléfonos reales; inventario de rutas en el anexo A |
| 4. Evaluar la facilidad de aprendizaje, operabilidad y protección contra errores del usuario de la aplicación móvil | 3.4 y anexo E | Instrumento 1, por dimensiones de ISO 9241-11 (Tabla 13), e instrumento 2, con los ocho umbrales de WCAG 2.2 AA (Tabla 14) |

P Fuente: elaboración propia a partir de los objetivos del anteproyecto aprobado y de la evidencia del capítulo 3.

P Dos lecturas completan la tabla. La primera: los objetivos se responden con lo construido y verificado, no con lo proyectado; la única pieza que el anteproyecto nombraba y no se cerró, la entrega de notificaciones con la aplicación cerrada, se declara como decisión de alcance en el apartado 1.4 y en el capítulo 4, y su canal quedó implementado con entrega por registro del servidor. La segunda: el cuarto objetivo se evaluó por inspección experta contra umbrales declarados y no con participantes, limitación que se declara en el apartado 3.4, en el anexo E y en los trabajos futuros.

## 3.8 Socialización y divulgación

P A la fecha de este documento el proyecto no registra divulgación fuera de la institución: no se presentó en eventos académicos ni se publicó en memorias, revista o congreso. La instancia de socialización prevista es la sustentación ante los jurados del programa de Tecnología en Desarrollo de Software de la Institución Universitaria Colegio Mayor del Cauca, en la fecha que el programa asigne, que al cierre de este documento está pendiente de confirmación. Este documento se entrega al programa como requisito previo, con el sistema en operación como parte de la evidencia que se expone.

P Que no haya habido ponencia no significa que el resultado no se pueda verificar. La divulgación efectiva de este trabajo se apoya en dos medios abiertos: el sistema está publicado en la dirección https://adulto-mayor.apolobyte.online/api, con el despliegue automatizado a la vista y el contrato documentado en el anexo A; y el repositorio del proyecto reúne el código de los nueve módulos, las baterías de pruebas, las 30 historias con sus criterios de aceptación y los 55 documentos de diseño. Cualquier evaluador puede seguir una historia de usuario desde su requisito hasta la prueba que la cubre y ejecutar la verificación en la misma sesión, sin depender de la exposición oral.

P La divulgación prevista para después de la sustentación se limita a lo que este trabajo puede sostener con evidencia: presentar el resultado ante la comunidad del programa y, si la evaluación con participantes que figura en los trabajos futuros se lleva a cabo, someter ese estudio a un espacio académico con revisión. La limitación se declara del mismo modo que las demás: la socialización formal de un sistema desplegado se hace con varias cohortes de uso y no con una sola entrega.
