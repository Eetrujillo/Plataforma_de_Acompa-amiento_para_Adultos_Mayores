# -*- coding: utf-8 -*-
"""
Genera el documento .docx del anteproyecto de grado:
Plataforma web y aplicación móvil de acompañamiento no presencial
para personas adultas mayores.

Estructura tomada de documento_ideal.md (estructura semi-aprobada).
Contenido base: situacion_actual.md, corregido y en español neutro.
"""
from docx import Document
import re
from docx.shared import Pt, Cm, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.section import WD_SECTION

FUENTE = "Times New Roman"
NEGRO = RGBColor(0, 0, 0)

# Estilo IEEE: las referencias se numeran en orden de primera citación.
# Secuencia observada en el cuerpo del documento; el mapa traduce cada número antiguo.
ORDEN_CITACION = [1, 2, 3, 4, 5, 6, 9, 7, 8, 14, 18, 19, 21, 17, 10, 11, 12,
                  13, 15, 16, 20, 22, 23, 24, 25, 26, 27, 28, 29]
MAPA_CITAS = {viejo: nuevo for nuevo, viejo in enumerate(ORDEN_CITACION, start=1)}

def citas(texto):
    """Reemplaza [n] por el número canónico según el orden de primera citación."""
    return re.sub(r"\[(\d+)\]", lambda m: f"[{MAPA_CITAS.get(int(m.group(1)), int(m.group(1)))}]", texto)

doc = Document()

# ---------- configuración general ----------
seccion = doc.sections[0]
seccion.page_width = Inches(8.5)
seccion.page_height = Inches(11)
seccion.left_margin = Cm(3)
seccion.right_margin = Cm(2.5)
seccion.top_margin = Cm(2.5)
seccion.bottom_margin = Cm(2.5)

normal = doc.styles["Normal"]
normal.font.name = FUENTE
normal.font.size = Pt(12)
normal.font.color.rgb = NEGRO

for estilo, tam in (("Heading 1", 14), ("Heading 2", 12), ("Heading 3", 12)):
    st = doc.styles[estilo]
    st.font.name = FUENTE
    st.font.size = Pt(tam)
    st.font.bold = True
    st.font.color.rgb = NEGRO

# ---------- helpers ----------

def p(texto, justificado=True, sangria=True, negrita_inicial=None):
    texto = citas(texto)
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY if justificado else WD_ALIGN_PARAGRAPH.LEFT
    par.paragraph_format.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE
    par.paragraph_format.space_after = Pt(6)
    if sangria:
        par.paragraph_format.first_line_indent = Cm(1.25)
    if negrita_inicial:
        r = par.add_run(negrita_inicial)
        r.bold = True
    par.add_run(texto)
    return par

def vinieta(texto, negrita_inicial=None):
    texto = citas(texto)
    par = doc.add_paragraph(style="List Bullet")
    par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    par.paragraph_format.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE
    par.paragraph_format.space_after = Pt(4)
    if negrita_inicial:
        r = par.add_run(negrita_inicial)
        r.bold = True
    par.add_run(texto)
    return par

def h1(texto):
    return doc.add_heading(texto, level=1)

def h2(texto):
    return doc.add_heading(texto, level=2)

def salto():
    doc.add_page_break()

def centrado(texto, tam=12, negrita=False, espacio=6):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.paragraph_format.space_after = Pt(espacio)
    r = par.add_run(texto)
    r.font.size = Pt(tam)
    r.bold = negrita
    return par

def tabla(datos, anchos=None, tam_fuente=10):
    t = doc.add_table(rows=len(datos), cols=len(datos[0]))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, fila in enumerate(datos):
        for j, celda in enumerate(fila):
            c = t.cell(i, j)
            c.text = ""
            par = c.paragraphs[0]
            r = par.add_run(citas(str(celda)))
            r.font.name = FUENTE
            r.font.size = Pt(tam_fuente)
            if i == 0:
                r.bold = True
                par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if anchos:
        for j, ancho in enumerate(anchos):
            for i in range(len(datos)):
                t.cell(i, j).width = Cm(ancho)
    return t

def fuente_tabla(texto):
    texto = citas(texto)
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = par.add_run(texto)
    r.font.size = Pt(10)
    r.italic = True

def leyenda(texto, arriba=True):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = par.add_run(texto)
    r.font.size = Pt(10)
    r.bold = arriba
    if not arriba:
        r.italic = True

def figura(ruta, ancho_cm=15):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.add_run().add_picture(ruta, width=Cm(ancho_cm))

# ---------- número de página en el pie ----------
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

pie = seccion.footer.paragraphs[0]
pie.alignment = WD_ALIGN_PARAGRAPH.CENTER
run_pie = pie.add_run()
fld1 = OxmlElement("w:fldChar"); fld1.set(qn("w:fldCharType"), "begin")
instr = OxmlElement("w:instrText"); instr.set(qn("xml:space"), "preserve"); instr.text = "PAGE"
fld2 = OxmlElement("w:fldChar"); fld2.set(qn("w:fldCharType"), "end")
run_pie._r.append(fld1); run_pie._r.append(instr); run_pie._r.append(fld2)
run_pie.font.size = Pt(10)

# ==========================================================
# PORTADA
# ==========================================================
centrado("", 12)
centrado("PLATAFORMA WEB Y APLICACIÓN MÓVIL DE ACOMPAÑAMIENTO NO PRESENCIAL "
         "PARA PERSONAS ADULTAS MAYORES CON RUTINAS, ALERTAS SOS Y UBICACIÓN "
         "CONSENTIDA", 14, negrita=True, espacio=30)
centrado("Documento de Trabajo de Grado", 12, espacio=40)
centrado("", 12)
centrado("Eduardo Esteban Trujillo Pizo", 12, espacio=4)
centrado("Jesus Aldayr Ramirez Erazo", 12, espacio=4)
centrado("Kevin Giancarlo Cobo Narvaez", 12, espacio=30)
centrado("Institución Universitaria Colegio Mayor del Cauca", 12, espacio=4)
centrado("Facultad de Ingeniería", 12, espacio=4)
centrado("Tecnología en Desarrollo de Software", 12, espacio=4)
centrado("Popayán, Cauca", 12, espacio=4)
centrado("2026", 12)
salto()

# ==========================================================
# PÁGINA DE APROBACIÓN
# ==========================================================
centrado("PLATAFORMA WEB Y APLICACIÓN MÓVIL DE ACOMPAÑAMIENTO NO PRESENCIAL "
         "PARA PERSONAS ADULTAS MAYORES CON RUTINAS, ALERTAS SOS Y UBICACIÓN "
         "CONSENTIDA", 14, negrita=True, espacio=30)
centrado("Anteproyecto de grado para optar al título en tecnólogo en "
         "desarrollo de software.", 12, espacio=40)
centrado("", 12)
centrado("Asesor", 12, espacio=4)
centrado("VICTOR HUGO PINTO RODRIGUEZ", 12, negrita=True, espacio=16)
centrado("Asesor", 12, espacio=4)
centrado("ERVIN HERNÁN ANDRADE HOYOS", 12, negrita=True, espacio=30)
centrado("Institución Universitaria Colegio Mayor del Cauca", 12, espacio=4)
centrado("Facultad de Ingeniería", 12, espacio=4)
centrado("Tecnología en Desarrollo de Software", 12, espacio=4)
centrado("Popayán, Cauca", 12, espacio=4)
centrado("2026", 12)
salto()

# ==========================================================
# CONTENIDO E ÍNDICES
# ==========================================================
h1("CONTENIDO")
for linea in (
    "1. DEFINICIÓN DEL PROBLEMA",
    "2. JUSTIFICACIÓN",
    "3. OBJETIVOS",
    "3.1 Objetivo general",
    "3.2 Objetivos específicos",
    "4. ALCANCE Y DELIMITACIÓN",
    "4.1 Delimitación espacial, temporal y funcional",
    "4.2 Módulos que incluye la solución",
    "4.3 Fuera del alcance de esta versión y trabajo futuro",
    "4.4 Ética y protección de datos",
    "4.5 Lo que el proyecto no promete",
    "4.6 Flujo de la solución",
    "4.7 Limitaciones del alcance",
    "5. METODOLOGÍA",
    "5.1 Tipo de investigación y etapas",
    "5.2 Método de desarrollo: Scrum",
    "5.3 Técnicas de recolección de información",
    "5.4 Fases, sprints y entregables por objetivo",
    "6. CONDICIÓN DE ENTREGA",
    "7. MARCO DE TRABAJO",
    "7.1 Marco teórico",
    "7.2 Antecedentes y estado del arte",
    "7.3 Marco conceptual",
    "7.4 Marco tecnológico",
    "8. CRONOGRAMA DE ACTIVIDADES",
    "9. RECURSOS Y PRESUPUESTO",
    "10. REFERENCIAS BIBLIOGRÁFICAS",
):
    par = doc.add_paragraph(linea)
    par.paragraph_format.space_after = Pt(2)
