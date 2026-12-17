# Documento de entrega — refuerzo estructural y limpieza de lenguaje

Especificación viva del refuerzo del `documento-final-entrega.docx`: completar las secciones
que le faltan respecto del ejemplo `Proyecto2026-doc.pdf` y llevar todo el cuerpo a español
neutro sin terminología de nicho. Salida: `docs/entrega/documento-final-entrega.docx`.

## Specs

- **S1.** «el pfd es el ejemplo a seguir» — la estructura del entregable sigue el esqueleto de
  `C:\Users\carli\Downloads\Proyecto2026-doc.pdf`: portada, tabla de contenido, lista de figuras,
  lista de tablas, resumen, abstract, introducción, 1 Problema, 2 Justificación, 3 Objetivos,
  4 Alcance, 5 Metodología, 6 Marcos de referencia (teórico, conceptual, estado del arte,
  comparación de aplicaciones), tres capítulos, recomendaciones, trabajos futuros, conclusiones,
  referencias y anexos.
- **S2.** «el word es modificaciones segun nuestro contexto pero esta imcompleto, ayudame a
  reforzarlo» — se conserva todo lo ya escrito y verificado en el `docx`; lo que se agrega sale
  del anteproyecto aprobado y del estado real del proyecto, no de texto genérico.
- **S3.** «es un documento universitario por ende debe evitar usar jerga diferente al español
  neutro, nada te terminologia de nicho» — se traduce toda la jerga de oficio, el anglicismo
  innecesario y el identificador interno; se conservan los nombres propios de productos y normas
  (MongoDB, Node.js, React Native, Socket.IO, Docker, nginx, Firebase Cloud Messaging, WCAG 2.2,
  ISO 9241-11, Ley 1581 de 2012).
- **S4.** La salida vive en `docs/entrega/`; el original de `C:\Users\carli\Downloads` no se toca.
- **S5.** La limpieza de S3 cubre **todo** el documento, no sólo las secciones nuevas.

## Tasks

| ID | Specs | Ruta | Commit |
| --- | --- | --- | --- |
| T1 | S2 | inline — base documental del anteproyecto y glosario de equivalencias | — |
| T2 | S1, S2, S3 | inline — secciones faltantes: 4 Alcance, 5 Metodología, 6 Marcos de referencia | — |
| T3 | S1, S2 | inline — cierre: trabajos futuros, anexos A–D, índice, listas de figuras y tablas | — |
| T4 | S3, S5 | inline — reescritura del cuerpo existente a español neutro y correcciones de numeración | — |
| T5 | S1, S4 | inline — generación del `.docx` en `docs/entrega/` y verificación estructural | — |
| T6 | S1, S2 | casos de uso (dos figuras + fichas) y tabla de las 30 historias con actor | — |
| T7 | S1, S2, S3 | ampliar prosa: Introducción, 2 Justificación, 1 Planteamiento, 6.4 Estado del arte, 6.5 Comparación | — |
| T8 | S2 | Socialización y divulgación (espera dato del humano) · anexo de instrumentos de evaluación | — |

## Log

- **L1.** (pedido original, literal) «ademas tengo 2 archivos en la carpeta de descargas del
  computador que son del contexto, el pfd es el ejemplo a seguir, el word es modificaciones segun
  nuestro contexto pero esta imcompleto, ayudame a reforzarlo, es un documento universitario por
  ende debe evitar usar jerga diferente al español neutro, nada te terminologia de nicho,
  "C:\Users\carli\Downloads"»
- **L2.** (decisión del humano) salida en `docs/entrega/`, dentro del repo; el original de
  Descargas no se modifica.
- **L3.** (decisión del humano) la limpieza de lenguaje cubre todo el documento.
- **L4.** (evidencia) el `docx` tiene 361 párrafos, 10 tablas, 29 imágenes y estilos propios
  (`Heading1`–`Heading3`, `FirstParagraph`, `BodyText`, `Compact`, `Figure`, `FigureCaption`).
  No tiene campo de índice ni listas de figuras o tablas.
- **L5.** (evidencia) huecos estructurales frente al ejemplo: faltan 4 Alcance, 5 Metodología y
  6 Marcos de referencia completos (el documento salta de «3. Objetivos» a «Capítulo 1»), falta
  Trabajos futuros como sección propia, los anexos A–D se anuncian sin desarrollar, el texto cita
  «Figura 27» cuando la galería termina en la 26, hay una «Figura 12b» fuera de la numeración
  corrida y la Tabla 4 encabeza con «Suerte» en lugar de «Suite».
- **L6.** (evidencia) conteo de repositorio al 16-dic-2026: 578 confirmaciones totales, 30
  historias en `docs/backlog.md`, 57 documentos en `odd/tasks/`, 16 reglas de proyecto en
  `.agents/skills/project/`.

- **L7.** (evidencia) T4: `reescribir.py` reescribió 63 párrafos y 8 tablas a español neutro;
  la única jerga que queda vive en el ABSTRACT en inglés. El conjunto de cifras cambió sólo en
  4 bloques, todos intencionales (17 y 22 unifican «más de 850» en 910; 198 quita el número de
  ejecución interno; 222 sube la figura de tipos de 27 a 28).
