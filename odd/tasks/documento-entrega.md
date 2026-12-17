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