salto()

h1("ÍNDICE DE FIGURAS")
for linea in (
    "Figura 1. Flujo de la solución propuesta",
    "Figura 2. Cronograma de actividades del proyecto por semana",
):
    doc.add_paragraph(linea).paragraph_format.space_after = Pt(2)
h1("ÍNDICE DE TABLAS")
for linea in (
    "Tabla 1. Módulos de la solución y historias de usuario que cubre cada uno",
    "Tabla 2. Fases, objetivos específicos, historias de usuario y entregables",
    "Tabla 3. Cronograma de actividades por fase y sprint",
    "Tabla 4. Recursos humanos",
    "Tabla 5. Equipos de trabajo (hardware y software)",
    "Tabla 6. Servicios de nube y alojamiento",
    "Tabla 7. Imprevistos y materiales",
    "Tabla 8. Resumen del presupuesto",
):
    doc.add_paragraph(linea).paragraph_format.space_after = Pt(2)
par = doc.add_paragraph()
par.paragraph_format.space_before = Pt(12)
r = par.add_run("Nota: las siglas HU designan las historias de usuario del proyecto, "
                "documento interno de requisitos del proyecto.")
r.font.size = Pt(10)
r.italic = True
salto()

# ==========================================================
# 1. DEFINICIÓN DEL PROBLEMA
# ==========================================================
h1("1. DEFINICIÓN DEL PROBLEMA")
p("El envejecimiento de la población mundial avanza a un ritmo que ninguna sociedad "
  "había enfrentado antes. La Organización Mundial de la Salud estima que la población "
  "de 60 años o más pasará de 1.000 millones en 2020 a 1.400 millones en 2030 y a "
  "2.100 millones en 2050, de modo que una de cada seis personas tendrá 60 años o más "
  "al final de esta década [1]. Colombia atraviesa esa transformación con cifras "
  "propias: el Departamento Administrativo Nacional de Estadística estimó para 2021 "
  "una población de 7,1 millones de personas de 60 años o más, equivalente al 13,9 % "
  "del total nacional, y proyectó que en 2030 serán 9,7 millones, es decir, el 17,5 % "
  "de la población del país [2].")
p("El Estado colombiano reconoció ese escenario con la Política Pública Nacional de "
  "Envejecimiento y Vejez 2022–2031, adoptada mediante el Decreto 681 de 2022, cuyo "
  "propósito es garantizar condiciones para un envejecimiento saludable y una vejez "
  "digna, autónoma e independiente [3]. La política ubica a la persona mayor como "
  "sujeta de derechos y no como destinataria pasiva de asistencia [3]. Un horizonte de "
  "esa extensión exige herramientas concretas que sostengan la autonomía en la vida "
  "diaria, y no solo declaraciones de principio.")
p("En la práctica, el acompañamiento cotidiano de quien envejece recae en familiares "
  "que muchas veces trabajan, viven en otra ciudad o atienden a más de una persona a "
  "la vez. La literatura clínica describe la carga del cuidador como una fuente de "
  "estrés físico, emocional y financiero que afecta la salud de quien cuida y también "
  "la calidad del cuidado que presta [4]. En esos hogares, el seguimiento de la "
  "medicación, las citas médicas, la alimentación y la actividad física suele depender "
  "de llamadas telefónicas, mensajes y visitas ocasionales, sin un registro compartido "
  "de lo ocurrido.")
p("Los mecanismos informales sirven para comunicarse, pero no para sostener un "
  "proceso. Una llamada confirma el estado de la persona solo en ese momento y luego "
  "se pierde como evidencia; un mensaje no genera aviso cuando la actividad no se "
  "cumple; y cuando intervienen varios familiares, ninguno dispone de una versión "
  "común de la rutina ni del cumplimiento. Si esa situación continúa, la toma de "
  "medicamentos se verifica tarde o no se verifica, las citas se olvidan, los "
  "desacuerdos entre familiares se resuelven sobre la marcha y la carga de quien "
  "cuida se acumula hasta volverse insostenible [4]. Frente a una emergencia, la "
  "ausencia de un canal inmediato y de una ubicación conocida amplía el tiempo de "
  "respuesta.")
p("Las aplicaciones digitales podrían aportar esa estructura, pero las que existen "
  "no fueron pensadas para quienes más las usarían. Las revisiones sistemáticas sobre "
  "diseño para mayores de sesenta años coinciden en que la navegación simplificada, "
  "el tamaño ampliado de textos y de controles y la tolerancia al error son "
  "condiciones de aceptación y no mejoras opcionales [5], [6], [9]. Una interfaz que "
  "exige muchos pasos, textos pequeños o iconos ambiguos termina excluyendo al "
  "usuario que debía beneficiarse.")
p("A ello se suma una exigencia legal. El sistema que se propone maneja datos "
  "personales de personas mayores, entre ellos rutinas, eventos de cumplimiento, "
  "alertas y, cuando se autoriza, la ubicación. La Ley Estatutaria 1581 de 2012 "
  "somete ese tratamiento a consentimiento previo, finalidad determinada y principios "
  "de seguridad y confidencialidad [7]. Sin un diseño explícito de consentimiento, "
  "autorización por roles y minimización de datos, una herramienta de seguimiento "
  "puede vulnerar los derechos de la persona que dice proteger [7].")
p("Frente a este problema se propone una plataforma web y una aplicación móvil de "
  "acompañamiento no presencial que organicen las rutinas diarias, emitan "
  "recordatorios, registren el avance del día y permitan a la persona mayor solicitar "
  "ayuda con su ubicación, siempre con consentimiento previo y registrado [7], [8]. "
  "De lo anterior se deriva la pregunta que orienta esta propuesta: ¿cómo desarrollar "
  "una plataforma web y una aplicación móvil accesibles que integren rutinas, "
  "recordatorios, alertas de emergencia y ubicación consentida, de modo que "
  "familiares y cuidadores puedan acompañar de forma no presencial a personas adultas "
  "mayores?")
salto()

# ==========================================================
# 2. JUSTIFICACIÓN
# ==========================================================
h1("2. JUSTIFICACIÓN")
p("La justificación social del proyecto parte de un hecho demográfico documentado. "
  "La población de 60 años o más crece de forma sostenida en el mundo y en Colombia "
  "[1], [2], mientras el acompañamiento cotidiano sigue dependiendo de acuerdos "
  "familiares que no siempre pueden sostenerse. La Política Pública Nacional de "
  "Envejecimiento y Vejez 2022–2031 fijó como propósito una vejez digna, autónoma e "
  "independiente [3], y ese propósito admite herramientas concretas que ayuden a "
  "organizar la vida diaria sin decidir por la persona mayor.")
p("El impacto social se mide también en quien cuida. La carga del cuidador familiar "
  "tiene consecuencias físicas, emocionales y financieras [4], y con frecuencia recae "
  "en una sola persona que coordina lo que debería repartirse entre varias. Al hacer "
  "visible el estado de las actividades del día y al distribuir los avisos entre los "
  "familiares autorizados, la plataforma convierte un esfuerzo individual en una "
  "responsabilidad compartida y registrada [8].")
p("La justificación tecnológica se apoya en un hecho observable: las funciones que el "
  "proyecto integra están hoy dispersas entre llamadas, aplicaciones de mensajería, "
  "calendarios y libretas. Ninguna de esas herramientas conserva un historial "
  "verificable de cumplimiento ni emite un aviso cuando una actividad no se realiza. "
  "La plataforma reúne rutinas, confirmaciones, monitoreo y alertas en un mismo "
  "registro, de modo que la información deja de depender de la memoria de cada "
  "familiar [8]. La pertinencia tecnológica depende, además, de que la interfaz sea "
  "usable por quien tiene menos experiencia digital: las revisiones sistemáticas "
  "documentan que la aceptación de estas aplicaciones está condicionada por la "
  "percepción, la coordinación motora y la memoria [5], [6]. Por eso la accesibilidad "
  "no se trata como un ajuste final, sino como un requisito verificable desde el "
  "diseño.")
