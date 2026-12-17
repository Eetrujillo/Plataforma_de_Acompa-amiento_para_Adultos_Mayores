# -*- coding: utf-8 -*-
"""T5/T6/T7 - ensambla el documento final: reescritura + secciones nuevas +
casos de uso + prosa ampliada + numeracion.

Entrada: el .docx original de Descargas (no se modifica), bloques.json,
reescritura.json, secciones.md, secciones2.md, nuevos-casos.md, prosa-ampliada.md
y las figuras de casos de uso.
Salida: docs/entrega/documento-final-entrega.docx
"""
import json, re, copy, os
import docx
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.shared import Inches

BASE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(BASE, '..', '..'))
SRC = r'C:/Users/carli/Downloads/documento-final-entrega.docx'
OUT = os.path.join(REPO, 'docs', 'entrega', 'documento-final-entrega.docx')

doc = docx.Document(SRC)
body = doc.element.body
bs = json.load(open(os.path.join(BASE, 'bloques.json'), encoding='utf-8'))
rw = json.load(open(os.path.join(BASE, 'reescritura.json'), encoding='utf-8'))

# ---------------------------------------------------------------- utilidades XML

def ptext(p_el):
    return ''.join(t.text or '' for t in p_el.iter(qn('w:t')))

def runs_of(p_el):
    return p_el.findall(qn('w:r'))

def is_bold(r):
    rpr = r.find(qn('w:rPr'))
    if rpr is None: return False
    b = rpr.find(qn('w:b'))
    return b is not None and b.get(qn('w:val')) not in ('0', 'false')

def set_text(p_el, text, lead_bold=None, all_bold=None):
    """Reemplaza el texto del parrafo conservando su pPr y su negrita."""
    rs = runs_of(p_el)
    if all_bold is None:
        all_bold = bool(rs) and all(is_bold(r) for r in rs if (r.findtext(qn('w:t')) or '').strip())
    if lead_bold is None:
        lead_bold = (not all_bold) and bool(rs) and is_bold(rs[0]) and any(not is_bold(r) for r in rs[1:])
    pPr = p_el.find(qn('w:pPr'))
    for child in list(p_el):
        if child is not pPr:
            p_el.remove(child)

    def run(t, bold):
        r = OxmlElement('w:r')
        if bold:
            rPr = OxmlElement('w:rPr')
            rPr.append(OxmlElement('w:b'))
            r.append(rPr)
        tt = OxmlElement('w:t')
        tt.set(qn('xml:space'), 'preserve')
        tt.text = t
        r.append(tt)
        return r

    if all_bold:
        p_el.append(run(text, True)); return
    if lead_bold and text:
        m = re.search(r'[.:]', text)
        corte = (m.end() if m and m.end() <= max(40, int(len(text) * 0.6)) else 0)
        if corte:
            p_el.append(run(text[:corte], True))
            p_el.append(run(text[corte:], False)); return
    p_el.append(run(text, False))

def set_cell_text(tc_el, text):
    ps = tc_el.findall(qn('w:p'))
    if not ps:
        p = OxmlElement('w:p'); tc_el.append(p); ps = [p]
    set_text(ps[0], text, lead_bold=False, all_bold=False)
    for extra in ps[1:]:
        tc_el.remove(extra)

# ---------------------------------------------------------- 1. mapa de bloques

items = []
for el in body:
    if el.tag == qn('w:p'): items.append(('p', el))
    elif el.tag == qn('w:tbl'): items.append(('t', el))
assert len(items) == len(bs), (len(items), len(bs))
orig_els = {id(el) for _, el in items}

# ------------------------------------------------- 2. aplicar la reescritura (T4)

for i, (k, el) in enumerate(items):
    if k == 'p' and str(i) in rw['p']:
        set_text(el, rw['p'][str(i)])
    elif k == 't' and str(i) in rw['t']:
        rows = rw['t'][str(i)]
        trs = el.findall(qn('w:tr'))
        for tr, row in zip(trs, rows):
            for tc, val in zip(tr.findall(qn('w:tc')), row):
                set_cell_text(tc, val)

