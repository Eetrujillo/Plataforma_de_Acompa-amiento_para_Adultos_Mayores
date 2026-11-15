# Anteproyecto IEEE — Actualización al proyecto real y ampliación de HU

Trabajo autorizado: dar formato IEEE al anteproyecto (docx), actualizarlo para que refleje
lo desarrollado y aceptado por el equipo, y ampliar las historias de usuario de 22 a ~30
para cubrir el alcance que el título del anteproyecto promete.

## Specs

S1 (verbatim del usuario): «el docx es el que debo entregar como anteproyecto siguiendo normas IEEE, ayudame a darle formato»
S2 (verbatim): «este documento se supone que es el que se debe seguir para la creacion del proyecto actual, actualizalo para que coincida con lo ya desarrollado»
S3 (verbatim): «lo que tenemos esta aceptado por el equipo por ende debe reflejarse en el docx»
S4 (verbatim): «comprueba el contenido final y ayudame a apmliar las HU que teniamos»
S5 (decisión del usuario): mantener el título actual (rutinas, recordatorios, alertas SOS, ubicación consentida) y ampliar las HU para cubrir ese alcance.
S6 (decisión del usuario): normas IEEE = estilo de citas + estructura académica formal.
S7 (decisión del usuario): los scripts generadores y fuentes se traen al proyecto; se trabaja en `contexto/` y no en OneDrive.

## Tasks

T1 [S7] Traer scripts y fuentes a `contexto/` y verificar que el pipeline regenera el docx base — commit: docs
T2 [S4, S5] Ampliar `docs/historias-de-usuario.md` de 22 a 30 HU — HECHO, commit `8cbfcb0` (también actualizó referencias de `docs/plan-de-slices.md` y agregó slices S13–S17)
T3 [S2, S3] Actualizar `generar_docx.py`: marco tecnológico real (Expo/React Native), módulos reales, tablas 1–3 con HU ampliadas, referencia [8] al documento de HU actualizado — commit: docs
T4 [S1, S6] Aplicar formato IEEE (citas, portada, índices, numeración, tipografía) — commit: docs
T5 [S4] Regenerar figuras y docx; verificar: conteo de HU, coherencia texto/tablas, aritmética del presupuesto, referencias intactas — commit: docs
T6 [S1–S7] Actualizar `instrucciones_trabajo.md`; commits por unidad en `dev-kevin` — commit: docs

## Log

L1 (verbatim del usuario): «bien, acabo de agregarle la carpeta de contexto, tiene un .docx y un .md, el docx es el que debo entregar como anteproyecto siguiendo normas IEEE, ayudame a darle formato, ademas este documento se supone que es el que se debe seguir para la creacion del proyecto actual, actualizalo para que coincida con lo ya desarrollado, lo que tenemos esta aceptado por el equipo por ende debe reflejarse en el docx, comprueba el contenido final y ayudame a apmliar las HU que teniamos»
L2: Decisiones por pregunta directa: mantener título y ampliar HU; IEEE citas + estructura; traer scripts al proyecto.