- **L8.** (evidencia) T5: `armar.py` generó `docs/entrega/documento-final-entrega.docx`:
  375 párrafos, 12 tablas, 29 imágenes, 28 figuras y 12 tablas correlativas, 0 referencias
  fuera de rango, 43 campos (3 de índice y 40 de numeración). `verificar.py` es la comprobación.
- **L9.** (incidente) el subagente `gentle-ai-worker` falló con `403: This API key does not have
  access to the requested model`; no se reintentó igual y T4 se hizo inline con transformación
  determinista.
- **L10.** (decisión) la numeración de figuras y tablas se resolvió con campos `SEQ` de Word,
  de modo que el índice y las dos listas se regeneran al actualizar campos; el estudiante debe
  pulsar Ctrl+E en Word.
- **L11.** (decisión) se conservó el nombre propio de productos y normas y se tradujo toda la
  jerga de oficio; los criterios internos SN-9 y RG-6 del anexo E se conservaron porque el
  texto los explica.

- **L12.** (evidencia) Comparación con `Proyecto2026-doc.pdf`: el ejemplo tiene 24.312 palabras, 36
  figuras y 9 tablas; el documento reforzado tiene 17.397, 28 figuras y 12 tablas. Estructura
  completa en ambos; el ejemplo es más profundo en Justificación (887 vs 251), Introducción (524 vs
  363), Planteamiento (873 vs 588), marcos (3.635 vs 2.116) y capítulos 1 y 2. Ausentes en el nuestro:
  casos de uso, maquetas/diseño de interfaz, diagramas C4, instrumentos de evaluación con usuarios,
  socialización y divulgación y radicación de derechos de autor.
- **L13.** (decisión del humano) se agregan T6 y T7; T8 queda a la espera del dato del evento de
  divulgación. No se agregan instrumentos de evaluación con usuarios ni derechos de autor.
- **L14.** (hallazgo) el §1.4 del capítulo 1 («Alcance y límites declarados») duplica el nuevo §4
  Alcance; se reescribe como «1.4 Decisiones de alcance registradas durante el desarrollo» y se
  remite al §4.

- **L15.** (evidencia) T6 ensamblado: §1.2.1 (tabla de las 30 historias con actor y sprint, tomada
  de `docs/backlog.md`) y §1.5 (dos figuras de casos de uso y ocho fichas con precondición, flujo,
  alternos y postcondición). Las figuras nuevas quedan como Figura 1 y 2 y las 28 anteriores corren
  +2; las dos figuras nuevas son PNG generados con `diagramas.py`.
- **L16.** (hallazgo y corrección) el §1.3 decía «Sprint 3 (HU-023 a HU-030)» contra el registro de
  requisitos, que pone HU-029 y HU-030 en el Sprint 2; se corrigió para coincidir con `docs/backlog.md`.
  HU-023 (Botón Llamar) pasó de la ficha 4 a la ficha 3.
- **L17.** (evidencia) T7 ensamblado: reemplazadas cinco secciones (Introducción 647, Planteamiento
  897, Justificación 886, 6.4 Estado del arte 1.477, 6.5 Estado de comparación 798 palabras). Los
  títulos coinciden con los encabezados existentes y el reemplazo se hace por sección, no por bloque.
- **L18.** (evidencia) documento final: 21.976 palabras (el ejemplo, 24.312), 30 figuras, 13 tablas,
  31 imágenes, 459 párrafos; rótulos correlativos, 0 referencias fuera de rango, 46 campos (3 de
  índice y 43 de numeración). Jerga residual sólo en el abstract en inglés, como estaba previsto.

- **L19.** (decisión del humano) el entregable es el **documento del proyecto** para presentar antes
  de sustentar, sin guía del programa: la única referencia es el ejemplo del profesor. Se renombra
  la portada («Documento del proyecto para optar al título de tecnólogo en desarrollo de software») y
  la primera frase de la introducción; «opción de grado» y el Acuerdo 011 se conservan.
- **L20.** (evidencia) se agrega el apartado **3.7 Cumplimiento de los objetivos**: tabla con el
  objetivo general y los cuatro específicos del anteproyecto, el apartado que lo responde y la
  evidencia. Total: 14 tablas, 30 figuras, 464 párrafos.
- **L21.** (defecto corregido) los párrafos dentro de celdas de tabla se creaban como objetos
  transitorios de lxml y `id()` dejaba de ser estable: la tabla de objetivos salió con números de
  tabla viejos (6 y 7 en lugar de 3 y 4). Se corrigió guardando las referencias en `NEW_REFS`.
- **L22.** (observación para el humano) el paso a español neutro dejó los objetivos específicos 2 y 3
  con «servidor» donde el anteproyecto aprobado dice «backend». Si el jurado compara literalmente,
  se revierte esa palabra en esos dos objetivos.

- **L23.** (dato del humano) la divulgación no es un evento externo: es la sustentación en la
  universidad, con fecha aún sin asignar. Se escribe el apartado **3.8 Socialización y divulgación**
  sin inventar ponencias ni publicaciones: declara que la instancia prevista es la sustentación ante
  los jurados del programa, y que la divulgación verificable se apoya en el sistema publicado y en
  el repositorio. 468 párrafos, 14 tablas, 30 figuras.
- **L24.** (corrección de forma) se quitaron las comillas invertidas de markdown que habían quedado
  alrededor del nombre del archivo de variables de entorno en el anexo C, y de la dirección del
  sistema en el apartado 3.8: no son caracteres válidos en la prosa del documento.
