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
