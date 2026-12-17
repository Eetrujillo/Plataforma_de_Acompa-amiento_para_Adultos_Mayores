# -*- coding: utf-8 -*-
"""Evidencias de las corridas: recorta las capturas completas a su bloque
legible y dibuja la salida de Jest con el texto real de la corrida.

Todas se muestran en el documento a 220 dpi efectivo (pixeles / 220 = pulgadas),
con letra de ~9.5-10 pt sobre el papel.
"""
import os
from PIL import Image, ImageDraw, ImageFont

BASE = os.path.dirname(os.path.abspath(__file__))
FIG = os.path.join(BASE, 'figuras')
ORIG = os.path.join(FIG, 'originales')
DPI = 220

# --- 1 y 2. Recortes de las capturas originales (misma evidencia, bloque legible)
b = Image.open(os.path.join(ORIG, 'test-backend-completa.png'))
b.crop((8, 1008, 470, 1392)).save(os.path.join(FIG, 'test-backend.png'))

t = Image.open(os.path.join(ORIG, 'tipos-completa.png'))
t.crop((10, 50, 580, 470)).save(os.path.join(FIG, 'tipos.png'))

# --- 3. Salida real de Jest (corrida de esta fecha; 121 suites / 1435 pruebas)
JEST = [
    'PASS src/adulto/vinculo/__tests__/sobreQr.test.ts',
    'PASS src/adulto/ubicacion/dominio/__tests__/medicion.test.ts',
    '',
    'Test Suites: 121 passed, 121 total',
    'Tests:       1435 passed, 1435 total',
    'Snapshots:   0 total',
    'Time:        28.998 s',
    'Ran all test suites.',
]

from matplotlib import font_manager
ruta = font_manager.findfont('DejaVu Sans Mono')
fuente = ImageFont.truetype(ruta, 30)
fuente_titulo = ImageFont.truetype(ruta, 26)

lineas = ['mobile — npx jest', ''] + JEST
paso = 42
alto_texto = max(fuente.getlength(l) for l in lineas)
ancho = int(alto_texto) + 40
alto = 26 + paso * len(lineas) + 20
im = Image.new('RGB', (ancho, alto), (28, 28, 28))
d = ImageDraw.Draw(im)
y = 16
for i, linea in enumerate(lineas):
    if i == 0:
        color = (200, 200, 200)
    elif linea.startswith('PASS'):
        color = (152, 195, 121)
    elif linea.startswith('Tests:') or linea.startswith('Test Suites:'):
        color = (255, 255, 255)
    else:
        color = (210, 210, 210)
    d.text((20, y), linea, font=fuente_titulo if i == 0 else fuente, fill=color)
    y += paso
im.save(os.path.join(FIG, 'test-movil.png'))

for f in ('test-backend.png', 'tipos.png', 'test-movil.png'):
    im2 = Image.open(os.path.join(FIG, f))
    print(f, im2.size, '->', round(im2.size[0] / DPI, 2), 'x', round(im2.size[1] / DPI, 2), 'in')
