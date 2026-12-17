# Informe T4/T5 — documento de entrega

Salida: `docs/entrega/documento-final-entrega.docx` (el original de `C:\Users\carli\Downloads` no se tocó).

## T4 — reescritura a español neutro

- 63 párrafos y 8 tablas reescritos por `reescribir.py` (glosario en `glosario.md`).
- Verificación de cifras: el conjunto de números sólo cambió en 4 bloques, todos intencionales
  (17 y 22: se unificó «más de 850» con la cifra real **910**; 198: se quitó el número de
  ejecución interno; 222: la figura de verificación de tipos pasó de 27 a 28).
- Jerga residual: **sólo dentro del ABSTRACT en inglés** (backend, Vertical Slicing, replica set,
  token, realtime, Product Backlog), donde esos términos son el vocabulario académico correcto.
  El cuerpo en español no conserva ninguno.

## T5 — ensamblado

`armar.py` produce el documento final en un solo paso reproducible:

| Pieza | Resultado |
| --- | --- |
| Secciones nuevas | 4 Alcance · 5 Metodología · 6 Marcos de referencia (6.1 teórico, 6.2 conceptual, 6.3 tecnológico, 6.4 estado del arte, 6.5 estado de comparación) |
| Cierre | TRABAJOS FUTUROS · ANEXO A (rutas) · ANEXO B (corridas) · ANEXO C (despliegue) · ANEXO D (capturas) |
| Índice y listas | Tabla de contenido, lista de figuras y lista de tablas como campos de Word |
| Figuras | 28, correlativas; desaparece «Figura 12b» (pasa a 13) y la de tipos pasa a 28 |
| Tablas | 12, correlativas; entran la comparación (1), la de requisitos no funcionales (2) y el inventario de rutas (10); las 9 previas corren a 3–9 y 11–12 |
| Referencias cruzadas | 0 fuera de rango; el texto cita los números nuevos |
| Imágenes | 29, todas conservadas |
| Estilos | idénticos a los del original; negritas de lista conservadas |

`verificar.py` es la comprobación: parrafos 375, tablas 12, imágenes 29, rótulos correlativos,
referencias dentro de rango, 43 campos (3 TOC + 40 SEQ).

## Pendiente del lado humano

1. Abrir el documento en Word y **actualizar los campos** (Ctrl+E o F9): se generan la tabla de
   contenido, la lista de figuras y la lista de tablas con sus páginas.
2. Datos de la portada y del asesor: quedaron como estaban.
3. El nombre de la figura 27/28 y los criterios internos «SN-9» y «RG-6» del anexo E se
   conservaron porque el texto los explica.