p("El impacto económico se entiende desde el costo de no automatizar. Cuando el "
  "seguimiento depende de llamadas y visitas, el tiempo del cuidador se consume en "
  "verificaciones que un registro compartido resolvería, y la carga financiera "
  "asociada al cuidado se suma a la de los hogares [4]. La plataforma no elimina el "
  "cuidado, pero reduce el tiempo dedicado a comprobar y repetir información. La "
  "viabilidad financiera del proyecto es favorable porque no exige infraestructura "
  "paga: las herramientas del conjunto tecnológico son de código abierto, el servidor "
  "y la base de datos se despliegan en planes gratuitos sujetos a los límites de cada "
  "proveedor, y la aplicación móvil se distribuye como paquete de instalación para "
  "Android sin costo de licencia [8].")
p("La viabilidad técnica descansa en tres condiciones concretas: el equipo ya trabaja "
  "con el mismo conjunto de tecnologías que el proyecto emplea [8]; el modelo de datos "
  "se resuelve con las entidades que las historias de usuario describen (cuenta, "
  "perfil, vinculación, actividad, ocurrencia, evento de cumplimiento, alerta y "
  "consentimiento); y la organización del desarrollo por "
  "módulos completos permite "
  "entregar cada parte del sistema terminada, sin esperar a las demás. A ello se suma "
  "una exigencia legal: el tratamiento de datos de personas mayores obliga a "
  "consentimiento previo y minimización conforme a la Ley 1581 de 2012 [7], condición "
  "que el proyecto asume desde el primer sprint.")
p("El aporte a la región se expresa en dos planos. El primero corresponde a las "
  "familias del departamento del Cauca, para quienes la solución queda disponible "
  "como herramienta sin costo de licencia. El segundo es académico: el proyecto "
  "aplica competencias del programa de Tecnología en Desarrollo de Software "
  "(levantamiento de requisitos, arquitectura, desarrollo web y móvil, interfaz de "
  "programación, base de datos, autenticación, pruebas y despliegue) sobre un "
  "problema social verificable. En síntesis, el proyecto se justifica porque responde "
  "a un problema documentado [1], [2], [3], porque su diseño atiende la evidencia "
  "sobre usabilidad en personas mayores [5], [6], porque su operación no depende de "
  "infraestructura paga y porque transforma un acompañamiento informal en un proceso "
  "registrado y coordinado [8].")
salto()

# ==========================================================
# 3. OBJETIVOS
# ==========================================================
h1("3. OBJETIVOS")
h2("3.1 Objetivo general")
p("Desarrollar una plataforma web y una aplicación móvil accesibles para el "
  "acompañamiento no presencial de personas adultas mayores en el departamento del "
  "Cauca, mediante la gestión de rutinas, recordatorios, alertas de emergencia y "
  "ubicación consentida, sobre una arquitectura hexagonal y con prácticas de "
  "integración y despliegue continuos, aplicando criterios de accesibilidad, "
  "seguridad y protección de datos [8].")
h2("3.2 Objetivos específicos")
vinieta("Gestionar los requerimientos del sistema a partir de las treinta y ocho "
        "historias de usuario del proyecto [8], agrupándolas por módulo, asignándolas "
        "a los sprints y manteniendo la trazabilidad entre requisito y entrega; este "
        "objetivo queda bajo la responsabilidad principal de un integrante, que actúa "
        "como propietario del producto.")
vinieta("Diseñar la arquitectura hexagonal de puertos y adaptadores, con modelo de "
        "datos en MongoDB y un contrato único de servicios que sostenga la aplicación "
        "móvil en React Native con Expo, la plataforma web y la interfaz de "
        "programación central; este objetivo queda bajo la responsabilidad principal "
        "de un segundo integrante, a cargo de la arquitectura y de los datos.")
vinieta("Implementar los módulos del sistema —cuentas y vinculación, rutinas con "
        "recordatorios, panel web del familiar, alertas de emergencia con ubicación "
        "consentida y funcionamiento sin conexión— con criterios de accesibilidad y "
        "de protección de datos, y automatizar la construcción, las pruebas y el "
        "despliegue mediante integración continua y contenedores; este objetivo queda "
        "bajo la responsabilidad principal del tercer integrante, que coordina el "
        "desarrollo y el despliegue.")
p("Los tres objetivos sustentan el tamaño del equipo: cada uno tiene un responsable "
  "principal que responde por su entrega, y los tres integrantes participan de las "
  "revisiones de cada incremento, de modo que tres personas cubren el ciclo completo "
  "de desarrollo —requisitos, arquitectura, implementación, verificación y "
  "despliegue— sin depender de personal adicional.")
salto()

# ==========================================================
# 4. ALCANCE Y DELIMITACIÓN
# ==========================================================
h1("4. ALCANCE Y DELIMITACIÓN")
h2("4.1 Delimitación espacial, temporal y funcional")
p("El alcance del proyecto se delimita en tres dimensiones. En lo espacial, la "
  "solución se desarrolla en Popayán, en el marco del programa de Tecnología en "
  "Desarrollo de Software, y se dirige a las familias del departamento del Cauca. En "
  "lo temporal, el trabajo ocupa las dieciséis semanas de un periodo académico, con "
  "dos informes parciales y un documento final. En lo funcional, el alcance "
  "corresponde exactamente a las treinta y ocho historias de usuario de los sprints uno a "
  "tres [8]; ninguna funcionalidad ajena a ese conjunto se considera parte de la "
  "entrega.")
h2("4.2 Módulos que incluye la solución")
p("Los treinta y ocho requerimientos se agrupan en seis módulos que siguen el recorrido de "
  "uso del sistema. La Tabla 1 indica qué historias de usuario cubre cada módulo y "
  "qué función resuelve, de modo que la relación entre el requisito y la entrega "
  "quede explícita para la revisión y la evaluación.")
leyenda("Tabla 1. Módulos de la solución y historias de usuario que cubre cada uno")
tabla([
    ("Módulo", "Historias de usuario", "Función que resuelve"),
    ("Fundaciones de datos y capa de servicios", "HU-01, HU-02, HU-15",
     "Base de datos externa, conexión segura del backend, persistencia contra ella y "
     "contrato único de servicios para web y móvil"),
    ("Identidad y vinculación", "HU-03 a HU-14",
     "Registro, confirmación de correo, sesión, recuperación de contraseña, perfil, "
     "código de vinculación, consentimiento informado y desvinculación"),
    ("Rutinas y cumplimiento", "HU-16 a HU-23",
     "Agenda del día, gestión de actividades con categorías, recordatorios locales, "
     "marcado de cumplimiento y funcionamiento sin conexión"),
    ("Panel web del familiar", "HU-24 a HU-27",
     "Estado y avance del día, historial de cumplimiento y aviso de actividad no "
     "cumplida sobre el mismo contrato de servicios"),
    ("Emergencias y ubicación al pedir ayuda", "HU-28 a HU-34",
     "Botón de ayuda con cuenta regresiva, envío con mala conexión, alertas en la web, "
     "captura puntual de ubicación, mapa y notificaciones del navegador"),
    ("Presentación y soporte", "HU-35 a HU-38",
     "Validación en dispositivo físico, página pública con botón de acceso, usuarios "
     "de demostración y contenidos definitivos"),
], anchos=[4.2, 3.6, 7.2])
fuente_tabla("Fuente: elaboración propia a partir de la lista de requerimientos del proyecto [8].")
h2("4.3 Fuera del alcance de esta versión y trabajo futuro")
p("Quedan fuera de esta versión las funcionalidades que no tienen respaldo en las "
  "historias de usuario o que no caben en el periodo académico. En cada caso la "
  "exclusión responde a una razón de viabilidad concreta y no a un olvido: quedan "
  "documentadas como trabajo futuro, de modo que una versión posterior pueda "
  "incorporarlas cuando el producto escale.")
vinieta("El acompañamiento se resuelve con rutinas, avisos y alertas; no existe una "
        "historia de usuario que describa conversación.",
        negrita_inicial="Chat o mensajería interna: ")
vinieta("Se sustituyen por notificaciones locales y del navegador en esta versión; "
        "un servicio externo de notificaciones queda como trabajo futuro, porque "
        "depende de un proveedor pago.",
        negrita_inicial="Notificaciones mediante proveedor externo: ")
vinieta("Se entrega un paquete de instalación para Android en esta versión; la "
        "versión para iOS queda como trabajo futuro, porque publicar en App Store "
        "exige una cuenta de desarrollador paga y un equipo con sistema macOS.",
        negrita_inicial="Versión para iOS: ")
