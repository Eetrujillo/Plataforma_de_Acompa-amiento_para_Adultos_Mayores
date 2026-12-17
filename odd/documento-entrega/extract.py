import zipfile, json
from xml.etree import ElementTree as ET
W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
SRC=r'C:/Users/carli/Downloads/documento-final-entrega.docx'
z=zipfile.ZipFile(SRC)
doc=ET.fromstring(z.read('word/document.xml'))
styles=ET.fromstring(z.read('word/styles.xml'))
smap={}
for s in styles.iter(W+'style'):
    sid=s.get(W+'styleId'); n=s.find(W+'name')
    if sid and n is not None: smap[sid]=n.get(W+'val')
body=doc.find(W+'body')
def ptext(p): return ''.join(t.text or '' for t in p.iter(W+'t'))
blocks=[]
for el in body:
    tag=el.tag.replace(W,'')
    if tag=='p':
        ppr=el.find(W+'pPr'); st='Normal'
        if ppr is not None:
            ps=ppr.find(W+'pStyle')
            if ps is not None: st=smap.get(ps.get(W+'val'),ps.get(W+'val'))
        runs=[]
        for r in el.findall(W+'r'):
            txt=''.join(t.text or '' for t in r.iter(W+'t'))
            rpr=r.find(W+'rPr')
            bold = rpr is not None and rpr.find(W+'b') is not None
            if txt: runs.append({'t':txt,'b':bool(bold)})
        blocks.append({'k':'p','style':st,'text':ptext(el),'runs':runs,
                       'img': el.find('.//'+W+'drawing') is not None})
    elif tag=='tbl':
        rows=[]
        for tr in el.findall(W+'tr'):
            rows.append([' '.join(ptext(p).strip() for p in tc.findall(W+'p')) for tc in tr.findall(W+'tc')])
        blocks.append({'k':'t','rows':rows})
json.dump(blocks, open('bloques.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)
print('bloques:', len(blocks), '| parrafos con texto:', sum(1 for b in blocks if b['k']=='p' and b['text'].strip()), '| tablas:', sum(1 for b in blocks if b['k']=='t'))