# --- portada: el entregable es el documento del proyecto
set_text(items[1][1], 'Documento del proyecto para optar al título de tecnólogo en desarrollo de software')

# --- 1.3: los sprints se alinean con el registro de requisitos del proyecto
# (docs/backlog.md: los sprints 1, 2 y 3 agrupan HU-001-012, HU-013-022 + 029-030 y HU-023-028)
set_text(items[62][1], 'Sprint 2 — Rutinas, bitácora y sin conexión (HU-013 a HU-022, HU-029 y '
    'HU-030): el día a día y lo que debe sobrevivir a la falta de red: crear, aprobar, confirmar y '
    'registrar, con las colas locales de confirmaciones y de la alerta de emergencia.')
set_text(items[63][1], 'Sprint 3 — Emergencias y ubicación (HU-023 a HU-028): lo que no puede fallar: '
    'el botón de llamada, la alerta de emergencia con la ficha médica y la ubicación, los avisos en '
    'tiempo real, la atención de la alerta y el aviso de desconexión del teléfono.')

# --- 1.4: la seccion duplicaba el nuevo 4. ALCANCE; queda como registro de decisiones
set_text(items[64][1], '1.4 Decisiones de alcance registradas durante el desarrollo')
set_text(items[65][1], 'El alcance y sus límites quedaron fijados en el capítulo 4; esta sección '
    'registra las dos decisiones que se tomaron durante el desarrollo y que cambiaron lo previsto '
    'en el anteproyecto. La primera: la entrega de notificaciones con la aplicación cerrada se '
    'dejó pendiente; los avisos operan en tiempo real con la aplicación abierta y el canal de '
    'notificaciones quedó implementado con una entrega por registro del servidor, listo para el '
    'servicio de mensajería. La segunda: la persistencia usa Mongoose en lugar de Prisma 7, porque '
    'este último no ofrece un conector estable para MongoDB. En los dos casos la decisión se tomó '
    'al planificar el sprint correspondiente y se documentó con su causa y su efecto sobre la '
    'arquitectura; ninguna de las dos altera el alcance funcional de las treinta historias.')

# ------------------------------------------------------ 3. lector de markdown

