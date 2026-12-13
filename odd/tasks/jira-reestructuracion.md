# Reestructuración del backlog de Jira sobre la numeración local

Objetivo: analizar completamente el backlog de Jira (34 HU, 16 TEC, 5 épicas) frente a
las 30 HU locales, con fundamentación en `pre_aprobada.md` y `situacion_actual.md`, y
producir la propuesta de reestructuración antes de tocar Jira.

## Specs

S1 (verbatim del usuario): «espera reescribir el Jira con las HU que terminaramos de aprobar, en Jira hay muchas que realmente no vamos a hacer o estan plantedas a futuro, hay HU por comprobar debido a que fueron generadas con IA de modelos viejos o pocos capacitados sin contexto correcto, quiero un analisis completo para la reestructuración»
S2 (verbatim): «recuerda que el modelo final que vamos a terminar generando o redactando debe ir basado y fundamentado en los archivos pre_aprobada.md y sitaucion_actual.md que estan dentro de la ruta C:\Users\carli\OneDrive\Escritorio\contexto»
S3 (decisión): roles — «dejemos los roles locales pero si es necesario generamos más roles, estrictamente si es necesario, contrario a eso repartamos las responabilidades y privilegios en los roles actuales»
S4 (decisión): ubicación periódica HU-031 a HU-034 → epic de trabajo futuro.
S5 (decisión): numeración — «Local manda»: HU-01 a HU-30 local es canónica; Jira se renumera.
S6 (contexto): las HU de Jira fueron generadas con IA sin contexto correcto y requieren verificación contra las fuentes.

## Tasks

T1 [S2] Copiar `pre_aprobada.md` al proyecto y verificar fuentes — commit: docs
T2 [S1, S2] Extraer el modelo aprobado de las fuentes — HECHO (explorador mwi7japt-1-4k9a): pre_aprobada.md es de OTRO proyecto (solo aporta formato de requisitos); situacion_actual.md fundamenta el modelo Jira (adulto sin credenciales, admin fuera de alcance, actividades genéricas sin módulos separados, ubicación solo al pedir ayuda)
T3 [S1, S6] Cruce completo por ítem — HECHO: veredictos en docs/propuesta-reestructuracion-jira.md §4
T4 [S3, S4, S5] Propuesta — HECHO: secuencia canónica de 38 HU (§5), reparto de roles (§3), epic futuro de ubicación (§4.3), decisiones pendientes (§6), efecto sobre el docx (§7)
T5 [S1, S5] Aplicar reestructuración — HECHO: Jira actualizado por API (37 renombres canónicos, épicas asignadas, epic futuro creado renombrando SCRUM-8, HU-35 = SCRUM-60 creada, HU-21/HU-22 reescritas, 13 referencias TEC al nuevo mapa, subtarea vacía marcada DESCARTADA — el borrado devolvió 403 sin permiso); local reescrita por worker (docs/historias-de-usuario.md, 38 HU; generar_docx.py; docx regenerado). Commits: 8d48d65 (propuesta), af39397 (aplicación). Residuo corregido por el padre: entidades del modelo viejo en §2 y §7.4 del docx.

## Log

L1 (verbatim del usuario): «tengo un Jira con algunas HU, compara las locales con las de este enlace https://unimayor-team-qv3i018t.atlassian.net/jira/software/projects/SCRUM/boards/1/backlog?atlOrigin=... y miremos cuales estan bien, cuales redactar de nuevo y cuales descartar»
L2: Respuestas del usuario a las 4 preguntas: modelo final fundamentado en pre_aprobada.md y situacion_actual.md con análisis completo antes de reescribir; roles locales con reparto de responsabilidades; ubicación periódica como epic futuro; numeración local canónica.
L4 (verbatim del usuario): «adelante». Ejecutado el plan §8 completo; verificación verde: 0 residuos de numeración vieja, 38 HU coherentes, 29 referencias citadas, presupuesto intacto. Pendiente para el equipo: 6 decisiones de §6 de la propuesta (PIN, cuántos adultos por familiar, repetición, historial tras desvinculación, 10 min del recordatorio, umbral de 30 min); docs/plan-de-slices.md quedó con la numeración de 30 HU (el usuario pidió ignorar los slices por ahora); el push de dev-kevin sigue siendo decisión del usuario.
