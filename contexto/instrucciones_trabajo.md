# Instrucciones de trabajo — Anteproyecto de grado (adultos mayores)

> Documento de referencia del estado actual del trabajo en esta carpeta.
> Última actualización: refleja la ampliación a 30 HU y la actualización del docx
> al proyecto desarrollado y aceptado (Expo, HU-01 a HU-30).

## 1. Contexto de los archivos de entrada

| Archivo | Papel en el trabajo |
|---|---|
| `documento_ideal.md` | **Modelo de estructura** (versión semi-aprobada). Contenido de OTRO proyecto (app Saber 11); solo se usa su esqueleto de secciones. |
| `pre_aprobada.md` | **NO es parte de este proyecto.** Describe un sistema web de gestión académica universitaria (Angular/NestJS). Descartado tras consulta al usuario. |
| `situacion_actual.md` | **Contenido base real.** Proyecto: plataforma web y app móvil de acompañamiento no presencial para personas adultas mayores. Es la fuente de todo el contenido. |
| `docs/historias-de-usuario.md` | **Fuente de verdad del backlog** (en el proyecto, fuera de `contexto/`): 30 historias HU-01 a HU-30. Toda referencia a HU del docx sale de ahí. |

**Decisión del usuario (confirmada por pregunta directa):** el proyecto real es el de
acompañamiento de personas adultas mayores.

**Ubicación:** los scripts y fuentes viven en `C:/Plataforma de Acompañamiento/contexto/`
(dentro del repositorio). No se editan en OneDrive.

## 2. Reglas acordadas para el contenido

1. **Estructura semi-aprobada** (de `documento_ideal.md`):
   1. Definición del problema · 2. Justificación · 3. Objetivos · 4. Alcance y delimitación ·
   5. Metodología · 6. Condición de entrega · 7. Marco de trabajo (teórico / antecedentes /
   conceptual / tecnológico) · 8. Cronograma · 9. Recursos y presupuesto · 10. Referencias.
2. **Español neutro**: sin jergas ni terminología de nicho. Sustituciones aplicadas:
   - "rebanadas verticales" → "módulos completos"
   - "stack" → "conjunto de tecnologías"
   - "VPS" → "servidor privado virtual"
   - "teselas" → "mapas base de OpenStreetMap"
   - Todo término técnico se define en su primera aparición.
3. **Cero invención de enlaces o fuentes**: solo las 29 referencias ya presentes en
   `situacion_actual.md`. Todo el contenido debe ser verídico y rastreable.
4. **Coherencia con el desarrollo aceptado** (decisión del 15-11): el docx refleja el
   stack real (React Native con Expo, React+Vite web, Node.js/Express, MongoDB con
   Prisma, Leaflet) y la numeración real de historias (HU-01 a HU-30, ocho módulos).
   Cuando cambie `docs/historias-de-usuario.md`, actualizar `generar_docx.py` en la
   misma edición y regenerar.
5. **Formato IEEE**: citas y referencias numeradas `[n]` con sangría francesa,
   tipografía Times New Roman 12, interlineado 1,5, portada, índices y numeración de
   páginas.

## 3. Correcciones aplicadas sobre `situacion_actual.md`

| Inconsistencia detectada | Corrección |
|---|---|
| Gasto efectivo de 11.776.000 al restar computadores, pero también restaba el dispositivo de pruebas | **12.476.000** (solo se restan los 7.500.000 de computadores) |
| Tabla de fases (1-3, 4-6, 7-13) contradecía al cronograma (1-2, 3-5, 6-13) | Semanas alineadas: Fase 1: 1-2, Fase 2: 3-5, Fase 3: 6-13 |
| Contingencia 386.000 sin origen claro | Se aclara: 2 % de 19.290.000, redondeado |
| Frase "el documento continúa con once secciones" no coincidía con la estructura | Eliminada; índices reflejan la estructura real |
| Stack React + Capacitor / "código de seis dígitos" no coincidían con lo construido | React Native con Expo en marco tecnológico; vinculación por QR con identificador derivado y token de emparejamiento con vigencia y uso único |
| Módulos y rangos de HU (HU-001 a HU-011, etc.) no coincidían con el backlog real | Ocho módulos con la numeración real HU-01 a HU-30; sprints 1-3 reasignados (HU-01 a HU-10, HU-11 a HU-22, HU-23 a HU-30) |
| Referencia [8] citaba "HU-001 a HU-030" | Actualizada al documento de historias del repositorio; referencia [28] cambiada de Capacitor a Expo |
| Sin reflejo del avance ya construido | Párrafo de avance verificado en 5.4 (HU-03 a HU-07, HU-14 a HU-17, HU-19, HU-20, HU-27 a HU-29 implementadas; esquema de HU-01 versionado) |
| El docx excluía el rol administrador, pero el equipo ya lo aceptó | 4.3 y 4.7 ya no lo listan como fuera de alcance; el administrador queda dentro (vista global) |
| Sin separación clara entre hecho, por venir y futuro | 4.3 renombrada a «Fuera del alcance de esta versión y trabajo futuro» (cada ítem declara su razón y queda como candidato para escalar); 5.4 agrega el listado del trabajo por venir en orden de dependencia |
| Términos de nicho («backlog», «API») fuera de su definición | «lista de requerimientos» y «interfaz de programación central» en todo el documento; «product backlog» solo dentro de la definición de Scrum en 5.2 y 7.3 |

Verificación aritmética del presupuesto:
10.800.000 + 8.200.000 + 290.000 + 686.000 = **19.976.000** ✔

## 4. Entregables generados

- `anteproyecto_adultos_mayores.docx` — documento final (~196 KB, portada, índices, 10 secciones, 2 figuras, 8 tablas, 29 referencias).
- `generar_figuras.py` — genera `fig1_flujo.png` (flujo de la solución) y `fig2_cronograma.png` (Gantt).
- `generar_docx.py` — regenera el .docx completo; editar contenido aquí si cambia el texto.

**Para regenerar todo:**
```
python generar_figuras.py
python generar_docx.py
```

## 5. Pendientes de revisión humana (antes de entregar)

- [ ] Confirmar nombres de autores y asesores (tomados de `situacion_actual.md`).
- [ ] Verificar la fecha de la referencia [1] de la OMS (citaba "1 oct. 2025").
- [ ] Confirmar los valores de la hora de trabajo con la escala salarial vigente de la
      Facultad (el documento ya advierte que son supuestos).
- [ ] Confirmar la vigencia del Acuerdo 011 de 2018 (hitos del cronograma).
- [ ] Revisar que los rangos de HU de las Tablas 1 a 3 sigan coincidiendo con
      `docs/historias-de-usuario.md` si ese documento vuelve a cambiar.

## 6. Si piden cambios futuros

- Cambio de texto/estructura → editar `generar_docx.py` y regenerar.
- Cambio de figuras → editar `generar_figuras.py` y regenerar.
- Cambio de un requisito del proyecto → actualizar este archivo primero, luego los scripts,
  y re-verificar la aritmética del presupuesto si toca dinero.
