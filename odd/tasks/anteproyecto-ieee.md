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

T1 [S7] Traer scripts y fuentes a `contexto/` — HECHO, pipeline verificado
T2 [S4, S5] Ampliar `docs/historias-de-usuario.md` de 22 a 30 HU — HECHO, commit `8cbfcb0` (también actualizó referencias de `docs/plan-de-slices.md` y agregó slices S13–S17)
T3 [S2, S3] Actualizar `generar_docx.py` — HECHO (Expo, ocho módulos, sprints reasignados, ref [8]/[28], párrafo de avance), commit `7b34e2c`
T4 [S1, S6] Formato IEEE — HECHO: Times New Roman 12, interlineado 1,5, citas [n], 29 referencias con sangría francesa, todas citadas
T5 [S4] Regeneración y verificación — HECHO: sin residuos (Capacitor/HU-001/Ionic), presupuesto cierra 19.976.000, aritmética de módulos 3+7+8+4+2+1+1+4=30
T6 [S1–S7] Instrucciones actualizadas y commits por unidad — HECHO: `8cbfcb0`, `7b34e2c`
T7 [L4] Separar hecho / por venir / trabajo futuro y neutralizar términos — HECHO, commit `d2956e0` (4.3 renombrada, rol administrador dentro del alcance, trabajo por venir en 5.4, «backlog»/«API» reemplazados)

## Log

L1 (verbatim del usuario): «bien, acabo de agregarle la carpeta de contexto, tiene un .docx y un .md, el docx es el que debo entregar como anteproyecto siguiendo normas IEEE, ayudame a darle formato, ademas este documento se supone que es el que se debe seguir para la creacion del proyecto actual, actualizalo para que coincida con lo ya desarrollado, lo que tenemos esta aceptado por el equipo por ende debe reflejarse en el docx, comprueba el contenido final y ayudame a apmliar las HU que teniamos»
L2: Decisiones por pregunta directa: mantener título y ampliar HU; IEEE citas + estructura; traer scripts al proyecto.
L3: Cierre: verificación automática del docx regenerado sin residuos del stack viejo; 29 referencias todas citadas; módulos suman 30 HU; presupuesto intacto. Riesgo: none (solo documentación y script generador, verificado ejecutándolo dos veces). Nota: la rama acumula ~6.800 líneas vs `main`; la estrategia de PRs encadenados ya está en `docs/plan-de-slices.md`.
L4 (verbatim del usuario): «necesito que el documento refleje lo ya hecho y lo que esta por venir, obviamente no todo se va a hacer, deben quedar cosas para implementar a futuro y escalar despues, recuerda usar español neutro, nada de jergas locales o de nicho, que sea claro y consiso, ignora lo de los slices de PRs de momento, centremonos por completo en que el documento quede completo y correcto para sobre el desarrollar el resto de la aplicacion». Resultado: commit `d2956e0`; verificación automática verde (0 «backlog» fuera de definición, 29 refs, presupuesto intacto, sin exclusiones de rol administrador).
