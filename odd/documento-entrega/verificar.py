# -*- coding: utf-8 -*-
"""Verificacion estructural del .docx ensamblado."""
import re, zipfile, sys, os
import docx
from docx.oxml.ns import qn

OUT = r'C:/Plataforma de Acompanamiento/docs/entrega/documento-final-entrega.docx'
doc = docx.Document(OUT)
body = doc.element.body

def ptext(p): return ''.join(t.text or '' for t in p.iter(qn('w:t')))

paras = body.findall(qn('w:p'))
tbls = body.findall(qn('w:tbl'))
print('parrafos:', len(paras), '| tablas:', len(tbls), '| imagenes:', len(body.findall('.//' + qn('w:drawing'))))

print('\n=== ESTRUCTURA (encabezados de nivel 1 y 2) ===')
for p in paras:
    ppr = p.find(qn('w:pPr'))
    if ppr is None: continue
    ps = ppr.find(qn('w:pStyle'))
    if ps is None: continue
    sid = ps.get(qn('w:val'))
    if sid in ('Heading1', 'Heading2'):
        t = ptext(p).strip()
        print(('  ' if sid == 'Heading2' else '') + t[:95])

print('\n=== ROTULOS ===')
figs, tabs = [], []
for p in paras:
    t = ptext(p).strip()
    m = re.match(r'^(Figura|Tabla)\s+(\d+)[a-z]?\.\s*(.*)$', t)
    if m:
        (figs if m.group(1) == 'Figura' else tabs).append((m.group(2), m.group(3)[:60]))
print('figuras:', len(figs), '->', [n for n, _ in figs])
print('tablas :', len(tabs), '->', [n for n, _ in tabs])
ok_f = [int(n) for n, _ in figs] == list(range(1, len(figs) + 1))
ok_t = [int(n) for n, _ in tabs] == list(range(1, len(tabs) + 1))
print('correlativas: figuras', ok_f, '| tablas', ok_t)

print('\n=== REFERENCIAS CRUZADAS ===')
todo = ptext(body)
refs_f = [int(x) for x in re.findall(r'Fig(?:ura)?s?\.?\s*(\d+)', todo)]
refs_t = [int(x) for x in re.findall(r'Tabla\s+(\d+)', todo)]
print('referencias a figuras fuera de rango:', sorted({n for n in refs_f if n > len(figs)}))
print('referencias a tablas fuera de rango:', sorted({n for n in refs_t if n > len(tabs)}))
print('menciones de "12b":', todo.count('12b'), '| menciones de "Figura 27":', todo.count('Figura 27'))

print('\n=== JERGA RESIDUAL ===')
JERGA = ['backend', 'Backend', 'suite', 'Suite', 'replica set', 'token', 'Token', 'realtime',
         'Vertical Slicing', 'composition root', 'requireRole', 'sessionVersion', 'healthcheck',
         'flavor', 'workflow', 'failover', 'typecheck', 'tsc --noEmit', 'npm test', 'npx jest',
         'pines', 'chk-', 'odd/tasks', 'docs/', 'MMKV', 'Product Backlog', 'mockups', 'VPS',
         'Suerte', 'hashead']
q = {t: len(re.findall(re.escape(t), todo)) for t in JERGA}
print({k: v for k, v in q.items() if v})

print('\n=== ESTILOS DE LOS ROTULOS Y DEL INDICE ===')
print('campos SEQ:', todo.count('SEQ'), '| TOC:', sum(1 for f in body.findall('.//' + qn('w:fldSimple'))))
for f in body.findall('.//' + qn('w:fldSimple')):
    print('  campo:', f.get(qn('w:instr')).strip()[:60])

print('\n=== MUESTRA DE REFERENCIAS REESCRITAS ===')
for p in paras:
    t = ptext(p).strip()
    if 'Tabla' in t and not re.match(r'^Tabla\s+\d', t):
        print('  ', t[:150]); 