vinieta("No figuran en la lista de requerimientos y exceden las dieciséis semanas; "
        "quedan documentadas como candidatas para versiones posteriores.",
        negrita_inicial="Registro diario de asistencia, zonas geográficas de "
        "vigilancia, integración con dispositivos conectados, análisis con "
        "inteligencia artificial e integración con instituciones de salud: ")
vinieta("La ubicación se comparte únicamente al pedir ayuda; el envío periódico o "
        "continuo contradice la minimización de datos de la Ley 1581 de 2012 y queda "
        "documentado como epic de trabajo futuro, junto con las tareas técnicas que "
        "lo habilitan.",
        negrita_inicial="Ubicación continua o periódica: ")
vinieta("La historia de usuario correspondiente pide consulta en pantalla y la "
        "exportación no está especificada; queda como trabajo futuro.",
        negrita_inicial="Exportación de reportes a PDF o Excel: ")
h2("4.4 Ética y protección de datos")
p("El proyecto trata datos personales de personas mayores y asume la Ley Estatutaria "
  "1581 de 2012 desde el diseño [7]. El consentimiento se registra con fecha, hora y "
  "versión del documento aceptado, y puede rechazarse sin que el sistema almacene "
  "información. La ubicación se captura únicamente cuando la persona activa el botón "
  "de ayuda y nunca de forma continua. No se recogen datos clínicos ni diagnósticos, "
  "y los resultados de las pruebas se presentan de forma agregada, sin identificar a "
  "los participantes.")
h2("4.5 Lo que el proyecto no promete")
p("Declarar los límites con precisión evita comprometer al proyecto con resultados "
  "que el sistema no puede garantizar. Estas son las promesas que el anteproyecto no "
  "asume:")
vinieta("no diagnostica, no monitorea signos vitales y no reemplaza la valoración "
        "profesional.", negrita_inicial="No es un dispositivo médico: ")
vinieta("la alerta avisa a la familia y no a los organismos de socorro.",
        negrita_inicial="No sustituye los servicios de emergencia: ")
vinieta("registra lo que ocurre y facilita el aviso oportuno.",
        negrita_inicial="No garantiza que la persona realice sus actividades: ")
vinieta("organiza información, no sustituye compañía.",
        negrita_inicial="No reemplaza la visita ni el vínculo familiar: ")
vinieta("solo la captura durante una solicitud de ayuda.",
        negrita_inicial="No vigila la ubicación de forma permanente: ")
vinieta("en esta versión.",
        negrita_inicial="No cubre iOS ni computadores de escritorio ")
h2("4.6 Flujo de la solución")
p("La Figura 1 resume el recorrido completo, desde el registro del familiar hasta la "
  "atención de una alerta. Se distinguen los dos frentes del sistema —la plataforma "
  "web del cuidador y la aplicación móvil del adulto mayor— y el punto donde se "
  "encuentran: la interfaz de programación central que autentica, aplica las reglas "
  "de negocio y guarda la información.")
figura("fig1_flujo.png", 15)
leyenda("Figura 1. Flujo de la solución propuesta")
fuente_tabla("Fuente: elaboración propia.")
h2("4.7 Limitaciones del alcance")
p("Las limitaciones se derivan del alcance definido por las treinta y ocho historias de "
  "usuario y no de una falta de previsión: lo que no está en la lista de "
  "requerimientos no se entrega en esta versión [8].")
vinieta("se entregan los módulos de los sprints uno a tres; la mensajería interna, "
        "la exportación de reportes y la versión para iOS quedan documentadas como "
        "trabajo futuro.", negrita_inicial="Alcance funcional: ")
vinieta("la ubicación se captura solo cuando la persona activa el botón de ayuda y "
        "con consentimiento previo; no hay seguimiento continuo ni zonas "
        "geográficas de vigilancia.", negrita_inicial="Geolocalización: ")
vinieta("el marcado de actividades y las alertas funcionan sin red mediante una "
        "cola local, pero la sincronización y el aviso al cuidador requieren "
        "conexión; sin red, la alerta llega cuando el dispositivo recupera señal.",
        negrita_inicial="Conectividad: ")
vinieta("son locales y del navegador; si la persona silencia el equipo o el "
        "familiar niega el permiso, el aviso no se muestra.",
        negrita_inicial="Notificaciones: ")
vinieta("no se implementa; la solicitud de ayuda es manual y con confirmación de "
        "cinco segundos, porque la evidencia disponible se basa en caídas simuladas "
        "con participantes jóvenes [14].", negrita_inicial="Detección de caídas: ")
vinieta("se cumplen los umbrales de contraste y de tamaño táctil [18], pero no se "
        "certifica conformidad total con las directrices de accesibilidad WCAG, "
        "porque no se audita con lectores de pantalla.",
        negrita_inicial="Accesibilidad: ")
vinieta("dieciséis semanas y tres integrantes son la restricción que fijó el "
        "alcance; cualquier funcionalidad adicional exige un periodo académico más.",
        negrita_inicial="Tiempo y equipo: ")
salto()

# ==========================================================
# 5. METODOLOGÍA
# ==========================================================
h1("5. METODOLOGÍA")
h2("5.1 Tipo de investigación y etapas")
p("La investigación es aplicada, con componente de desarrollo tecnológico: no busca "
  "producir teoría nueva, sino resolver un problema concreto —la coordinación de "
  "rutinas y la solicitud de ayuda de una persona adulta mayor— mediante un sistema "
  "construido, verificado y documentado. El proceso tiene cinco etapas: "
  "levantamiento de requisitos a partir de las historias de usuario [8]; diseño de "
  "la arquitectura y del modelo de datos; desarrollo iterativo; despliegue; y "
  "documentación. El diseño centrado en las personas complementa a Scrum [19]: los "
  "sprints ordenan la entrega y las actividades de diseño se apoyan en el contexto "
  "de uso documentado, sin sesiones presenciales en esta versión.")
h2("5.2 Método de desarrollo: Scrum")
p("Scrum es un marco de trabajo liviano que ayuda a las personas y a los equipos a "
  "generar valor mediante soluciones adaptativas para problemas complejos [21]. El "
  "proyecto lo adopta porque el problema se precisa mientras se construye. El marco "
  "distingue tres responsabilidades: la persona propietaria del producto maximiza su "
  "valor; el líder de proceso establece Scrum tal como está definido y elimina los "
  "obstáculos del equipo; y el equipo de desarrollo crea en cada sprint un "
  "incremento usable [21]. Los tres integrantes asumen esas tres responsabilidades, "
  "una cada uno, y el asesor actúa como interesado que valida cada incremento.")
p("Los elementos de trabajo se concretan así: la lista ordenada de requerimientos "
  "(product backlog) son las treinta y ocho historias de usuario del proyecto [8]; la "
  "selección de historias y el plan de cada iteración forman el backlog del sprint; "
  "y el incremento es el resultado usable que queda al cierre de cada ciclo [21]. "
  "Los sprints duran dos semanas y cierran con reunión de revisión y de "
  "retrospectiva.")
h2("5.3 Técnicas de recolección de información")
vinieta("construye el estado del arte y el marco normativo, y sustenta las "
        "decisiones de diseño [5], [9].", negrita_inicial="Revisión documental: ")
vinieta("las treinta y ocho historias de usuario se leen como fuente primaria de "
        "requisitos, con sus criterios de aceptación [8].",
        negrita_inicial="Análisis de la lista de requerimientos: ")
vinieta("contrasta la interfaz móvil con los umbrales de contraste y de tamaño "
        "táctil adoptados por el proyecto [8].",
        negrita_inicial="Revisión de accesibilidad: ")
h2("5.4 Fases, sprints y entregables por objetivo")
p("Las tres fases traducen los objetivos específicos en trabajo verificable y "
  "asignan a cada una las historias de usuario que la alimentan. La Tabla 2 resume "
  "esa relación, el entregable de cada fase y su ventana de semanas.")