def parsear_lineas(lines):
    out, i = [], 0
    while i < len(lines):
        ln = lines[i].rstrip()
        if not ln.strip(): i += 1; continue
        if ln.startswith('### '): out.append(('h3', ln[4:].strip()))
        elif ln.startswith('## '): out.append(('h2', ln[3:].strip()))
        elif ln.startswith('# '): out.append(('h1', ln[2:].strip()))
        elif ln.startswith('P '): out.append(('p', ln[2:].strip()))
        elif ln.startswith('L '): out.append(('li', ln[2:].strip()))
        elif ln.startswith('B '): out.append(('b', ln[2:].strip()))
        elif ln.startswith('C ') or ln.startswith('T '): out.append(('cap', ln[2:].strip()))
        elif ln.startswith('IMG '): out.append(('img', ln[4:].strip()))
        elif ln.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                cells = [c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?', c) for c in cells):
                    rows.append(cells)
                i += 1
            out.append(('tbl', rows)); continue
        else:
            raise SystemExit('linea no reconocida: ' + ln[:60])
        i += 1
    return out

def leer(path):
    return parsear_lineas(open(path, encoding='utf-8').read().split('\n'))

def leer_reemplazos(path):
    """Archivo con secciones '## REEMPLAZAR <titulo>' -> [(titulo, bloques)]."""
    if not os.path.exists(path):
        return []
    res, titulo, buf = [], None, []
    for ln in open(path, encoding='utf-8').read().split('\n'):
        if ln.startswith('## REEMPLAZAR '):
            if titulo: res.append((titulo, parsear_lineas(buf)))
            titulo, buf = ln[len('## REEMPLAZAR '):].strip(), []
        elif titulo is not None:
            buf.append(ln)
    if titulo: res.append((titulo, parsear_lineas(buf)))
    return res

TEMPLATE_TBLPR = copy.deepcopy(doc.tables[1]._tbl.tblPr)

def nuevo_parrafo(text, style):
    p = doc.add_paragraph(text)
    p.style = doc.styles[style]
    el = p._p
    el.getparent().remove(el)
    return el

def nuevo_etiqueta(text):
    """Parrafo con la etiqueta (hasta los dos puntos) en negrita."""
    p = doc.add_paragraph('')
    p.style = doc.styles['Body Text']
    el = p._p
    corte = text.find(':')
    if 0 < corte < len(text) * 0.5:
        set_text(el, text[:corte + 1], all_bold=True)
        r = OxmlElement('w:r'); t = OxmlElement('w:t')
        t.set(qn('xml:space'), 'preserve'); t.text = text[corte + 1:]
        r.append(t); el.append(r)
    else:
        set_text(el, text, lead_bold=False, all_bold=False)
    el.getparent().remove(el)
    return el

def nueva_tabla(rows):
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    tbl = t._tbl
    tbl.remove(tbl.tblPr)
    tbl.insert(0, copy.deepcopy(TEMPLATE_TBLPR))
    for r, row in enumerate(rows):
        for c, val in enumerate(row):
            set_cell_text(t.cell(r, c)._tc, val)
    el = t._tbl
    el.getparent().remove(el)
    return el

FIGURAS = {'adulto': 'casos-adulto.png', 'familiar': 'casos-familiar.png'}

def nueva_imagen(nombre):
    doc.add_picture(os.path.join(BASE, 'figuras', FIGURAS[nombre]), width=Inches(6.4))
    p = doc.paragraphs[-1]
    p.style = doc.styles['Figure']
    el = p._p
    el.getparent().remove(el)
    return el

def crear(kind, val, tras_heading):
    el = None
    if kind == 'h1':
        el, tras_heading = nuevo_parrafo(val, 'Heading 1'), True
    elif kind == 'h2':
        el, tras_heading = nuevo_parrafo(val, 'Heading 2'), True
    elif kind == 'h3':
        el, tras_heading = nuevo_parrafo(val, 'Heading 3'), True
    elif kind == 'cap':
        estilo = 'FigureCaption' if val.startswith('Figura') else 'Body Text'
        el, tras_heading = nuevo_parrafo(val, estilo), False
    elif kind == 'p':
        el, tras_heading = nuevo_parrafo(val, 'First Paragraph' if tras_heading else 'Body Text'), False
    elif kind == 'li':
        el, tras_heading = nuevo_parrafo(val, 'Compact'), False
    elif kind == 'b':
        el, tras_heading = nuevo_etiqueta(val), False
    elif kind == 'tbl':
        el, tras_heading = nueva_tabla(val), False
    elif kind == 'img':
        el, tras_heading = nueva_imagen(val), False
    else:
        raise SystemExit('bloque desconocido: ' + kind)
    NEW_REFS.append(el)
    NEW_PARAS.add(id(el))
    for x in el.iter(qn('w:p')):
        NEW_REFS.append(x)
        NEW_PARAS.add(id(x))
    return el, tras_heading

NEW_PARAS = set()
NEW_REFS = []

def insertar(anchor, bloques):
    tras_heading = False
    for kind, val in bloques:
        el, tras_heading = crear(kind, val, tras_heading)
        anchor.addprevious(el)

NIVEL = {'Heading1': 1, 'Heading2': 2, 'Heading3': 3}

def estilo_de(el):
    ppr = el.find(qn('w:pPr'))
    if ppr is None: return ''
    ps = ppr.find(qn('w:pStyle'))
    return ps.get(qn('w:val')) if ps is not None else ''

def reemplazar_seccion(titulo, bloques):
    hijos = list(body)
    for idx, el in enumerate(hijos):
        if el.tag != qn('w:p'): continue
        if ptext(el).strip().lower() != titulo.strip().lower(): continue
        nv = NIVEL.get(estilo_de(el), 0)
        if nv == 0: continue
        a_borrar, j = [], idx + 1
        while j < len(hijos):
            e2 = hijos[j]
            if e2.tag == qn('w:p'):
                nv2 = NIVEL.get(estilo_de(e2), 0)
                if nv2 and nv2 <= nv: break
            a_borrar.append(e2); j += 1
        for e2 in a_borrar: body.remove(e2)
        ref, tras_heading = el, True
        for kind, val in bloques:
            nuevo, tras_heading = crear(kind, val, tras_heading)
            ref.addnext(nuevo); ref = nuevo
        print('seccion reemplazada:', titulo, '| parrafos eliminados:', len(a_borrar))
        return True
    print('  !! seccion no encontrada:', titulo)
    return False

# ----------------------------------------------- 4. indice, listas y pie de pag

def campo(instr, cache, style='Body Text'):
    p = nuevo_parrafo('', style)
    f = OxmlElement('w:fldSimple')
    f.set(qn('w:instr'), instr)
    r = OxmlElement('w:r'); t = OxmlElement('w:t')
    t.set(qn('xml:space'), 'preserve'); t.text = cache
    r.append(t); f.append(r); p.append(f)
    return p

def salto_de_pagina():
    p = OxmlElement('w:p')
    r = OxmlElement('w:r')
    br = OxmlElement('w:br'); br.set(qn('w:type'), 'page')
    r.append(br); p.append(r)
    return p

anchor_toc = items[14][1]          # antes de RESUMEN
for el in [
    nuevo_parrafo('TABLA DE CONTENIDO', 'TOC Heading'),
    campo(' TOC \\o "1-3" \\h \\z \\u ', 'Actualice este campo (Ctrl+E) para generar la tabla de contenido.'),
    nuevo_parrafo('LISTA DE FIGURAS', 'TOC Heading'),
    campo(' TOC \\h \\z \\c "Figura" ', 'Actualice este campo (Ctrl+E) para generar la lista de figuras.'),
    nuevo_parrafo('LISTA DE TABLAS', 'TOC Heading'),
    campo(' TOC \\h \\z \\c "Tabla" ', 'Actualice este campo (Ctrl+E) para generar la lista de tablas.'),
    salto_de_pagina(),
]:
    anchor_toc.addprevious(el)

# ------------------------------------- 5. secciones nuevas en su sitio (T2/T3)

sec456 = leer(os.path.join(BASE, 'secciones.md'))
sec2 = leer(os.path.join(BASE, 'secciones2.md'))
i_tf = next(k for k, b in enumerate(sec2) if b[0] == 'h1' and b[1].startswith('TRABAJOS FUTUROS'))
i_an = next(k for k, b in enumerate(sec2) if b[0] == 'h1' and b[1].startswith('ANEXO A'))
trabajos_futuros, anexos = sec2[i_tf:i_an], sec2[i_an:]

insertar(items[49][1], sec456)              # antes de CAPITULO 1
insertar(items[124][1], leer(os.path.join(BASE, 'nuevo-cap2.md')))   # 2.8 y 2.9, antes de CAPITULO 3
insertar(items[212][1], trabajos_futuros)   # antes de CONCLUSIONES
insertar(items[227][1], anexos)             # antes de ANEXO E

cap_rnf = nuevo_parrafo('Tabla 2. Requisitos no funcionales transversales y su criterio verificable', 'Body Text')
items[53][1].addprevious(cap_rnf)
items[53][1].addnext(nuevo_parrafo('Fuente: elaboración propia.', 'Body Text'))

# ------------------------------------- 6. T6: historias de usuario y casos de uso

casos = leer(os.path.join(BASE, 'nuevos-casos.md'))
chunks, titulo, buf = [], None, []
for kind, val in casos:
    if kind == 'h2':
        if titulo: chunks.append((titulo, buf))
        titulo, buf = val, []
    elif titulo is not None:
        buf.append((kind, val))
if titulo: chunks.append((titulo, buf))

for titulo, bloques in chunks:
    if titulo.strip().startswith('1.2.1'):
        insertar(items[59][1], [('h2', titulo)] + bloques)   # antes de 1.3
    elif titulo.strip().startswith('1.5'):
        insertar(items[66][1], [('h2', titulo)] + bloques)   # antes de CAPITULO 2

# ------------------------------------- 7. T7: prosa ampliada por reemplazo

for titulo, bloques in leer_reemplazos(os.path.join(BASE, 'prosa-ampliada.md')):
    reemplazar_seccion(titulo, bloques)

# ------------------------------------- 7b. cierre del capitulo 3: objetivos

insertar(items[206][1], leer(os.path.join(BASE, 'objetivos.md')))
insertar(items[206][1], leer(os.path.join(BASE, 'pruebas-ia.md')))   # 3.9, antes de RECOMENDACIONES

# ------------------------------------------- 8. numeracion correlativa y campos

FIG = {}
TAB = {}
NUEVO = {}
cf = ct = 0
for el in body.findall(qn('w:p')):
    txt = ptext(el).strip()
    m = re.match(r'^(Figura|Tabla)\s+(\d+[a-z]?)\.\s*(.*)$', txt)
    if not m: continue
    kind, old, rest = m.group(1), m.group(2), m.group(3)
    if kind == 'Figura':
        cf += 1; num = cf
        if id(el) in orig_els: FIG[old] = str(num)
        else: NUEVO[(kind, old)] = str(num)
    else:
        ct += 1; num = ct
        if id(el) in orig_els: TAB[old] = str(num)
        else: NUEVO[(kind, old)] = str(num)
    pPr = el.find(qn('w:pPr'))
    for child in list(el):
        if child is not pPr: el.remove(child)
    r0 = OxmlElement('w:r'); t0 = OxmlElement('w:t')
    t0.set(qn('xml:space'), 'preserve'); t0.text = kind + ' '
    r0.append(t0); el.append(r0)
    f = OxmlElement('w:fldSimple')
    f.set(qn('w:instr'), ' SEQ %s \\* ARABIC ' % kind)
    rf = OxmlElement('w:r'); tf = OxmlElement('w:t'); tf.text = str(num)
    rf.append(tf); f.append(rf); el.append(f)
    r1 = OxmlElement('w:r'); t1 = OxmlElement('w:t')
    t1.set(qn('xml:space'), 'preserve'); t1.text = '. ' + rest
    r1.append(t1); el.append(r1)

# ------------------------------------- 9. referencias cruzadas en el texto

REF = re.compile(r'(Fig(?:ura)?s?\.?\s*|Tabla\s+)(\d+[a-z]?)((?:\s*(?:,\s*|y\s*)\d+[a-z]?)*)')

def mapa(kind, old):
    if (kind, old) in NUEVO: return NUEVO[(kind, old)]
    d = FIG if kind.startswith('Fig') else TAB
    return d.get(old, old)

def mapa(kind, old):
    if (kind, old) in NUEVO: return NUEVO[(kind, old)]
    d = FIG if kind.startswith('Fig') else TAB
    return d.get(old, old)

def mapa_nuevo(kind, old):
    return NUEVO.get((kind, old), old)

def arreglar_refs(txt, fn=mapa):
    def repl(m):
        pre = m.group(1)
        kind = 'Figura' if pre.strip().lower().startswith('fig') else 'Tabla'
        tail = m.group(0)[len(pre):]
        tail = re.sub(r'\d+[a-z]?', lambda x: fn(kind, x.group(0)), tail)
        return pre + tail
    return REF.sub(repl, txt)

for el in body.iter(qn('w:p')):
    txt = ptext(el)
    if re.match(r'^\s*(Figura|Tabla)\s+\d+[a-z]?\.', txt):   # rotulos: ya resueltos
        continue
    if not REF.search(txt): continue
    # los parrafos nuevos usan numeros finales o marcadores propios; los originales, la numeracion vieja
    fn = mapa_nuevo if id(el) in NEW_PARAS else mapa
    nuevo = arreglar_refs(txt, fn)
    if nuevo != txt:
        set_text(el, nuevo)

# --- 10. que Word actualice los campos (indice, listas, numeracion SEQ) al abrir
ajustes = doc.settings.element
if ajustes.find(qn('w:updateFields')) is None:
    uf = OxmlElement('w:updateFields')
    uf.set(qn('w:val'), 'true')
    ancla = ajustes.find(qn('w:rsids'))
    if ancla is not None:
        ancla.addprevious(uf)
    else:
        ajustes.append(uf)
    print('marca updateFields agregada a settings.xml')

os.makedirs(os.path.dirname(OUT), exist_ok=True)
doc.save(OUT)

print('escrito:', OUT)
print('tablas finales:', ct, '| figuras finales:', cf)
print('mapa tablas:', TAB)
print('mapa figuras (>=12):', {k: v for k, v in FIG.items() if k in ('12', '12b', '13', '26', '27')})

# --- 11. reemplazar los cinco diagramas viejos (ilegibles) por los nuevos, con su tamano en pagina
import zipfile

DIAGRAMAS_NUEVOS = {
    'Figura 3.': ('flujo.png', 6.4, 5.959),
    'Figura 4.': ('arquitectura.png', 6.4, 5.736),
    'Figura 5.': ('modelo-datos.png', 6.4, 4.859),
    'Figura 6.': ('dos-aplicaciones.png', 6.4, 4.277),
    'Figura 7.': ('despliegue.png', 6.4, 5.159),
    'Figura 8.': ('test-backend.png', 2.10, 1.75),
    'Figura 9.': ('test-movil.png', 5.09, 2.12),
    'Figura 30.': ('tipos.png', 2.59, 1.91),
}
EMU = 914400

def parchear_diagramas(path_docx):
    zin = zipfile.ZipFile(path_docx)
    doc_xml = zin.read('word/document.xml').decode('utf-8')
    rels_xml = zin.read('word/_rels/document.xml.rels').decode('utf-8')
    rel = dict(re.findall(r'Id="([^"]+)"[^>]*?Target="([^"]+)"', rels_xml))
    cambios = {}
    for m in re.finditer(r'<w:drawing>.*?</w:drawing>', doc_xml, flags=re.S):
        emb = re.search(r'r:embed="([^"]+)"', m.group(0))
        if not emb:
            continue
        texto = re.sub(r'<[^>]+>', '', doc_xml[m.end():m.end() + 4000])[:160]
        for pref, (png, w, h) in DIAGRAMAS_NUEVOS.items():
            if pref in texto:
                cambios[emb.group(1)] = (os.path.join(BASE, 'figuras', png), int(w * EMU), int(h * EMU))
                break
    if not cambios:
        print('  !! no se encontraron los diagramas a reemplazar')
        return
    def fix(m):
        b = m.group(0)
        emb = re.search(r'r:embed="([^"]+)"', b)
        if emb and emb.group(1) in cambios:
            _, cx, cy = cambios[emb.group(1)]
            b = re.sub(r'<wp:extent cx="\d+" cy="\d+"/>', '<wp:extent cx="%d" cy="%d"/>' % (cx, cy), b, count=1)
            b = re.sub(r'<a:ext cx="\d+" cy="\d+"/>', '<a:ext cx="%d" cy="%d"/>' % (cx, cy), b, count=1)
        return b
    salida = re.sub(r'<w:drawing>.*?</w:drawing>', fix, doc_xml, flags=re.S)
    tmp = path_docx + '.tmp'
    zout = zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED)
    for it in zin.infolist():
        data = zin.read(it.filename)
        if it.filename == 'word/document.xml':
            data = salida.encode('utf-8')
        for rid, (png, _, _) in cambios.items():
            if it.filename == 'word/' + rel[rid]:
                data = open(png, 'rb').read()
        zout.writestr(it, data)
    zout.close()
    zin.close()
    os.replace(tmp, path_docx)
    print('diagramas reemplazados:', len(cambios))

parchear_diagramas(OUT)
