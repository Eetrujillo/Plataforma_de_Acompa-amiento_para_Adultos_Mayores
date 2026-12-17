# -*- coding: utf-8 -*-
"""T5 - ensambla el documento final: reescritura + secciones nuevas + numeracion.

Entrada: el .docx original de Descargas (no se modifica), bloques.json,
reescritura.json, secciones.md y secciones2.md.
Salida: docs/entrega/documento-final-entrega.docx
"""
import json, re, copy, sys, os
import docx
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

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
        p_el.append(run(text, True))
        return
    if lead_bold and text:
        m = re.search(r'[.:]', text)
        corte = (m.end() if m and m.end() <= max(40, int(len(text) * 0.6)) else 0)
        if corte:
            p_el.append(run(text[:corte], True))
            p_el.append(run(text[corte:], False))
            return
    p_el.append(run(text, False))

def set_cell_text(tc_el, text):
    ps = tc_el.findall(qn('w:p'))
    if not ps:
        p = OxmlElement('w:p'); tc_el.append(p); ps = [p]
    set_text(ps[0], text, lead_bold=False, all_bold=False)
    for extra in ps[1:]:
        if not ptext(extra).strip():
            tc_el.remove(extra)
        else:
            set_text(extra, '', lead_bold=False, all_bold=False)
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

# ------------------------------------------------------ 3. lector de markdown

def leer(path):
    out, i = [], 0
    lines = open(path, encoding='utf-8').read().split('\n')
    while i < len(lines):
        ln = lines[i].rstrip()
        if not ln.strip(): i += 1; continue
        if ln.startswith('## '): out.append(('h2', ln[3:].strip()))
        elif ln.startswith('# '): out.append(('h1', ln[2:].strip()))
        elif ln.startswith('P '): out.append(('p', ln[2:].strip()))
        elif ln.startswith('L '): out.append(('li', ln[2:].strip()))
        elif ln.startswith('T '): out.append(('cap', ln[2:].strip()))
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

TEMPLATE_TBLPR = copy.deepcopy(doc.tables[1]._tbl.tblPr)

def nuevo_parrafo(text, style):
    p = doc.add_paragraph(text)
    p.style = doc.styles[style]
    el = p._p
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

def insertar(anchor, bloques):
    """Inserta los bloques antes de anchor."""
    tras_heading = False
    for kind, val in bloques:
        if kind == 'h1':
            el = nuevo_parrafo(val, 'Heading 1'); tras_heading = True
        elif kind == 'h2':
            el = nuevo_parrafo(val, 'Heading 2'); tras_heading = True
        elif kind == 'cap':
            el = nuevo_parrafo(val, 'Body Text'); tras_heading = False
        elif kind == 'p':
            el = nuevo_parrafo(val, 'First Paragraph' if tras_heading else 'Body Text')
            tras_heading = False
        elif kind == 'li':
            el = nuevo_parrafo(val, 'Compact'); tras_heading = False
        elif kind == 'tbl':
            el = nueva_tabla(val); tras_heading = False
        anchor.addprevious(el)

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

# ------------------------------------- 5. secciones nuevas en su sitio

sec456 = leer(os.path.join(BASE, 'secciones.md'))
sec2 = leer(os.path.join(BASE, 'secciones2.md'))
i_tf = next(k for k, b in enumerate(sec2) if b[0] == 'h1' and b[1].startswith('TRABAJOS FUTUROS'))
i_an = next(k for k, b in enumerate(sec2) if b[0] == 'h1' and b[1].startswith('ANEXO A'))
trabajos_futuros, anexos = sec2[i_tf:i_an], sec2[i_an:]

insertar(items[49][1], sec456)     # antes de CAPITULO 1
insertar(items[212][1], trabajos_futuros)   # antes de CONCLUSIONES
insertar(items[227][1], anexos)     # antes de ANEXO E

# rotulo de la tabla sin numero de 1.1
cap_rnf = nuevo_parrafo('Tabla 2. Requisitos no funcionales transversales y su criterio verificable', 'Body Text')
items[53][1].addprevious(cap_rnf)
fuente_rnf = nuevo_parrafo('Fuente: elaboración propia.', 'Body Text')
items[53][1].addnext(fuente_rnf)

# ------------------------------------------- 6. numeracion correlativa y campos

FIG = {}    # etiqueta vieja -> numero nuevo
TAB = {}
cf = ct = 0
for el in body.findall(qn('w:p')):
    txt = ptext(el).strip()
    m = re.match(r'^(Figura|Tabla)\s+(\d+[a-z]?)\.\s*(.*)$', txt)
    if not m: continue
    kind, old, rest = m.group(1), m.group(2), m.group(3)
    if kind == 'Figura':
        cf += 1; num = cf
        if id(el) in orig_els: FIG[old] = str(num)
    else:
        ct += 1; num = ct
        if id(el) in orig_els: TAB[old] = str(num)
    # reconstruye: "Figura " + SEQ + "." + " " + resto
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

# ------------------------------------- 7. referencias cruzadas en el texto

REF = re.compile(r'(Fig(?:ura)?s?\.?\s*|Tabla\s+)(\d+[a-z]?)((?:\s*(?:,\s*|y\s*)\d+[a-z]?)*)')

def mapa(kind, old):
    d = FIG if kind.startswith('Fig') else TAB
    return d.get(old, old)

def arreglar_refs(txt):
    def repl(m):
        pre = m.group(1)
        kind = 'Figura' if pre.strip().lower().startswith('fig') else 'Tabla'
        tail = m.group(0)[len(pre):]
        tail = re.sub(r'\d+[a-z]?', lambda x: mapa(kind, x.group(0)), tail)
        return pre + tail
    return REF.sub(repl, txt)

for el in body.iter():
    if el.tag != qn('w:p'): continue
    txt = ptext(el)
    if re.match(r'^\s*(Figura|Tabla)\s+\d+[a-z]?\.', txt):   # rotulos: ya resueltos
        continue
    if not REF.search(txt): continue
    nuevo = arreglar_refs(txt)
    if nuevo != txt:
        set_text(el, nuevo)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
doc.save(OUT)

print('escrito:', OUT)
print('tablas finales:', ct, '| figuras finales:', cf)
print('mapa tablas:', TAB)
print('mapa figuras (>=12):', {k: v for k, v in FIG.items() if k in ('12', '12b', '13', '26', '27')})