leyenda("Tabla 2. Fases, objetivos específicos, historias de usuario y entregables")
tabla([
    ("Fase", "Objetivo específico", "Historias de usuario", "Entregable", "Semanas"),
    ("Fase 1. Requisitos",
     "Gestionar los requerimientos a partir de las HU",
     "HU-01 a HU-38",
     "Lista de requerimientos priorizada y criterios de aceptación",
     "1-2"),
    ("Fase 2. Arquitectura",
     "Diseñar la arquitectura hexagonal y el modelo de datos",
     "HU-10, HU-12, HU-17, HU-28",
     "Documento de arquitectura, modelo de datos y prototipos de interfaz",
     "3-5"),
    ("Fase 3. Desarrollo",
     "Implementar los módulos y automatizar el despliegue",
     "Sprint 1: HU-01 a HU-15 · Sprint 2: HU-16 a HU-27 · Sprint 3: HU-28 a HU-38",
     "Tres incrementos usables, uno por sprint",
     "6-13"),
], anchos=[3.0, 3.4, 4.6, 3.6, 1.6], tam_fuente=9)
fuente_tabla("Fuente: elaboración propia.")
p("Las treinta y ocho historias de usuario se ejecutan en tres sprints de desarrollo dentro "
  "de la fase 3, de modo que cada sprint cierra con un incremento usable. Las "
  "semanas de cada fase están alineadas con el cronograma detallado de la sección 8.")
p("A la fecha, el desarrollo ya cuenta con avance verificado sobre esta misma "
  "lista de historias: la identidad y el acceso (HU-03, HU-05, HU-07 y HU-08), la "
  "presentación pública con su botón de acceso (HU-36) y los usuarios de "
  "demostración (HU-37) están implementados y verificados sobre almacenamiento "
  "provisional; el esquema de datos de las fundaciones (HU-01) está definido y "
  "versionado en el repositorio. La capa de datos externa (HU-15) es el siguiente "
  "incremento y el plan de sprints ordena el resto del recorrido. El trabajo por "
  "venir dentro del periodo académico comprende, en orden de dependencia, el "
  "consentimiento informado (HU-12), la capa de datos externa (HU-15), las rutinas "
  "con recordatorios y el cumplimiento del día (HU-16 a HU-23), la validación del "
  "escaneo en dispositivo físico (HU-35), el panel web del familiar (HU-24 a "
  "HU-27), las emergencias con ubicación consentida (HU-28 a HU-34) y los "
  "contenidos definitivos (HU-38).")
salto()

# ==========================================================
# 6. CONDICIÓN DE ENTREGA
# ==========================================================
h1("6. CONDICIÓN DE ENTREGA")
p("Al cierre del periodo académico el proyecto entrega dos productos: el documento "
  "final del trabajo de grado y el software funcionando. La entrega se acompaña de "
  "los dos informes parciales exigidos.")
vinieta("informe completo con el planteamiento, la justificación, los objetivos, el "
        "alcance, los marcos referenciales, la metodología, los resultados de la "
        "verificación funcional, el presupuesto y las referencias.",
        negrita_inicial="Documento final: ")
vinieta("aplicación para Android en formato de paquete de instalación (APK), con "
        "los módulos de cuentas, rutinas, monitoreo y alertas [8].",
        negrita_inicial="Aplicación móvil: ")
vinieta("para familiares y cuidadores, con el panel de avance del día y el centro "
        "de alertas [8].", negrita_inicial="Plataforma web: ")
vinieta("interfaz de programación central y base de datos desplegadas en un "
        "entorno accesible, con el código fuente en el repositorio del proyecto.",
        negrita_inicial="Servidor: ")
vinieta("uno para la persona adulta mayor y otro para el familiar o cuidador.",
        negrita_inicial="Manuales básicos de usuario: ")
vinieta("dos informes parciales de avance y la sustentación pública ante el jurado.",
        negrita_inicial="Informes y sustentación: ")
salto()

# ==========================================================
# 7. MARCO DE TRABAJO
# ==========================================================
h1("7. MARCO DE TRABAJO")
h2("7.1 Marco teórico")
p("El marco normativo colombiano fija el horizonte del proyecto. La Política Pública "
  "Nacional de Envejecimiento y Vejez 2022–2031 tiene como propósito garantizar "
  "condiciones para un envejecimiento saludable y una vejez digna, autónoma e "
  "independiente [3]. De ese propósito se desprende un criterio de diseño: la "
  "tecnología debe sostener la autonomía de la persona mayor y no sustituir su "
  "decisión, de modo que el sistema informa y organiza, pero no impone.")
p("El cuidado ocurre dentro de una red de apoyo, y esa red también es objeto de "
  "estudio. La revisión clínica de Adelman y colaboradores describe la carga del "
  "cuidador como un fenómeno con consecuencias físicas, emocionales y financieras, "
  "que se agrava cuando una sola persona asume la coordinación [4]. El proyecto "
  "trata esa coordinación como parte del problema técnico y no como un asunto "
  "privado de cada familia.")
p("La usabilidad aporta el criterio para juzgar la interacción. La norma ISO "
  "9241-11 la define como el grado en que un sistema puede ser usado por usuarios "
  "determinados para alcanzar objetivos concretos con efectividad, eficiencia y "
  "satisfacción en un contexto de uso específico [17]. Las tres dimensiones son "
  "verificables por separado; el proyecto las asume como criterio de diseño.")
p("La accesibilidad fija umbrales numéricos que el diseño debe cumplir. Las "
  "directrices de accesibilidad para contenido web WCAG 2.2 del consorcio W3C "
  "exigen una relación de contraste mínima de 4,5 a 1 para el texto (nivel AA), un "
  "tamaño de objetivo táctil de al menos 24 por 24 píxeles (nivel AA) y de 44 por "
  "44 píxeles (nivel AAA), y permiten ampliar el texto hasta el 200 % sin pérdida "
  "de contenido [18]. Las áreas táctiles de 48 unidades que fija el proyecto "
  "superan el umbral del nivel AAA.")
p("El diseño centrado en el ser humano ordena el proceso. La norma ISO 9241-210 "
  "establece requisitos y recomendaciones para los principios y actividades de "
  "diseño centrado en las personas a lo largo del ciclo de vida de los sistemas "
  "interactivos [19]. El proyecto la aplica al combinar Scrum con actividades de "
  "comprensión del contexto, definición de requisitos y elaboración de prototipos.")
p("La evidencia específica sobre personas mayores concreta lo anterior. Las "
  "revisiones de Gómez-Hernández et al. y de Amouzadeh et al. coinciden en "
  "simplificar la navegación, ampliar el texto y los controles, tolerar el error y "
  "reducir la carga mental [5], [9]. De ahí que el proyecto fije un tamaño base de "
  "veinte unidades escalables para el texto, elimine las credenciales para la "
  "persona mayor y reduzca sus acciones al mínimo necesario.")

h2("7.2 Antecedentes y estado del arte")
p("El estado del arte se organiza en cuatro líneas: el diseño y la usabilidad de "
  "aplicaciones para personas mayores, la adherencia a rutinas y medicación, las "
  "alertas de emergencia con ubicación y la producción académica de la región.")
p("Amouzadeh, Dianat, Faradmal y Babamiri publicaron en 2025 una revisión "
  "sistemática que tamizó 1.556 registros y analizó 132 estudios sobre diseño de "
  "aplicaciones para mayores de 60 años, evaluados con una herramienta estandarizada "
  "de calidad metodológica [9]. Identificaron como elementos críticos la navegación "
  "simplificada, el texto y los objetivos táctiles ampliados, la interacción por voz "
  "y las interfaces tolerantes al error, y comprobaron que el diseño participativo "
  "mejora la usabilidad percibida [9]. El trabajo aporta criterios, no una solución "
  "implementada; el diferencial de esta propuesta es traducir esos criterios en "
  "requisitos verificables dentro de una plataforma concreta.")
p("Wang, Liu, Zhou y colaboradores realizaron en 2022 una revisión de alcance sobre "
  "métodos de evaluación de usabilidad en aplicaciones móviles de salud para "
  "personas mayores, con 96 artículos de Europa, América, Asia y Australia [10]. "
  "Encontraron que la satisfacción y la facilidad de aprendizaje son las medidas más "
  "evaluadas, mientras que la memorabilidad casi no se mide [10]. Su aporte es "
  "metodológico, y esta propuesta lo toma como marco para definir sus propios "
  "criterios de verificación funcional.")
p("Goldstein y colaboradores evaluaron en 2014, mediante un ensayo controlado "
  "aleatorizado de factibilidad con 60 adultos mayores con insuficiencia cardíaca, "
  "dos sistemas de recordatorio de medicación durante 28 días [11]. La adherencia "
  "global fue del 78 % y los recordatorios no la mejoraron, aunque los participantes "
  "prefirieron la alternativa móvil [11]. El resultado advierte que avisar no basta: "
  "el diferencial de esta propuesta es registrar el cumplimiento y hacerlo visible "
  "al cuidador, de modo que la ausencia de confirmación genere un aviso concreto.")
p("Poorcheraghi, Negarandeh, Pashaeypoor y Jorian realizaron en 2023 un ensayo "
  "controlado aleatorizado en Teherán con 192 adultos mayores polimedicados, durante "
  "ocho semanas, usando una aplicación de gestión de medicamentos [12]. La "
  "aplicación mejoró la adherencia de forma significativa y redujo eventos adversos "
  "y rehospitalizaciones [12]. El estudio se limita a la medicación; esta propuesta "
  "cubre rutinas generales —alimentación, ejercicio, citas y actividad "
  "recreativa— y las expone en un panel que el familiar consulta.")
p("Ehn, Richardson, Landerdahl Stridsberg, Redekop y Wamala-Andersson revisaron en "
  "2021 la evidencia sobre alarmas móviles con posicionamiento satelital en el "
  "cuidado de personas mayores, a partir de 986 registros de los cuales incluyeron "
  "16 [13]. Concluyeron que la evidencia de efectividad clínica es insuficiente, "
  "aunque la aceptación de los usuarios es alta, y observaron que la mayoría de los "
  "dispositivos son equipos dedicados [13]. Ese hallazgo sostiene una decisión de "
  "diseño de esta propuesta: el botón de ayuda vive dentro de la misma aplicación "
  "que la persona ya usa para sus rutinas, sin un dispositivo adicional que cargar.")
p("Stampfler, Elgendi y Fletcher revisaron en 2022 quince aplicaciones de detección "
  "de caídas basadas en el sensor de movimiento del teléfono, con sensibilidades "
  "reportadas entre 60,4 % y 99,3 % [14]. Señalaron que las pruebas se hicieron con "
  "caídas simuladas por participantes jóvenes, lo que limita la validez de los "
  "resultados en personas mayores [14]. Esta propuesta no incluye detección "
  "automática de caídas: ofrece una activación manual con cuenta regresiva y "
  "cancelación, y declara esa exclusión entre sus límites.")
p("En Colombia, Valencia Daza desarrolló como trabajo de grado una aplicación "
  "Android de apoyo al cuidado del adulto mayor, aplicando diseño centrado en el "
  "usuario y una evaluación de usabilidad con la escala SUS que alcanzó 75,5 puntos "
  "sobre 100 [15]. El trabajo confirma la pertinencia del enfoque y deja abiertas "
  "las funciones de coordinación familiar. Esta propuesta agrega el monitoreo "
  "remoto desde una plataforma web, las alertas de emergencia con ubicación "
  "consentida, el funcionamiento sin conexión y una base de código compartida entre "
  "la aplicación móvil y el panel del cuidador.")
p("Brites, Caldas, da Motta y colaboradores evaluaron en 2020 un sistema móvil de "
  "asistencia a personas mayores en Río de Janeiro, con 20 cuidadores familiares y "
  "5 profesionales de salud, en un contexto de atención a la demencia [16]. Las "
  "funciones más usadas fueron los recordatorios de medicación, la mensajería y la "
  "cámara, y el sistema no se diseñó para emergencias [16]. El antecedente es "
  "clínico y está acotado a la demencia; esta propuesta se dirige a personas "
  "mayores sin condición clínica específica e incorpora la solicitud de ayuda.")
p("En conjunto, los antecedentes cubren cada pieza por separado: pautas de diseño, "
  "métodos de evaluación, adherencia, emergencias y experiencias regionales. Ninguno "
  "integra en una misma plataforma la rutina del adulto mayor, el monitoreo del "
  "familiar, la solicitud de ayuda con ubicación consentida y el funcionamiento sin "
  "conexión. Ese vacío, y no la novedad de cada función aislada, es el diferencial "
  "que este anteproyecto sostiene.")

h2("7.3 Marco conceptual")
vinieta("persona que cuenta con sesenta años de edad o más, según la definición del "
        "artículo 3 de la Ley 1251 de 2008 [20]. El proyecto adopta ese umbral y no "
        "añade condiciones clínicas.",
        negrita_inicial="Adulto mayor: ")
vinieta("la rutina es el conjunto de actividades programadas para una persona; la "
        "actividad es cada tarea con título, fecha, hora e icono, tal como la "
        "definen las historias de usuario del proyecto [8].",
        negrita_inicial="Rutina y actividad: ")
vinieta("aviso local que el dispositivo emite a la hora programada de una "
        "actividad y que se repite diez minutos después si la tarea sigue "
        "pendiente [8].", negrita_inicial="Recordatorio: ")
vinieta("proceso por el cual la aplicación móvil del adulto mayor se conecta con la "
        "cuenta de un familiar mediante un código QR con el identificador de "
        "vinculación del familiar y un token de emparejamiento con vigencia y uso "
        "único [8].",
        negrita_inicial="Vinculación: ")
vinieta("autorización previa, expresa e informada del titular para el tratamiento "
        "de sus datos personales, con registro de la fecha, la hora y la versión "
        "del documento aceptado [7], [8].",
        negrita_inicial="Consentimiento informado: ")
vinieta("evento que la persona mayor activa de forma manual desde el botón SOS, con "
        "cuenta regresiva de cinco segundos, que se envía al servidor con la hora "
        "de activación y, si está disponible, con la ubicación [8].",
        negrita_inicial="Alerta de emergencia: ")
vinieta("capacidad de la aplicación de operar sin red, guardando localmente los "
        "eventos de cumplimiento y las alertas para sincronizarlos cuando la "
        "conexión se restablece [8].",
        negrita_inicial="Funcionamiento sin conexión: ")
vinieta("la lista de product backlog es la lista ordenada de lo necesario para "
        "mejorar el producto; el sprint es el ciclo de trabajo de duración fija; y "
        "el incremento es el resultado usable que se añade en cada ciclo [21].",
        negrita_inicial="Elementos de Scrum: ")

h2("7.4 Marco tecnológico")
p("La arquitectura se organiza en puertos y adaptadores (arquitectura hexagonal), un "
  "patrón que separa la lógica del sistema de sus detalles técnicos, de modo que la "
  "aplicación puede desarrollarse y probarse con independencia de sus dispositivos y "
  "de su base de datos definitivos [22]. Sobre esa base, el proyecto trabaja por "
  "módulos completos: cada módulo incluye su interfaz, su lógica y su "
  "almacenamiento, de modo que una historia de usuario se entrega terminada [8].")
p("La parte servidora se construye sobre Node.js y Express. Node.js es un entorno de "
  "ejecución de JavaScript asíncrono y orientado a eventos, diseñado para construir "
  "aplicaciones de red escalables [23]; Express es un marco web minimalista y "
  "flexible que aporta funciones para aplicaciones web y móviles [24]. La "
  "combinación reduce el código de infraestructura y concentra el esfuerzo en las "
  "reglas de negocio. El almacenamiento usa MongoDB con Prisma: MongoDB es una base "
  "de datos de documentos que guarda registros con estructura de campos y valores, "
  "similar a objetos JSON [25], lo que se ajusta a entidades como cuentas, perfiles, "
  "actividades, eventos de cumplimiento y alertas de emergencia; Prisma aporta una capa de acceso a datos "
  "tipada, con consultas y migraciones [26].")
p("La aplicación móvil se construye con React Native, la biblioteca de Meta para "
  "construir interfaces nativas a partir de componentes de React [27], sobre Expo, "
  "un conjunto de herramientas y servicios que permite desarrollar, probar en "
  "dispositivo y empaquetar la aplicación desde un único código [28]. Con ese "
  "conjunto, los módulos del cuidado y la vinculación por código QR corren tanto "
  "en navegador como en el teléfono, y la aplicación del adulto mayor se distribuye "
  "como paquete de instalación para Android. La plataforma web del familiar se "
  "sirve con React y Nginx. Los mapas se resuelven con Leaflet, una biblioteca de "
  "JavaScript de código abierto para construir mapas interactivos, ligera y con "
  "funcionamiento en escritorio y en móvil [29]; la elección evita depender de un "
  "servicio de mapas con costo por consumo.")
p("La metodología es Scrum, aplicada con las historias de usuario como lista de "
  "requerimientos [21]. Cada sprint entrega un incremento usable, verificable "
  "contra los criterios de aceptación de las historias de usuario [8]. El conjunto "
  "se justifica por una razón práctica y una económica: una sola base de código "
  "sirve al panel web y a la aplicación móvil, el equipo ya trabaja con ese "
  "conjunto de tecnologías y todas las piezas son de código abierto o de uso "
  "gratuito [8].")
p("La pila tecnológica del proyecto, componente por componente, es la siguiente:",
  sangria=False)
vinieta("React Native con Expo, empaquetada como paquete de instalación (APK) para "
        "Android y ejecutable también en navegador.",
        negrita_inicial="Aplicación móvil: ")
vinieta("React con Vite, servida por Nginx.",
        negrita_inicial="Plataforma web: ")
vinieta("Node.js con Express, organizado por módulos completos.",
        negrita_inicial="Servidor: ")
vinieta("MongoDB con Prisma como capa de acceso tipada.",
        negrita_inicial="Almacenamiento: ")
vinieta("Leaflet sobre mapas base de OpenStreetMap.",
        negrita_inicial="Mapas: ")
vinieta("contenedores Docker sobre un servidor privado virtual, con control de "
        "versiones en GitHub.", negrita_inicial="Despliegue: ")
salto()

# ==========================================================
# 8. CRONOGRAMA DE ACTIVIDADES
# ==========================================================
h1("8. CRONOGRAMA DE ACTIVIDADES")
p("El cronograma ocupa las dieciséis semanas de un periodo académico y respeta los "
  "hitos del Acuerdo 011 de 2018: dos informes parciales, el documento final y la "
  "sustentación. La Tabla 3 distribuye fases y sprints, y la Figura 2 los "
  "representa en el tiempo.")
leyenda("Tabla 3. Cronograma de actividades por fase y sprint")
tabla([
    ("Semanas", "Fase o sprint", "Actividades principales",
     "Historias de usuario", "Entregable"),
    ("1-2", "Fase 1 · Requisitos",
     "Entrevistas a familiares, revisión documental y priorización de la lista "
     "de requerimientos",
     "HU-01 a HU-38",
     "Lista de requerimientos priorizada y criterios de aceptación"),
    ("3-5", "Fase 2 · Arquitectura y datos",
     "Arquitectura, modelo de datos, prototipos y política de tratamiento de "
     "datos",
     "HU-10, HU-12, HU-17, HU-28",
     "Documento de arquitectura, prototipos y consentimiento"),
    ("6-7", "Sprint 1 · Fundaciones e identidad",
     "Base de datos, conexión del backend, registro, sesión, perfil, código de "
     "vinculación, consentimiento y capa de datos",
     "HU-01 a HU-15",
     "Incremento 1 e informe parcial 1"),
    ("8-10", "Sprint 2 · Rutinas, cumplimiento y panel web",
     "Agenda del día, actividades con categorías, recordatorios, marcado de "
     "cumplimiento, funcionamiento sin conexión y panel del familiar",
     "HU-16 a HU-27",
     "Incremento 2"),
    ("11-13", "Sprint 3 · Emergencias, presentación y cierre",
     "Botón de ayuda con ubicación consentida, alertas en la web, validación en "
     "dispositivo, presentación y contenidos",
     "HU-28 a HU-38",
     "Incremento 3 e informe parcial 2"),
    ("14-15", "Cierre documental",
     "Ajustes finales y redacción del documento",
     "—", "Documento final"),
    ("16", "Sustentación",
     "Preparación y defensa ante el jurado",
     "—", "Sustentación"),
], anchos=[1.6, 3.6, 4.6, 3.0, 3.0], tam_fuente=9)
fuente_tabla("Fuente: elaboración propia.")
p("Las treinta y ocho historias caben en las dieciséis semanas porque las dos primeras "
  "fases no dependen del desarrollo y el tercer sprint concentra los once "
  "requerimientos de emergencias, presentación y cierre. Si un sprint se retrasa, el margen de la semana "
  "quince absorbe el ajuste antes de la entrega del documento final.")
figura("fig2_cronograma.png", 15.5)
leyenda("Figura 2. Cronograma de actividades del proyecto por semana")
fuente_tabla("Fuente: elaboración propia.")
salto()

# ==========================================================
# 9. RECURSOS Y PRESUPUESTO
# ==========================================================
h1("9. RECURSOS Y PRESUPUESTO")
p("El presupuesto se calcula sobre horas de trabajo declaradas: 240 horas por "
  "integrante para el desarrollo y 24 horas de asesoría por asesor. Los valores de "
  "la hora son supuestos de trabajo que deben confirmarse con la escala vigente de "
  "la Facultad antes de la presentación; no provienen de una tabla salarial "
  "verificada.")
leyenda("Tabla 4. Recursos humanos")
tabla([
    ("Rol", "Personas", "Horas por persona", "Valor hora (COP)", "Total (COP)"),
    ("Estudiantes desarrolladores", "3", "240", "12.000", "8.640.000"),
    ("Asesores docentes", "2", "24", "45.000", "2.160.000"),
    ("Subtotal", "", "", "", "10.800.000"),
], anchos=[5.4, 2.0, 3.0, 2.6, 2.6])
fuente_tabla("Fuente: elaboración propia.")
leyenda("Tabla 5. Equipos de trabajo (hardware y software)")
tabla([
    ("Recurso", "Cantidad", "Valor unitario (COP)", "Total (COP)"),
    ("Computadores portátiles (valorizados, ya disponibles)", "3",
     "2.500.000", "7.500.000"),
    ("Dispositivo Android de pruebas", "1", "700.000", "700.000"),
    ("Herramientas de desarrollo de código abierto", "1", "0", "0"),
    ("Subtotal", "", "", "8.200.000"),
], anchos=[7.4, 2.4, 3.0, 2.8])
fuente_tabla("Fuente: elaboración propia.")
leyenda("Tabla 6. Servicios de nube y alojamiento")
tabla([
    ("Servicio", "Periodo", "Valor unitario (COP)", "Total (COP)"),
    ("Servidor privado virtual para contenedores", "4 meses",
     "60.000 mensual", "240.000"),
    ("Dominio web", "1 año", "50.000 anual", "50.000"),
    ("Base de datos y servidor en plan gratuito", "4 meses", "0", "0"),
    ("Subtotal", "", "", "290.000"),
], anchos=[7.0, 2.6, 3.2, 2.8])
fuente_tabla("Fuente: elaboración propia.")
leyenda("Tabla 7. Imprevistos y materiales")
tabla([
    ("Concepto", "Justificación", "Total (COP)"),
    ("Papelería e impresiones",
     "Formatos de consentimiento informado y socialización", "120.000"),
    ("Desplazamientos", "Reuniones de asesoría y trámites de radicación",
     "180.000"),
    ("Contingencia técnica",
     "2 % del subtotal de las tres tablas anteriores (19.290.000), redondeado",
     "386.000"),
    ("Subtotal", "", "686.000"),
], anchos=[5.0, 8.0, 2.8])
fuente_tabla("Fuente: elaboración propia.")
leyenda("Tabla 8. Resumen del presupuesto")
tabla([
    ("Categoría", "Total (COP)", "Porcentaje"),
    ("Recursos humanos", "10.800.000", "54,06 %"),
    ("Equipos", "8.200.000", "41,05 %"),
    ("Servicios", "290.000", "1,45 %"),
    ("Imprevistos", "686.000", "3,44 %"),
    ("Total", "19.976.000", "100,00 %"),
], anchos=[6.0, 4.0, 4.0])
fuente_tabla("Fuente: elaboración propia.")
p("El desembolso efectivo es menor que el total valorizado. Si los tres "
  "computadores ya están disponibles, el gasto real durante el proyecto baja a "
  "12.476.000 pesos y corresponde a las horas de trabajo, el dispositivo de "
  "pruebas, los servicios y las contingencias. Las sumas de las cuatro tablas y "
  "del resumen se comprobaron antes de la entrega y cierran en 19.976.000 pesos.")
salto()

# ==========================================================
# 10. REFERENCIAS BIBLIOGRÁFICAS
# ==========================================================
h1("10. REFERENCIAS BIBLIOGRÁFICAS")
refs = [
 "World Health Organization, «Ageing and health», hoja informativa, 1 oct. 2025. "
 "[En línea]. Disponible en: https://www.who.int/news-room/fact-sheets/detail/ageing-and-health",
 "Departamento Administrativo Nacional de Estadística (DANE), «Personas mayores en "
 "Colombia: hacia la inclusión y la participación», nota estadística, oct. 2022. "
 "[En línea]. Disponible en: https://www.dane.gov.co/files/investigaciones/"
 "notas-estadisticas/oct-2022-nota-estadistica-personas-mayores-en-colombia.pdf",
 "Presidencia de la República de Colombia y Ministerio de Salud y Protección "
 "Social, «Decreto 681 de 2022 (2 de mayo de 2022), por medio del cual se adiciona "
 "el Capítulo 7 al Título 2 de la Parte 9 del Libro 2 del Decreto 780 de 2016, "
 "relativo a la Política Pública Nacional de Envejecimiento y Vejez 2022–2031», "
 "Diario Oficial 52.136. [En línea]. Disponible en: "
 "https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=186407",
 "R. D. Adelman, L. L. Tmanova, D. Delgado, S. Dion y M. S. Lachs, «Caregiver "
 "Burden: A Clinical Review», JAMA, vol. 311, n.º 10, p. 1052, 2014, doi: "
 "10.1001/jama.2014.304.",
 "M. Gómez-Hernández, X. Ferré, C. Moral y E. Villalba-Mora, «Design Guidelines of "
 "Mobile Apps for Older Adults: Systematic Review and Thematic Analysis», JMIR "
 "mHealth and uHealth, vol. 11, art. e43186, 2023, doi: 10.2196/43186.",
 "N. Liu, J. Yin, S. S.-L. Tan, K. Y. Ngiam y H. H. Teo, «Mobile health "
 "applications for older adults: a systematic review of interface and persuasive "
 "feature design», Journal of the American Medical Informatics Association, vol. "
 "28, n.º 11, pp. 2483–2501, 2021, doi: 10.1093/jamia/ocab151.",
 "Congreso de la República de Colombia, «Ley Estatutaria 1581 de 2012 (17 de "
 "octubre), por la cual se dictan disposiciones generales para la protección de "
 "datos personales», Diario Oficial 48.587, 18 oct. 2012. [En línea]. Disponible "
 "en: http://secretariasenado.gov.co/senado/basedoc/ley_1581_2012.html",
 "Equipo del proyecto, «Historias de usuario del proyecto HU-01 a HU-38 y "
 "reglas de desarrollo», documento interno, repositorio del proyecto, Popayán, "
 "Colombia, 2025.",
 "E. Amouzadeh, I. Dianat, J. Faradmal y M. Babamiri, «Optimizing mobile app "
 "design for older adults: systematic review of age-friendly design», Aging "
 "Clinical and Experimental Research, vol. 37, art. 248, 2025, doi: "
 "10.1007/s40520-025-03157-7.",
 "Q. Wang, J. Liu, L. Zhou et al., «Usability evaluation of mHealth apps for "
 "elderly individuals: a scoping review», BMC Medical Informatics and Decision "
 "Making, vol. 22, art. 302, 2022, doi: 10.1186/s12911-022-02064-5.",
 "C. M. Goldstein, E. C. Gathright, M. A. Dolansky, J. Gunstad, A. Sterns, J. D. "
 "Redle, R. Josephson y J. W. Hughes, «Randomized controlled feasibility trial of "
 "two telemedicine medication reminder systems for older adults with heart "
 "failure», Journal of Telemedicine and Telecare, vol. 20, n.º 6, pp. 293–299, "
 "2014, doi: 10.1177/1357633X14541039.",
 "H. Poorcheraghi, R. Negarandeh, S. Pashaeypoor y J. Jorian, «Effect of using a "
 "mobile drug management application on medication adherence and hospital "
 "readmission among elderly patients with polypharmacy: a randomized controlled "
 "trial», BMC Health Services Research, vol. 23, art. 1192, 2023, doi: "
 "10.1186/s12913-023-10177-4.",
 "M. Ehn, M. X. Richardson, S. Landerdahl Stridsberg, K. Redekop y S. "
 "Wamala-Andersson, «Mobile Safety Alarms Based on GPS Technology in the Care of "
 "Older Adults: Systematic Review of Evidence Based on a General Evidence "
 "Framework for Digital Health Technologies», Journal of Medical Internet "
 "Research, vol. 23, n.º 10, e27267, 2021, doi: 10.2196/27267.",
 "T. Stampfler, M. Elgendi y R. R. Fletcher, «Fall Detection Using "
 "Accelerometer-Based Smartphones: Where Do We Go From Here?», Frontiers in "
 "Public Health, vol. 10, art. 996021, 2022, doi: 10.3389/fpubh.2022.996021.",
 "V. Valencia Daza, «Diseño y desarrollo de una aplicación móvil para el apoyo en "
 "el cuidado del adulto mayor», trabajo de grado, Universidad del Rosario, "
 "Bogotá, Colombia, 2020. [En línea]. Disponible en: "
 "https://repository.urosario.edu.co/handle/10336/30707",
 "A. da S. Brites, C. P. Caldas, L. B. da Motta, D. S. do Carmo, A. Sztajnberg y "
 "M. C. Stutzel, «Mobile Care System for Older Adults: perceptions about its use "
 "in caring for people with dementia», Revista Brasileira de Geriatria e "
 "Gerontologia, vol. 23, n.º 1, e190277, 2020, doi: 10.1590/1981-22562020023.190277.",
 "International Organization for Standardization, «Ergonomics of human-system "
 "interaction — Part 11: Usability: Definitions and concepts», ISO 9241-11:2018, "
 "2.ª ed., Ginebra, Suiza, 2018.",
 "World Wide Web Consortium (W3C), «Web Content Accessibility Guidelines (WCAG) "
 "2.2», W3C Recommendation, 5 oct. 2023. [En línea]. Disponible en: "
 "https://www.w3.org/TR/WCAG22/",
 "International Organization for Standardization, «Ergonomics of human-system "
 "interaction — Part 210: Human-centred design for interactive systems», ISO "
 "9241-210:2019, 2.ª ed., Ginebra, Suiza, 2019.",
 "Congreso de la República de Colombia, «Ley 1251 de 2008, por la cual se dictan "
 "normas tendientes a procurar la protección, promoción y defensa de los derechos "
 "de los adultos mayores», Diario Oficial 47.186, 27 nov. 2008. [En línea]. "
 "Disponible en: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=33964",
 "K. Schwaber y J. Sutherland, «The Scrum Guide: The Definitive Guide to Scrum», "
 "2020. [En línea]. Disponible en: https://scrumguides.org/scrum-guide.html",
 "A. Cockburn, «Hexagonal Architecture (Ports and Adapters)». [En línea]. "
 "Disponible en: https://alistair.cockburn.us/hexagonal-architecture/",
 "OpenJS Foundation, «Node.js». [En línea]. Disponible en: https://nodejs.org/",
 "OpenJS Foundation, «Express.js — Node.js web application framework». [En "
 "línea]. Disponible en: https://expressjs.com/",
 "MongoDB, Inc., «What is MongoDB?», MongoDB Manual. [En línea]. Disponible en: "
 "https://www.mongodb.com/docs/manual/",
 "Prisma, «Prisma ORM», Prisma Documentation. [En línea]. Disponible en: "
 "https://www.prisma.io/docs/orm",
 "Meta Platforms, «React: The library for web and native user interfaces». [En "
 "línea]. Disponible en: https://react.dev/",
 "Expo, «Expo Documentation: Tools and services for React Native apps». [En "
 "línea]. Disponible en: https://docs.expo.dev/",
 "V. Agafonkin, «Leaflet — an open-source JavaScript library for interactive "
 "maps». [En línea]. Disponible en: https://leafletjs.com/",
]
# Reordenar la lista según el orden de primera citación (índice i = número nuevo i).
refs = [refs[n - 1] for n in ORDEN_CITACION]

for i, ref in enumerate(refs, start=1):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    par.paragraph_format.line_spacing_rule = WD_LINE_SPACING.SINGLE
    par.paragraph_format.space_after = Pt(6)
    par.paragraph_format.left_indent = Cm(1.0)
    par.paragraph_format.first_line_indent = Cm(-1.0)
    # Estilo IEEE: el nombre de la revista (el segmento entre «,» y «, vol.») va en cursiva.
    partes = re.split(r"(,\s+[A-Z][^«,]*?)(,\s*vol\.)", ref)
    par.add_run(f"[{i}] ")
    for j, parte in enumerate(partes):
        r = par.add_run(parte)
        r.italic = (j % 3 == 1)

# ---------- propiedades y guardado ----------
doc.core_properties.title = ("Plataforma web y aplicación móvil de acompañamiento "
                             "no presencial para personas adultas mayores")
doc.core_properties.author = ("Eduardo Esteban Trujillo Pizo; Jesus Aldayr Ramirez "
                              "Erazo; Kevin Giancarlo Cobo Narvaez")
doc.core_properties.language = "es-CO"
doc.save("anteproyecto_adultos_mayores.docx")
print("Documento generado: anteproyecto_adultos_mayores.docx")
